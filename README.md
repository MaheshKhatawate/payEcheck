# payEcheck

payEcheck compares a merchant’s expected collections with provider settlements. It adds fees back to the net receipt before matching, flags discrepancies, and lets an analyst inspect the evidence and record a resolution.

## Demo Video
https://github.com/user-attachments/assets/ee4f2f61-3474-4bc1-a83c-4a8342808621

## Quick start

Use Node.js 24, npm, Python 3, and a running PostgreSQL server. The API, worker and web app run locally. For the existing `my-postgres` container, the app connects through its published port at `127.0.0.1:5432`.

On a fresh checkout, run these commands from the repository root:

```sh
npm ci
cp -n .env.example .env
```

Set `DATABASE_URL` in `.env` to your PostgreSQL credentials and the dedicated `payecheck` database. URL-encode special characters in the password. Then initialize and load the demo once:

```sh
npx prisma generate
npm run db:migrate
npm run demo
```

For everyday use, keep PostgreSQL running, start the app with `npm run dev`, and open [the dashboard](http://localhost:5173). Ctrl+C stops the app. The demo command generates and reconciles two datasets, scores the results, and verifies a rerun.

Run `npm run build` to check the production build. To run the integration tests, point `DATABASE_URL` at a dedicated migrated test database before running `npm test`.

## Submission files

| Deliverable | Where to find it |
|---|---|
| Generator | [Seeded generator](scripts/generate.ts), [ledger CSV](data/input/ledger.csv), [settlement CSV](data/input/settlement.csv) |
| Pipeline | [Queue and retries](packages/database/queue.ts), [worker](apps/worker/index.ts), [CSV ingestion](packages/database/ingest.ts), [reconciliation stages](packages/database/pipeline.ts) |
| Matcher | [Exact and fuzzy matching, candidate scoring and exception classification](packages/core/matcher.ts) |
| Workbench | [React application](apps/web/src/main.tsx), [exception investigation and resolution](apps/web/src/Workbench.tsx), [API](apps/api/index.ts) |
| Answer key | [Seed 42](data/evaluation/answer_key.json), [seed 137](data/seed-137/evaluation/answer_key.json). Each key lists the true payment pairs, injected errors, duplicate groups and invalid rows. |
| Sample daily report | [CSV](data/output/daily_reconciliation_report.csv), [JSON](data/output/daily_reconciliation_report.json), [report calculations](packages/core/report.ts) |
| One-page write-up | [Matching decisions, errors, rerun safety and next improvement (PDF)](https://github.com/MaheshKhatawate/payEcheck/blob/51f9fb2a65cd7020d1eb81b6b92a6ed27d3783ac/output/pdf/payEcheck-matching-notes.pdf) |

## Precision and recall

The [evaluator](scripts/evaluate.ts) compares exception events by record identity. Precision is the share of predictions that were correct. Recall is the share of actual errors detected. Each seed contains 15,000 valid ledger rows, 14,925 valid settlement rows and eight malformed rows.

| Error type | Seed 42 precision | Seed 42 recall | Seed 137 precision | Seed 137 recall |
|---|---:|---:|---:|---:|
| Missing settlement | 94.04% | 100% | 94.64% | 100% |
| Duplicate settlement | 100% | 100% | 100% | 100% |
| Amount mismatch | 100% | 100% | 100% | 100% |
| Late settlement | 100% | 100% | 100% | 100% |
| Reference mismatch | 100% | 80.53% | 100% | 81.33% |
| Invalid record | 100% | 100% | 100% | 100% |
| Unexpected settlement | 0% | — | 0% | — |
| Ambiguous match | — | — | — | — |

The answer keys contain no genuinely unexpected payments. All 19 unexpected-settlement predictions on seed 42 and all 17 on seed 137 were payments whose true associations were missed. Recall has no positive examples for this type. Ambiguity is a decision to send records for review. The generator supplies true pairs but no independent ambiguity labels, so precision and recall for that decision are unavailable.

Both seeds had **zero incorrect primary associations**. On seed 42, 302 of 375 corrupted references were recovered. [Seed 42 evaluation](data/output/evaluation_metrics.json) · [Seed 137 evaluation](data/seed-137/output/evaluation_metrics.json) · [Examples of missed matches](data/output/fuzzy_failure_analysis.md)

## Sample daily reconciliation report

**1 January 2025 · seed 42.** Of 494 expected payments, 480 were matched, 14 were unmatched and 437 were discrepancy-free. The report attributes associated receipts to the expected ledger date. The [cash movement report](data/output/cash_movement_report.csv) groups receipts by the date funds actually arrived.

| Measure | INR |
|---|---:|
| Expected collections | 360,356.94 |
| Gross settlements | 356,841.72 |
| Processing fees | 366.09 |
| Net settlements | 356,475.63 |
| Collection shortfall | 5,635.66 |
| Potential exposure | 25,431.15 |

The daily export stores integer paise. The amounts above are rupees. Shortfall sums missing and underpaid amounts separately from excess receipts.

## Run each pipeline step separately

After the database migration, run these commands in order from the repository root.

| Step | Command | Result |
|---|---|---|
| 1. Generate inputs | `npm run generate` | Writes seed-42 CSVs, manifest and answer key. To change the dataset, use e.g. `npm run generate -- --seed 137 --count 15000`. This replaces the default input and answer-key files. |
| 2. Reconcile and report | `npm run reconcile` | Submits the CSVs to pg-boss, consumes the job, then exports daily reports, cash movements, exceptions and rejects under `data/output/`. Matching runs inside this job. |
| 3. Evaluate | `npm run evaluate` | Scores persisted results against the corresponding answer key. Writes metrics and failure examples under `data/output/`. |
| 4. Verify a rerun | `npm run verify:rerun` | Reprocesses the same inputs and compares counts, associations, classifications, financial totals and audit history. Writes [rerun evidence](data/output/rerun_verification.json). |

For an interactive run, start the API, worker and frontend together with `npm run dev`, or separately in three terminals with `npm run api`, `npm run worker` and `npm run web`. In **Reconciliation runs**, choose the generated dataset or upload both CSVs, then click **Start reconciliation**. The worker processes the entire dataset.

## Reset the database

Stop the payEcheck app and workers. Back up the dedicated `payecheck` database first. Resetting it deletes its reconciliation runs, resolutions, and job history.

In a PostgreSQL client connected to the maintenance database `postgres` on the same server, run each statement separately using a role that owns the database and can create databases:

```sql
DROP DATABASE payecheck;
CREATE DATABASE payecheck;
```

Using the database owner's credentials in `.env`, run `npm run db:migrate`, `npm run demo`, and `npm run dev` from the project root. The PostgreSQL server stays running throughout.
