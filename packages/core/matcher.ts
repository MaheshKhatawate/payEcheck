import { z } from "zod";
import { hash, plusDay } from "../shared/io";
import type { Tx } from "./normalize";
export const settings = z
  .object({
    minScore: z.number().min(0).max(1).default(0.9),
    minSimilarity: z.number().min(0).max(1).default(0.75),
    maxDistance: z.number().int().nonnegative().default(3),
    minGap: z.number().min(0).max(1).default(0.05),
    tolerance: z.number().int().min(0).max(1).default(1),
  })
  .strict();
export type Config = z.infer<typeof settings>;
export function distance(a: string, b: string) {
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++)
      next[j] = Math.min(
        prev[j] + 1,
        next[j - 1] + 1,
        prev[j - 1] + Number(a[i - 1] !== b[j - 1]),
      );
    prev = next;
  }
  return prev[b.length];
}
export const weighted = (ref: number, date: number) =>
  0.6 * ref + 0.3 + 0.1 * date;
type Rule = "EXACT" | "AMOUNT" | "REFERENCE";
export function evidence(l: Tx, s: Tx, rule: Rule) {
  const editDistance = distance(l.ref, s.ref),
    referenceSimilarity =
      1 - editDistance / Math.max(l.ref.length, s.ref.length);
  const dateDifference = l.date === s.date ? 0 : 1,
    dateSimilarity = dateDifference ? 0.8 : 1;
  return {
    rule,
    editDistance,
    referenceSimilarity,
    dateDifference,
    dateSimilarity,
    amountDifference: String(s.amount - l.amount),
    amountSimilarity: l.amount === s.amount ? 1 : 0,
    score:
      rule === "AMOUNT" ? null : weighted(referenceSimilarity, dateSimilarity),
    explanation: {
      EXACT:
        "Reference, gross amount, merchant and currency agree within the settlement window.",
      AMOUNT: "Unique eligible reference with a different gross amount.",
      REFERENCE:
        "Amount and date are compatible. Reference compared by normalized edit distance.",
    }[rule],
  };
}
type Detail = ReturnType<typeof evidence>;
export type Edge = { ledgerId: string; settlementId: string; detail: Detail };
export type Event = {
  type: string;
  ledgerId?: string;
  settlementId?: string;
  rejectedId?: string;
  date?: string;
  groupId?: string;
};
function append<K, V>(map: Map<K, V[]>, k: K, v: V) {
  const bucket = map.get(k);
  if (bucket) bucket.push(v);
  else map.set(k, [v]);
}
const key = (t: Tx, rule: Rule) =>
  JSON.stringify([
    t.merchant,
    t.currency,
    rule === "REFERENCE" ? null : t.ref,
    rule === "AMOUNT" ? null : String(t.amount),
  ]);
export function reconcile(
  ledgers: Tx[],
  settlements: Tx[],
  cutoff: string | null,
  config = settings.parse({}),
) {
  const started = performance.now(),
    matches: (Edge & { method: string })[] = [],
    candidates: Edge[] = [],
    events: Event[] = [];
  // An upload without an explicit horizon observes only dates present in accepted rows.
  let observedThrough = cutoff;
  if (observedThrough === null) {
    for (const rows of [ledgers, settlements])
      for (const row of rows)
        if (observedThrough === null || row.date > observedThrough)
          observedThrough = row.date;
  }
  const usedL = new Set<string>(),
    usedS = new Set<string>(),
    ls = new Map(ledgers.map((l) => [l.id, l])),
    ss = new Map(settlements.map((s) => [s.id, s]));
  let comparisons = 0,
    exactMs = 0;
  function associate(e: Edge) {
    usedL.add(e.ledgerId);
    usedS.add(e.settlementId);
    matches.push({
      ...e,
      method: e.detail.rule === "EXACT" ? "EXACT" : "FUZZY",
    });
  }
  function ambiguous(edges: Edge[]) {
    // Each connected component has one exposure group, including conflicts in either direction.
    const parent = new Map<string, string>();
    function root(x: string): string {
      let p = x;
      while (parent.has(p)) p = parent.get(p)!;
      if (x !== p) parent.set(x, p);
      return p;
    }
    for (const e of edges) {
      const a = root(e.ledgerId),
        b = root(e.settlementId);
      if (a !== b) parent.set(b, a);
      candidates.push(e);
    }
    const groups = new Map<string, Set<string>>();
    for (const { ledgerId, settlementId } of edges) {
      const r = root(ledgerId);
      if (!groups.has(r)) groups.set(r, new Set());
      groups.get(r)!.add(ledgerId).add(settlementId);
    }
    for (const ids of groups.values()) {
      const groupId = hash(JSON.stringify([...ids].sort())),
        date = [...ids]
          .filter((id) => ls.has(id))
          .map((id) => ls.get(id)!.date)
          .sort()[0];
      for (const id of ids) {
        const isLedger = ls.has(id);
        (isLedger ? usedL : usedS).add(id);
        events.push({
          type: "AMBIGUOUS_MATCH",
          groupId,
          date,
          ...(isLedger ? { ledgerId: id } : { settlementId: id }),
        });
      }
    }
  }
  for (const rule of ["EXACT", "AMOUNT", "REFERENCE"] as const) {
    const idx = new Map<string, Tx[]>(),
      left = new Map<string, Edge[]>(),
      right = new Map<string, Edge[]>();
    for (const l of ledgers)
      if (!usedL.has(l.id)) append(idx, key(l, rule) + l.date, l);
    for (const s of settlements)
      if (!usedS.has(s.id)) {
        const k = key(s, rule);
        for (const d of config.tolerance
          ? [s.date, plusDay(s.date, -1)]
          : [s.date]) {
          for (const l of idx.get(k + d) ?? []) {
            const detail = evidence(l, s, rule);
            if (rule === "REFERENCE") {
              comparisons++;
              if (detail.referenceSimilarity < config.minSimilarity) continue;
            }
            const edge = { ledgerId: l.id, settlementId: s.id, detail };
            append(left, l.id, edge);
            append(right, s.id, edge);
          }
        }
      }
    const unresolved: Edge[] = [];
    function gap(edges: Edge[]) {
      return (
        edges.length === 1 ||
        ((edges[0].detail.score ?? 0) - (edges[1].detail.score ?? 0) > 0 &&
          (edges[0].detail.score ?? 0) - (edges[1].detail.score ?? 0) >=
            config.minGap)
      );
    }
    const rank = (a: Edge, b: Edge) =>
      (b.detail.score ?? 0) - (a.detail.score ?? 0) ||
      a.settlementId.localeCompare(b.settlementId) ||
      a.ledgerId.localeCompare(b.ledgerId);
    for (const edges of right.values()) edges.sort(rank);
    for (const edges of left.values()) {
      edges.sort(rank);
      const best = edges[0];
      if (rule === "REFERENCE") {
        const rev = right.get(best.settlementId)!;
        if (
          best.detail.editDistance <= config.maxDistance &&
          best.detail.score! >= config.minScore &&
          rev[0] === best &&
          gap(edges) &&
          gap(rev)
        )
          associate(best);
      } else if (
        edges.every((e) => right.get(e.settlementId)!.length === 1) &&
        (rule === "EXACT" || edges.length === 1)
      ) {
        associate(best);
        for (const e of edges.slice(1)) {
          usedS.add(e.settlementId);
          events.push({
            type: "DUPLICATE_SETTLEMENT",
            ledgerId: e.ledgerId,
            settlementId: e.settlementId,
            date: ls.get(e.ledgerId)!.date,
          });
        }
      }
    }
    for (const edges of left.values())
      for (const e of edges)
        if (!usedL.has(e.ledgerId) && !usedS.has(e.settlementId))
          unresolved.push(e);
    ambiguous(unresolved);
    if (rule === "EXACT") exactMs = performance.now() - started;
  }
  for (const e of matches) {
    const l = ls.get(e.ledgerId)!,
      s = ss.get(e.settlementId)!;
    for (const [type, applies] of [
      ["AMOUNT_MISMATCH", l.amount !== s.amount],
      ["REFERENCE_MISMATCH", l.ref !== s.ref],
      ["LATE_SETTLEMENT", l.date !== s.date],
    ] as const)
      if (applies)
        events.push({ type, ledgerId: l.id, settlementId: s.id, date: l.date });
  }
  for (const l of ledgers)
    if (
      !usedL.has(l.id) &&
      observedThrough !== null &&
      plusDay(l.date, config.tolerance) <= observedThrough
    )
      events.push({ type: "MISSING_SETTLEMENT", ledgerId: l.id, date: l.date });
  for (const s of settlements)
    if (!usedS.has(s.id))
      events.push({
        type: "UNEXPECTED_SETTLEMENT",
        settlementId: s.id,
        date: s.date,
      });
  return {
    matches,
    candidates,
    events,
    performance: {
      exactMs,
      fuzzyMs: performance.now() - started - exactMs,
      comparisons,
    },
  };
}
