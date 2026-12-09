# payEcheck

payEcheck reconciles expected INR collections with bank and UPI settlement records. It gives an analyst a primary association, the evidence for that decision, and an investigation history for discrepancies. The included demonstration contains 29,933 input rows and independently generated truth for two evaluation seeds.

## Start with an existing PostgreSQL container

Use Node 22.13+ or Node 24, npm, Python 3 for packaging, and PostgreSQL. The measured run used Node 24.18 and PostgreSQL 18.4 in the user's existing `my-postgres` container. The current checkout already has a migrated `payecheck` database and a private local connection file.

```sh
docker start my-postgres
npm run dev
```

Open [the workbench](http://localhost:5173). The API listens on port 4000. For a fresh checkout with an existing container, run the following steps from the repository root. Create the database once if it does not already exist.

```sh
docker exec my-postgres createdb -U postgres payecheck
cp .env.example .env
# Set DATABASE_URL in .env to your credentials. URL-encode special characters.
npm ci
npx prisma generate
npm run db:migrate
npm run demo
npm run dev
```

## Start the self-contained Compose stack

```sh
docker compose up --build -d
docker compose exec api npm run demo
```

Compose runs PostgreSQL 17, a one-shot migration, an API, an independent worker and the web app. The database uses a named volume. API and worker share the host's `data` directory. The Compose database port is 55433 so it can coexist with an existing PostgreSQL on 5432. The default web and API ports are 5173 and 4000. Override `WEB_PORT` and `API_PORT` to run both stacks at once. `docker compose stop` stops the stack while retaining data. A ZIP generated inside the container is available via `docker compose cp api:/app/payEcheck_Submission.zip ./payEcheck_Submission.zip`.

## Architecture

```mermaid
flowchart TB
  web["React analyst workbench"] <-->|HTTP| api["Express API"]
  api -->|Store uploaded or demo CSVs| files[("Immutable input files")]
  api -->|Create run attempt and enqueue atomically| queue[("pg-boss queue in PostgreSQL")]

  subgraph worker["Reconciliation worker"]
    ingest["Stream CSVs, stage rows and validate"]
    match["Match collections to settlements"]
    classify["Classify exceptions and calculate daily totals"]
    ingest --> match --> classify
  end
  queue -->|Deliver job| ingest
  files -->|Ledger and settlement CSVs| ingest
  ingest -->|Accepted and rejected rows| db[("PostgreSQL reconciliation tables")]
  classify -->|Commit matches, exceptions and reports| db
  api <-->|Queries and analyst resolutions| db
  db -->|Export persisted results| reports["Daily reports and cash movement files"]

  db -->|Predicted associations and exceptions| evaluate["Independent evaluation CLI"]
  truth["Synthetic generator answer key"] --> evaluate
  evaluate --> metrics["Accuracy metrics and fuzzy failure analysis"]
```

| Directory | Responsibility |
|---|---|
| `apps/api`, `apps/worker` | HTTP validation and queries, queue consumer process |
| `apps/web` | React Router pages, TanStack Query and Table, Recharts, Tailwind, shadcn-style Radix/CVA button, Lucide icons |
| `packages/core` | Strict parsing, candidate blocking and scoring, classification, financial arithmetic |
| `packages/database` | Prisma schema, migrations, streaming ingestion, pg-boss jobs and transactional persistence |
| `packages/shared` | CSV definitions, canonical dates, JSON serialization and atomic file writes |
| `scripts`, `tests` | Seeded generation, CLI, independent evaluation, packaging and regression workflows |
| `data/input`, `data/evaluation`, `data/output` | Default CSVs, truth and manifest, generated submission evidence |
| `data/seed-137` | Second independently generated dataset and results |
| `data/store`, `data/runs` | Runtime snapshots and per-run downloads |
| `docs` | Technical write-up, five-minute demo and requirement map |

## Generate and execute

```sh
npm run generate -- --seed 42 --count 15000 --start 2025-01-01 --days 30 \
  --missing 2 --duplicate 1.5 --amount 2 --late 3 --reference 2.5
npm run reconcile
npm run evaluate
npm run verify:rerun
npm run package
```

Percentages apply to valid ledger transactions. Each seeded primary business error is exclusive. The generator adds four recoverable malformed rows to each file, uses independent random source identifiers and shuffles each CSV. Some corrupted references deliberately have competitors with the same merchant, currency, amount and date. The manifest records the inclusive observation horizon and SHA-256 fingerprints. Generation with the locked dependencies, seed and options is deterministic. The CLI starts a queue consumer and works without the web app. The complete `demo` command uses seeds 42 and 137, evaluates both and verifies seed 42.

## Storage, processing and reruns

Each InputFile has an immutable content identity scoped by file kind. Source ordinals identify staged rows, accepted ledger and settlement records, and rejects. Repeated business references and amounts survive ingestion. Repeated source IDs within a file are rejected after the first valid occurrence. Monetary fields are PostgreSQL BIGINT paise. JSON endpoints return monetary values as decimal strings.

An upload accepts one CSV per side, up to 16 MiB each. The worker streams CSV records in batches of 500 by default and stages raw CSV text before validating the batch. Batch transactions commit staging, normalized rows, reasons and status together. CSV headers must match the generator. ISO dates and DD/MM/YYYY are supported. Amounts accept unsigned decimal notation with up to two decimal places and optional comma groups of three. INR is the reporting currency. Incorrect column counts and invalid fields produce rejected rows. Unbalanced quotes, a bad header or a parser-level record above 64 KiB fail the attempt because the parser cannot safely recover record boundaries.

Run identity hashes both files, validated matching settings, algorithm version and cutoff. The attempt and pg-boss job are committed in one PostgreSQL transaction. The worker processes one job at a time and retries transient failures up to three times. A run-level advisory lock serializes duplicate processing. File/ordinal, primary-match and stable event constraints make replay safe after a partial commit. Resolution updates and append-only history share a transaction. A database trigger protects existing history entries.

Ordinary resubmission can return the completed attempt. Verification explicitly reparses both files, reruns both matching passes and compares newly calculated associations, candidates and events with stored rows. It compares sorted snapshots of input identity, staging, both transaction tables, rejects, matches, candidates, exceptions, daily reports, audit history and financial totals. Snapshot hashes exclude file paths, run/attempt timestamps, attempt IDs and performance timings. History timestamps and analyst decisions remain included. Run identity itself appears in the evidence. Seed 42 retained 29,933 staged rows, 14,627 matches, 1,731 exceptions and 31 report rows across both executions. A separate integration test verifies a nonempty resolved history. [Rerun evidence](data/output/rerun_verification.json)

## Association rules

1. Index merchant, currency, normalized reference and gross amount with collision-safe composite keys. Look up eligible dates separately. Accept the expected day or the next calendar day. Gross equals net plus fee.
2. Reserve unique exact-reference amount discrepancies before comparing approximate references. Identical eligible settlements with one ledger yield one deterministic primary and excess duplicate events. Multiple ledger claimants remain under investigation.
3. Block remaining candidates by merchant, currency, exact gross paise and date. Score normalized Levenshtein similarity with weights 0.60 reference, 0.30 amount and 0.10 date. Date similarity is 1 on the same day and 0.8 on the next day. The minimum reference similarity is 0.75, minimum score 0.90, maximum edit distance 3 and minimum score gap 0.05. Acceptance requires a distinguishable best candidate in both directions. Scores are heuristic. Candidate IDs only stabilize ordering after comparisons.

A run can override `minScore`, `minSimilarity`, `maxDistance`, `minGap` and `tolerance` (0 or 1 day) in its JSON `config`. Calendar cutoff is inclusive at end of day. It determines whether an unmatched ledger is pending or missing. Supply files representing the same observation horizon.

## Financial reporting

The daily report attributes primary and duplicate settlements to expected ledger dates. The cash report attributes every accepted payment to its actual settlement date. Association rate is primary associations divided by valid ledgers. Clean rate uses discrepancy-free ledgers as its numerator. Affected count covers distinct affected ledger records plus standalone unexpected settlements. Ambiguous settlement-side records are counted separately from affected ledgers. Rejected rows without a reliable reporting date occupy the `unassigned` bucket.

| Classification | Attribution and exposure |
|---|---|
| Missing settlement | Full expected amount becomes shortfall after the tolerance window closes. Pending amounts remain separate. |
| Duplicate settlement | Each excess payment contributes its gross amount once. |
| Amount mismatch | Underpayment adds to shortfall, overpayment adds to excess. Exposure uses the absolute difference. |
| Late settlement | Gross received contributes to delayed funds. Outstanding exposure from delay is zero. |
| Reference mismatch | Gross amount requires verification. Candidate eligibility ensures equal amounts. |
| Ambiguous match | A connected candidate group records both sides. Exposure uses the greater side total once, on the earliest ledger date in the group. |
| Unexpected settlement | Unallocated gross is attributed to settlement date. |
| Invalid record | Count and raw reason are retained. A rejected record alone cannot establish an outstanding obligation or an excess receipt. |

Shortfall and excess are reported separately. Potential exposure measures funds affected under these rules. A resolution records the analyst's decision and preserves the original financial calculation. The six financial exports include daily CSV and JSON, cash movement CSV, exception CSV, rejected-row CSV and a JSON summary. [Sample daily report](data/output/daily_reconciliation_report.csv)

## API

| Method and route | Behavior |
|---|---|
| GET `/api/health` | Database readiness |
| POST `/api/reconciliation/runs` | Empty JSON selects generated inputs. Multipart accepts `ledger`, `settlement` and ISO `cutoff`. Returns an attempt with its run ID. |
| GET `/api/reconciliation/runs` | Recent runs, processing metrics and attempts |
| GET `/api/reconciliation/runs/:id`, `/:id/progress` under the same base | Status, progress, retries and completion |
| POST `/api/reconciliation/runs/:id/verify` | Recompute a completed run |
| GET `/api/dashboard`, `/api/reports/daily`, `/api/reports/cash-movement` | Daily metrics, totals or settlement-day cash flows |
| GET `/api/transactions/ledger`, `/api/transactions/settlements`, `/api/matches` | Paged records and primary association evidence |
| GET `/api/exceptions`, `/api/exceptions/:id`, `/api/exceptions/:id/history` | Exception list, side-by-side investigation, alternatives and history |
| PATCH `/api/exceptions/:id/resolve` | JSON with mandatory nonblank `reason` and `notes`. Concurrent or repeated resolution returns 409. |
| GET `/api/reports/export` | Allowlisted `file` download for a run |
| GET `/api/evaluation`, `/api/evaluation/rerun-verification` | Independent dataset-specific artifacts or null when unavailable |

Pass `runId` to scope collection queries. Lists accept `page` and `size` (default 25, maximum 100) and return items and total. Transaction queries support `q`, `merchant`, `from`, `to`, `association`, `sort` and `direction`. Exceptions accept `q`, `type` and `status`. Dashboard and daily reports accept inclusive `from` and `to`. Errors return JSON with an `error` message.

## Evaluation and performance

The evaluator compares stable affected records and actual ledger-to-settlement pairs against separately generated truth. Duplicate primary choices are equivalent within the true group. Detection also checks excess membership and count. A zero denominator yields zero for the corresponding precision, recall or F1. No development dataset or threshold tuning was used. The thresholds came from the assignment.

| Exception | Seed 42 precision | Recall | F1 | Seed 137 precision | Recall | F1 |
|---|---:|---:|---:|---:|---:|---:|
| Missing | 94.04% | 100% | 96.93% | 94.64% | 100% | 97.24% |
| Duplicate | 100% | 100% | 100% | 100% | 100% | 100% |
| Amount mismatch | 100% | 100% | 100% | 100% | 100% | 100% |
| Late | 100% | 100% | 100% | 100% | 100% | 100% |
| Reference mismatch | 100% | 80.53% | 89.22% | 100% | 81.33% | 89.71% |

Seed 42 produced 14,025 exact and 602 second-pass primary associations from 15,000 valid ledger and 14,925 valid settlement records. Both seeds had zero false primary associations and all eight malformed rows were identified in each. Seed 42 missed 73 true associations, including ambiguous competitors and truncated references. Nineteen severely corrupted references also generated false missing events. These results describe the synthetic inputs. [Seed 42 metrics](data/output/evaluation_metrics.md) · [Seed 137 metrics](data/seed-137/output/evaluation_metrics.md) · [Failure analysis](data/output/fuzzy_failure_analysis.md)

On an Apple M5 with a macOS arm64 Node process and Docker PostgreSQL 18.4, the first seed-42 run used 2,233 ms for ingestion, 57 ms for exact matching and 11 ms for the second pass and classification. The matcher compared 520 approximate-reference pairs. Processing through final database persistence took 3.74 s, about 8,004 input rows/s. Queue admission through export and completion took 4.38 s. Warm retries and other environments will differ. [Benchmark](data/output/benchmark.json)

## Tests, limitations and review

```sh
npm run lint
npm run build
npm test
# With npm run dev active, a completed demo and installed Google Chrome
npm run test:browser
```

Vitest exercises normalization, scoring, conflicts in both directions, pending and late payments, non-overlapping exposure, database transactions, queue processing, retry recovery, duplicate delivery and real recomputation. The browser script uploads its own two-row fixture, resolves an exception and checks history after reload. Integration and browser fixtures remain identifiable as separate runs.

Matching holds each run's normalized records in memory. Server-side pagination limits browser queries. The dataset models INR payments, an inclusive one-day window and unsigned amounts. Refunds, partial payments, multi-currency reporting, real provider distributions and settlement batches spanning longer windows would require additional modeling. Approximate references can collide. More provider evidence would help resolve those cases. The workbench uses a fixed local analyst identity. Dependency advisories remain in Prisma's migration-tool dependency tree.

[Technical write-up](docs/TECHNICAL_WRITEUP.md) · [Five-minute demo](docs/DEMO_GUIDE.md) · [Assignment checklist](docs/ASSIGNMENT_CHECKLIST.md)
