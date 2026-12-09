import { startQueue, listen, boss } from "../../packages/database/queue";
import { db, log } from "../../packages/database/client";
await startQueue();
await listen();
log.info("Reconciliation worker ready");
async function stop() {
  await boss.stop();
  await db.$disconnect();
  process.exit();
}
process.on("SIGINT", stop);
process.on("SIGTERM", stop);
