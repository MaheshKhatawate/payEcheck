# Assignment evidence map

Section numbers refer to the supplied project.md. The delivered product and archive use the requested name payEcheck.

| Section | Requirement | Implementation or evidence |
|---|---|---|
| 1 | Reconcile expected and actual payments and classify eight exceptions | `packages/core/matcher.ts`, `packages/database/pipeline.ts`, `data/output/exceptions.csv` |
| 2 | Generated data, pipeline, web app and complete submission | `data/input`, `data/evaluation`, `data/output`, `apps`, root ZIP |
| 3 | Finalized application and infrastructure stack, locked dependencies | `package.json`, `package-lock.json`, `Dockerfile`, `docker-compose.yml` |
| 4 | Modular core, API, independent worker, isolated evaluator | `packages/core`, `apps/api`, `apps/worker`, `scripts/evaluate.ts` |
| 5 | Repository layout and shared definitions | README directory map, `packages/shared/io.ts` |
| 6 | CLI generation, seed, counts, dates, fees, independent IDs, error injection, malformed and hard cases | `scripts/generate.ts`, both inputs, `data/evaluation/answer_key.json`, `dataset_manifest.json` |
| 7 | Twelve relational entities, money storage, uniqueness, indexes and append-only history | `packages/database/schema.prisma`, SQL migrations |
| 8 | Atomic enqueue, streaming staging, validation, batching, retries and progress | `queue.ts`, `ingest.ts`, `pipeline.ts` in `packages/database`, `packages/core/normalize.ts`, rejected rows CSV |
| 9 | Indexed exact and fuzzy passes, date compatibility, bidirectional competition, threshold settings, persisted evidence | `packages/core/matcher.ts`, MatchResult and MatchCandidate, `tests/core.test.ts` |
| 10 | Independent association, multiple exception types, cutoff, pending and ambiguity | `matcher.ts`, `report.ts`, `tests/core.test.ts` |
| 11 | Daily and cash reporting, clean and association rates, distinct exposure groups, six exports | `packages/core/report.ts`, `packages/database/results.ts`, `data/output`, README financial table |
| 12 | Dashboard, runs/uploads, transactions, investigation/history and evaluation | `apps/web/src/Dashboard.tsx`, `Runs.tsx`, `Workbench.tsx`, `Evaluation.tsx`, `scripts/browser.ts` |
| 13 | REST endpoints, validated requests, paged server-side queries, errors, polling and safe exports | `apps/api/index.ts`, `service.ts`, `apps/web/src/network.tsx`, README API table |
| 14 | Identity, immutable file copies, stable rows, actual recomputation and hash comparisons | `packages/database/queue.ts`, `pipeline.ts`, `results.ts`, `data/output/rerun_verification.json`, integration test |
| 15 | Two-seed event and pair evaluation, duplicates, false matches, rejection accuracy and failure analysis | `scripts/evaluate.ts`, `data/output/evaluation_metrics.{json,csv,md}`, `false_matches.csv`, `fuzzy_failure_analysis.md`, corresponding `data/seed-137/output` files |
| 16 | Unit, PostgreSQL, queue, partial failure, duplicate delivery, real rerun, audit and UI tests | `tests/core.test.ts`, `tests/integration.test.ts`, `scripts/browser.ts`, `scripts/demo.ts` |
| 17 | Indexed lookups, batched writes, measured duration and throughput, environment | `matcher.ts`, `ingest.ts`, `data/output/benchmark.json`, seed-137 benchmark |
| 18 | Local and Compose execution, health checks, persistence and commands | `docker-compose.yml`, `Dockerfile`, `.env.example`, npm scripts, README startup sections |
| 19 | Architecture, measured results, technical discussion, walkthrough, limitations and checklist | README and the three documents in `docs` |
| 20–21 | Execution and acceptance evidence | Two evaluation directories, rerun JSON, 33 passing Vitest cases, successful strict TypeScript and Vite build, local Chrome investigation, Compose web-to-worker execution |
| 22 | Reproducible deliverable package | `scripts/package.py`, `npm run package`, `payEcheck_Submission.zip` |
