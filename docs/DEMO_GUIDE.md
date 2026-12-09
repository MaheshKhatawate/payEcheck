# Five-minute interviewer walkthrough

Start the app with the README instructions and select the seed-42 run beginning with `4e740b41`. The checked-in financial and evaluation exports can also be reviewed offline.

| Time | Action | Evidence to show |
|---|---|---|
| 0:00–0:45 | Open Dashboard. Inspect expected collections, gross receipts and exposure. Select Single day and switch from Ledger to Settlement to compare the two reporting dates. | A 97.51% association rate and an 89% clean rate measure different outcomes. Fees are accounted for separately. |
| 0:45–1:30 | Open Reconciliation runs, select the demo dataset and start a run. Choose Verify rerun and watch the attempt progress. | Starting the demo creates a fresh attempt. Verification additionally checks that the financial results are identical. Download the daily and cash CSVs to compare reporting dates. |
| 1:30–2:15 | Open Transactions. Search a reference and switch between ledger, settlements and matches. Select a row. | Gross equals net plus fee. Matching evidence explains the pairing and shows date and amount differences. |
| 2:15–3:35 | Open Exceptions, filter to AMBIGUOUS_MATCH and inspect candidate scores. Then open an OPEN amount mismatch and compare both sides. Enter a reason and notes if demonstrating a real resolution is appropriate. | Alternatives explain abstention. A resolution creates an analyst-attributed history entry and leaves original financial exposure intact. The automated browser test uses a disposable synthetic fixture for this step. |
| 3:35–4:25 | Open Evaluation. Compare precision and recall for missing and reference mismatches. | Zero wrong primary pairs coexists with 73 missed reference associations. Nineteen false missing events came from severe truncations. |
| 4:25–5:00 | Open `data/output/rerun_verification.json`, `benchmark.json` and `fuzzy_failure_analysis.md`. | Compare the before/after hashes and inspect one tied reference pair. The benchmark records CPU, database version, CSV sizes and measured durations. |
