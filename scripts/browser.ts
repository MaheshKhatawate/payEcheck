import { chromium } from "playwright-core";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { csv, headers } from "../packages/shared/io";
const browser = await chromium.launch({
  channel: process.env.CHROME_CHANNEL ?? "chrome",
  headless: true,
});
try {
  const page = await browser.newPage({
    baseURL: process.env.WEB_URL ?? "http://127.0.0.1:5173",
    viewport: { width: 1470, height: 740 },
  });
  page.setDefaultTimeout(12000);
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("response", (r) => {
    if (r.url().includes("/api/") && r.status() >= 400)
      errors.push(r.status() + " " + r.url());
  });
  await page.goto(process.env.WEB_URL ?? "http://127.0.0.1:5173");
  await page.getByRole("heading", { name: "Daily collections" }).waitFor();
  assert(
    await page.evaluate(
      async () =>
        (await document.fonts.load('500 14px "Geist Variable"')).length > 0,
    ),
  );
  const ledgerButton = page.getByRole("button", {
    name: "Ledger",
    exact: true,
  });
  assert.equal(
    await ledgerButton.evaluate((el) => getComputedStyle(el).backgroundColor),
    "rgb(23, 23, 23)",
  );
  assert.equal((await page.request.get("/logo.svg")).status(), 200);
  await page.getByRole("link", { name: "Evaluation", exact: true }).click();
  await page
    .getByRole("heading", { name: "Detection by exception type" })
    .waitFor();
  await page
    .getByRole("navigation")
    .getByRole("link", { name: "Reconciliation runs" })
    .click();
  const demoId = await page.getByLabel("Active run").inputValue();
  const before = await (
    await page.request.get("/api/reconciliation/runs/" + demoId)
  ).json();
  const ledgerStage = page
    .locator('.pipeline-stages li[data-state="active"]')
    .filter({ hasText: "Read ledger" });
  const startedStage = ledgerStage.waitFor({ timeout: 15000 });
  const started = page.waitForResponse(
    (r) =>
      r.url().endsWith("/api/reconciliation/runs") &&
      r.request().method() === "POST",
  );
  await page.getByRole("button", { name: "Start reconciliation" }).click();
  const attempt = await (await started).json();
  await startedStage;
  assert.equal(attempt.runId, demoId);
  assert.notEqual(attempt.id, before.attempts[0].id);
  await page
    .getByText("Attempt " + attempt.id.slice(0, 8), { exact: false })
    .waitFor();
  await page
    .locator(".runstatus")
    .getByText("COMPLETED")
    .waitFor({ timeout: 60000 });
  assert.equal(
    await page.locator('.pipeline-stages li[data-state="done"]').count(),
    6,
  );
  await page.getByLabel("Data source").selectOption("upload");
  const ref = randomUUID();
  for (const [name, rows] of [
    [
      "ledger",
      [headers.ledger, ["L1", ref, "2025-01-01", "100", "M", "UPI", "INR"]],
    ],
    [
      "settlement",
      [
        headers.settlement,
        ["S1", ref, "2025-01-02", "95", "1", "P", "M", "INR"],
      ],
    ],
  ] as const) {
    await page.locator('input[name="' + name + '"]').setInputFiles({
      name: name + ".csv",
      mimeType: "text/csv",
      buffer: Buffer.from(csv(rows as unknown as string[][])),
    });
  }
  assert.equal(await page.locator('input[name="cutoff"]').count(), 0);
  const response = page.waitForResponse(
    (r) =>
      r.url().endsWith("/api/reconciliation/runs") &&
      r.request().method() === "POST",
  );
  await page.getByRole("button", { name: "Start reconciliation" }).click();
  const { runId } = await (await response).json();
  assert(runId);
  await page
    .locator(".runstatus")
    .getByText("COMPLETED")
    .waitFor({ timeout: 60000 });
  await page.getByRole("link", { name: "Dashboard", exact: true }).click();
  await page.getByLabel("Period", { exact: true }).selectOption("day");
  await page.getByLabel("Expected ledger date").selectOption("2025-01-01");
  await page.getByText("₹100.00", { exact: true }).first().waitFor();
  await page.getByRole("button", { name: "Settlement", exact: true }).click();
  await page.getByLabel("Actual settlement date").selectOption("2025-01-02");
  await page.getByText("₹95.00", { exact: true }).first().waitFor();
  await page.getByRole("link", { name: "View settlement records" }).click();
  assert.equal(
    await page.getByLabel("From", { exact: true }).inputValue(),
    "2025-01-02",
  );
  await page.getByText(ref.toUpperCase(), { exact: true }).first().click();
  await page.getByRole("heading", { name: "Transaction details" }).waitFor();
  await page.getByRole("button", { name: "Close details" }).click();
  await page.getByRole("link", { name: "Exceptions", exact: true }).click();
  await page
    .getByRole("cell", { name: "Amount mismatch", exact: true })
    .click();
  await page
    .getByLabel("Resolution reason")
    .selectOption("Verified with provider");
  await page
    .getByLabel("Investigation notes")
    .fill("Confirmed against browser test fixture.");
  await page.getByRole("button", { name: "Mark resolved" }).click();
  await page
    .getByText("Confirmed against browser test fixture.", { exact: true })
    .waitFor();
  await page.reload();
  await page.getByLabel("Active run").selectOption(runId);
  await page
    .getByRole("cell", { name: "Amount mismatch", exact: true })
    .click();
  await page
    .getByText("Confirmed against browser test fixture.", { exact: true })
    .waitFor();
  await page
    .getByRole("dialog")
    .getByText("RESOLVED", { exact: true })
    .waitFor();
  assert.deepEqual(errors, []);
  console.log(
    "Browser workflow passed: dashboard, evaluation, CSV upload, queued run, transaction details, resolution, persisted history after reload.",
  );
} finally {
  await browser.close();
}
