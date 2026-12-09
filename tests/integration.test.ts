import { it, expect } from "vitest";
import { randomUUID } from "node:crypto";
import { join } from "node:path";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { csv, headers, save, readJson, data } from "../packages/shared/io";
import { db } from "../packages/database/client";
import {
  startQueue,
  boss,
  submit,
  waitFor,
  listen,
} from "../packages/database/queue";
import { processAttempt } from "../packages/database/pipeline";
import { snapshot } from "../packages/database/results";
import { resolve, exceptionDetail } from "../apps/api/service";
it("recovers after staging, consumes the durable job, preserves resolution through a real rerun and repeated delivery", async () => {
  const root = await mkdtemp(join(tmpdir(), "payecheck-test-")),
    ref = randomUUID(),
    l = join(root, "ledger.csv"),
    s = join(root, "settlement.csv");
  await save(
    l,
    csv([
      headers.ledger,
      ["L1", ref, "2025-01-01", "125.40", "M", "UPI", "INR"],
      ["X", ref, "2025-02-31", "0", "M", "UPI", "INR"],
      ["L2", "OTHER", "2025-01-01", "30", "M", "UPI", "INR"],
    ]),
  );
  await save(
    s,
    csv([
      headers.settlement,
      ["S1", ref, "2025-01-02", "120", "1", "P", "M", "INR"],
    ]),
  );
  try {
    await startQueue();
    const a = await submit(l, s, "2025-01-02");
    await expect(processAttempt(a.id, true)).rejects.toThrow(
      "Simulated interruption",
    );
    expect((await snapshot(a.runId)).counts.staging).toBe(4);
    await listen();
    await waitFor(a.id);
    const sum = await readJson(
      join(data, "runs", a.runId, "reconciliation_summary.json"),
    );
    expect([
      sum.expectedCount,
      sum.acceptedSettlements,
      sum.rejected,
      sum.exposure,
      sum.late,
    ]).toEqual([2, 1, 1, "3440", "12100"]);
    const event = await db.reconciliationException.findFirstOrThrow({
      where: { runId: a.runId, type: "AMOUNT_MISMATCH" },
    });
    await expect(
      resolve(event.id, { reason: "Other", notes: " " }),
    ).rejects.toThrow();
    await resolve(event.id, {
      reason: "Verified with provider",
      notes: "Integration fixture verified",
    });
    await expect(
      resolve(event.id, { reason: "Other", notes: "Repeat" }),
    ).rejects.toThrow("already resolved");
    const before = await snapshot(a.runId);
    expect(before.counts.history).toBe(1);
    await processAttempt(a.id);
    expect(await snapshot(a.runId)).toEqual(before);
    expect((await submit(l, s, "2025-01-02")).id).toBe(a.id);
    const v = await submit(l, s, "2025-01-02", true),
      done = await waitFor(v.id);
    expect(done.verification).toMatchObject({
      pass: true,
      before,
      after: before,
    });
    const detail = await exceptionDetail(event.id);
    expect(detail.status).toBe("RESOLVED");
    expect(detail.history).toHaveLength(1);
  } finally {
    await boss.stop();
    await db.$disconnect();
  }
}, 120000);
