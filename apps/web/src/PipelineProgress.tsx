import React from "react";
import { Check, Circle, CircleAlert, LoaderCircle } from "lucide-react";
import { checkpoint } from "../../../packages/shared/progress";
import type { Row } from "./ui";

const stages = [
  [0, "Queue"],
  [checkpoint.ledger, "Read ledger"],
  [checkpoint.settlement, "Read settlements"],
  [checkpoint.matching, "Match payments"],
  [checkpoint.saving, "Save results"],
  [checkpoint.exporting, "Export reports"],
] as const;

export function PipelineProgress({
  attempt,
  submitting,
}: {
  attempt?: Row;
  submitting: boolean;
}) {
  const status = submitting ? "SUBMITTING" : (attempt?.status ?? "QUEUED");
  const done = status === "COMPLETED",
    failed = status === "FAILED",
    retry = status === "RETRYING";
  const progress = submitting ? 0 : (attempt?.progress ?? 0);
  const current = stages.reduce<number>(
    (index, [start], i) => (progress >= start ? i : index),
    0,
  );
  const message = submitting
    ? "Submitting reconciliation…"
    : done
      ? "Reconciliation complete"
      : failed
        ? "Processing failed"
        : retry
          ? "Waiting to retry"
          : status === "QUEUED"
            ? "Queued · waiting for the worker"
            : stages[current][1];
  return (
    <section className="pipeline-tracker" aria-label="Pipeline progress">
      <div className="runstatus">
        <strong role="status">{message}</strong>
        <em>{status}</em>
      </div>
      <ol className="pipeline-stages">
        {stages.map(([start, title], index) => {
          const state =
            done || index < current
              ? "done"
              : index !== current
                ? "pending"
                : failed
                  ? "failed"
                  : retry
                    ? "retry"
                    : "active";
          const Icon =
            state === "done"
              ? Check
              : state === "pending"
                ? Circle
                : state === "failed" || state === "retry"
                  ? CircleAlert
                  : LoaderCircle;
          return (
            <li
              key={start}
              data-state={state}
              aria-current={state === "active" ? "step" : undefined}
            >
              <Icon size={17} aria-hidden="true" />
              <span>
                {title}
                <span className="sr-only"> — {state}</span>
              </span>
            </li>
          );
        })}
      </ol>
      {attempt && !submitting && (
        <small>
          Attempt {attempt.id.slice(0, 8)} ·{" "}
          {new Date(attempt.createdAt).toLocaleString()}
        </small>
      )}
    </section>
  );
}
