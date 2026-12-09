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
    viewport: { width: 1440, height: 1000 },
  });
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("response", (r) => {
    if (r.url().includes("/api/") && r.status() >= 400)
      errors.push(r.status() + " " + r.url());
  });
  await page.goto(process.env.WEB_URL ?? "http://127.0.0.1:5173");
  await page.getByRole("heading", { name: "Daily collections" }).waitFor();
  await page.getByRole("link", { name: "Evaluation", exact: true }).click();
  await page
    .getByRole("heading", { name: "Detection by exception type" })
    .waitFor();
  await page
    .getByRole("navigation")
    .getByRole("link", { name: "Reconciliation runs" })
    .click();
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
  await page.getByLabel("Observation cutoff").fill("2025-01-02");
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
  await page.getByRole("link", { name: "Transactions", exact: true }).click();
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
