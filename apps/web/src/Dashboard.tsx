import React, { useState } from "react";
import { Link } from "react-router-dom";
import { ArrowRight } from "lucide-react";
import {
  AreaChart,
  Area,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  CartesianGrid,
} from "recharts";
import { Button, money, pct, pretty, type Row } from "./ui";
import { Heading, Run, usePath, useData, State } from "./network";
import { RunTable } from "./Runs";

export function Dashboard({ runs }: { runs: Row[] }) {
  const id = React.useContext(Run);
  const [basis, setBasis] = useState<"ledger" | "settlements">("ledger");
  const [period, setPeriod] = useState("all"),
    [day, setDay] = useState(""),
    [from, setFrom] = useState(""),
    [to, setTo] = useState("");
  const ledger = basis === "ledger";
  const overviewPath = usePath("/dashboard").replace(/runId=$/, "");
  const overview = useData(overviewPath);
  const cash = useData(
    usePath("/reports/cash-movement").replace(/runId=$/, ""),
    false,
    !!id && !ledger && Boolean(runs.find((r) => r.id === id)?.performance),
  );
  const ledgerDays: Row[] = overview.data?.days ?? [];
  const cashDays: Row[] = cash.data ?? [];
  const dates = (
    ledger ? ledgerDays.filter((d) => d.expectedCount > 0) : cashDays
  ).map((d) => d.date as string);
  const selected = dates.includes(day) ? day : (dates[0] ?? "");
  const start = period === "day" ? selected : period === "range" ? from : "";
  const end = period === "day" ? selected : period === "range" ? to : "";
  const params = new URLSearchParams();
  if (start) params.set("from", start);
  if (end) params.set("to", end);
  const invalid = !!(start && end && end < start);
  const scoped = useData(
    overviewPath + "&" + params,
    false,
    ledger && !!params.size && !invalid,
  );
  const summary = params.size ? scoped.data?.summary : overview.data?.summary;
  const rows = (ledger ? ledgerDays : cashDays).filter(
    (d) =>
      d.date !== "unassigned" &&
      (!start || d.date >= start) &&
      (!end || d.date <= end),
  );
  const sum = (key: string) => rows.reduce((n, r) => n + BigInt(r[key]), 0n);
  const cards =
    ledger && summary
      ? [
          [
            "Expected collections",
            money(summary.expected),
            summary.expectedCount.toLocaleString() + " ledger payments",
          ],
          [
            "Matched payments",
            summary.matched.toLocaleString(),
            summary.unmatched.toLocaleString() + " unmatched",
          ],
          [
            "Outstanding shortfall",
            money(summary.shortfall),
            "Missing and underpaid collections",
          ],
          [
            "Clean reconciliation",
            pct(summary.cleanRate),
            summary.clean.toLocaleString() + " discrepancy-free payments",
          ],
        ]
      : !ledger && cash.data
        ? [
            ["Net received", money(sum("net")), "After processing fees"],
            ["Processing fees", money(sum("fees")), "Deducted by providers"],
            ["Gross settled", money(sum("gross")), "Net received plus fees"],
            ["Settlements", String(sum("count")), "Accepted payment records"],
          ]
        : [];
  const query = ledger && params.size ? scoped : ledger ? overview : cash;
  const breakdown = Object.entries(summary?.exceptions ?? {}).sort(
    (a, b) => Number(b[1]) - Number(a[1]),
  );
  return (
    <>
      <Heading
        title="Reconciliation overview"
        sub="Review expected collections and actual bank receipts by day."
      />
      <section className="panel review-controls">
        <div className="tabs" role="group" aria-label="Reporting basis">
          {(["ledger", "settlements"] as const).map((k) => (
            <Button
              key={k}
              variant={basis === k ? "default" : "outline"}
              aria-pressed={basis === k}
              onClick={() => setBasis(k)}
            >
              {k === "ledger" ? "Ledger" : "Settlement"}
            </Button>
          ))}
        </div>
        <div className="filters">
          <label>
            Period
            <select
              aria-label="Period"
              value={period}
              onChange={(e) => setPeriod(e.target.value)}
            >
              <option value="all">All days</option>
              <option value="day">Single day</option>
              <option value="range">Date range</option>
            </select>
          </label>
          {period === "day" && (
            <label>
              {ledger ? "Expected ledger date" : "Actual settlement date"}
              <select value={selected} onChange={(e) => setDay(e.target.value)}>
                {dates.map((d) => (
                  <option key={d}>{d}</option>
                ))}
              </select>
            </label>
          )}
          {period === "range" && (
            <>
              <label>
                From
                <input
                  type="date"
                  value={from}
                  max={to || undefined}
                  onChange={(e) => setFrom(e.target.value)}
                />
              </label>
              <label>
                To
                <input
                  type="date"
                  value={to}
                  min={from || undefined}
                  onChange={(e) => setTo(e.target.value)}
                />
              </label>
            </>
          )}
        </div>
      </section>
      <State q={query} />
      {invalid ? (
        <p role="alert">Choose an end date on or after the start date.</p>
      ) : cards.length > 0 ? (
        <>
          <div className="cards">
            {cards.map(([label, value, note]) => (
              <section className="card" key={label}>
                <small>{label}</small>
                <strong>{value}</strong>
                <span>{note}</span>
              </section>
            ))}
          </div>
          <section className="panel">
            <div className="heading">
              <div>
                <h2>{ledger ? "Daily collections" : "Daily cash movement"}</h2>
                <p>
                  {ledger
                    ? "Grouped by expected ledger date"
                    : "Grouped by actual settlement date"}
                </p>
              </div>
              <Button asChild variant="outline">
                <Link to={"/transactions?kind=" + basis + "&" + params}>
                  View {ledger ? "ledger" : "settlement"} records{" "}
                  <ArrowRight size={14} />
                </Link>
              </Button>
            </div>
            {rows.length ? (
              <>
                <p className="legend">
                  <b />
                  {ledger ? "Expected" : "Gross"} <b />
                  {ledger ? "Gross settled" : "Net received"}
                </p>
                <ResponsiveContainer width="100%" height={220}>
                  <AreaChart
                    data={rows.map((d) => ({
                      date: d.date,
                      first: Number(ledger ? d.expected : d.gross) / 100,
                      second: Number(ledger ? d.gross : d.net) / 100,
                    }))}
                  >
                    <CartesianGrid vertical={false} stroke="#e5e5e5" />
                    <XAxis
                      dataKey="date"
                      tickFormatter={(v) => v.slice(5)}
                      minTickGap={24}
                    />
                    <YAxis
                      width={64}
                      tickFormatter={(v) => "₹" + (v / 1000).toFixed(0) + "k"}
                    />
                    <Tooltip
                      formatter={(v) => "₹" + Number(v).toLocaleString("en-IN")}
                    />
                    <Area
                      dataKey="first"
                      name={ledger ? "Expected" : "Gross"}
                      stroke="var(--expected)"
                      strokeDasharray="5 3"
                      fill="none"
                      dot={rows.length === 1}
                    />
                    <Area
                      dataKey="second"
                      name={ledger ? "Gross settled" : "Net received"}
                      stroke="var(--actual)"
                      fill="var(--actual)"
                      fillOpacity={0.04}
                      dot={rows.length === 1}
                    />
                  </AreaChart>
                </ResponsiveContainer>
              </>
            ) : (
              <p>No records in this period.</p>
            )}
          </section>
          {ledger && summary && (
            <section className="panel">
              <div className="heading">
                <div>
                  <h2>Exceptions and exposure</h2>
                  <p>Potential exposure · {money(summary.exposure)}</p>
                </div>
                <Button asChild variant="outline">
                  <Link to="/exceptions">
                    Open workbench <ArrowRight size={14} />
                  </Link>
                </Button>
              </div>
              {breakdown.length ? (
                breakdown.map(([type, n]) => (
                  <div className="barrow" key={type}>
                    <span>{pretty(type)}</span>
                    <b>{String(n)}</b>
                    <div>
                      <i
                        style={{
                          width:
                            (Number(n) / Number(breakdown[0][1])) * 100 + "%",
                        }}
                      />
                    </div>
                  </div>
                ))
              ) : (
                <p>No exceptions in this period.</p>
              )}
            </section>
          )}
        </>
      ) : (
        !query.isLoading &&
        !query.error && <p>Complete a reconciliation run to see this report.</p>
      )}
      <details className="panel">
        <summary>Recent runs</summary>
        <RunTable rows={runs.slice(0, 5)} />
      </details>
    </>
  );
}
