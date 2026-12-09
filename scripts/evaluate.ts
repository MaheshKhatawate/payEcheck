import { pathToFileURL } from "node:url";
import { join } from "node:path";
import {
  data,
  mandatory,
  readJson,
  save,
  saveJson,
} from "../packages/shared/io";
import { db } from "../packages/database/client";
import { results, tableCsv } from "../packages/database/results";
import { evidence } from "../packages/core/matcher";
type Truth = {
  ledgerId: string;
  settlementIds: string[];
  duplicateCount: number;
  type: string;
};
export function metrics(expected: Set<string>, observed: Set<string>) {
  const tp = [...observed].filter((k) => expected.has(k)).length,
    fp = observed.size - tp,
    fn = expected.size - tp;
  const precision = observed.size ? tp / observed.size : 0,
    recall = expected.size ? tp / expected.size : 0;
  return {
    tp,
    fp,
    fn,
    precision,
    recall,
    f1:
      precision + recall ? (2 * precision * recall) / (precision + recall) : 0,
  };
}
export async function evaluate(root = data) {
  const dest = join(root, "output"),
    { runId, performance } = await readJson(
      join(dest, "reconciliation_summary.json"),
    );
  const { truth, invalid } = (await readJson(
    join(root, "evaluation/answer_key.json"),
  )) as { truth: Truth[]; invalid: { id: string; kind: string }[] };
  const r = await results(runId),
    ls = new Map(r.ledger.map((l) => [l.id, l])),
    ss = new Map(r.settlement.map((s) => [s.id, s]));
  const bySource = new Map(truth.map((t) => [t.ledgerId, t])),
    byLedger = new Map(r.matches.map((m) => [ls.get(m.ledgerId)!.sourceId, m]));
  const duplicateGroups = new Map<string, string[]>();
  for (const e of r.exceptions.filter(
    (e) => e.type === "DUPLICATE_SETTLEMENT",
  )) {
    const l = ls.get(e.ledgerId!)!.sourceId,
      s = ss.get(e.settlementId!)!.sourceId;
    duplicateGroups.set(l, [...(duplicateGroups.get(l) ?? []), s]);
  }
  const rows = mandatory.map((type) => {
    const expected = new Set(
      truth.filter((t) => t.type === type).map((t) => t.ledgerId),
    );
    const predicted = new Set<string>();
    for (const e of r.exceptions.filter((e) => e.type === type)) {
      const lid = ls.get(e.ledgerId!)!.sourceId,
        t = bySource.get(lid)!,
        sid = ss.get(e.settlementId ?? "")?.sourceId;
      const group = duplicateGroups.get(lid) ?? [];
      const valid =
        (!sid || t.settlementIds.includes(sid)) &&
        (type !== "DUPLICATE_SETTLEMENT" ||
          (group.length === t.duplicateCount &&
            group.every((s) => t.settlementIds.includes(s)) &&
            t.settlementIds.includes(
              ss.get(byLedger.get(lid)?.settlementId ?? "")?.sourceId ?? "",
            )));
      predicted.add(valid ? lid : lid + "/incorrect");
    }
    return { type, ...metrics(expected, predicted) };
  });
  const associations = r.matches.map((m) => {
    const ledger = ls.get(m.ledgerId)!,
      actual = ss.get(m.settlementId)!,
      t = bySource.get(ledger.sourceId)!;
    return {
      ledgerId: ledger.sourceId,
      predicted: actual.sourceId,
      expected: t.settlementIds.join("|"),
      correct: t.settlementIds.includes(actual.sourceId),
      method: m.method,
      rule: (m.detail as { rule: string }).rule,
    };
  });
  const incorrect = associations.filter((a) => !a.correct);
  const missed = truth.filter(
    (t) =>
      t.settlementIds.length &&
      !t.settlementIds.includes(
        ss.get(byLedger.get(t.ledgerId)?.settlementId ?? "")?.sourceId ?? "",
      ),
  );
  const alternatives = new Map<string, typeof r.candidates>();
  for (const c of r.candidates)
    alternatives.set(c.ledgerId, [...(alternatives.get(c.ledgerId) ?? []), c]);
  const sourceL = new Map(r.ledger.map((l) => [l.sourceId, l])),
    sourceS = new Map(r.settlement.map((s) => [s.sourceId, s]));
  const examples = missed
    .filter((t) => t.type === "REFERENCE_MISMATCH")
    .map((t) => {
      const l = sourceL.get(t.ledgerId)!,
        s = sourceS.get(t.settlementIds[0])!,
        candidates = alternatives.get(l.id) ?? [],
        ev = evidence(l, s, "REFERENCE");
      return {
        ledger: t.ledgerId,
        expected: s.sourceId,
        predicted:
          ss.get(byLedger.get(t.ledgerId)?.settlementId ?? "")?.sourceId ??
          "Abstained",
        reference: l.ref,
        observed: s.ref,
        ...ev,
        alternatives: candidates.map((c) => ({
          id: ss.get(c.settlementId)!.sourceId,
          score: (c.detail as { score: number }).score,
        })),
        cause:
          candidates.length > 1
            ? "Competing references have insufficient score separation."
            : candidates.length === 0
              ? "Truncation fell below the reference similarity floor and removed the true candidate."
              : "The unique candidate did not meet the weighted score or edit-distance threshold.",
      };
    });
  const accuracy = (items: typeof associations) =>
    items.length ? items.filter((a) => a.correct).length / items.length : 0;
  const report = {
    seed: (await readJson(join(root, "evaluation/dataset_manifest.json"))).seed,
    runId,
    metrics: rows,
    falseMatches: incorrect.length,
    correct: associations.length - incorrect.length,
    missed: missed.length,
    exactPrecision: accuracy(associations.filter((a) => a.method === "EXACT")),
    secondPassPrecision: accuracy(
      associations.filter((a) => a.method === "FUZZY"),
    ),
    referencePrecision: accuracy(
      associations.filter((a) => a.rule === "REFERENCE"),
    ),
    ambiguousGroups: new Set(
      r.exceptions.filter((e) => e.groupId).map((e) => e.groupId),
    ).size,
    rejection: metrics(
      new Set(invalid.map((v) => v.kind + v.id)),
      new Set(r.rejected.map((v) => v.fileId.split("-")[0] + v.sourceId)),
    ),
    performance,
    incorrect: incorrect.slice(0, 8),
    examples: examples.slice(0, 8),
  };
  const md = [
    "|Type|TP|FP|FN|Precision|Recall|F1|",
    "|---|---:|---:|---:|---:|---:|---:|",
    ...rows.map(
      (r) =>
        "|" +
        [
          r.type,
          r.tp,
          r.fp,
          r.fn,
          r.precision.toFixed(4),
          r.recall.toFixed(4),
          r.f1.toFixed(4),
        ].join("|") +
        "|",
    ),
  ].join("\n");
  await Promise.all([
    saveJson(join(dest, "evaluation_metrics.json"), report),
    save(join(dest, "evaluation_metrics.csv"), tableCsv(rows, ["type"])),
    save(join(dest, "evaluation_metrics.md"), md + "\n"),
    save(
      join(dest, "false_matches.csv"),
      tableCsv(incorrect, [
        "ledgerId",
        "predicted",
        "expected",
        "correct",
        "method",
        "rule",
      ]),
    ),
    save(
      join(dest, "fuzzy_failure_analysis.md"),
      [
        "# Fuzzy failure analysis",
        "",
        incorrect.filter((a) => a.rule === "REFERENCE").length +
          " incorrect reference associations. " +
          examples.length +
          " missed reference associations.",
        ...Array.from(new Set(examples.map((e) => e.cause))).map((cause) => {
          const e = examples.find((e) => e.cause === cause)!;
          return (
            "\n## " +
            e.ledger +
            "\n\nExpected " +
            e.expected +
            ". Result: " +
            e.predicted +
            ". " +
            e.reference +
            " → " +
            e.observed +
            ". Reference similarity " +
            e.referenceSimilarity.toFixed(3) +
            ", amount difference " +
            e.amountDifference +
            " paise, date difference " +
            e.dateDifference +
            " day(s). " +
            cause +
            " Candidates: " +
            JSON.stringify(e.alternatives) +
            ". Independent provider trace IDs could distinguish these records."
          );
        }),
      ].join("\n"),
    ),
  ]);
  return report;
}
if (import.meta.url === pathToFileURL(process.argv[1]).href)
  try {
    console.table((await evaluate()).metrics);
  } finally {
    await db.$disconnect();
  }
