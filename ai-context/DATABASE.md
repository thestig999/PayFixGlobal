---
description: "Your schema, relationships, indexing strategy (with notes on data ownership and privacy implications)"
updated: 2026-05-17
---

# Database

## Technology

**PostgreSQL 16** via **Prisma 5** ORM. The schema uses Prisma's `multiSchema` preview feature with two schemas:

- `ops` — all operational tables
- `ledger` — immutable ledger tables (treated as append-only)

Local connection: `postgresql://payfix:payfix@localhost:5432/payfix`

## Entity Relationship Summary

```
Business
 ├── Users (business users and payee users)
 ├── Payees
 │    └── PaymentMethods  (one method per rail per payee)
 ├── PaymentBatches
 │    ├── PaymentRequests
 │    │    └── RailTransfers
 │    ├── AgentRecommendations
 │    ├── PolicyDecisions
 │    ├── ReconciliationRuns
 │    ├── OutboxEvents
 │    └── AiInteractionLogs
 ├── AuditEvents
 ├── ApiClients
 ├── StepUpChallenges
 ├── WebhookEndpoints
 └── SecurityEvents

LedgerTransactions  (ledger schema)
 └── LedgerEntries   (ledger schema)
     (linked to: PaymentBatch, PaymentRequest, RailTransfer)
```

## Table Details

### `Business` (`ops`)
Top-level tenant. `fundingBalance` in integer cents. `riskTier` defaults to `"standard"`.

### `User` (`ops`)
Can be a business user (has `businessId`) or a payee portal user (has `payeeId`). `role`: one of `PAYER_ADMIN | APPROVER | FINANCE_OPS | SUPPORT`.

### `Payee` (`ops`)
Belongs to a `Business`. Key fields:
- `verification`: `"verified" | "unverified" | "pending"` — controls high-value and rail eligibility
- `riskScore`: integer 0–100; `>= 65` triggers review, `>= 85` blocks
- `sanctionsClear`: boolean — `false` blocks all payouts
- `amlPotentialMatch`: boolean — triggers mandatory manual review
- `preferredRail`: default rail for new requests

### `PaymentMethod` (`ops`)
One per rail per payee. `token` stores an opaque tokenized account reference (not raw account numbers). `metadata` is a JSON string.

### `PaymentBatch` (`ops`)
Groups multiple `PaymentRequest` records. `status` state machine: see `WORKFLOW.md`.
`totalAmount` and `currency` are denormalized at creation time.

### `PaymentRequest` (`ops`)
Single payout instruction within a batch. `idempotencyKey` is unique — prevents duplicate submission.
- `selectedRail`: set during analysis/routing
- `reconciliationStatus`: independent from `status`; tracks matching against rail/ledger state

### `RailTransfer` (`ops`)
Created when a request is submitted. `externalRef` is unique (mock ref in demo; real rail ref in production). `status`: `QUEUED | SUBMITTED | SETTLED | FAILED`.

### `AgentRecommendation` (`ops`)
Stored output from agent runtime. `payload` is a JSON string. Cleared and re-inserted on each analyze run.

### `PolicyDecision` (`ops`)
Stored output from policy engine. `rules` is a JSON string of the full evaluation context. Cleared and re-inserted on each analyze run.

### `AuditEvent` (`ops`)
Append-only. Every significant action produces an `AuditEvent` in the same DB transaction. Indexed on `(businessId, createdAt)` and `(actorType, actorId)`.

### `ApiClient` (`ops`)
Machine-to-machine auth credentials. `apiKeyHash` (SHA-256 + pepper), `signatureSecretHash`. `allowedIpCidrs` and `scopes` are JSON arrays stored as strings.

### `StepUpChallenge` (`ops`)
One-time challenge for step-up auth on sensitive operations. `proofHash` is unique; `consumedAt` marks it as used. Auto-expires via `expiresAt`.

### `WebhookEndpoint` (`ops`)
Registered outbound webhook targets per business. `signingSecretRef` is a KMS/env reference.

### `SecurityEvent` (`ops`)
High-signal security log (auth denials, IP blocks, scope violations). `detail` is a JSON column. Indexed on `(action, outcome)` for SIEM queries.

### `RequestNonce` (`ops`)
One-time nonces for request signature replay prevention. Indexed on `expiresAt` for TTL cleanup.

### `IdempotencyRecord` (`ops`)
Stores full JSON responses for idempotent replay. Unique on `(route, idempotencyKey)`.

### `ReconciliationRun` (`ops`)
Summary of each reconciliation pass: `matchedCount`, `exceptionCount`, `status` (`MATCHED | EXCEPTIONS`).

### `OutboxEvent` (`ops`)
Transactional outbox for domain events. `status`: `PENDING | PUBLISHED | FAILED`. Indexed on `(status, createdAt)` for the outbox processor.

### `AiInteractionLog` (`ops`)
Audit record of every agent run. Stores redacted input/output snapshots and the governing policy version. Never stores raw PII.

### `LedgerTransaction` (`ledger`)
Immutable journal header. `idempotencyKey` unique — prevents duplicate posting. `eventType`: `PAYER_FUNDS_PLATFORM_WALLET | PAYOUT_APPROVED | PAYOUT_SUBMITTED | PAYOUT_SETTLED | FEE_CHARGED | ACH_RETURN | ADJUSTMENT`. Indexed on `(batchId, eventType)`, `requestId`, `railTransferId`, `externalRef`.

### `LedgerEntry` (`ledger`)
Immutable ledger line. `direction`: `DEBIT | CREDIT`. `account`: one of `cash | payer_liability | payee_payable | rail_clearing | payer_fee_expense | platform_revenue | rail_receivable | adjustment_clearing`. Indexed on `transactionId` and `account`.

## Indexing Strategy

| Table | Indexes |
| --- | --- |
| `AuditEvent` | `(businessId, createdAt)`, `(actorType, actorId)` |
| `ApiClient` | `(businessId, status)` |
| `StepUpChallenge` | `(businessId, userId, action)`, `(expiresAt)` |
| `WebhookEndpoint` | `(businessId, status)` |
| `SecurityEvent` | `(businessId, createdAt)`, `(actorType, actorId)`, `(action, outcome)` |
| `RequestNonce` | `(expiresAt)` |
| `IdempotencyRecord` | `(businessId, createdAt)` |
| `OutboxEvent` | `(status, createdAt)`, `(eventType)` |
| `AiInteractionLog` | `(batchId, createdAt)` |
| `LedgerTransaction` | `(batchId, eventType)`, `(requestId)`, `(railTransferId)`, `(externalRef)` |
| `LedgerEntry` | `(transactionId)`, `(account)` |

## Privacy Implications

- **No raw PII in ledger** — `AiInteractionLog.redaction` records what was stripped before logging
- **Payment method tokens** — stored as opaque tokens, never raw account numbers
- **`ApiClient.apiKeyHash`** — SHA-256 + server-side pepper; key value never stored
- **Amounts** — integer cents in all tables; no implicit float rounding
- **`AuditEvent.ipAddress` / `userAgent`** — present for SIEM use; should be handled under data retention policy in production

## Migrations

Located in `prisma/migrations/`. Three initial migrations:
1. `20260516000000_local_first_v1` — core operational schema
2. `20260516010000_agentic_guardrails` — agent/policy tables and AI logging
3. `20260516010000_security_model` — security tables (ApiClient, StepUpChallenge, WebhookEndpoint, SecurityEvent, RequestNonce, IdempotencyRecord)

Run migrations: `npm run db:migrate`  
Push schema without migrations (local dev): `npm run db:push`
