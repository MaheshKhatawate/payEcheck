import { db } from "./client";
import { hash, json, csv, save, saveJson } from "../shared/io";
import { join } from "node:path";
import { report } from "../core/report";
import type { Event } from "../core/matcher";
export async function inputs(run: {
  ledgerFileId: string;
  settlementFileId: string;
}) {
  const [ledger, settlement, rejected] = await Promise.all([
    db.ledgerTransaction.findMany({
      where: { fileId: run.ledgerFileId },
      orderBy: { id: "asc" },
    }),
    db.settlementTransaction.findMany({
      where: { fileId: run.settlementFileId },
      orderBy: { id: "asc" },
    }),
    db.rejectedRow.findMany({
      where: { fileId: { in: [run.ledgerFileId, run.settlementFileId] } },
      orderBy: { id: "asc" },
    }),
  ]);
  return { ledger, settlement, rejected };
}
export async function results(runId: string) {
  const run = await db.reconciliationRun.findUniqueOrThrow({
    where: { id: runId },
  });
  const [source, matches, exceptions, candidates] = await Promise.all([
    inputs(run),
    db.matchResult.findMany({ where: { runId }, orderBy: { id: "asc" } }),
    db.reconciliationException.findMany({
      where: { runId },
      orderBy: { id: "asc" },
    }),
    db.matchCandidate.findMany({ where: { runId }, orderBy: { id: "asc" } }),
  ]);
  return { ...source, matches, exceptions, candidates };
}
export function asEvents(
  rows: Awaited<ReturnType<typeof results>>["exceptions"],
): Event[] {
  return rows.map((e) => ({
    ...e,
    date: e.date ?? undefined,
    groupId: e.groupId ?? undefined,
    settlementId: e.settlementId ?? undefined,
    ledgerId: e.ledgerId ?? undefined,
    rejectedId: e.rejectedId ?? undefined,
  }));
}
export async function snapshot(runId: string) {
  const r = await results(runId),
    run = await db.reconciliationRun.findUniqueOrThrow({
      where: { id: runId },
    });
  const files = [run.ledgerFileId, run.settlementFileId];
  const tables = {
    ...r,
    inputFiles: await db.inputFile.findMany({
      where: { id: { in: files } },
      select: { id: true, digest: true, kind: true },
      orderBy: { id: "asc" },
    }),
    staging: await db.stagingRow.findMany({
      where: { fileId: { in: files } },
      orderBy: [{ fileId: "asc" }, { ordinal: "asc" }],
    }),
    reports: await db.dailyReport.findMany({
      where: { runId },
      orderBy: { date: "asc" },
    }),
    history: await db.exceptionHistory.findMany({
      where: { exception: { runId } },
      orderBy: { id: "asc" },
    }),
  };
  return {
    counts: Object.fromEntries(
      Object.entries(tables).map(([k, v]) => [k, v.length]),
    ),
    hashes: Object.fromEntries(
      Object.entries(tables).map(([k, v]) => [k, hash(json(v))]),
    ),
    financialTotals: report(
      r.ledger,
      r.settlement,
      r.matches,
      asEvents(r.exceptions),
    ).summary,
  };
}
export function tableCsv(rows: Record<string, unknown>[], fallback: string[]) {
  const keys = rows.length ? Object.keys(rows[0]) : fallback;
  return csv([
    keys,
    ...rows.map((r) =>
      keys.map((k) =>
        typeof r[k] === "object" && r[k] !== null ? json(r[k]) : r[k],
      ),
    ),
  ]);
}
export async function exportResults(runId: string, dir: string) {
  const r = await results(runId),
    reports = report(r.ledger, r.settlement, r.matches, asEvents(r.exceptions));
  const daily = (
    await db.dailyReport.findMany({
      where: { runId },
      orderBy: { date: "asc" },
    })
  ).map((r) => r.metrics as Record<string, unknown>);
  await Promise.all([
    saveJson(join(dir, "daily_reconciliation_report.json"), daily),
    save(
      join(dir, "daily_reconciliation_report.csv"),
      tableCsv(daily, ["date"]),
    ),
    save(
      join(dir, "cash_movement_report.csv"),
      tableCsv(reports.cash, ["date", "count", "gross", "net", "fees"]),
    ),
    save(join(dir, "exceptions.csv"), tableCsv(r.exceptions, ["id", "type"])),
    save(
      join(dir, "rejected_rows.csv"),
      tableCsv(r.rejected, ["id", "reason"]),
    ),
    saveJson(join(dir, "reconciliation_summary.json"), {
      runId,
      ...reports.summary,
      performance: (
        await db.reconciliationRun.findUniqueOrThrow({ where: { id: runId } })
      ).performance,
    }),
  ]);
}
