import { benchmark } from "./benchmark";
import { generate, generateOptions } from "./generate";
import { execute } from "./cli";
import { evaluate } from "./evaluate";
import { data } from "../packages/shared/io";
import { join } from "node:path";
import { db } from "../packages/database/client";
import { boss, startQueue, listen } from "../packages/database/queue";
import { execFileSync } from "node:child_process";
try {
  await startQueue();
  await listen();
  for (const [root, seed] of [
    [data, 42],
    [join(data, "seed-137"), 137],
  ] as const) {
    await generate(root, generateOptions(["--seed", String(seed)]));
    await execute(root);
    console.table((await evaluate(root)).metrics);
    await benchmark(root);
    if (seed === 42) await execute(root, true);
  }
  execFileSync("python3", ["scripts/package.py"], { stdio: "inherit" });
} finally {
  await boss.stop();
  await db.$disconnect();
}
