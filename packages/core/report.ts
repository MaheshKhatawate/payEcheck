import type { Tx, Settlement } from "./normalize";
import type { Event } from "./matcher";
import { json } from "../shared/io";
type Association = { ledgerId: string; settlementId: string; method: string };
export function blank() {
  return {
    expectedCount: 0,
    acceptedSettlements: 0,
    exact: 0,
    secondPass: 0,
    matched: 0,
    unmatched: 0,
    unassociatedSettlements: 0,
    clean: 0,
    affected: 0,
    pending: 0,
    rejected: 0,
    expected: 0n,
    gross: 0n,
    net: 0n,
    fees: 0n,
    shortfall: 0n,
    underpayments: 0n,
    overpayments: 0n,
    excess: 0n,
    verification: 0n,
    late: 0n,
    unallocated: 0n,
    ambiguousExpected: 0n,
    ambiguousActual: 0n,
    exposure: 0n,
    exceptions: {} as Record<string, number>,
  };
}
type Metrics = ReturnType<typeof blank>;
export function aggregate(rows: Metrics[]) {
  const total = blank();
  for (const r of rows)
    for (const k of Object.keys(total) as (keyof Metrics)[]) {
      if (k === "exceptions") {
        for (const [t, n] of Object.entries(r.exceptions))
          total.exceptions[t] = (total.exceptions[t] ?? 0) + n;
      } else if (typeof total[k] === "bigint")
        (total[k] as bigint) += BigInt(r[k]);
      else (total[k] as number) += Number(r[k]);
    }
  return total;
}
export function output(m: Metrics) {
  return JSON.parse(
    json({
      ...m,
      associationRate: m.expectedCount ? m.matched / m.expectedCount : 0,
      cleanRate: m.expectedCount ? m.clean / m.expectedCount : 0,
    }),
  );
}
export function report(
  ledgers: Tx[],
  settlements: Settlement[],
  matches: Association[],
  events: Event[],
) {
  const byDate = new Map<string, Metrics>(),
    cash = new Map<
      string,
      { date: string; count: number; gross: bigint; net: bigint; fees: bigint }
    >();
  function get(d: string) {
    if (!byDate.has(d)) byDate.set(d, blank());
    return byDate.get(d)!;
  }
  const ls = new Map(ledgers.map((t) => [t.id, t])),
    ss = new Map(settlements.map((t) => [t.id, t])),
    byL = new Map(matches.map((m) => [m.ledgerId, m]));
  const eventForL = new Set(events.map((e) => e.ledgerId)),
    eventForS = new Map(
      events.filter((e) => e.settlementId).map((e) => [e.settlementId, e]),
    );
  const byS = new Map(matches.map((m) => [m.settlementId, m])),
    groups = new Map<string, { date: string; l: bigint; s: bigint }>();
  for (const l of ledgers) {
    const r = get(l.date),
      m = byL.get(l.id);
    r.expectedCount++;
    r.expected += l.amount;
    if (m) {
      r.matched++;
      if (m.method === "EXACT") r.exact++;
      else r.secondPass++;
      if (!eventForL.has(l.id)) r.clean++;
    } else {
      r.unmatched++;
      if (!eventForL.has(l.id)) r.pending++;
    }
    if (eventForL.has(l.id)) r.affected++;
  }
  for (const s of settlements) {
    const m = byS.get(s.id),
      e = eventForS.get(s.id),
      r = get(m ? ls.get(m.ledgerId)!.date : (e?.date ?? s.date));
    r.acceptedSettlements++;
    r.gross += s.amount;
    r.net += s.net;
    r.fees += s.fee;
    if (!m) r.unassociatedSettlements++;
    const c = cash.get(s.date) ?? {
      date: s.date,
      count: 0,
      gross: 0n,
      net: 0n,
      fees: 0n,
    };
    c.count++;
    c.gross += s.amount;
    c.net += s.net;
    c.fees += s.fee;
    cash.set(s.date, c);
  }
  for (const e of events) {
    const r = get(e.date ?? "unassigned"),
      l = ls.get(e.ledgerId ?? "")?.amount ?? 0n,
      s = ss.get(e.settlementId ?? "")?.amount ?? 0n;
    r.exceptions[e.type] = (r.exceptions[e.type] ?? 0) + 1;
    switch (e.type) {
      case "MISSING_SETTLEMENT":
        r.shortfall += l;
        r.exposure += l;
        break;
      case "DUPLICATE_SETTLEMENT":
        r.excess += s;
        r.exposure += s;
        break;
      case "AMOUNT_MISMATCH":
        if (l > s) {
          r.underpayments += l - s;
          r.shortfall += l - s;
          r.exposure += l - s;
        } else {
          r.overpayments += s - l;
          r.excess += s - l;
          r.exposure += s - l;
        }
        break;
      case "REFERENCE_MISMATCH":
        r.verification += s;
        r.exposure += s;
        break;
      case "LATE_SETTLEMENT":
        r.late += s;
        break;
      case "UNEXPECTED_SETTLEMENT":
        r.unallocated += s;
        r.exposure += s;
        r.affected++;
        break;
      case "INVALID_RECORD":
        r.rejected++;
        break;
      case "AMBIGUOUS_MATCH": {
        const g = groups.get(e.groupId!) ?? { date: e.date!, l: 0n, s: 0n };
        g.l += l;
        g.s += s;
        groups.set(e.groupId!, g);
        break;
      }
    }
  }
  for (const g of groups.values()) {
    const r = get(g.date);
    r.ambiguousExpected += g.l;
    r.ambiguousActual += g.s;
    r.exposure += g.l > g.s ? g.l : g.s;
  }
  return {
    daily: [...byDate]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([date, m]) => ({ date, ...output(m) })),
    summary: output(aggregate([...byDate.values()])),
    cash: [...cash.values()].sort((a, b) => a.date.localeCompare(b.date)),
  };
}
