---
description: "Non-technical business goals, user personas, revenue model, competitive advantages"
updated: 2026-05-17
---

# Business Overview

## What PayFix Global Does

PayFix Global is a **business disbursements platform** that allows companies (payers) to send money to vendors, contractors, employees, and other payees across multiple payment rails. It is purpose-built for operational control: every payout goes through compliance screening, risk evaluation, policy approval, and ledger recording before funds move.

## Problem Statement

Business payout operations are error-prone:
- High-value or unusual payouts require human review but often lack clear escalation paths
- Duplicate payout prevention requires careful idempotency management
- Multiple payment rails (ACH, wire, instant, wallet) have different eligibility rules, fees, and risk profiles
- Compliance obligations (sanctions screening, AML, tax classification) must be enforced — not just documented
- Reconciliation between bank/rail records and internal ledgers is manual and fragile

PayFix addresses each of these with deterministic, audited controls rather than hoping prompts or process docs are followed.

## Business Model (Demo / MVP Context)

- **Platform fee per payout** — each rail transfer charges a base fee plus basis points (captured as `FEE_CHARGED` ledger events)
- **Float / prefunding** — payers fund a platform wallet; PayFix holds the balance until payouts are approved and submitted
- **White-label / embedded** — architecture is designed to be embedded in finance portals or offered as a standalone payout service

## Target Customers

- Mid-market and enterprise businesses disbursing to contractors, gig workers, vendors, partners
- Finance teams needing auditability and dual-control approval workflows
- Companies in regulated industries (fintech, healthcare, legal) where payout compliance is non-negotiable

## Competitive Advantages

| Capability | Description |
| --- | --- |
| **Agent-assisted, not agent-controlled** | AI explains and flags without autonomously moving money — regulators and finance ops teams can trust it |
| **Deterministic policy engine** | Rules are code constants, not prompt text — audit-safe and testable |
| **9-rail support** | ACH, PayPal, Venmo, Cash App, Visa Direct, Mastercard Send, International ACH, Wire, Stripe — single API surface |
| **Immutable double-entry ledger** | Every payout lifecycle event produces balanced journal entries — reconciliation is first-class |
| **Temporal-backed workflows** | Durable, retryable, deduplicated — one payment button click cannot produce two payouts |
| **Full audit trail** | Every actor, action, and outcome is recorded in `AuditEvent` and `SecurityEvent` tables |

## Key Business Workflows

See `WORKFLOW.md` for full state machines.

1. **Batch creation** — payer creates a batch of payment requests targeting selected payees
2. **Analysis** — 12 agents analyze the batch; policy engine produces `APPROVED/NEEDS_APPROVAL/BLOCKED` decisions
3. **Approval** — human approver reviews flagged payments; ledger records funding reservation and payout approval
4. **Submission** — orchestrator routes each request to the optimal rail and submits mock transfers
5. **Reconciliation** — finance ops matches rail transfer outcomes to ledger state; exceptions surface for review
6. **Returns & adjustments** — ACH returns and manual ledger corrections are supported with full audit trails

## Compliance Obligations (Enforced in Code)

- Sanctions screening (`sanctionsClear` on every payee)
- AML potential match flagging (`amlPotentialMatch`)
- High-value wire dual approval (`HIGH_VALUE_AMOUNT_CENTS = $100,000`)
- Risk score gating (`RISK_REVIEW_SCORE = 65`, `RISK_BLOCK_SCORE = 85`)
- New destination verification window (`NEW_DESTINATION_WINDOW_DAYS = 7`)
- International high-risk corridor controls (`MANUAL_REVIEW_RAILS: WIRE, IACH`)
- Payment purpose required for every request
