import { join } from "node:path";
import { pathToFileURL } from "node:url";
import {
  startQueue,
  boss,
  listen,
  submit,
  waitFor,
} from "../packages/database/queue";
import { data, readJson, saveJson } from "../packages/shared/io";
import { db } from "../packages/database/client";
import { exportResults } from "../packages/database/results";
export async function execute(root = data, verify = false) {
  const manifest = await readJson(
    join(root, "evaluation/dataset_manifest.json"),
  );
  const attempt = await submit(
    join(root, "input/ledger.csv"),
    join(root, "input/settlement.csv"),
    manifest.cutoff,
    verify,
  );
  const done = await waitFor(attempt.id);
  await exportResults(done.runId, join(root, "output"));
  if (verify)
    await saveJson(join(root, "output/rerun_verification.json"), {
      runId: done.runId,
      ...(done.verification as object),
    });
  return done.runId;
}
if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    await startQueue();
    await listen();
    console.log(await execute(data, process.argv[2] === "verify"));
  } finally {
    await boss.stop();
    await db.$disconnect();
  }
}
