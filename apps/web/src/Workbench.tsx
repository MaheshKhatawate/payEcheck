import React, { useState, useEffect } from "react";
import { useSearchParams } from "react-router-dom";
import { X } from "lucide-react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Button, Fields, money, pretty, Table, type Row } from "./ui";
import { api, Heading, usePath, useData, State } from "./network";
const allTypes = [
  "MISSING_SETTLEMENT",
  "DUPLICATE_SETTLEMENT",
  "AMOUNT_MISMATCH",
  "LATE_SETTLEMENT",
  "REFERENCE_MISMATCH",
  "AMBIGUOUS_MATCH",
  "UNEXPECTED_SETTLEMENT",
  "INVALID_RECORD",
];
export function Browse({ exception }: { exception: boolean }) {
  const [search] = useSearchParams();
  const [kind, setKind] = useState(
      search.get("kind") === "settlements" ? "settlements" : "ledger",
    ),
    [f, setF] = useState<Record<string, string>>(() =>
      Object.fromEntries(
        ["from", "to"]
          .filter((k) => search.has(k))
          .map((k) => [k, search.get(k)!]),
      ),
    ),
    [page, setPage] = useState(1),
    [picked, pick] = useState<Row | null>(null);
  const change = (k: string, v: string) => {
    setF({ ...f, [k]: v });
    setPage(1);
  };
  const params = new URLSearchParams(
    Object.entries({ ...f, page: String(page) }).filter(([, v]) => v),
  );
  const q = useData(
    usePath(
      (exception
        ? "/exceptions"
        : kind === "matches"
          ? "/matches"
          : "/transactions/" + kind) +
        "?" +
        params,
    ).replace(/runId=$/, ""),
  );
  const selectFilter = (k: string, label: string, opts: string[]) => (
    <label>
      {label}
      <select value={f[k] ?? ""} onChange={(e) => change(k, e.target.value)}>
        <option value="">All</option>
        {opts.map((v) => (
          <option key={v} value={v}>
            {pretty(v)}
          </option>
        ))}
      </select>
    </label>
  );
  return (
    <>
      <Heading
        title={exception ? "Exception workbench" : "Transactions"}
        sub={
          exception
            ? "Investigate discrepancies, compare records and document resolutions."
            : "Explore the ledger, bank settlements and primary associations."
        }
      />
      <section className="panel">
        {!exception && (
          <div className="tabs">
            {["ledger", "settlements", "matches"].map((k) => (
              <Button
                aria-pressed={kind === k}
                variant={kind === k ? "default" : "outline"}
                key={k}
                onClick={() => {
                  setKind(k);
                  setPage(1);
                }}
              >
                {pretty(k)}
              </Button>
            ))}
          </div>
        )}
        <div className="filters">
          <label>
            Search reference
            <input
              placeholder="Reference or source ID"
              value={f.q ?? ""}
              onChange={(e) => change("q", e.target.value)}
            />
          </label>
          {exception ? (
            <>
              {selectFilter("type", "Exception type", allTypes)}
              {selectFilter("status", "Resolution", ["OPEN", "RESOLVED"])}
            </>
          ) : (
            <>
              {selectFilter("association", "Association", [
                "matched",
                "unmatched",
              ])}
              <label>
                Merchant
                <input
                  placeholder="Merchant ID"
                  value={f.merchant ?? ""}
                  onChange={(e) => change("merchant", e.target.value)}
                />
              </label>
              {["from", "to"].map((k) => (
                <label key={k}>
                  {pretty(k)}
                  <input
                    type="date"
                    value={f[k] ?? ""}
                    onChange={(e) => change(k, e.target.value)}
                  />
                </label>
              ))}
            </>
          )}
        </div>
        {!exception && (
          <details className="sort-controls">
            <summary>Sort records</summary>
            <div className="filters">
              {selectFilter("sort", "Sort by", ["date", "ref", "amount"])}
              {selectFilter("direction", "Order", ["asc", "desc"])}
            </div>
          </details>
        )}
        <State q={q} />
        {q.data && (
          <>
            <Table
              rows={q.data.items}
              onPick={pick}
              cols={
                exception
                  ? [
                      ["type", "Exception", pretty],
                      ["expectedRef", "Ledger reference"],
                      ["actualRef", "Settlement reference"],
                      ["expected", "Expected", money],
                      ["gross", "Gross", money],
                      ["status", "Status", (v) => <em>{v}</em>],
                    ]
                  : [
                      ["ref", "Reference"],
                      ["date", "Date"],
                      ["merchant", "Merchant"],
                      ["amount", "Gross amount", money],
                      [
                        "association",
                        "Association",
                        (v) => <em>{v ?? "Unmatched"}</em>,
                      ],
                    ]
              }
            />
            <div className="pagination">
              <span>
                {q.data.total.toLocaleString()} records · Page {page}
              </span>
              <Button
                variant="outline"
                disabled={page === 1}
                onClick={() => setPage(page - 1)}
              >
                Previous
              </Button>
              <Button
                variant="outline"
                disabled={page * 25 >= q.data.total}
                onClick={() => setPage(page + 1)}
              >
                Next
              </Button>
            </div>
          </>
        )}
      </section>
      {picked && (
        <Drawer close={() => pick(null)}>
          {exception ? (
            <Investigation id={picked.id} />
          ) : (
            <>
              <h2>Transaction details</h2>
              <Fields values={picked} />
              {picked.detail && (
                <>
                  <h3>Association evidence</h3>
                  <Fields values={picked.detail} />
                </>
              )}
            </>
          )}
        </Drawer>
      )}
    </>
  );
}
function Drawer({
  children,
  close,
}: {
  children: React.ReactNode;
  close: () => void;
}) {
  const ref = React.useRef<HTMLDialogElement>(null);
  useEffect(() => {
    ref.current?.showModal();
  }, []);
  return (
    <dialog ref={ref} onCancel={close}>
      <Button
        variant="outline"
        className="close"
        aria-label="Close details"
        onClick={close}
      >
        <X size={20} />
      </Button>
      {children}
    </dialog>
  );
}
function Investigation({ id }: { id: string }) {
  const q = useData("/exceptions/" + id),
    qc = useQueryClient(),
    e = q.data;
  const mutation = useMutation({
    mutationFn: (d: object) =>
      api("/exceptions/" + id + "/resolve", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(d),
      }),
    onSuccess: () => qc.invalidateQueries(),
  });
  return (
    <>
      <State q={q} />
      {e && (
        <>
          <small>Exception details</small>
          <h2>{pretty(e.type)}</h2>
          <em>{e.status}</em>
          <div className="compare">
            {[
              ["Expected ledger", e.ledger],
              ["Actual settlement", e.settlement],
            ].map(([title, v]) => (
              <section key={title}>
                <h3>{title}</h3>
                {v ? <Fields values={v} /> : <p>No associated record.</p>}
              </section>
            ))}
          </div>
          {e.rejected && (
            <>
              <h3>Rejected row</h3>
              <Fields values={e.rejected} />
            </>
          )}
          {e.match && (
            <>
              <h3>Primary association</h3>
              <Fields values={e.match.detail} />
            </>
          )}
          {e.alternatives.length > 0 && (
            <>
              <h3>Alternative candidates</h3>
              <Table
                rows={e.alternatives}
                cols={[
                  ["expectedRef", "Expected"],
                  ["actualRef", "Observed"],
                  ["detail", "Score", (v) => v.score.toFixed(3)],
                ]}
              />
            </>
          )}
          <h3>Investigation history</h3>
          {e.history.length ? (
            e.history.map((h: Row) => (
              <section key={h.id}>
                <strong>{h.reason}</strong>
                <p>{h.notes}</p>
                <small>
                  {h.actor} · {new Date(h.at).toLocaleString()}
                </small>
              </section>
            ))
          ) : (
            <p>No decisions recorded.</p>
          )}
          {e.status === "OPEN" && (
            <form
              className="resolve"
              onSubmit={(ev) => {
                ev.preventDefault();
                mutation.mutate(
                  Object.fromEntries(new FormData(ev.currentTarget)),
                );
              }}
            >
              <label>
                Resolution reason
                <select required name="reason" defaultValue="">
                  <option disabled value="">
                    Select a reason
                  </option>
                  {[
                    "Confirmed provider error",
                    "Verified with provider",
                    "Ledger correction required",
                    "False positive",
                    "Other",
                  ].map((v) => (
                    <option key={v}>{v}</option>
                  ))}
                </select>
              </label>
              <label>
                Investigation notes
                <textarea required name="notes" rows={3} />
              </label>
              <Button disabled={mutation.isPending}>Mark resolved</Button>
            </form>
          )}
          {mutation.error && <p role="alert">{mutation.error.message}</p>}
        </>
      )}
    </>
  );
}
