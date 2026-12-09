import PgBoss from "pg-boss";
import { db, log } from "./client";
import { register } from "./ingest";
import { hash, json } from "../shared/io";
import { settings } from "../core/matcher";
import { day } from "../core/normalize";
import { processAttempt } from "./pipeline";
export const queue = process.env.RECON_QUEUE ?? "reconciliation",
  boss = new PgBoss(process.env.DATABASE_URL!);
boss.on("error", (err) => log.error(err));
export async function startQueue() {
  await boss.start();
  await boss.createQueue(queue);
}
export async function submit(
  ledgerPath: string,
  settlementPath: string,
  cutoff: string | null = null,
  verify = false,
  options: unknown = {},
  restartCompleted = false,
) {
  if (cutoff !== null) cutoff = day(cutoff);
  const config = settings.parse(options);
  const [l, s] = await Promise.all([
    register(ledgerPath, "ledger"),
    register(settlementPath, "settlement"),
  ]);
  const id = hash(json([l.digest, s.digest, config, "payecheck-1", cutoff]));
  return db.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${"submit:" + id},0))`;
    await tx.reconciliationRun.upsert({
      where: { id },
      create: {
        id,
        ledgerFileId: l.id,
        settlementFileId: s.id,
        cutoff,
        config,
      },
      update: {},
    });
    const last = await tx.runAttempt.findFirst({
      where: { runId: id },
      orderBy: { createdAt: "desc" },
    });
    if (verify && last && !last.verify && last.status !== "COMPLETED")
      throw Error("Complete an ordinary run before verification");
    if (
      last &&
      last.status !== "FAILED" &&
      ((!verify && !restartCompleted) || last.status !== "COMPLETED")
    )
      return last;
    if (verify && !last)
      throw Error("Complete an ordinary run before verification");
    const a = await tx.runAttempt.create({ data: { runId: id, verify } });
    const job = await boss.send(
      queue,
      { id: a.id },
      {
        id: a.id,
        retryLimit: 3,
        retryDelay: 2,
        retryBackoff: true,
        expireInMinutes: 15,
        db: {
          // pg-boss 10 normally sends untyped text for its five time parameters.
          // Prisma binds numbers as bigint, so explicitly retain the interval text casts.
          executeSql: async (sql, values) => ({
            rows: await tx.$queryRawUnsafe(
              sql,
              ...values.map((v, i) =>
                v != null && [4, 9, 10, 11, 12].includes(i) ? String(v) : v,
              ),
            ),
          }),
        },
      },
    );
    if (!job) throw Error("Queue insertion failed");
    return a;
  });
}
export async function listen() {
  await boss.work<{ id: string }>(
    queue,
    { batchSize: 1, includeMetadata: true, pollingIntervalSeconds: 1 },
    async ([job]) => {
      try {
        await processAttempt(job.data.id);
      } catch (err) {
        await db.runAttempt.update({
          where: { id: job.data.id },
          data: {
            status: job.retryCount >= job.retryLimit ? "FAILED" : "RETRYING",
            error: String(err),
          },
        });
        log.error(
          { err, attempt: job.data.id },
          "Reconciliation attempt failed",
        );
        throw err;
      }
    },
  );
}
export async function waitFor(id: string) {
  const deadline = Date.now() + 1200000;
  while (Date.now() < deadline) {
    const a = await db.runAttempt.findUniqueOrThrow({ where: { id } });
    if (a.status === "COMPLETED") return a;
    if (a.status === "FAILED") throw Error(a.error ?? "Job failed");
    await new Promise((r) => setTimeout(r, 500));
  }
  throw Error("Timed out waiting for reconciliation");
}
