CREATE TABLE "ops"."ApiClient" (
    "id" TEXT NOT NULL,
    "businessId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "keyId" TEXT NOT NULL,
    "apiKeyHash" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'ACTIVE',
    "scopes" TEXT NOT NULL,
    "allowedIpCidrs" TEXT NOT NULL,
    "signatureSecretHash" TEXT NOT NULL,
    "signatureSecretRef" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "revokedAt" TIMESTAMP(3),
    CONSTRAINT "ApiClient_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "ops"."StepUpChallenge" (
    "id" TEXT NOT NULL,
    "businessId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "batchId" TEXT,
    "action" TEXT NOT NULL,
    "proofHash" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "consumedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "StepUpChallenge_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "ops"."WebhookEndpoint" (
    "id" TEXT NOT NULL,
    "businessId" TEXT NOT NULL,
    "url" TEXT NOT NULL,
    "signingSecretRef" TEXT NOT NULL,
    "enabledEvents" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'ACTIVE',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "disabledAt" TIMESTAMP(3),
    CONSTRAINT "WebhookEndpoint_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "ops"."SecurityEvent" (
    "id" TEXT NOT NULL,
    "businessId" TEXT,
    "actorType" TEXT NOT NULL,
    "actorId" TEXT,
    "action" TEXT NOT NULL,
    "outcome" TEXT NOT NULL,
    "reason" TEXT,
    "ipAddress" TEXT,
    "userAgent" TEXT,
    "requestId" TEXT,
    "detail" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "SecurityEvent_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "ops"."RequestNonce" (
    "id" TEXT NOT NULL,
    "keyId" TEXT NOT NULL,
    "nonce" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "RequestNonce_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "ops"."IdempotencyRecord" (
    "id" TEXT NOT NULL,
    "businessId" TEXT,
    "actorType" TEXT NOT NULL,
    "actorId" TEXT,
    "idempotencyKey" TEXT NOT NULL,
    "route" TEXT NOT NULL,
    "fingerprint" TEXT NOT NULL,
    "statusCode" INTEGER NOT NULL,
    "response" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" TIMESTAMP(3),
    CONSTRAINT "IdempotencyRecord_pkey" PRIMARY KEY ("id")
);

ALTER TABLE "ops"."AuditEvent" ADD COLUMN "actorType" TEXT;
ALTER TABLE "ops"."AuditEvent" ADD COLUMN "actorId" TEXT;
ALTER TABLE "ops"."AuditEvent" ADD COLUMN "ipAddress" TEXT;
ALTER TABLE "ops"."AuditEvent" ADD COLUMN "userAgent" TEXT;
ALTER TABLE "ops"."AuditEvent" ADD COLUMN "requestId" TEXT;
ALTER TABLE "ops"."AuditEvent" ADD COLUMN "outcome" TEXT;
ALTER TABLE "ops"."AuditEvent" ADD COLUMN "reason" TEXT;

CREATE UNIQUE INDEX "ApiClient_keyId_key" ON "ops"."ApiClient"("keyId");
CREATE UNIQUE INDEX "ApiClient_apiKeyHash_key" ON "ops"."ApiClient"("apiKeyHash");
CREATE INDEX "ApiClient_businessId_status_idx" ON "ops"."ApiClient"("businessId", "status");
CREATE UNIQUE INDEX "StepUpChallenge_proofHash_key" ON "ops"."StepUpChallenge"("proofHash");
CREATE INDEX "StepUpChallenge_businessId_userId_action_idx" ON "ops"."StepUpChallenge"("businessId", "userId", "action");
CREATE INDEX "StepUpChallenge_expiresAt_idx" ON "ops"."StepUpChallenge"("expiresAt");
CREATE INDEX "WebhookEndpoint_businessId_status_idx" ON "ops"."WebhookEndpoint"("businessId", "status");
CREATE INDEX "SecurityEvent_businessId_createdAt_idx" ON "ops"."SecurityEvent"("businessId", "createdAt");
CREATE INDEX "SecurityEvent_actorType_actorId_idx" ON "ops"."SecurityEvent"("actorType", "actorId");
CREATE INDEX "SecurityEvent_action_outcome_idx" ON "ops"."SecurityEvent"("action", "outcome");
CREATE UNIQUE INDEX "RequestNonce_keyId_nonce_key" ON "ops"."RequestNonce"("keyId", "nonce");
CREATE INDEX "RequestNonce_expiresAt_idx" ON "ops"."RequestNonce"("expiresAt");
CREATE UNIQUE INDEX "IdempotencyRecord_route_idempotencyKey_key" ON "ops"."IdempotencyRecord"("route", "idempotencyKey");
CREATE INDEX "IdempotencyRecord_businessId_createdAt_idx" ON "ops"."IdempotencyRecord"("businessId", "createdAt");
CREATE INDEX "AuditEvent_businessId_createdAt_idx" ON "ops"."AuditEvent"("businessId", "createdAt");
CREATE INDEX "AuditEvent_actorType_actorId_idx" ON "ops"."AuditEvent"("actorType", "actorId");

ALTER TABLE "ops"."ApiClient" ADD CONSTRAINT "ApiClient_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "ops"."Business"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "ops"."StepUpChallenge" ADD CONSTRAINT "StepUpChallenge_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "ops"."Business"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "ops"."WebhookEndpoint" ADD CONSTRAINT "WebhookEndpoint_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "ops"."Business"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "ops"."SecurityEvent" ADD CONSTRAINT "SecurityEvent_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "ops"."Business"("id") ON DELETE SET NULL ON UPDATE CASCADE;
