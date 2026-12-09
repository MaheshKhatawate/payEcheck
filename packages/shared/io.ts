import { createHash } from "node:crypto";
import { mkdir, writeFile, readFile, rename } from "node:fs/promises";
import { dirname, join } from "node:path";
import { randomUUID } from "node:crypto";

export const data = process.env.DATA_DIR || "data";
export const hash = (s: string | Buffer) =>
  createHash("sha256").update(s).digest("hex");
export const json = (v: unknown, spaces?: number) =>
  JSON.stringify(
    v,
    (_, x) => (typeof x === "bigint" ? x.toString() : x),
    spaces,
  );
export async function save(path: string, contents: string | Buffer) {
  await mkdir(dirname(path), { recursive: true });
  const tmp = path + "." + randomUUID();
  await writeFile(tmp, contents);
  await rename(tmp, path);
}
export const saveJson = (path: string, v: unknown) =>
  save(path, json(v, 2) + "\n");
export const readJson = async (path: string) =>
  JSON.parse(await readFile(path, "utf8"));
export function csv(rows: unknown[][]) {
  return (
    rows
      .map((row) =>
        row
          .map((cell) => {
            const s = String(cell ?? "");
            return /[",\r\n]/.test(s) ? '"' + s.replaceAll('"', '""') + '"' : s;
          })
          .join(","),
      )
      .join("\n") + "\n"
  );
}
export const headers = {
  ledger: [
    "ledger_id",
    "reference_id",
    "expected_date",
    "expected_amount",
    "merchant_id",
    "payment_method",
    "currency",
  ],
  settlement: [
    "settlement_id",
    "reference_id",
    "settlement_date",
    "net_amount",
    "fee_amount",
    "provider",
    "merchant_id",
    "currency",
  ],
};
export const filePath = (name: string) => join(data, "input", name + ".csv");
export const plusDay = (date: string, days = 1) =>
  new Date(Date.parse(date + "T00:00:00Z") + days * 86400000)
    .toISOString()
    .slice(0, 10);
export const mandatory = [
  "MISSING_SETTLEMENT",
  "DUPLICATE_SETTLEMENT",
  "AMOUNT_MISMATCH",
  "LATE_SETTLEMENT",
  "REFERENCE_MISMATCH",
] as const;
