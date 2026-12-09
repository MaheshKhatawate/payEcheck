import { Prisma } from "@prisma/client";
import { z } from "zod";
import { db } from "../../packages/database/client";
import { aggregate, output } from "../../packages/core/report";
import { day } from "../../packages/core/normalize";
import { mandatory } from "../../packages/shared/io";
export const types = [
  ...mandatory,
  "AMBIGUOUS_MATCH",
  "UNEXPECTED_SETTLEMENT",
  "INVALID_RECORD",
] as const;
const date = z.string().refine((v) => {
  try {
    return day(v) === v;
  } catch {
    return false;
  }
}, "Use a valid YYYY-MM-DD");
export const filters = z.object({
  runId: z
    .string()
    .regex(/^[a-f0-9]{64}$/)
    .optional(),
  page: z.coerce.number().int().min(1).max(1000000).default(1),
  size: z.coerce.number().int().min(1).max(100).default(25),
  q: z.string().max(256).default(""),
  merchant: z.string().max(256).optional(),
  from: date.optional(),
  to: date.optional(),
  status: z.enum(["OPEN", "RESOLVED"]).optional(),
  type: z.enum(types).optional(),
  association: z.enum(["matched", "unmatched"]).optional(),
  sort: z.enum(["date", "ref", "amount", "type"]).default("date"),
  direction: z.enum(["asc", "desc"]).default("asc"),
});
export type Filters = z.infer<typeof filters>;
export const httpError = (status: number, message: string) =>
  Object.assign(Error(message), { status });
export async function resolve(id: string, input: unknown) {
  const { reason, notes } = z
    .object({
      reason: z.string().trim().min(1).max(120),
      notes: z.string().trim().min(1).max(2000),
    })
    .parse(input);
  return db.$transaction(async (tx) => {
    const record = await tx.reconciliationException.findUnique({
      where: { id },
      select: { runId: true },
    });
    if (!record) throw httpError(404, "Exception not found");
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${record.runId},0))`;
    const changed = await tx.reconciliationException.updateMany({
      where: { id, status: "OPEN" },
      data: { status: "RESOLVED" },
    });
    if (!changed.count) throw httpError(409, "Exception already resolved");
    return tx.exceptionHistory.create({
      data: { exceptionId: id, actor: "Demo Analyst", reason, notes },
    });
  });
}
export async function exceptionDetail(id: string) {
  const e = await db.reconciliationException.findUniqueOrThrow({
    where: { id },
    include: { history: { orderBy: { at: "asc" } } },
  });
  const match = e.ledgerId
    ? await db.matchResult.findUnique({
        where: { runId_ledgerId: { runId: e.runId, ledgerId: e.ledgerId } },
      })
    : null;
  const alternatives = e.groupId
    ? await db.$queryRaw`SELECT c.detail,l."sourceId" AS ledger,s."sourceId" AS settlement,l.ref AS "expectedRef",s.ref AS "actualRef" FROM "MatchCandidate" c JOIN "LedgerTransaction" l ON l.id=c."ledgerId" JOIN "SettlementTransaction" s ON s.id=c."settlementId" WHERE c."runId"=${e.runId} AND EXISTS (SELECT 1 FROM "ReconciliationException" x WHERE x."runId"=c."runId" AND x."groupId"=${e.groupId} AND x."ledgerId"=c."ledgerId") ORDER BY l.id,s.id`
    : [];
  const [ledger, settlement, rejected] = await Promise.all([
    e.ledgerId
      ? db.ledgerTransaction.findUnique({ where: { id: e.ledgerId } })
      : null,
    e.settlementId
      ? db.settlementTransaction.findUnique({ where: { id: e.settlementId } })
      : null,
    e.rejectedId
      ? db.rejectedRow.findUnique({ where: { id: e.rejectedId } })
      : null,
  ]);
  return { ...e, match, alternatives, ledger, settlement, rejected };
}
export async function runId(f: Filters) {
  const run = f.runId
    ? await db.reconciliationRun.findUnique({ where: { id: f.runId } })
    : await db.reconciliationRun.findFirst({
        where: { attempts: { some: { status: "COMPLETED" } } },
        orderBy: { createdAt: "asc" },
      });
  if (f.runId && !run) throw httpError(404, "Unknown reconciliation run");
  return run;
}
export async function daily(id: string, f: Filters) {
  const rows = await db.dailyReport.findMany({
    where: { runId: id, date: { gte: f.from, lte: f.to } },
    orderBy: { date: "asc" },
  });
  const days = rows.map(
    (r) =>
      r.metrics as unknown as Parameters<typeof aggregate>[0][number] & {
        date: string;
      },
  );
  return { days, summary: output(aggregate(days)) };
}
export async function exceptions(id: string, f: Filters) {
  const where = Prisma.sql`e."runId"=${id} AND (${f.type ?? ""}='' OR e.type=${f.type ?? ""}) AND (${f.status ?? ""}='' OR e.status=${f.status ?? ""})
 AND (${f.q}='' OR l.ref ILIKE ${"%" + f.q + "%"} OR s.ref ILIKE ${"%" + f.q + "%"} OR e.type ILIKE ${"%" + f.q + "%"} OR l."sourceId" ILIKE ${"%" + f.q + "%"} OR s."sourceId" ILIKE ${"%" + f.q + "%"})`;
  const from = Prisma.sql`FROM "ReconciliationException" e LEFT JOIN "LedgerTransaction" l ON l.id=e."ledgerId" LEFT JOIN "SettlementTransaction" s ON s.id=e."settlementId" WHERE ${where}`;
  const [{ count }] = await db.$queryRaw<
    { count: number }[]
  >`SELECT count(*)::int AS count ${from}`;
  const items =
    await db.$queryRaw`SELECT e.*,l.ref AS "expectedRef",s.ref AS "actualRef",l.amount AS expected,s.amount AS gross,s.net,s.fee ${from} ORDER BY e.type,e.id LIMIT ${f.size} OFFSET ${(f.page - 1) * f.size}`;
  return { items, total: count, page: f.page, size: f.size };
}
export async function transactions(
  kind: "ledger" | "settlements" | "matches",
  run: NonNullable<Awaited<ReturnType<typeof runId>>>,
  f: Filters,
) {
  const settlement = kind === "settlements",
    t = Prisma.raw(
      settlement ? '"SettlementTransaction"' : '"LedgerTransaction"',
    );
  const col = Prisma.raw(settlement ? 'm."settlementId"' : 'm."ledgerId"'),
    sort = Prisma.raw("t." + (f.sort === "type" ? "date" : f.sort));
  const from = Prisma.sql`FROM ${t} t LEFT JOIN "MatchResult" m ON ${col}=t.id AND m."runId"=${run.id}
 LEFT JOIN "SettlementTransaction" s ON s.id=m."settlementId"
 WHERE t."fileId"=${settlement ? run.settlementFileId : run.ledgerFileId}
 AND (t.ref ILIKE ${"%" + f.q + "%"} OR t."sourceId" ILIKE ${"%" + f.q + "%"} OR (${kind}='matches' AND s.ref ILIKE ${"%" + f.q + "%"}))
 AND t.date BETWEEN ${f.from ?? ""} AND ${f.to ?? "9999-12-31"} AND (${f.merchant ?? ""}='' OR t.merchant=${f.merchant ?? ""})
 AND (${kind}<> 'matches' OR m.id IS NOT NULL)
 AND (${f.association ?? ""}='' OR (m.id IS NOT NULL)=(${f.association ?? ""}='matched'))`;
  const [{ count }] = await db.$queryRaw<
    { count: number }[]
  >`SELECT count(*)::int AS count ${from}`;
  const items =
    await db.$queryRaw`SELECT t.*,m.method AS association,m.detail,m."settlementId",m."ledgerId",s.ref AS "settledRef" ${from} ORDER BY ${sort} ${Prisma.raw(f.direction)},t.id LIMIT ${f.size} OFFSET ${(f.page - 1) * f.size}`;
  return { items, total: count, page: f.page, size: f.size };
}
