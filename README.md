# payEcheck

payEcheck compares a merchant’s expected collections with provider settlements. It adds fees back to the net receipt before matching, flags discrepancies, and lets an analyst inspect the evidence and record a resolution.

## Quick start

**With Docker Compose** — run these commands from the repository root. The demo loads two synthetic datasets, reconciles them, scores the results, and verifies a rerun.

```sh
docker compose build migrate
docker compose up -d
docker compose exec api npm run demo
```

Open [the workbench](http://localhost:5173). Select **Dashboard → Ledger** for expected collections or **Settlement** for cash by receipt date. Open **Exceptions** and select an amount mismatch to compare the expected payment, gross receipt, net receipt and fee.

**With the existing `my-postgres` container** — on the configured checkout, run `docker start my-postgres`, then `npm run dev`. Choose either the Compose stack or this local setup when using the default ports.

For a fresh local checkout, use Node 24, npm and Python 3. Start PostgreSQL and create the dedicated database once with `docker exec my-postgres createdb -U postgres payecheck` if it does not already exist. Copy `.env.example` to `.env` and set `DATABASE_URL` to the connection string for that database. Then run:

```sh
npm ci
npx prisma generate
npm run db:migrate
npm run demo
npm run dev
```

## Submission files

| Deliverable | Where to find it |
|---|---|
| Generator | [Seeded generator](scripts/generate.ts), [ledger CSV](data/input/ledger.csv), [settlement CSV](data/input/settlement.csv) |
| Pipeline | [Queue and retries](packages/database/queue.ts), [worker](apps/worker/index.ts), [CSV ingestion](packages/database/ingest.ts), [reconciliation stages](packages/database/pipeline.ts) |
| Matcher | [Exact and fuzzy matching, candidate scoring and exception classification](packages/core/matcher.ts) |
| Workbench | [React application](apps/web/src/main.tsx), [exception investigation and resolution](apps/web/src/Workbench.tsx), [API](apps/api/index.ts) |
| Answer key | [Seed 42](data/evaluation/answer_key.json), [seed 137](data/seed-137/evaluation/answer_key.json). Each key lists the true payment pairs, injected errors, duplicate groups and invalid rows. |
| Sample daily report | [CSV](data/output/daily_reconciliation_report.csv), [JSON](data/output/daily_reconciliation_report.json), [report calculations](packages/core/report.ts) |
| One-page write-up | [Matching decisions, errors, rerun safety and next improvement (PDF)](output/pdf/payEcheck-matching-notes.pdf) |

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

After the database migration, run these commands in order from the repository root. For Compose, prefix each command with `docker compose exec api`.

| Step | Command | Result |
|---|---|---|
| 1. Generate inputs | `npm run generate` | Writes seed-42 CSVs, manifest and answer key. To change the dataset, use e.g. `npm run generate -- --seed 137 --count 15000`. This replaces the default input and answer-key files. |
| 2. Reconcile and report | `npm run reconcile` | Submits the CSVs to pg-boss, consumes the job, then exports daily reports, cash movements, exceptions and rejects under `data/output/`. Matching runs inside this job. |
| 3. Evaluate | `npm run evaluate` | Scores persisted results against the corresponding answer key. Writes metrics and failure examples under `data/output/`. |
| 4. Verify a rerun | `npm run verify:rerun` | Reprocesses the same inputs and compares counts, associations, classifications, financial totals and audit history. Writes [rerun evidence](data/output/rerun_verification.json). |

For an interactive run, start the API, worker and frontend together with `npm run dev`, or separately in three terminals with `npm run api`, `npm run worker` and `npm run web`. In **Reconciliation runs**, choose the generated dataset or upload both CSVs, then click **Start reconciliation**. The worker processes the entire dataset.

## Reset the database

**A reset deletes runs, investigations, resolutions and queue history in the selected payEcheck database.** Back up any work you need first. The input and exported files on disk survive these commands.

**Compose database and volume**

```sh
docker compose down --volumes
docker compose up --build -d
docker compose exec api npm run demo
```

**Dedicated `payecheck` database in `my-postgres`**

Stop `npm run dev` and any other payEcheck workers or database clients. Verify that the local `DATABASE_URL` points to the `payecheck` database in this container. Then run:

```sh
docker exec my-postgres dropdb -U postgres payecheck
docker exec my-postgres createdb -U postgres payecheck
npm run db:migrate
npm run demo
npm run dev
```
