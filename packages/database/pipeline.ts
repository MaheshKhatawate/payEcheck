import { checkpoint } from "../shared/progress";
import { db, batches, log } from "./client";
import { ingest } from "./ingest";
import { inputs, snapshot, exportResults, asEvents } from "./results";
import { hash, json, data } from "../shared/io";
import { reconcile, settings } from "../core/matcher";
import { report } from "../core/report";
import { join } from "node:path";
import os from "node:os";

export async function processAttempt(id: string, failAfterIngest = false) {
  // A separate connection holds the per-run lock across ingestion, commit and export.
  const attempt = await db.runAttempt.findUniqueOrThrow({
    where: { id },
    include: { run: { include: { ledgerFile: true, settlementFile: true } } },
  });
  const run = attempt.run,
    runId = run.id;
  return db.$transaction(
    async (lock) => {
      await lock.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${runId},0))`;
      if (
        (await db.runAttempt.findUniqueOrThrow({ where: { id } })).status ===
        "COMPLETED"
      )
        return;
      const before = attempt.verify ? await snapshot(runId) : null,
        started = performance.now();
      const progress = (n: number) =>
        db.runAttempt.update({
          where: { id },
          data: { progress: n, status: "PROCESSING", error: null },
        });
      await progress(checkpoint.ledger);
      await ingest(run.ledgerFile);
      await progress(checkpoint.settlement);
      await ingest(run.settlementFile);
      await progress(checkpoint.matching);
      if (failAfterIngest) throw Error("Simulated interruption after staging");
      const ingestionMs = performance.now() - started,
        src = await inputs(run);
      const computed = reconcile(
        src.ledger,
        src.settlement,
        run.cutoff,
        settings.parse(run.config),
      );
      for (const r of src.rejected)
        computed.events.push({ type: "INVALID_RECORD", rejectedId: r.id });
      const stable = (...parts: unknown[]) => hash(json([runId, ...parts]));
      await progress(checkpoint.saving);
      await db.$transaction(
        async (tx) => {
          for (const b of batches(computed.matches))
            await tx.matchResult.createMany({
              data: b.map((e) => ({
                ...e,
                id: stable("match", e.ledgerId),
                runId,
              })),
              skipDuplicates: true,
            });
          for (const b of batches(computed.candidates))
            await tx.matchCandidate.createMany({
              data: b.map((e) => ({
                ...e,
                id: stable("candidate", e.ledgerId, e.settlementId),
                runId,
              })),
              skipDuplicates: true,
            });
          for (const b of batches(computed.events))
            await tx.reconciliationException.createMany({
              data: b.map((e) => ({
                ...e,
                id: stable(e.type, e.ledgerId, e.settlementId, e.rejectedId),
                runId,
              })),
              skipDuplicates: true,
            });
          const matches = await tx.matchResult.findMany({ where: { runId } }),
            events = await tx.reconciliationException.findMany({
              where: { runId },
            });
          // Verify against newly computed associations as well as the persisted before/after snapshot.
          if (attempt.verify) {
            const semantic = (rows: unknown[]) => {
              function canonical(value: unknown): unknown {
                if (Array.isArray(value)) return value.map(canonical);
                if (value !== null && typeof value === "object")
                  return Object.fromEntries(
                    Object.entries(value)
                      .sort(([a], [b]) => a.localeCompare(b))
                      .map(([key, v]) => [key, canonical(v)]),
                  );
                return value;
              }
              return hash(json(rows.map((row) => json(canonical(row))).sort()));
            };
            const storedCandidates = await tx.matchCandidate.findMany({
              where: { runId },
            });
            const edge = (m: {
              ledgerId: string;
              settlementId: string;
              detail: unknown;
            }) => ({
              ledgerId: m.ledgerId,
              settlementId: m.settlementId,
              detail: m.detail,
            });
            const eventKey = (e: {
              type: string;
              ledgerId?: string | null;
              settlementId?: string | null;
              rejectedId?: string | null;
              groupId?: string | null;
              date?: string | null;
            }) => ({
              type: e.type,
              ledgerId: e.ledgerId ?? null,
              settlementId: e.settlementId ?? null,
              rejectedId: e.rejectedId ?? null,
              groupId: e.groupId ?? null,
              date: e.date ?? null,
            });
            if (
              semantic(
                matches.map((m) => ({ ...edge(m), method: m.method })),
              ) !== semantic(computed.matches) ||
              semantic(storedCandidates.map(edge)) !==
                semantic(computed.candidates) ||
              semantic(events.map(eventKey)) !==
                semantic(computed.events.map(eventKey))
            )
              throw Error(
                "Recomputed reconciliation differs from persisted results",
              );
          }
          const daily = report(
            src.ledger,
            src.settlement,
            matches,
            asEvents(events),
          ).daily;
          for (const r of daily)
            await tx.dailyReport.upsert({
              where: { runId_date: { runId, date: r.date } },
              create: { runId, date: r.date, metrics: r },
              update: { metrics: r },
            });
        },
        { timeout: 180000 },
      );
      const totalMs = performance.now() - started,
        rows = src.ledger.length + src.settlement.length + src.rejected.length;
      await db.reconciliationRun.update({
        where: { id: runId },
        data: {
          performance: {
            ...computed.performance,
            ingestionMs,
            totalMs,
            rows,
            recordsPerSecond: (rows * 1000) / totalMs,
            node: process.version,
            platform: os.platform(),
            arch: os.arch(),
            cpu: os.cpus()[0]?.model,
          },
        },
      });
      await progress(checkpoint.exporting);
      await exportResults(runId, join(data, "runs", runId));
      const after = before ? await snapshot(runId) : null,
        verification = before
          ? { before, after, pass: json(before) === json(after) }
          : undefined;
      if (verification && !verification.pass)
        throw Error("Verification failed: semantic snapshots differ");
      await db.runAttempt.update({
        where: { id },
        data: {
          status: "COMPLETED",
          progress: 100,
          finishedAt: new Date(),
          verification,
        },
      });
      log.info(
        { runId, attempt: id, totalMs, rows },
        "Reconciliation completed",
      );
    },
    { timeout: 600000, maxWait: 600000 },
  );
}
