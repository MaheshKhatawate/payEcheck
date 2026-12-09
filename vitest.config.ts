import { defineConfig } from "vitest/config";
export default defineConfig({
  test: {
    env: { RECON_QUEUE: "reconciliation-test-" + process.pid },
    include: ["tests/**/*.test.ts"],
    fileParallelism: false,
  },
});
