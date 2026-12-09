import { z } from "zod";
import { headers, plusDay } from "../shared/io";
export type Kind = keyof typeof headers;
export const normalizeRef = (s: string) => s.trim().toUpperCase();
export function paise(s: string) {
  const m = /^(\d+|\d{1,3}(?:,\d{3})+)(?:\.(\d{1,2}))?$/.exec(s.trim());
  if (!m) throw Error("Invalid monetary amount");
  const n =
    BigInt(m[1].replaceAll(",", "")) * 100n +
    BigInt((m[2] ?? "").padEnd(2, "0"));
  if (n > 9223372036854775807n) throw Error("Amount out of range");
  return n;
}
export function day(s: string) {
  let v = s.trim();
  if (/^\d{2}\/\d{2}\/\d{4}$/.test(v)) v = v.split("/").reverse().join("-");
  if (
    !/^\d{4}-\d{2}-\d{2}$/.test(v) ||
    !Number.isFinite(Date.parse(v)) ||
    plusDay(v, 0) !== v
  )
    throw Error("Invalid calendar date");
  return v;
}
export interface Tx {
  id: string;
  sourceId: string;
  ref: string;
  date: string;
  amount: bigint;
  merchant: string;
  currency: string;
}
export interface Settlement extends Tx {
  net: bigint;
  fee: bigint;
}
const field = z.string().trim().min(1).max(256);
export function normalize(
  kind: Kind,
  row: string[],
  fileId: string,
  ordinal: number,
) {
  if (row.length !== headers[kind].length)
    throw Error("Incorrect column count");
  const [sourceId, reference, date, amount, ...rest] = z
    .array(field)
    .parse(row);
  const ledger = kind === "ledger",
    net = paise(amount),
    fee = ledger ? 0n : paise(rest[0]);
  if (net + fee > 9223372036854775807n)
    throw Error("Gross amount out of range");
  const base = {
    id: fileId + ":" + ordinal,
    fileId,
    ordinal,
    sourceId,
    ref: normalizeRef(reference),
    date: day(date),
    amount: net + fee,
    merchant: normalizeRef(rest[ledger ? 0 : 2]),
    currency: z.literal("INR").parse(normalizeRef(rest[ledger ? 2 : 3])),
  };
  return ledger
    ? { ...base, method: rest[1] }
    : { ...base, provider: rest[1], net, fee };
}
