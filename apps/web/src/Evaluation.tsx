import React from "react";
import { Fields, pct, pretty, Table } from "./ui";
import { Heading, usePath, useData, State } from "./network";
export function Evaluation() {
  const q = useData(usePath("/evaluation").replace(/runId=$/, "")),
    v = useData(
      usePath("/evaluation/rerun-verification").replace(/runId=$/, ""),
    ),
    d = q.data;
  return (
    <>
      <Heading
        title="Evaluation"
        sub="Independent comparison of persisted results with the generated answer key."
      />
      <State q={q} />
      {d ? (
        <>
          <div className="cards">
            {[
              ["False matches", d.falseMatches],
              ["Correct associations", d.correct.toLocaleString()],
              ["Missed associations", d.missed],
              ["Rerun verification", v.data?.pass ? "Passed" : "Unavailable"],
            ].map(([k, n]) => (
              <div className="card" key={k}>
                <small>{k}</small>
                <strong>{n}</strong>
              </div>
            ))}
          </div>
          <section className="panel">
            <h2>Detection by exception type</h2>
            <Table
              rows={d.metrics}
              cols={[
                ["type", "Exception", pretty],
                ["tp", "TP"],
                ["fp", "FP"],
                ["fn", "FN"],
                ["precision", "Precision", pct],
                ["recall", "Recall", pct],
                ["f1", "F1", pct],
              ]}
            />
          </section>
          <details className="panel">
            <summary>Association performance and timing</summary>
            <Fields
              values={{
                exactPrecision: pct(d.exactPrecision),
                secondPassPrecision: pct(d.secondPassPrecision),
                referencePrecision: pct(d.referencePrecision),
                processingSeconds: (d.performance.totalMs / 1000).toFixed(2),
                candidateComparisons: d.performance.comparisons,
              }}
            />
          </details>
          <section className="panel">
            <h2>Incorrect associations</h2>
            {d.incorrect.length ? (
              <Table
                rows={d.incorrect}
                cols={[
                  ["ledgerId", "Ledger"],
                  ["expected", "Expected"],
                  ["predicted", "Predicted"],
                ]}
              />
            ) : (
              <p>No incorrect associations in this evaluation.</p>
            )}
            <h2>Missed reference matches</h2>
            <Table
              rows={d.examples}
              cols={[
                ["reference", "Expected"],
                ["observed", "Observed"],
                ["referenceSimilarity", "Similarity", pct],
                ["cause", "Reason"],
              ]}
            />
          </section>
        </>
      ) : (
        !q.isLoading && (
          <p>No independent evaluation is available for this run.</p>
        )
      )}
    </>
  );
}
