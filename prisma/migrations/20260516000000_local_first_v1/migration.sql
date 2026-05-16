CREATE SCHEMA IF NOT EXISTS "ops";
CREATE SCHEMA IF NOT EXISTS "ledger";

CREATE TABLE "ops"."Business" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "fundingBalance" INTEGER NOT NULL,
    "riskTier" TEXT NOT NULL DEFAULT 'standard',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "Business_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "ops"."User" (
    "id" TEXT NOT NULL,
    "businessId" TEXT,
    "payeeId" TEXT,
    "name" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "role" TEXT NOT NULL,
    CONSTRAINT "User_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "ops"."Payee" (
    "id" TEXT NOT NULL,
    "businessId" TEXT NOT NULL,
    "displayName" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "country" TEXT NOT NULL,
    "currency" TEXT NOT NULL,
    "verification" TEXT NOT NULL,
    "riskScore" INTEGER NOT NULL,
    "sanctionsClear" BOOLEAN NOT NULL DEFAULT true,
    "preferredRail" TEXT NOT NULL,
    CONSTRAINT "Payee_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "ops"."PaymentMethod" (
    "id" TEXT NOT NULL,
    "payeeId" TEXT NOT NULL,
    "rail" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "token" TEXT NOT NULL,
    "country" TEXT NOT NULL,
    "currency" TEXT NOT NULL,
    "isDefault" BOOLEAN NOT NULL DEFAULT false,
    "metadata" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "PaymentMethod_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "ops"."PaymentBatch" (
    "id" TEXT NOT NULL,
    "businessId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'DRAFT',
    "totalAmount" INTEGER NOT NULL,
    "currency" TEXT NOT NULL DEFAULT 'USD',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "PaymentBatch_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "ops"."PaymentRequest" (
    "id" TEXT NOT NULL,
    "batchId" TEXT NOT NULL,
    "payeeId" TEXT NOT NULL,
    "amount" INTEGER NOT NULL,
    "currency" TEXT NOT NULL DEFAULT 'USD',
    "purpose" TEXT NOT NULL,
    "requestedRail" TEXT,
    "selectedRail" TEXT,
    "status" TEXT NOT NULL DEFAULT 'DRAFT',
    "reconciliationStatus" TEXT NOT NULL DEFAULT 'UNRECONCILED',
    "idempotencyKey" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "PaymentRequest_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "ops"."AgentRecommendation" (
    "id" TEXT NOT NULL,
    "batchId" TEXT NOT NULL,
    "requestId" TEXT,
    "agentName" TEXT NOT NULL,
    "severity" TEXT NOT NULL,
    "summary" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "confidence" DOUBLE PRECISION NOT NULL,
    "payload" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "AgentRecommendation_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "ops"."PolicyDecision" (
    "id" TEXT NOT NULL,
    "batchId" TEXT NOT NULL,
    "requestId" TEXT,
    "outcome" TEXT NOT NULL,
    "reason" TEXT NOT NULL,
    "rules" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "PolicyDecision_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "ops"."RailTransfer" (
    "id" TEXT NOT NULL,
    "requestId" TEXT NOT NULL,
    "rail" TEXT NOT NULL,
    "externalRef" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'QUEUED',
    "reconciliationStatus" TEXT NOT NULL DEFAULT 'UNRECONCILED',
    "feeAmount" INTEGER NOT NULL,
    "etaMinutes" INTEGER NOT NULL,
    "failureReason" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "RailTransfer_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "ops"."AuditEvent" (
    "id" TEXT NOT NULL,
    "businessId" TEXT NOT NULL,
    "batchId" TEXT,
    "actor" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "detail" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "AuditEvent_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "ops"."ReconciliationRun" (
    "id" TEXT NOT NULL,
    "batchId" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "matchedCount" INTEGER NOT NULL,
    "exceptionCount" INTEGER NOT NULL,
    "notes" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ReconciliationRun_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "ops"."OutboxEvent" (
    "id" TEXT NOT NULL,
    "aggregateType" TEXT NOT NULL,
    "aggregateId" TEXT NOT NULL,
    "eventType" TEXT NOT NULL,
    "payload" JSONB NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "idempotencyKey" TEXT NOT NULL,
    "publishedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "batchId" TEXT,
    CONSTRAINT "OutboxEvent_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "ops"."AiInteractionLog" (
    "id" TEXT NOT NULL,
    "batchId" TEXT,
    "actor" TEXT NOT NULL,
    "purpose" TEXT NOT NULL,
    "model" TEXT,
    "provider" TEXT,
    "policyVersion" TEXT NOT NULL,
    "prompt" JSONB NOT NULL,
    "input" JSONB NOT NULL,
    "output" JSONB NOT NULL,
    "redaction" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "AiInteractionLog_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "ledger"."LedgerTransaction" (
    "id" TEXT NOT NULL,
    "batchId" TEXT NOT NULL,
    "requestId" TEXT,
    "railTransferId" TEXT,
    "eventType" TEXT NOT NULL,
    "externalRef" TEXT,
    "idempotencyKey" TEXT NOT NULL,
    "memo" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "LedgerTransaction_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "ledger"."LedgerEntry" (
    "id" TEXT NOT NULL,
    "transactionId" TEXT,
    "batchId" TEXT NOT NULL,
    "requestId" TEXT,
    "account" TEXT NOT NULL,
    "direction" TEXT NOT NULL,
    "amount" INTEGER NOT NULL,
    "currency" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "LedgerEntry_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "User_email_key" ON "ops"."User"("email");
CREATE UNIQUE INDEX "PaymentRequest_idempotencyKey_key" ON "ops"."PaymentRequest"("idempotencyKey");
CREATE UNIQUE INDEX "RailTransfer_externalRef_key" ON "ops"."RailTransfer"("externalRef");
CREATE UNIQUE INDEX "OutboxEvent_idempotencyKey_key" ON "ops"."OutboxEvent"("idempotencyKey");
CREATE INDEX "OutboxEvent_status_createdAt_idx" ON "ops"."OutboxEvent"("status", "createdAt");
CREATE INDEX "OutboxEvent_eventType_idx" ON "ops"."OutboxEvent"("eventType");
CREATE INDEX "AiInteractionLog_batchId_createdAt_idx" ON "ops"."AiInteractionLog"("batchId", "createdAt");
CREATE UNIQUE INDEX "LedgerTransaction_idempotencyKey_key" ON "ledger"."LedgerTransaction"("idempotencyKey");
CREATE INDEX "LedgerTransaction_batchId_eventType_idx" ON "ledger"."LedgerTransaction"("batchId", "eventType");
CREATE INDEX "LedgerTransaction_requestId_idx" ON "ledger"."LedgerTransaction"("requestId");
CREATE INDEX "LedgerTransaction_railTransferId_idx" ON "ledger"."LedgerTransaction"("railTransferId");
CREATE INDEX "LedgerTransaction_externalRef_idx" ON "ledger"."LedgerTransaction"("externalRef");
CREATE INDEX "LedgerEntry_transactionId_idx" ON "ledger"."LedgerEntry"("transactionId");
CREATE INDEX "LedgerEntry_account_idx" ON "ledger"."LedgerEntry"("account");

ALTER TABLE "ops"."User" ADD CONSTRAINT "User_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "ops"."Business"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "ops"."User" ADD CONSTRAINT "User_payeeId_fkey" FOREIGN KEY ("payeeId") REFERENCES "ops"."Payee"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "ops"."Payee" ADD CONSTRAINT "Payee_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "ops"."Business"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "ops"."PaymentMethod" ADD CONSTRAINT "PaymentMethod_payeeId_fkey" FOREIGN KEY ("payeeId") REFERENCES "ops"."Payee"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "ops"."PaymentBatch" ADD CONSTRAINT "PaymentBatch_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "ops"."Business"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "ops"."PaymentRequest" ADD CONSTRAINT "PaymentRequest_batchId_fkey" FOREIGN KEY ("batchId") REFERENCES "ops"."PaymentBatch"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "ops"."PaymentRequest" ADD CONSTRAINT "PaymentRequest_payeeId_fkey" FOREIGN KEY ("payeeId") REFERENCES "ops"."Payee"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "ops"."AgentRecommendation" ADD CONSTRAINT "AgentRecommendation_batchId_fkey" FOREIGN KEY ("batchId") REFERENCES "ops"."PaymentBatch"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "ops"."PolicyDecision" ADD CONSTRAINT "PolicyDecision_batchId_fkey" FOREIGN KEY ("batchId") REFERENCES "ops"."PaymentBatch"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "ops"."RailTransfer" ADD CONSTRAINT "RailTransfer_requestId_fkey" FOREIGN KEY ("requestId") REFERENCES "ops"."PaymentRequest"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "ops"."AuditEvent" ADD CONSTRAINT "AuditEvent_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "ops"."Business"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "ops"."AuditEvent" ADD CONSTRAINT "AuditEvent_batchId_fkey" FOREIGN KEY ("batchId") REFERENCES "ops"."PaymentBatch"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "ops"."ReconciliationRun" ADD CONSTRAINT "ReconciliationRun_batchId_fkey" FOREIGN KEY ("batchId") REFERENCES "ops"."PaymentBatch"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "ops"."OutboxEvent" ADD CONSTRAINT "OutboxEvent_batchId_fkey" FOREIGN KEY ("batchId") REFERENCES "ops"."PaymentBatch"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "ops"."AiInteractionLog" ADD CONSTRAINT "AiInteractionLog_batchId_fkey" FOREIGN KEY ("batchId") REFERENCES "ops"."PaymentBatch"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "ledger"."LedgerTransaction" ADD CONSTRAINT "LedgerTransaction_batchId_fkey" FOREIGN KEY ("batchId") REFERENCES "ops"."PaymentBatch"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "ledger"."LedgerTransaction" ADD CONSTRAINT "LedgerTransaction_requestId_fkey" FOREIGN KEY ("requestId") REFERENCES "ops"."PaymentRequest"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "ledger"."LedgerTransaction" ADD CONSTRAINT "LedgerTransaction_railTransferId_fkey" FOREIGN KEY ("railTransferId") REFERENCES "ops"."RailTransfer"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "ledger"."LedgerEntry" ADD CONSTRAINT "LedgerEntry_transactionId_fkey" FOREIGN KEY ("transactionId") REFERENCES "ledger"."LedgerTransaction"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "ledger"."LedgerEntry" ADD CONSTRAINT "LedgerEntry_batchId_fkey" FOREIGN KEY ("batchId") REFERENCES "ops"."PaymentBatch"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "ledger"."LedgerEntry" ADD CONSTRAINT "LedgerEntry_requestId_fkey" FOREIGN KEY ("requestId") REFERENCES "ops"."PaymentRequest"("id") ON DELETE SET NULL ON UPDATE CASCADE;
