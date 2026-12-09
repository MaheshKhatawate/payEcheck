# Build ReconDesk — Financial Transaction Reconciliation System

Act as a senior full-stack software engineer, data engineer, and financial systems architect.

Build a complete, production-inspired, locally runnable financial transaction reconciliation application called **ReconDesk**.

This is a technical hiring assignment with a two-day submission deadline. Prioritize correctness, reliability, explainability, reproducibility, clean architecture, and mandatory deliverables over unnecessary enterprise features.

Do not merely generate a plan, scaffold, mock UI, or pseudocode. Implement the complete application, install dependencies, run database migrations, execute the pipeline, run tests, measure actual performance and accuracy, fix discovered issues, and produce all submission artifacts.

Make reasonable implementation decisions independently without repeatedly asking for confirmation. Document important assumptions and trade-offs.

## 1. Problem statement

A business maintains a ledger of expected collections. A bank or UPI payment provider supplies settlement records representing actual payments.

Build a system that reconciles both datasets, identifies financial discrepancies, allows users to investigate and resolve exceptions, and measures the accuracy of the reconciliation algorithm against independently generated ground truth.

The system must detect at least these five mandatory exception types:

- MISSING_SETTLEMENT
- DUPLICATE_SETTLEMENT
- AMOUNT_MISMATCH
- LATE_SETTLEMENT
- REFERENCE_MISMATCH

Additionally support:

- AMBIGUOUS_MATCH
- UNEXPECTED_SETTLEMENT
- INVALID_RECORD

No external datasets should be used.

## 2. Mandatory deliverables

The final repository must contain:

- Synthetic data generator.
- Generated ledger CSV.
- Generated settlement CSV.
- Ground-truth answer key.
- Queue-based ingestion pipeline.
- Exact and fuzzy matching engine.
- Exception classification engine.
- Financial reporting engine.
- Web-based exception workbench.
- Precision, recall and F1-score table for every mandatory exception type.
- Number of false matches.
- Analysis of incorrect fuzzy matches and missed matches.
- Sample daily reconciliation report.
- Evidence of idempotency from two executions on the same files.
- Automated tests.
- Complete README.
- Approximately one-page technical write-up.
- Submission-ready ZIP archive containing the source code and required deliverables.

All metrics and reports must be generated from actual executions. Never fabricate benchmark results, test outcomes, accuracy figures or transaction totals.

## 3. Technology stack

Use the following finalized technologies:

Frontend:

- React
- TypeScript
- Vite
- Tailwind CSS
- shadcn/ui
- Lucide React
- Recharts
- TanStack Table
- TanStack Query
- React Router

Backend:

- Node.js
- Express.js
- TypeScript with strict mode

Infrastructure:

- PostgreSQL
- Prisma ORM
- pg-boss for persistent background jobs
- Docker Compose
- Local filesystem for datasets and generated reports

Supporting libraries:

- @faker-js/faker for synthetic data generation
- csv-parse for CSV ingestion
- Zod for runtime validation
- Pino for structured logging
- Vitest for automated testing

Use a tested, mutually compatible set of stable dependency versions. Commit the dependency lockfile.

Do not introduce Redis, Kafka, Kubernetes, cloud storage, paid APIs, LLM APIs, authentication or other unnecessary services.

## 4. Application architecture

Implement a modular monolith with a separate background worker process.

The frontend communicates with the Express API.

The API creates reconciliation jobs and enqueues them using pg-boss.

The background worker processes jobs independently of the API.

The worker performs:

1. File fingerprinting and ingestion.
2. Raw row staging.
3. Validation and normalization.
4. Exact matching.
5. Fuzzy matching.
6. Exception classification.
7. Financial report generation.
8. Transactional persistence of results.

The evaluation engine must be an independent module that reads generated reconciliation results and the answer key.

The matcher, classifier, ingestion pipeline and reporting engine must never access the answer key.

Design the reconciliation engine as independent TypeScript modules that can be tested and executed through a CLI without requiring the frontend.

Use a clean separation between controllers, services, database access, domain logic and infrastructure.

## 5. Recommended repository structure

Use an npm workspaces monorepo or an equivalent clean structure.

- apps/api — Express backend
- apps/worker — pg-boss worker
- apps/web — React frontend
- packages/core — Matching, classification, ingestion and reporting domain logic
- packages/database — Prisma schema, migrations and database client
- packages/shared — Shared types, schemas and configuration
- scripts — Generator, evaluation, reconciliation and rerun verification
- data/input — Generated ledger and settlement CSV files
- data/evaluation — Ground-truth answer key
- data/output — Generated reports and evaluation artifacts
- tests — Unit and integration tests
- docs — Technical documentation and write-up
- docker-compose.yml
- .env.example
- README.md
- package.json

Adjust the structure if necessary, but preserve module independence and maintainability.

## 6. Synthetic dataset generator

Implement a deterministic synthetic data generator using seeded Faker or another seeded pseudorandom generator.

Default configuration:

- 15,000 ledger transactions.
- Approximately 15,000 settlement records.
- Transactions distributed across 30 days.
- Fixed configurable start date.
- Random seed: 42.
- Currency: INR.
- Multiple merchants.
- Multiple fictional payment providers.
- Realistic randomized UPI-style references.
- Repeated common payment amounts.
- Variable settlement fees.

Ensure the two CSV files together contain more than 10,000 transactions.

Support CLI configuration for seed, transaction count, start date, number of days and error percentages.

Default error distribution:

| Exception | Percentage |
|---|---:|
| Missing settlement | 2% |
| Duplicate settlement | 1.5% |
| Amount mismatch | 2% |
| Late settlement | 3% |
| Reference mismatch | 2.5% |

Use mutually exclusive business error categories for the primary generated dataset. Separately test combinations of errors.

Ledger CSV columns:

- ledger_id
- reference_id
- expected_date
- expected_amount
- merchant_id
- payment_method
- currency

Settlement CSV columns:

- settlement_id
- reference_id
- settlement_date
- net_amount
- fee_amount
- provider
- merchant_id
- currency

The settlement file must not contain original ledger IDs, error labels or other information that reveals ground truth.

Use independent identifiers and shuffled settlement row ordering so IDs and row positions cannot indirectly reveal the true associations.

Seed errors as follows:

- Missing settlement: remove the corresponding settlement.
- Duplicate settlement: create an additional settlement row representing the same expected payment, using a distinct settlement ID.
- Amount mismatch: alter the gross settled amount.
- Late settlement: move the settlement date to the following calendar day.
- Reference mismatch: introduce substitutions, deletions, transpositions or truncations.

Introduce realistic formatting imperfections:

- ISO and non-ISO date formats.
- Extra whitespace around references.
- Uppercase and lowercase references.
- Formatted monetary amounts.
- Legitimate settlement fees.
- Randomly shuffled rows.
- Repeated transaction amounts.

Additionally inject recoverable malformed records, including invalid dates, non-numeric amounts, missing mandatory fields and incorrect column counts. Record these in ground truth.

Deliberately generate difficult fuzzy matching scenarios, such as multiple distinct references with identical amounts and dates whose corrupted references are difficult to distinguish.

Do not manufacture an artificially easy dataset that guarantees perfect accuracy.

Include an additional settlement day after the final expected ledger date so next-day settlements can be observed.

The generator must produce:

- data/input/ledger.csv
- data/input/settlement.csv
- data/evaluation/answer_key.json
- data/evaluation/dataset_manifest.json

The answer key must contain every seeded error, stable affected record identifiers, original and corrupted values where applicable, and the true ledger-to-settlement associations for all transactions.

For duplicate settlements, record the complete group of valid corresponding settlement IDs and the expected duplicate count.

The same seed and configuration must generate identical dataset contents.

## 7. Database design

Design a relational Prisma schema with appropriate primary keys, foreign keys, unique constraints and indexes.

Include entities equivalent to:

- InputFile
- ReconciliationRun
- RunAttempt
- StagingRow
- LedgerTransaction
- SettlementTransaction
- RejectedRow
- MatchResult
- MatchCandidate
- ReconciliationException
- ExceptionHistory
- DailyReport

Choose appropriate relationships and indexes.

Store monetary amounts as integer paise using PostgreSQL BIGINT or an equivalent exact integer representation.

Never use floating-point arithmetic for monetary calculations.

Ensure safe serialization of large integer monetary values in API responses.

Use unique constraints on source file identity and source row ordinal to prevent accidental reinsertion during reruns.

Do not deduplicate transactions solely by their business reference and amount because legitimate duplicate settlement errors must remain available for detection.

Enforce one-to-one primary matching relationships at the database level where practical.

Use stable identifiers for reconciliation results and exceptions.

## 8. Queue and ingestion pipeline

Use pg-boss with PostgreSQL.

Create one queue job per reconciliation execution instead of one job per individual transaction.

Use:

- Initial worker concurrency of one.
- Configurable batch size, default 500.
- Up to three retries for transient failures.
- Structured Pino logging.
- Persistent job progress.
- Recoverable failure handling.

Support job states such as QUEUED, PROCESSING, RETRYING, COMPLETED and FAILED.

Handle duplicate job deliveries safely.

Ensure that job creation and enqueueing cannot silently leave a reconciliation run permanently unscheduled. Use transactional enqueueing if supported by the selected library version, or a documented recoverable scheduling mechanism.

Stream both CSV files through csv-parse.

Stage raw records before validation.

Preserve:

- Source filename or file identifier.
- Source record ordinal.
- Raw record contents.
- Validation status.
- Rejection reason.

Use Zod and strict parsing logic for validation.

Normalize:

- Dates into canonical YYYY-MM-DD calendar dates.
- References by trimming whitespace and normalizing case.
- Currency and merchant identifiers.
- Monetary values into integer paise.

Do not correct reference typos during normalization.

Support explicitly documented date formats and avoid ambiguous locale-dependent parsing.

Calculate gross settlement amount as:

Gross amount = Net settlement amount + Settlement fee.

Reject invalid or missing required fields.

A recoverable invalid row must not stop the entire ingestion process.

Handle unrecoverable file-level parsing errors separately and clearly document parser limitations.

Persist rejected rows and reasons in PostgreSQL and export them as CSV.

Ensure batch insertion errors do not cause valid rows to be silently discarded.

## 9. Matching algorithm

Implement a two-pass reconciliation algorithm.

### Pass 1: Exact matching

Use TypeScript Map-based indexes.

Construct a composite matching key using:

- Merchant ID
- Currency
- Normalized reference
- Gross amount in paise

Avoid unsafe key collisions through proper composite-key encoding.

Associate transactions when merchant, currency, reference and gross amount match and the settlement date is compatible.

Allow settlements on the expected date or the following calendar day.

Do not include the settlement date directly in the equality key, because next-day settlements must still be associated and subsequently classified as late.

Enforce one-to-one primary associations.

Handle multiple identical settlement candidates deterministically while retaining additional records for duplicate classification.

Do not force a match if multiple ledger candidates are genuinely ambiguous.

Target expected linear-time indexing and lookup for ordinary exact-match cases.

### Pass 2: Fuzzy matching

Only process remaining unmatched records.

First handle unambiguous exact-reference amount discrepancies.

When merchant, currency, reference and date identify an unambiguous ledger transaction but the gross amount differs, associate the records and classify them as AMOUNT_MISMATCH.

Protect these records and identifiable duplicates from being incorrectly consumed by approximate-reference matching.

For approximate-reference matching, use candidate blocking before calculating similarity.

Candidate eligibility requirements:

- Same merchant.
- Same currency.
- Exactly the same gross amount.
- Settlement date equal to expected date or one day later.

Use indexed candidate lookup by merchant, currency, amount and date rather than comparing every ledger record against every settlement record.

Implement normalized Levenshtein similarity:

Reference similarity = 1 - edit distance / maximum reference length.

Use the weighted scoring formula:

Score = 0.60 × ReferenceSimilarity + 0.30 × AmountSimilarity + 0.10 × DateSimilarity.

Each component ranges from 0 to 1.

For approximate-reference candidates:

- Amount similarity is 1 because exact gross amount is required.
- Date similarity is 1 for same-day settlements and 0.8 for next-day settlements.

Default configuration:

- Minimum weighted score: 0.90.
- Minimum reference similarity: 0.75.
- Maximum edit distance: 3.
- Minimum score difference between the strongest and second-strongest candidate: 0.05.
- Maximum date tolerance: one day.

Make these settings configurable.

Accept fuzzy matches only when they satisfy every eligibility rule and the best candidate is sufficiently distinguishable from competing candidates.

Check candidate competition in both directions so multiple settlement records cannot independently claim the same ledger record.

Use deterministic candidate ordering and tie handling.

If the system cannot confidently identify a single association, leave it unmatched and classify it as AMBIGUOUS_MATCH.

Do not automatically associate transactions when both the reference and amount differ.

Do not use source row ordering, generated IDs, error distributions or answer-key information as matching shortcuts.

Persist:

- Matching method: EXACT or FUZZY.
- Matching rule or subtype.
- Weighted score where applicable.
- Individual score components.
- Date difference.
- Amount difference.
- Reference edit distance.
- Candidate alternatives for ambiguous cases.
- Human-readable matching explanation.

The weighted score is a heuristic, not a calibrated probability.

Prioritize avoiding false matches over maximizing the number of automatically associated transactions.

## 10. Exception classification

Keep association status, exception type and resolution status separate.

Support multiple exception types per transaction. Do not implement severity levels.

Classify the following:

MISSING_SETTLEMENT:

- A ledger transaction has no corresponding settlement after the next-day tolerance window has elapsed.
- If the window is still open, mark it pending rather than definitively missing.

DUPLICATE_SETTLEMENT:

- Multiple eligible settlement records represent the same expected payment.
- Preserve the primary association and flag the excess settlement records.

AMOUNT_MISMATCH:

- An associated transaction has a gross amount different from the expected amount.

LATE_SETTLEMENT:

- An associated settlement arrives one calendar day after its expected date.

REFERENCE_MISMATCH:

- An accepted fuzzy association has different normalized references.

AMBIGUOUS_MATCH:

- Multiple plausible candidates exist or the candidate confidence is insufficient to establish a reliable association.

UNEXPECTED_SETTLEMENT:

- A settlement record has no plausible corresponding ledger transaction.

INVALID_RECORD:

- A row fails ingestion validation.

Do not simultaneously classify an ambiguous transaction as definitively missing or unexpected without additional evidence.

Support multiple exceptions on the same associated transaction, such as amount mismatch and late settlement.

Use a fixed, explicit reconciliation cutoff date or dataset observation horizon. Do not use the current wall-clock time to determine reproducible matching results.

## 11. Financial reporting

Implement daily reconciliation reports grouped by expected ledger date.

Separately provide cash movement reports grouped by actual settlement date.

Report the following:

- Total expected ledger transactions.
- Total accepted settlement records.
- Exact associations.
- Second-pass associations.
- Matched ledger transactions.
- Unmatched ledger transactions.
- Unassociated settlement records.
- Clean transactions.
- Distinct affected transactions.
- Exception counts by type.
- Pending settlements.
- Expected collections.
- Gross settlement amounts.
- Net settlement amounts.
- Processing fees.
- Collection shortfall.
- Excess settlements.
- Amount requiring verification.
- Amount received late.
- Total potential financial exposure.
- Association and clean reconciliation rates.
- Rejected row counts.

Define association rate as associated ledger transactions divided by valid ledger transactions.

Define clean reconciliation rate separately.

Do not treat every successfully associated transaction as discrepancy-free.

Financial exposure rules:

- Missing settlement: full outstanding expected amount.
- Duplicate settlement: excess gross settlement amount.
- Amount mismatch: absolute difference between expected and primary gross amount, with underpayments and overpayments tracked separately.
- Late settlement: zero outstanding exposure once received; report delayed funds separately.
- Reference mismatch: amount requiring verification.
- Unexpected settlement: unallocated gross settlement amount.
- Ambiguous match: report unresolved expected-side and settlement-side amounts separately.
- Invalid record: report monetary exposure only if it can be reliably determined.

Avoid counting the same underlying monetary amount multiple times when multiple exceptions affect a transaction.

For an ambiguous group, use a documented non-overlapping group-level exposure policy rather than simply adding both sides.

Do not allow excess payments to conceal missing or underpaid funds through netting alone.

Distinguish potential financial exposure from confirmed financial loss.

Assign each exposure group to a single report date using documented attribution rules.

Resolution of an exception must not automatically change the original reconciliation calculations or imply that money has been recovered.

Export:

- daily_reconciliation_report.csv
- daily_reconciliation_report.json
- cash_movement_report.csv
- exceptions.csv
- rejected_rows.csv
- reconciliation_summary.json

Generate reports from persisted reconciliation results, not from the answer key.

## 12. Exception workbench

Build a polished and professional financial reconciliation web application.

Use a clean, responsive desktop-first interface with neutral colors, readable typography, consistent spacing, accessible controls and meaningful financial visualizations.

Implement five primary pages.

### Page 1: Dashboard

Include:

- Expected transaction count.
- Matched and unmatched counts.
- Clean reconciliation rate.
- Expected and actual financial totals.
- Potential financial exposure.
- Outstanding shortfall.
- Settlement fees.
- Exception breakdown chart.
- Daily reconciliation trends.
- Date-range filters.
- Recent reconciliation runs.

### Page 2: Reconciliation runs

Include:

- Ledger CSV selection or upload.
- Settlement CSV selection or upload.
- Ability to use the generated demonstration dataset.
- Start reconciliation button.
- Job status and processing progress.
- Processing duration.
- Rows accepted and rejected.
- Run history.
- Report downloads.
- Ability to request rerun verification.

Uploaded files must be stored immutably or content-addressed so their contents cannot change while a worker is processing them.

Validate file types and impose reasonable upload-size limits.

### Page 3: Transactions

Include:

- Ledger transactions.
- Settlement transactions.
- Matched associations.
- Search by reference.
- Date filters.
- Merchant filters.
- Association status filters.
- Sorting.
- Server-side pagination.
- Transaction detail view.

### Page 4: Exceptions

This is the most important UI page.

Include:

- Searchable and filterable exception table.
- Exception type.
- Associated ledger and settlement records.
- Expected amount.
- Actual gross and net amounts.
- Fees.
- Amount difference.
- Date difference.
- Reference similarity.
- Matching score and explanation.
- Alternative candidates where applicable.
- OPEN or RESOLVED status.
- Investigation history.

When a user opens an exception, display the expected and actual transaction details side by side.

Allow users to mark an exception resolved with a mandatory reason and investigation notes.

Suggested reasons:

- Confirmed provider error.
- Verified with provider.
- Ledger correction required.
- False positive.
- Other.

Persist the resolution and append an immutable history event in one database transaction.

Use a fixed demonstration analyst identity because authentication is outside the assignment scope.

Do not overwrite previous resolution history.

### Page 5: Evaluation

Display actual generated evaluation artifacts:

- Precision for each error type.
- Recall for each error type.
- F1-score for each error type.
- True positives.
- False positives.
- False negatives.
- False match count.
- Exact and fuzzy association accuracy.
- Incorrect fuzzy matching examples.
- Missed fuzzy matching examples.
- Rerun verification result.
- Processing duration.

This page may read independently produced evaluation artifacts through a dedicated API endpoint.

It must not expose answer-key information to the matcher or normal pipeline.

Every page must use real backend data. Do not hardcode demonstration financial metrics or successful test results.

Provide loading states, empty states and meaningful API error messages.

## 13. REST API

Implement and document appropriate REST endpoints, including equivalents of:

- GET /api/health
- POST /api/reconciliation/runs
- GET /api/reconciliation/runs
- GET /api/reconciliation/runs/:id
- GET /api/reconciliation/runs/:id/progress
- GET /api/dashboard
- GET /api/transactions/ledger
- GET /api/transactions/settlements
- GET /api/matches
- GET /api/exceptions
- GET /api/exceptions/:id
- PATCH /api/exceptions/:id/resolve
- GET /api/exceptions/:id/history
- GET /api/reports/daily
- GET /api/reports/cash-movement
- GET /api/reports/export
- GET /api/evaluation
- GET /api/evaluation/rerun-verification

Use Zod request validation, consistent response formats, proper HTTP status codes, pagination, centralized error handling and safe file access.

Use TanStack Query for frontend requests and reconciliation job-status polling.

## 14. Idempotency and rerun safety

Idempotency is a mandatory assignment requirement.

Implement SHA-256 fingerprints for input files.

Construct a stable reconciliation identity using:

- Ledger file fingerprint.
- Settlement file fingerprint.
- Matching configuration.
- Algorithm version.
- Reconciliation cutoff.

Use database unique constraints and idempotent persistence operations.

Prevent duplicate:

- Staging records.
- Ledger transactions.
- Settlement transactions.
- Rejected rows.
- Match results.
- Exceptions.
- Daily reports.

Preserve actual duplicate payments present in the original settlement file.

Use transactional writes for final reconciliation persistence.

Handle partially completed jobs and worker retries safely.

Do not erase exception resolution history or reopen resolved exceptions when the same inputs are submitted again.

A repeated ordinary submission may reuse a previously completed reconciliation.

However, the mandatory rerun verification must also exercise actual pipeline processing rather than only proving that an API cache or early-return condition works.

Implement a verification mode that recomputes the pipeline deterministically on the same inputs and confirms that persisted reconciliation results remain unchanged.

Run the pipeline twice on the exact same generated dataset.

Compare:

- Record counts for each domain table.
- Stable transaction identifiers.
- Match associations.
- Exception classifications.
- Financial totals.
- Canonically sorted output hashes.
- Existing exception resolution history.

Allow distinct operational run-attempt records for auditing, but do not treat them as duplicate financial records.

Exclude operational timestamps and attempt identifiers from semantic result hashes, while documenting exactly which fields are excluded.

Produce data/output/rerun_verification.json containing actual before-and-after counts, hashes and a pass/fail result.

## 15. Independent evaluation engine

Build a separate evaluation script that reads the answer key and actual reconciliation results.

The normal reconciliation pipeline must not import or access this module's ground-truth data.

Calculate for each of the five mandatory error types:

- True positives.
- False positives.
- False negatives.
- Precision.
- Recall.
- F1-score.

Use:

Precision = TP / (TP + FP)

Recall = TP / (TP + FN)

F1-score = 2 × Precision × Recall / (Precision + Recall)

Document the zero-denominator convention.

Evaluate exception events using stable affected-record identities. For duplicates, evaluate the corresponding ledger group and verify the number of additional settlements.

Do not compare aggregate exception counts alone because equal counts do not prove correct detection.

Measure false matches independently using actual predicted ledger-to-settlement associations versus the true associations.

For duplicate groups, recognize equivalent valid primary settlement choices without incorrectly counting them as false associations.

Also report:

- Exact association precision.
- Second-pass association precision.
- Reference fuzzy-match precision.
- Correct association count.
- Incorrect association count.
- Missed association count.
- Ambiguous cases.
- Ingestion rejection accuracy.

Evaluate at least the default seed and one additional independently generated seed.

Do not repeatedly tune the matcher against the final reported evaluation dataset to manufacture perfect metrics. Document any development dataset used for threshold adjustment.

Inspect actual incorrect fuzzy matches, missed reference mismatches and ambiguous cases.

For each representative failure, explain:

- Expected association.
- Predicted association or abstention.
- Reference similarity.
- Amount and date compatibility.
- Competing candidates.
- Why the algorithm failed or abstained.
- What could improve the result.

Do not intentionally create matcher bugs merely to obtain false matches. Zero false matches is acceptable if supported by actual results, but missed matches and ambiguity should still be analyzed.

Generate:

- evaluation_metrics.json
- evaluation_metrics.csv
- evaluation_metrics.md
- false_matches.csv
- fuzzy_failure_analysis.md

## 16. Automated testing

Implement meaningful automated tests using Vitest.

Unit tests must cover:

- Monetary parsing into integer paise.
- Gross amount calculation.
- Date normalization.
- Invalid date rejection.
- Reference normalization.
- Levenshtein distance.
- Weighted scoring.
- Exact matching.
- Next-day matching.
- Amount mismatch.
- Duplicate settlement.
- Missing settlement.
- Reference mismatch.
- Ambiguous candidate rejection.
- Unexpected settlements.
- One-to-one matching enforcement.
- Candidate conflict detection.
- Multiple exceptions on one transaction.
- Prevention of double-counted financial exposure.
- Precision and recall calculations.

Integration tests must cover:

- PostgreSQL persistence.
- Queue execution.
- Ingestion with malformed records.
- Continued processing after row rejection.
- Reconciliation report generation.
- Exception resolution.
- Audit history persistence.
- Duplicate job delivery.
- Repeated file ingestion.
- Actual rerun verification.
- Retry safety after a simulated partial failure.

Add an automated or scripted end-to-end demonstration using the generated dataset.

Verify frontend build and backend TypeScript compilation.

Where possible, test the primary UI workflow from opening a reconciliation run to resolving an exception and verifying persisted history.

## 17. Performance and engineering quality

Avoid full all-pairs matching.

Use indexed candidate blocking and efficient data structures.

Use streaming CSV ingestion and bounded database batches.

Select only the fields needed for matching.

Use server-side pagination for large tables.

Avoid N+1 database queries.

Keep code readable and maintainable.

Add comments explaining important financial and algorithmic decisions rather than commenting obvious syntax.

Measure actual:

- Dataset size.
- Ingestion duration.
- Exact matching duration.
- Fuzzy matching duration.
- Candidate comparison count.
- Total reconciliation duration.
- Records processed per second.

Record the environment in which benchmarks were performed.

Do not claim production scalability or performance beyond what has been measured.

## 18. Docker and local execution

Create a Docker Compose configuration supporting:

- PostgreSQL.
- Express API.
- Background worker.
- React frontend.

Use persistent database storage and shared volumes for input and output files where required.

Add service health checks and sensible startup dependencies.

Provide an .env.example file.

Do not commit secrets or credentials intended for real environments.

Ensure that a reviewer can start the project with minimal setup.

Provide root-level commands equivalent to:

- npm install
- npm run dev
- npm run generate
- npm run reconcile
- npm run evaluate
- npm run verify:rerun
- npm run test
- npm run build
- npm run demo

The demo command should generate the dataset, execute reconciliation, evaluate accuracy, verify rerun safety and produce submission artifacts.

Document the actual commands and prerequisites in the README.

## 19. Documentation

Create a comprehensive README containing:

- Problem statement.
- Project overview.
- Architecture diagram.
- Technology stack.
- Repository structure.
- Database design.
- Setup instructions.
- Docker instructions.
- Demo instructions.
- Data generation configuration.
- Matching rules.
- Exception definitions.
- Financial calculation definitions.
- API documentation.
- Testing instructions.
- Actual evaluation results.
- Actual rerun verification results.
- Known limitations.
- Future improvements.

Create docs/TECHNICAL_WRITEUP.md containing approximately one page covering these mandatory topics:

1. How the matching rules were chosen.
2. What errors the matcher got wrong and why.
3. How reruns are made safe.
4. One thing that would be done differently with more time.

Base the write-up on actual implementation and measured results.

Explicitly mention limitations associated with synthetic data, approximate reference matching and ambiguous candidates.

Create docs/DEMO_GUIDE.md explaining how to demonstrate the application to an interviewer in approximately five minutes.

Create docs/ASSIGNMENT_CHECKLIST.md mapping every original assignment requirement to its corresponding implementation file, test or generated artifact.

## 20. Implementation execution order

Follow this order internally:

Phase 1:
- Initialize repository and development environment.
- Define shared types and database schema.
- Set up PostgreSQL and migrations.

Phase 2:
- Implement deterministic dataset generator.
- Generate input CSV files and answer key.
- Implement ingestion, staging and rejected-row logging.

Phase 3:
- Implement exact matching.
- Implement weighted fuzzy matching.
- Implement exception classification.
- Implement financial reporting.

Phase 4:
- Implement pg-boss integration.
- Implement API and background worker.
- Implement idempotent persistence.

Phase 5:
- Implement independent evaluation.
- Implement tests.
- Execute the pipeline twice.
- Generate actual reports and verification artifacts.

Phase 6:
- Build the React dashboard and exception workbench.
- Connect all pages to real backend APIs.
- Verify user interactions.

Phase 7:
- Fix discovered bugs.
- Run compilation, linting and tests.
- Complete documentation.
- Package the submission.

Prioritize completion of the assignment's mandatory backend and evaluation requirements before spending significant effort on frontend styling.

Do not stop after completing scaffolding or individual phases.

## 21. Definition of done

The project is complete only when:

- The generator produces more than 10,000 total transaction records.
- All five mandatory error types are present.
- The answer key records every seeded error.
- The matcher never consumes ground-truth data.
- Invalid rows are isolated and logged.
- Exact and fuzzy matching both execute successfully.
- Duplicate payments are preserved and detected.
- Legitimate fees do not trigger false amount mismatches.
- Late settlements are correctly classified.
- Daily financial reports are generated.
- The workbench allows viewing and resolving exceptions.
- Resolution history survives application restarts.
- Actual precision and recall are available for every error type.
- False matches and missed fuzzy matches are analyzed.
- Two actual executions produce identical semantic results without duplicate domain records.
- Automated tests and TypeScript builds have been executed.
- Docker setup and local execution are documented.
- The one-page technical write-up is complete.
- The repository contains every required deliverable.

If a requirement cannot be completed or verified, explicitly document the blocker instead of claiming success.

## 22. Final submission

Create a submission-ready archive named ReconDesk_Submission.zip.

Include:

- Complete source code.
- Package manifests and lockfile.
- Database schema and migrations.
- Docker configuration.
- Generated ledger.csv.
- Generated settlement.csv.
- Answer key.
- Dataset manifest.
- Sample daily reconciliation report.
- Evaluation metrics.
- Fuzzy failure analysis.
- Rerun verification evidence.
- Tests.
- README.
- Technical write-up.

Exclude:

- node_modules.
- Real secrets.
- Temporary files.
- Unnecessary build caches.
- Database volume files.
- The submission archive itself.

At the end, provide me with a concise implementation summary containing:

- Features completed.
- Actual transaction counts.
- Actual precision and recall per error type.
- Actual number of false matches.
- Test results.
- Rerun verification result.
- Known limitations.
- Application startup commands.
- Location of the submission archive.

Begin implementation now. Inspect the existing workspace first, create an implementation plan, and then execute the complete project autonomously.
