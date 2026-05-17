---
description: "System design, component interactions, data flow"
updated: 2026-05-17
related:
- ai-context/API.md
- ai-context/BUSINESS_OVERVIEW.md
---

# Architecture

## Guiding Principle

Strict separation between **advisory intelligence** (agents) and **authoritative mutation** (deterministic services). Agents never touch the database or initiate fund movements. Policy, Orchestrator, Ledger, and Temporal workflows are the only components that can change money-moving state.

## Layer Map

```
Browser / API Client
    │
    ▼
Next.js App Router  (app/)
    ├── Payer Dashboard     app/page.tsx
    ├── Ops Console         app/ops/page.tsx
    └── API Routes          app/api/**
            │  (thin starters — validate auth, enqueue Temporal workflow)
            ▼
    Temporal Client  (lib/workflows/client.ts)
            │
            ▼
    Temporal Worker  (lib/workflows/worker.ts)
    └── Workflow definitions  (lib/workflows/payment-workflows.ts)
        └── Activities          (lib/workflows/activities.ts)
                │  (call into orchestrator)
                ▼
        Payment Orchestrator  (lib/server/orchestrator.ts)
        ├── Agent Runtime     (lib/agents/runtime.ts)
        ├── Policy Engine     (lib/domain/policy.ts)
        ├── Rail Router       (lib/domain/rails.ts)
        ├── Ledger            (lib/domain/ledger.ts)
        └── Prisma            (lib/server/prisma.ts)
                │
                ▼
        PostgreSQL  (schemas: ops, ledger)
        Redis       (Temporal persistence + workflow locks)
```

## Component Responsibilities

### Next.js App (`app/`)
- Renders payer dashboard and ops console with server components + `fetch` in RSCs
- API routes are intentionally thin: authenticate, validate, enqueue Temporal workflow, return 202
- No business logic lives in API routes

### Temporal (`lib/workflows/`)
- **`payment-workflows.ts`** — workflow definitions; each wraps a single activity with retry/timeout config (2 min, 3 attempts, 2 s initial interval)
- **`activities.ts`** — Temporal activities that call into `orchestrator.ts`
- **`worker.ts`** — registers workflows and activities; connects to Temporal server on `localhost:7233`
- **`client.ts`** — thin `startPaymentWorkflow()` helper used by API routes

### Payment Orchestrator (`lib/server/orchestrator.ts`)
Central coordinator for all state-mutating operations. Every function runs inside a Prisma `$transaction`:
- `analyzeBatch` — runs agents + policy, updates request statuses, saves recommendations + decisions, logs AI interaction, enqueues outbox event
- `approveBatch` — re-validates policy, sets APPROVED, posts funding + approval ledger transactions
- `submitBatch` — routes each request to a rail, submits mock transfers, posts ledger transactions, handles fallback rail
- `reconcileBatch` — marks submitted transfers as SETTLED, computes MATCHED/EXCEPTION status, creates `ReconciliationRun`
- `simulateAchReturn` — posts ACH return ledger transaction, marks transfer/request as RETURNED
- `postManualAdjustment` — posts freeform debit/credit ledger transaction, marks as ADJUSTED

### Agent Runtime (`lib/agents/runtime.ts`)
12 deterministic agents, each implementing `run(batch: BatchSnapshot): AgentRecommendationInput[]`:
1. **Intake Agent** — validates required fields, detects duplicate idempotency keys
2. **Payee Identity & Eligibility Agent** — checks profile completeness, verification, eligible rails
3. **Compliance Agent** — evaluates sanctions, AML, payment purpose, tax classification
4. **Risk & Fraud Agent** — evaluates risk score tiers (`LOW/MEDIUM/HIGH`), fraud signals
5. **Rail Eligibility Agent** — quotes all rails, selects best eligible rail
6. **Cost & Speed Optimization Agent** — recommends lowest-fee + fastest rail
7. **Funding & Liquidity Agent** — checks `totalAmount <= fundingBalance`
8. **Payment Execution Agent** — advisory only; delegates to orchestrator (never mutates)
9. **Exception & Retry Agent** — surfaces failed/returned transfers for human review
10. **Notification Agent** — lists lifecycle notification events (delivery not implemented)
11. **Reconciliation Agent** — surfaces unsettled/exception transfers for reconciliation
12. **Support Intelligence Agent** — prepares support context from policy/rail/audit state

All agent output is Zod-validated against `recommendationSchema`. LLM narratives (when `OPENAI_API_KEY` is set) are separately validated and restricted to `action: "no_action"`.

### Policy Engine (`lib/domain/policy.ts`)
Pure functions — no I/O, no side effects:
- `evaluatePaymentRequest(batch, requestId)` → `PolicyDecisionInput`
- `evaluateBatch(batch)` → `PolicyDecisionInput`
Outcomes: `APPROVED | NEEDS_APPROVAL | BLOCKED`
Manual review triggers are deterministic constants from `guardrails.ts`.

### Rail Router (`lib/domain/rails.ts`)
- 9 rail profiles with country/currency eligibility, max amounts, fee structures, ETA
- `routePaymentRail()` — walks eligibility steps, selects preferred or fallback rail
- `submitMockTransfer()` — deterministic mock: instant rails settle immediately, ACH/Stripe submit only
- Fallback order per rail (e.g., `VENMO → PAYPAL → ACH`)

### Ledger (`lib/domain/ledger.ts`)
Pure functions returning `LedgerTransactionInput` objects (validated to balance before return):
- `payerFundingTransaction`, `payoutApprovalTransaction`, `payoutSubmissionTransaction`, `payoutSettlementTransaction`, `feeChargeTransaction`, `achReturnTransaction`, `manualAdjustmentTransaction`

### Security (`lib/server/security/`)
- `auth.ts` — OIDC JWT, API key, local bearer (dev), demo (no-auth local)
- `config.ts` — `strictSecurityEnabled()` gate (auto-true in production)
- `idempotency.ts` — `runIdempotentJson()` wrapper; stores response in `IdempotencyRecord`
- `signed-requests.ts` — HMAC-SHA256 request signature verification
- `tokenization.ts` — payment method token handling
- `ip.ts` — CIDR allowlist checks
- `webhooks.ts` — outbound webhook signing

## Data Flow: Batch Lifecycle

```
POST /api/payment-batches           → creates DRAFT batch + requests
POST /api/payment-batches/:id/analyze  → Temporal workflow → analyzeBatch()
                                          agents recommend, policy decides
                                          → APPROVED | NEEDS_APPROVAL | BLOCKED
POST /api/payment-batches/:id/approve  → Temporal workflow → approveBatch()
                                          posts funding + approval ledger txns
                                          → APPROVED
POST /api/payment-batches/:id/submit   → Temporal workflow → submitBatch()
                                          routes rail, submits mock transfer
                                          posts submission + fee + settlement txns
                                          → SUBMITTED | SETTLED | FAILED
POST /api/reconciliation             → Temporal workflow → reconcileBatch()
                                          matches transfer status ↔ ledger
                                          → RECONCILED | EXCEPTIONS
```

## Database Schemas
- `ops` schema: all operational tables (Business, Payee, PaymentBatch, etc.)
- `ledger` schema: append-only `LedgerTransaction` + `LedgerEntry` tables

## Infrastructure (Local Docker Compose)
- **PostgreSQL 16** — primary datastore
- **Redis 7** — Temporal backend + workflow locking
- **Temporal 1.25** — durable workflow orchestration
- **Temporal UI 2.31** — workflow inspection at `localhost:8080`
