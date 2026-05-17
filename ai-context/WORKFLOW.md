---
description: "Business workflows, state machines, decision trees (how users move through the system; where revenue is captured; what drives engagement)"
updated: 2026-05-17
---

# Workflows

## Batch Status State Machine

```
DRAFT
  │
  ├─[analyze]─▶ ANALYZING
  │                  │
  │         ┌────────┼──────────┐
  │         ▼        ▼          ▼
  │      BLOCKED  NEEDS_APPROVAL  APPROVED
  │                  │              │
  │            [human approve]      │
  │                  └──────────────┤
  │                                 ▼
  │                              APPROVED
  │                                 │
  │                           [submit]
  │                                 │
  │              ┌──────────────────┼──────────────┐
  │              ▼                  ▼               ▼
  │           FAILED           SUBMITTED         SETTLED
  │                                │
  │                          [reconcile]
  │                                │
  │                   ┌────────────┤
  │                   ▼            ▼
  │              RECONCILING    SETTLED
  │                   │
  │                   ▼
  │              RECONCILED
  │
  └─[batch partially settles]─▶ PARTIALLY_SETTLED
```

Governed by `orchestrator.ts`. Terminal states: `BLOCKED`, `FAILED`, `RECONCILED`.

---

## Payment Request Status State Machine

```
DRAFT
  │
  ├─[analyze]─▶ ANALYZED | NEEDS_APPROVAL | BLOCKED
  │
  ├─[approve]─▶ APPROVED
  │
  ├─[submit]─▶ SUBMITTED | SETTLED | FAILED
  │
  └─[reconcile]─▶ RECONCILED
```

`reconciliationStatus` is tracked independently:
```
UNRECONCILED → MATCHED | EXCEPTION | RETURNED | ADJUSTED
```

---

## Primary User Workflows

### 1. Payer: Create and Submit a Batch

| Step | Actor | Action | System Response |
| --- | --- | --- | --- |
| 1 | Payer Admin | `POST /api/payment-batches` | Batch created in `DRAFT`; payment requests auto-generated |
| 2 | Payer Admin | Click **Analyze** | `POST /api/payment-batches/:id/analyze` → Temporal workflow starts |
|   | System | Agents run + policy evaluates | Batch transitions to `APPROVED`, `NEEDS_APPROVAL`, or `BLOCKED` |
| 3 | Approver | Review flagged payments + Click **Approve** | `POST /api/payment-batches/:id/approve` → funding + approval ledger txns posted |
| 4 | Payer Admin | Click **Submit** | `POST /api/payment-batches/:id/submit` → rail transfer created, submission/fee/settlement ledger txns posted |
| 5 | Finance Ops | Click **Reconcile** | `POST /api/reconciliation` → submitted transfers marked SETTLED, reconciliation run created |

---

### 2. Finance Ops: Simulate ACH Return

| Step | Actor | Action | System Response |
| --- | --- | --- | --- |
| 1 | Finance Ops | Select ACH transfer in ops console | Shows return action if transfer is `SUBMITTED` or `SETTLED` |
| 2 | Finance Ops | Click **Simulate Return** | `POST /api/payment-batches/:id/returns` → `ACH_RETURN` ledger txn posted; transfer and request marked `RETURNED` |

Only ACH transfers in `SUBMITTED` or `SETTLED` status can be returned.

---

### 3. Finance Ops: Post Manual Adjustment

| Step | Actor | Action | System Response |
| --- | --- | --- | --- |
| 1 | Finance Ops | Open batch in ops console | Adjustment form available for any batch with a request/transfer |
| 2 | Finance Ops | Enter debit account, credit account, amount, memo | Validates debit ≠ credit; idempotency key auto-generated if not provided |
| 3 | Finance Ops | Submit | `POST /api/payment-batches/:id/adjustments` → balanced `ADJUSTMENT` ledger txn posted; request/transfer marked `ADJUSTED` |

---

### 4. Payer Admin: Add Payee Payment Method

| Step | Actor | Action | System Response |
| --- | --- | --- | --- |
| 1 | Payer Admin | Open payee page | Lists current payment methods by rail |
| 2 | Payer Admin | Fill `AddPaymentMethodForm` (rail, token, country, currency) | `POST /api/payees/:id/payment-methods` → new `PaymentMethod` created |
|   | System | — | New method becomes eligible for future routing |

---

## Where Revenue is Captured

Revenue is captured in the ledger as `FEE_CHARGED` events:
- `payer_fee_expense` (DEBIT) — charged to the payer
- `platform_revenue` (CREDIT) — captured by PayFix

Fees are calculated per rail: `baseFee + ceil(amount * basisPoints / 10000)` cents.

| Rail | Base Fee | Basis Points | Example Fee on $10,000 |
| --- | --- | --- | --- |
| ACH | $0.25 | 0 | $0.25 |
| Wire | $25.00 | 0.10% | $35.00 |
| Visa Direct | $0.75 | 1.10% | $11.75 |
| PayPal | $0.49 | 0.90% | $9.49 |
| Stripe | $0.30 | 0.95% | $9.80 |

---

## Agent Decision Flow (Per Analysis Run)

```
BatchSnapshot (normalized, no PII)
  │
  ├─▶ 12 Deterministic Agents (run in parallel)
  │     Each returns AgentRecommendationInput[]
  │     Validated by recommendationSchema.parse()
  │
  ├─▶ [Optional] LLM Narrative Agent
  │     Must be action: "no_action"
  │     Validated by zodNarrative (stricter schema)
  │
  ├─▶ Policy Engine
  │     evaluatePaymentRequest() × N requests
  │     evaluateBatch()
  │     Returns: APPROVED | NEEDS_APPROVAL | BLOCKED
  │
  └─▶ Stored in DB (recommendations + decisions)
      Batch status updated
      AuditEvent + OutboxEvent created
```

Policy is always re-evaluated at the point of approval and submission — agent recommendations do not directly change batch state.

---

## Compliance Decision Tree (Per Request)

```
Is payee sanctions clear?
  NO → BLOCKED (sanctionsClear = false)
  YES ↓

Is payment purpose present?
  NO → BLOCKED (purpose required)
  YES ↓

Is payee risk score ≥ 85?
  YES → BLOCKED (RISK_BLOCK_SCORE)
  NO ↓

Is amount > $500,000 and payee unverified?
  YES → BLOCKED (large payment requires verified payee)
  NO ↓

Any manual review reasons?
  YES → NEEDS_APPROVAL
  NO → APPROVED
```

Manual review reasons (any one triggers `NEEDS_APPROVAL`):
- Amount ≥ $100,000 (`HIGH_VALUE_AMOUNT_CENTS`)
- Rail is WIRE or IACH (`MANUAL_REVIEW_RAILS`)
- Amount ≥ $100,000 AND payment method age ≤ 7 days
- `amlPotentialMatch = true`
- ≥ 2 failed transfers
- High-risk international corridor (WIRE/IACH to high-risk countries)
- Risk score ≥ 65 (`RISK_REVIEW_SCORE`)
- Rail routing outcome is `NEEDS_APPROVAL`
- Batch total ≥ $250,000 (`BATCH_REVIEW_AMOUNT_CENTS`)

