import { PipelineProgress } from "./PipelineProgress";
import React, { useEffect, useState } from "react";
import {
  ArrowDownToLine,
  ArrowRight,
  CheckCheck,
  LoaderCircle,
} from "lucide-react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Button, Table, type Row } from "./ui";
import { Run, api, Heading, usePath, useData } from "./network";
export function RunTable({
  rows,
  onPick,
}: {
  rows: Row[];
  onPick?: (r: Row) => void;
}) {
  return (
    <Table
      rows={rows}
      onPick={onPick}
      cols={[
        ["id", "Run", (v) => v.slice(0, 12)],
        ["attempts", "Status", (v) => <em>{v[0]?.status}</em>],
        [
          "performance",
          "Processed rows",
          (v) => v?.rows?.toLocaleString() ?? "—",
        ],
        ["createdAt", "Submitted", (v) => new Date(v).toLocaleString()],
      ]}
    />
  );
}
export function Runs({
  runs,
  select,
}: {
  runs: Row[];
  select: (id: string) => void;
}) {
  const id = React.useContext(Run),
    active = runs.find((r) => r.id === id),
    latest = active?.attempts[0],
    qc = useQueryClient(),
    [custom, setCustom] = useState(false);
  const action = useMutation({
    mutationFn: ({ path, body }: { path: string; body?: FormData }) =>
      api(path, { method: "POST", body }),
    onSuccess: (a) => {
      select(a.runId);
      qc.invalidateQueries();
    },
  });
  const submitted = action.data?.runId === id ? action.data : undefined;
  const known =
    submitted && (!latest || submitted.createdAt > latest.createdAt)
      ? submitted
      : latest;
  const progressPath =
    "/reconciliation/runs/" + id + "/attempts/" + known?.id + "/progress";
  const isLive = (status?: string) =>
    ["QUEUED", "PROCESSING", "RETRYING"].includes(status ?? "");
  const live = useQuery({
    queryKey: [progressPath],
    queryFn: () => api(progressPath),
    enabled: !!known && isLive(known.status),
    refetchInterval: (q) =>
      isLive(q.state.data?.status ?? known?.status) ? 350 : false,
  });
  const attempt =
    isLive(known?.status) && live.data ? { ...known, ...live.data } : known;
  const running = isLive(attempt?.status);
  useEffect(() => {
    if (live.data && !isLive(live.data.status)) {
      qc.invalidateQueries({ queryKey: ["/reconciliation/runs"] });
    }
  }, [live.data?.status, qc]);
  const summary = useData(usePath("/dashboard").replace(/runId=$/, ""));
  return (
    <>
      <Heading
        title="Reconciliation runs"
        sub="Ingest a pair of files or verify a completed reconciliation."
      />
      <div className="panel">
        <h2>Start reconciliation</h2>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            action.mutate({
              path: "/reconciliation/runs",
              body: custom ? new FormData(e.currentTarget) : undefined,
            });
          }}
        >
          <label>
            Data source
            <select
              value={custom ? "upload" : "demo"}
              onChange={(e) => setCustom(e.target.value === "upload")}
            >
              <option value="demo">Generated demo dataset</option>
              <option value="upload">Upload CSV files</option>
            </select>
          </label>
          {custom && (
            <>
              <label>
                Ledger CSV
                <input name="ledger" required type="file" accept=".csv" />
              </label>
              <label>
                Settlement CSV
                <input name="settlement" required type="file" accept=".csv" />
              </label>
            </>
          )}
          <Button
            type="submit"
            disabled={action.isPending || (!custom && active?.demo && running)}
          >
            {action.isPending
              ? "Submitting…"
              : !custom && active?.demo && running
                ? "Reconciliation in progress"
                : "Start reconciliation"}{" "}
            {action.isPending || (!custom && active?.demo && running) ? (
              <LoaderCircle size={15} className="pipeline-spin" />
            ) : (
              <ArrowRight size={15} />
            )}
          </Button>
        </form>
        {action.error && <p role="alert">{action.error.message}</p>}
        {(action.isPending || attempt) && (
          <PipelineProgress attempt={attempt} submitting={action.isPending} />
        )}
        {live.error && running && (
          <p role="alert">Progress update unavailable: {live.error.message}</p>
        )}
        {attempt?.error && !action.isPending && (
          <p role="alert">{attempt.error}</p>
        )}
      </div>
      {active && !action.isPending && !running && (
        <section className="panel">
          <h2>Run results</h2>
          <div className="actions">
            {!running && active.performance && (
              <span>
                {(active.performance.totalMs / 1000).toFixed(2)} s ·{" "}
                {(
                  active.performance.rows -
                  (summary.data?.summary?.rejected ?? 0)
                ).toLocaleString()}{" "}
                accepted · {summary.data?.summary?.rejected ?? "—"} rejected
              </span>
            )}
          </div>

          <div className="actions">
            <Button
              variant="outline"
              disabled={attempt?.status !== "COMPLETED" || action.isPending}
              onClick={() =>
                action.mutate({
                  path: "/reconciliation/runs/" + id + "/verify",
                })
              }
            >
              <CheckCheck size={16} /> Verify rerun
            </Button>
            {attempt?.verification && (
              <em>
                {attempt.verification.pass
                  ? "Verification passed"
                  : "Verification failed"}
              </em>
            )}
          </div>
          {active.performance && (
            <details>
              <summary>Download reports</summary>
              <div className="downloads">
                {[
                  "daily_reconciliation_report.csv",
                  "daily_reconciliation_report.json",
                  "cash_movement_report.csv",
                  "reconciliation_summary.json",
                  "exceptions.csv",
                  "rejected_rows.csv",
                ].map((file) => (
                  <Button key={file} asChild variant="outline">
                    <a
                      href={"/api/reports/export?runId=" + id + "&file=" + file}
                    >
                      <ArrowDownToLine size={14} />
                      {file.replaceAll("_", " ")}
                    </a>
                  </Button>
                ))}
              </div>
            </details>
          )}
        </section>
      )}
      <section className="panel">
        <h2>Run history</h2>
        <RunTable rows={runs} onPick={(r) => select(r.id)} />
      </section>
    </>
  );
}
