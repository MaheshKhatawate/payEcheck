-- CreateTable
CREATE TABLE "InputFile" (
    "id" TEXT NOT NULL,
    "digest" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "path" TEXT NOT NULL,

    CONSTRAINT "InputFile_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ReconciliationRun" (
    "id" TEXT NOT NULL,
    "ledgerFileId" TEXT NOT NULL,
    "settlementFileId" TEXT NOT NULL,
    "cutoff" TEXT NOT NULL,
    "config" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "performance" JSONB,

    CONSTRAINT "ReconciliationRun_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RunAttempt" (
    "id" TEXT NOT NULL,
    "runId" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'QUEUED',
    "progress" INTEGER NOT NULL DEFAULT 0,
    "verify" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "finishedAt" TIMESTAMP(3),
    "error" TEXT,
    "verification" JSONB,

    CONSTRAINT "RunAttempt_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StagingRow" (
    "fileId" TEXT NOT NULL,
    "ordinal" INTEGER NOT NULL,
    "raw" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "reason" TEXT,

    CONSTRAINT "StagingRow_pkey" PRIMARY KEY ("fileId","ordinal")
);

-- CreateTable
CREATE TABLE "LedgerTransaction" (
    "id" TEXT NOT NULL,
    "fileId" TEXT NOT NULL,
    "ordinal" INTEGER NOT NULL,
    "sourceId" TEXT NOT NULL,
    "ref" TEXT NOT NULL,
    "date" TEXT NOT NULL,
    "amount" BIGINT NOT NULL,
    "merchant" TEXT NOT NULL,
    "currency" TEXT NOT NULL,
    "method" TEXT NOT NULL,

    CONSTRAINT "LedgerTransaction_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SettlementTransaction" (
    "id" TEXT NOT NULL,
    "fileId" TEXT NOT NULL,
    "ordinal" INTEGER NOT NULL,
    "sourceId" TEXT NOT NULL,
    "ref" TEXT NOT NULL,
    "date" TEXT NOT NULL,
    "amount" BIGINT NOT NULL,
    "net" BIGINT NOT NULL,
    "fee" BIGINT NOT NULL,
    "merchant" TEXT NOT NULL,
    "currency" TEXT NOT NULL,
    "provider" TEXT NOT NULL,

    CONSTRAINT "SettlementTransaction_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RejectedRow" (
    "id" TEXT NOT NULL,
    "fileId" TEXT NOT NULL,
    "ordinal" INTEGER NOT NULL,
    "sourceId" TEXT NOT NULL,
    "raw" TEXT NOT NULL,
    "reason" TEXT NOT NULL,

    CONSTRAINT "RejectedRow_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MatchResult" (
    "id" TEXT NOT NULL,
    "runId" TEXT NOT NULL,
    "ledgerId" TEXT NOT NULL,
    "settlementId" TEXT NOT NULL,
    "method" TEXT NOT NULL,
    "detail" JSONB NOT NULL,

    CONSTRAINT "MatchResult_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MatchCandidate" (
    "id" TEXT NOT NULL,
    "runId" TEXT NOT NULL,
    "ledgerId" TEXT NOT NULL,
    "settlementId" TEXT NOT NULL,
    "detail" JSONB NOT NULL,

    CONSTRAINT "MatchCandidate_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ReconciliationException" (
    "id" TEXT NOT NULL,
    "runId" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "ledgerId" TEXT,
    "settlementId" TEXT,
    "rejectedId" TEXT,
    "groupId" TEXT,
    "date" TEXT,
    "status" TEXT NOT NULL DEFAULT 'OPEN',

    CONSTRAINT "ReconciliationException_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ExceptionHistory" (
    "id" TEXT NOT NULL,
    "exceptionId" TEXT NOT NULL,
    "at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actor" TEXT NOT NULL,
    "reason" TEXT NOT NULL,
    "notes" TEXT NOT NULL,

    CONSTRAINT "ExceptionHistory_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DailyReport" (
    "runId" TEXT NOT NULL,
    "date" TEXT NOT NULL,
    "metrics" JSONB NOT NULL,

    CONSTRAINT "DailyReport_pkey" PRIMARY KEY ("runId","date")
);

-- CreateIndex
CREATE UNIQUE INDEX "InputFile_digest_kind_key" ON "InputFile"("digest", "kind");

-- CreateIndex
CREATE INDEX "RunAttempt_runId_createdAt_idx" ON "RunAttempt"("runId", "createdAt");

-- CreateIndex
CREATE INDEX "LedgerTransaction_fileId_date_idx" ON "LedgerTransaction"("fileId", "date");

-- CreateIndex
CREATE UNIQUE INDEX "LedgerTransaction_fileId_ordinal_key" ON "LedgerTransaction"("fileId", "ordinal");

-- CreateIndex
CREATE UNIQUE INDEX "LedgerTransaction_fileId_sourceId_key" ON "LedgerTransaction"("fileId", "sourceId");

-- CreateIndex
CREATE INDEX "SettlementTransaction_fileId_date_idx" ON "SettlementTransaction"("fileId", "date");

-- CreateIndex
CREATE UNIQUE INDEX "SettlementTransaction_fileId_ordinal_key" ON "SettlementTransaction"("fileId", "ordinal");

-- CreateIndex
CREATE UNIQUE INDEX "SettlementTransaction_fileId_sourceId_key" ON "SettlementTransaction"("fileId", "sourceId");

-- CreateIndex
CREATE UNIQUE INDEX "RejectedRow_fileId_ordinal_key" ON "RejectedRow"("fileId", "ordinal");

-- CreateIndex
CREATE UNIQUE INDEX "MatchResult_runId_ledgerId_key" ON "MatchResult"("runId", "ledgerId");

-- CreateIndex
CREATE UNIQUE INDEX "MatchResult_runId_settlementId_key" ON "MatchResult"("runId", "settlementId");

-- CreateIndex
CREATE INDEX "MatchCandidate_runId_ledgerId_idx" ON "MatchCandidate"("runId", "ledgerId");

-- CreateIndex
CREATE INDEX "ReconciliationException_runId_type_status_idx" ON "ReconciliationException"("runId", "type", "status");

-- AddForeignKey
ALTER TABLE "ReconciliationRun" ADD CONSTRAINT "ReconciliationRun_ledgerFileId_fkey" FOREIGN KEY ("ledgerFileId") REFERENCES "InputFile"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ReconciliationRun" ADD CONSTRAINT "ReconciliationRun_settlementFileId_fkey" FOREIGN KEY ("settlementFileId") REFERENCES "InputFile"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RunAttempt" ADD CONSTRAINT "RunAttempt_runId_fkey" FOREIGN KEY ("runId") REFERENCES "ReconciliationRun"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StagingRow" ADD CONSTRAINT "StagingRow_fileId_fkey" FOREIGN KEY ("fileId") REFERENCES "InputFile"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LedgerTransaction" ADD CONSTRAINT "LedgerTransaction_fileId_fkey" FOREIGN KEY ("fileId") REFERENCES "InputFile"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SettlementTransaction" ADD CONSTRAINT "SettlementTransaction_fileId_fkey" FOREIGN KEY ("fileId") REFERENCES "InputFile"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RejectedRow" ADD CONSTRAINT "RejectedRow_fileId_fkey" FOREIGN KEY ("fileId") REFERENCES "InputFile"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MatchResult" ADD CONSTRAINT "MatchResult_runId_fkey" FOREIGN KEY ("runId") REFERENCES "ReconciliationRun"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MatchResult" ADD CONSTRAINT "MatchResult_ledgerId_fkey" FOREIGN KEY ("ledgerId") REFERENCES "LedgerTransaction"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MatchResult" ADD CONSTRAINT "MatchResult_settlementId_fkey" FOREIGN KEY ("settlementId") REFERENCES "SettlementTransaction"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MatchCandidate" ADD CONSTRAINT "MatchCandidate_runId_fkey" FOREIGN KEY ("runId") REFERENCES "ReconciliationRun"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ReconciliationException" ADD CONSTRAINT "ReconciliationException_runId_fkey" FOREIGN KEY ("runId") REFERENCES "ReconciliationRun"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ExceptionHistory" ADD CONSTRAINT "ExceptionHistory_exceptionId_fkey" FOREIGN KEY ("exceptionId") REFERENCES "ReconciliationException"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DailyReport" ADD CONSTRAINT "DailyReport_runId_fkey" FOREIGN KEY ("runId") REFERENCES "ReconciliationRun"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

