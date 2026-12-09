import { Faker, en } from "@faker-js/faker";
import { parseArgs } from "node:util";
import { pathToFileURL } from "node:url";
import { join } from "node:path";
import { z } from "zod";
import {
  csv,
  headers,
  mandatory,
  plusDay,
  save,
  saveJson,
  data,
  hash,
} from "../packages/shared/io";

export function generateOptions(args: string[]) {
  const options = Object.fromEntries(
    [
      "seed",
      "count",
      "start",
      "days",
      "missing",
      "duplicate",
      "amount",
      "late",
      "reference",
    ].map((k) => [k, { type: "string" as const }]),
  );
  const { values: v } = parseArgs({ args, options });
  const number = (k: string, d: number) => Number(v[k] ?? d);
  const start = String(v.start ?? "2025-01-01");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(start) || plusDay(start, 0) !== start)
    throw Error("Invalid start date");
  const rates = ["missing", "duplicate", "amount", "late", "reference"].map(
    (k, i) =>
      z
        .number()
        .min(0)
        .max(100)
        .parse(number(k, [2, 1.5, 2, 3, 2.5][i])),
  );
  if (rates.reduce((a, b) => a + b, 0) > 100)
    throw Error("Error percentages exceed 100");
  return {
    seed: z.number().int().parse(number("seed", 42)),
    count: z.number().int().positive().parse(number("count", 15000)),
    days: z.number().int().positive().max(3650).parse(number("days", 30)),
    start,
    rates,
  };
}
export async function generate(root = data, opt = generateOptions([])) {
  const f = new Faker({ locale: [en] });
  f.seed(opt.seed);
  const integer = (min: number, max: number) => f.number.int({ min, max });
  const labels = opt.rates.flatMap((p, i) =>
    Array<string>(Math.floor((opt.count * p) / 100)).fill(mandatory[i]),
  );
  const categories = f.helpers.shuffle([
    ...labels,
    ...Array<string>(opt.count - labels.length).fill(""),
  ]);
  const ledger: string[][] = [],
    settlement: string[][] = [],
    truth: {
      ledgerId: string;
      settlementIds: string[];
      type: string;
      original: unknown;
      observed: unknown[];
      duplicateCount: number;
    }[] = [],
    invalid: {
      kind: string;
      id: string;
      reason: string;
      original: string[];
      observed: string[];
    }[] = [];
  const money = (p: number) =>
    Math.floor(p / 100).toLocaleString("en-US", {
      useGrouping: integer(0, 3) === 0,
    }) +
    "." +
    String(p % 100).padStart(2, "0");
  const fmtDate = (d: string) =>
    integer(0, 4) === 0 ? d.split("-").reverse().join("/") : d;
  const fmtRef = (r: string) =>
    integer(0, 3) === 0 ? " " + r.toLowerCase() + " " : r;
  let refs = 0;
  let paired:
    | { date: string; merchant: string; amount: number; base: string }
    | undefined;
  for (const type of categories) {
    const lid = "L-" + f.string.uuid(),
      ids: string[] = [],
      observed: unknown[] = [];
    let date = plusDay(opt.start, integer(0, opt.days - 1)),
      merchant = "M" + integer(101, 120),
      amount = f.helpers.arrayElement([
        9900,
        19900,
        24900,
        49900,
        99900,
        integer(1000, 500000),
      ]);
    let ref = "UPI" + f.string.alphanumeric({ length: 11, casing: "upper" }),
      corrupted = ref;
    if (type === "REFERENCE_MISMATCH") {
      refs++;
      if (refs % 20 === 1) {
        paired = { date, merchant, amount, base: ref.slice(0, -1) };
        ref = paired.base + "A";
        corrupted = paired.base + "X";
      } else if (refs % 20 === 2 && paired) {
        ({ date, merchant, amount } = paired);
        ref = paired.base + "B";
        corrupted = paired.base + "Y";
      } else {
        const i = integer(3, ref.length - 2);
        corrupted = f.helpers.arrayElement([
          ref.slice(0, i) + ref.slice(i + 1),
          ref.slice(0, i) + "-" + ref.slice(i + 1),
          ref.slice(0, i) +
            (ref[i] === ref[i + 1] ? "Z" : ref[i + 1]) +
            ref[i] +
            ref.slice(i + 2),
          ref.slice(0, -integer(1, 4)),
        ]);
      }
    }
    ledger.push([
      lid,
      fmtRef(ref),
      fmtDate(date),
      money(amount),
      merchant,
      "UPI",
      "INR",
    ]);
    const delta =
      type === "AMOUNT_MISMATCH" ? f.helpers.arrayElement([-500, 300, 900]) : 0;
    if (type !== "MISSING_SETTLEMENT")
      for (let j = 0; j < (type === "DUPLICATE_SETTLEMENT" ? 2 : 1); j++) {
        const sid = "S-" + f.string.uuid(),
          fee = integer(0, 150),
          actualDate = type === "LATE_SETTLEMENT" ? plusDay(date) : date;
        ids.push(sid);
        observed.push({
          id: sid,
          ref: corrupted,
          date: actualDate,
          grossPaise: amount + delta,
        });
        settlement.push([
          sid,
          fmtRef(corrupted),
          fmtDate(actualDate),
          money(amount + delta - fee),
          money(fee),
          f.helpers.arrayElement(["NilaPay", "Pipal Payments", "Tara UPI"]),
          merchant,
          "INR",
        ]);
      }
    truth.push({
      ledgerId: lid,
      settlementIds: ids,
      type,
      original: { date, amountPaise: amount, ref },
      observed,
      duplicateCount: Math.max(0, ids.length - 1),
    });
  }
  for (const [kind, rows] of [
    ["ledger", ledger],
    ["settlement", settlement],
  ] as const) {
    for (let i = 0; i < 4; i++) {
      const row = [...(rows[0] ?? [...headers[kind]])];
      row[0] = "X-" + f.string.uuid();
      const original = [...row];
      if (i === 0) row[2] = "31/02/2025";
      if (i === 1) row[3] = "oops";
      if (i === 2) row[1] = " ";
      if (i === 3) row.pop();
      rows.push(row);
      invalid.push({
        kind,
        id: row[0],
        reason: [
          "Invalid date",
          "Non-numeric amount",
          "Missing reference",
          "Incorrect column count",
        ][i],
        original,
        observed: [...row],
      });
    }
  }
  const manifest = {
    ...opt,
    cutoff: plusDay(opt.start, opt.days),
    ledgerRows: ledger.length,
    settlementRows: settlement.length,
    hashes: {} as Record<string, string>,
  };
  for (const [kind, rows] of [
    ["ledger", ledger],
    ["settlement", settlement],
  ] as const) {
    const contents = csv([headers[kind], ...f.helpers.shuffle(rows)]);
    manifest.hashes[kind] = hash(contents);
    await save(join(root, "input", kind + ".csv"), contents);
  }
  await saveJson(join(root, "evaluation/answer_key.json"), { truth, invalid });
  await saveJson(join(root, "evaluation/dataset_manifest.json"), manifest);
  return manifest;
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  console.log(await generate(data, generateOptions(process.argv.slice(2))));
