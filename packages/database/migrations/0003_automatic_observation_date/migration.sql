-- NULL selects the latest accepted transaction date in the two input files.
ALTER TABLE "ReconciliationRun" ALTER COLUMN "cutoff" DROP NOT NULL;
