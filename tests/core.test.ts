import { describe, it, expect } from "vitest";
import {
  paise,
  day,
  normalizeRef,
  normalize,
  type Settlement,
} from "../packages/core/normalize";
import {
  distance,
  weighted,
  reconcile,
  settings,
} from "../packages/core/matcher";
import { report } from "../packages/core/report";
import { metrics } from "../scripts/evaluate";
const ledger = {
  id: "L",
  sourceId: "L",
  merchant: "M",
  ref: "UPI123456789",
  currency: "INR",
  date: "2025-01-31",
  amount: 10000n,
};
const settlement: Settlement = {
  ...ledger,
  id: "S",
  sourceId: "S",
  fee: 77n,
  net: 9923n,
};
const run = (l = [ledger], s = [settlement], cutoff = "2025-02-01") =>
  reconcile(l, s, cutoff);
const types = (r: ReturnType<typeof run>) => r.events.map((e) => e.type);
describe("lossless input normalization", () => {
  it.each([
    ["1,234.05", 123405n],
    ["0.1", 10n],
    ["90071992547409.99", 9007199254740999n],
  ])("parses %s", (s, n) => expect(paise(s)).toBe(n));
  it.each(["3,4", "1.999", "NaN", "1e2", "-1", ""])(
    "rejects malformed amount %s",
    (s) => expect(() => paise(s)).toThrow(),
  );
  it("adds legitimate fees to net in paise", () =>
    expect(
      normalize(
        "settlement",
        ["s", "ref", "01/01/2025", "9.23", "0.77", "p", "m", "inr"],
        "f",
        1,
      ).amount,
    ).toBe(1000n));
  it("rejects foreign currency before summing an INR report", () =>
    expect(() =>
      normalize(
        "ledger",
        ["l", "r", "2025-01-01", "4", "m", "UPI", "USD"],
        "f",
        1,
      ),
    ).toThrow());
  it("accepts leap day and explicit day-first dates", () =>
    expect(day("29/02/2024")).toBe("2024-02-29"));
  it.each(["29/02/2025", "2025-13-01", "01-02-2025"])(
    "rejects invalid dates %s",
    (s) => expect(() => day(s)).toThrow(),
  );
  it("trims and folds reference case", () =>
    expect(normalizeRef(" ab-1 ")).toBe("AB-1"));
});
describe("association and classification", () => {
  it("calculates edit distance", () =>
    expect(distance("kitten", "sitting")).toBe(3));
  it("weights reference, amount and next-day compatibility", () =>
    expect(weighted(0.9, 0.8)).toBeCloseTo(0.92));
  it("associates an exact gross settlement", () => {
    expect(run().matches[0].method).toBe("EXACT");
    expect(run().events).toEqual([]);
  });
  it("accepts a next-day payment across a month boundary", () =>
    expect(
      types(run([ledger], [{ ...settlement, date: "2025-02-01" }])),
    ).toEqual(["LATE_SETTLEMENT"]));
  it("preserves duplicate records and has one primary", () => {
    const r = run([ledger], [settlement, { ...settlement, id: "S2" }]);
    expect(r.matches).toHaveLength(1);
    expect(types(r)).toEqual(["DUPLICATE_SETTLEMENT"]);
  });
  it("reports a missing payment after the window closes", () =>
    expect(types(run([ledger], []))).toEqual(["MISSING_SETTLEMENT"]));
  it("keeps a payment pending with an open window", () => {
    const r = run([ledger], [], ledger.date);
    expect(report([ledger], [], [], r.events).summary.pending).toBe(1);
  });
  it("classifies multiple exceptions without overlapping late exposure", () => {
    const s = { ...settlement, amount: 9900n, net: 9823n, date: "2025-02-01" },
      r = run([ledger], [s]);
    expect(types(r)).toEqual(["AMOUNT_MISMATCH", "LATE_SETTLEMENT"]);
    const sum = report([ledger], [s], r.matches, r.events).summary;
    expect([sum.exposure, sum.late, sum.shortfall, sum.clean]).toEqual([
      "100",
      "9900",
      "100",
      0,
    ]);
  });
  it("accepts a distinguishable corrupted reference", () =>
    expect(
      types(run([ledger], [{ ...settlement, ref: "UPI123456788" }])),
    ).toEqual(["REFERENCE_MISMATCH"]));
  it("abstains on competing ledgers and values the group once", () => {
    const l = [ledger, { ...ledger, id: "L2", ref: "UPI123456787" }],
      s = [{ ...settlement, ref: "UPI123456788" }],
      r = run(l, s);
    expect(r.matches).toHaveLength(0);
    expect(r.candidates).toHaveLength(2);
    expect(new Set(types(r))).toEqual(new Set(["AMBIGUOUS_MATCH"]));
    expect(report(l, s, [], r.events).summary.exposure).toBe("20000");
  });
  it("checks competition between settlements for one ledger", () => {
    const r = run(
      [ledger],
      [
        { ...settlement, ref: "UPI123456788" },
        { ...settlement, id: "S2", ref: "UPI123456787" },
      ],
    );
    expect(r.matches).toHaveLength(0);
    expect(r.events).toHaveLength(3);
  });
  it("does not combine reference and amount changes", () =>
    expect(
      types(
        run([ledger], [{ ...settlement, ref: "UPI123456788", amount: 9999n }]),
      ),
    ).toEqual(["MISSING_SETTLEMENT", "UNEXPECTED_SETTLEMENT"]));
  it("blocks another merchant even with identical payment values", () =>
    expect(
      types(run([ledger], [{ ...settlement, merchant: "OTHER" }])),
    ).toContain("UNEXPECTED_SETTLEMENT"));
  it("honors a same-day-only window", () =>
    expect(
      reconcile(
        [ledger],
        [{ ...settlement, date: "2025-02-01" }],
        "2025-02-01",
        settings.parse({ tolerance: 0 }),
      ).matches,
    ).toHaveLength(0));
  it("does not net an overpayment against a missing collection", () => {
    const l = [ledger, { ...ledger, id: "L2", ref: "OTHER" }],
      s = [{ ...settlement, amount: 10200n, net: 10123n }],
      r = run(l, s);
    expect(report(l, s, r.matches, r.events).summary.exposure).toBe("10200");
  });
});
it("scores events by identity and defines empty denominators", () => {
  expect(metrics(new Set(["a", "b"]), new Set(["a", "c"]))).toEqual({
    tp: 1,
    fp: 1,
    fn: 1,
    precision: 0.5,
    recall: 0.5,
    f1: 0.5,
  });
  expect(metrics(new Set(), new Set()).f1).toBe(0);
});
