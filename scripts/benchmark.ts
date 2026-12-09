import { join } from "node:path";
import { stat } from "node:fs/promises";
import { db } from "../packages/database/client";
import { readJson, saveJson } from "../packages/shared/io";

// Retain the first measured run for these inputs. Verification may be faster on warm tables.
export async function benchmark(root: string) {
  const path = join(root, "output/benchmark.json");
  const evaluation = await readJson(
    join(root, "output/evaluation_metrics.json"),
  );
  try {
    if ((await readJson(path)).runId === evaluation.runId) return;
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code !== "ENOENT") throw e;
  }
  const [{ version }] = await db.$queryRaw<
    { version: string }[]
  >`SELECT version()`;
  const a = await db.runAttempt.findFirstOrThrow({
    where: { runId: evaluation.runId, status: "COMPLETED", verify: false },
    orderBy: { createdAt: "asc" },
  });
  await saveJson(path, {
    runId: evaluation.runId,
    seed: evaluation.seed,
    database: version,
    ledgerBytes: (await stat(join(root, "input/ledger.csv"))).size,
    settlementBytes: (await stat(join(root, "input/settlement.csv"))).size,
    admissionToCompletionMs: a.finishedAt!.getTime() - a.createdAt.getTime(),
    ...evaluation.performance,
  });
}
