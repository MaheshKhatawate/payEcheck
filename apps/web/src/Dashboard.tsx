import React, { useState } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, ListFilter, RefreshCw } from "lucide-react";
import {
  AreaChart,
  Area,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  CartesianGrid,
} from "recharts";
import { money, pct, pretty, type Row } from "./ui";
import { Heading, usePath, useData, State } from "./network";
import { RunTable } from "./Runs";
export function Dashboard({ runs }: { runs: Row[] }) {
  const [from, setFrom] = useState(""),
    [to, setTo] = useState("");
  const query = new URLSearchParams();
  if (from) query.set("from", from);
  if (to) query.set("to", to);
  const path = usePath("/dashboard?" + query),
    q = useData(path.replace(/runId=$/, ""));
  const s = q.data?.summary,
    days = (q.data?.days ?? []).filter((d: Row) => d.date !== "unassigned");
  const breakdown = Object.entries(s?.exceptions ?? {}).sort(
    (a, b) => Number(b[1]) - Number(a[1]),
  );
  return (
    <>
      <Heading
        title="Reconciliation overview"
        sub="Collections, settlement activity and exceptions across the selected run."
      >
        <Link className="action" to="/runs">
          <RefreshCw size={15} /> Reconciliation runs
        </Link>
      </Heading>
      <div className="range">
        <ListFilter size={16} />
        <label>
          From{" "}
          <input
            type="date"
            value={from}
            onChange={(e) => setFrom(e.target.value)}
          />
        </label>
        <label>
          To{" "}
          <input
            type="date"
            value={to}
            onChange={(e) => setTo(e.target.value)}
          />
        </label>
      </div>
      <State q={q} />
      {s ? (
        <>
          <div className="cards">
            {[
              [
                "Expected collections",
                money(s.expected),
                s.expectedCount.toLocaleString() + " ledger transactions",
              ],
              [
                "Gross settlements",
                money(s.gross),
                s.acceptedSettlements.toLocaleString() + " accepted records",
              ],
              [
                "Potential exposure",
                money(s.exposure),
                "At original reconciliation",
              ],
              [
                "Clean reconciliation",
                pct(s.cleanRate),
                s.clean.toLocaleString() + " discrepancy-free transactions",
              ],
            ].map(([k, v, n]) => (
              <section key={k} className="card">
                <small>{k}</small>
                <strong>{v}</strong>
                <span>{n}</span>
              </section>
            ))}
          </div>
          <div className="charts">
            <section className="panel">
              <h2>Daily collections</h2>
              <p className="legend">
                <b /> Expected <b /> Gross settled
              </p>
              <ResponsiveContainer width="100%" height={232}>
                <AreaChart
                  data={days.map((d: Row) => ({
                    ...d,
                    Expected: Number(d.expected) / 100,
                    Settled: Number(d.gross) / 100,
                  }))}
                  margin={{ left: 3, right: 14 }}
                >
                  <CartesianGrid vertical={false} stroke="#e5ebe8" />
                  <XAxis
                    dataKey="date"
                    tickFormatter={(v) => v.slice(8)}
                    minTickGap={16}
                  />
                  <YAxis
                    width={55}
                    tickFormatter={(v) => "₹" + (v / 1000).toFixed(0) + "k"}
                  />
                  <Tooltip
                    formatter={(v) => "₹" + Number(v).toLocaleString("en-IN")}
                  />
                  <Area dataKey="Expected" stroke="#8cacc0" fill="#eff4f8" />
                  <Area
                    dataKey="Settled"
                    stroke="#247c68"
                    fill="#d3eee5"
                    fillOpacity={0.65}
                  />
                </AreaChart>
              </ResponsiveContainer>
            </section>
            <section className="panel">
              <h2>Exception breakdown</h2>
              {breakdown.map(([k, v]) => (
                <div className="barrow" key={k}>
                  <span>{pretty(k)}</span>
                  <b>{String(v)}</b>
                  <div>
                    <i
                      style={{
                        width:
                          (Number(v) / Number(breakdown[0][1])) * 100 + "%",
                      }}
                    />
                  </div>
                </div>
              ))}
              <Link to="/exceptions" className="textlink">
                Investigate exceptions <ArrowRight size={14} />
              </Link>
            </section>
          </div>
          <section className="panel stats">
            {[
              ["Matched", s.matched],
              ["Unmatched", s.unmatched],
              ["Outstanding shortfall", money(s.shortfall)],
              ["Settlement fees", money(s.fees)],
            ].map(([k, v]) => (
              <div key={k}>
                <small>{k}</small>
                <strong>
                  {typeof v === "number" ? v.toLocaleString() : v}
                </strong>
              </div>
            ))}
          </section>
        </>
      ) : (
        !q.isLoading &&
        !q.error && (
          <p className="empty">
            Start a reconciliation run to view collections.
          </p>
        )
      )}
      <section className="panel">
        <h2>Recent runs</h2>
        <RunTable rows={runs.slice(0, 5)} />
      </section>
    </>
  );
}
