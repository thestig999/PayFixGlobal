---
description: "PayFix Global project summary — what it is, what it does, and what is missing"
updated: 2026-05-17
---

# PayFix Global — Project Summary

**PayFix Global** is an agent-assisted business disbursements platform MVP that demonstrates how AI payout agents can advise on payment batches while deterministic services retain full authority over all money-moving decisions.

## What It Does

- Companies (payers) create batches of payment requests to send money to payees (vendors, contractors, etc.)
- **12 deterministic AI agents** analyze each batch: intake validation, compliance screening, risk scoring, rail eligibility, cost optimization, funding checks, and more
- A **Policy Engine** evaluates every request against hard-coded compliance rules and produces `APPROVED / NEEDS_APPROVAL / BLOCKED` outcomes
- A **Rail Router** selects from 9 payment rails (ACH, PayPal, Venmo, Cash App, Visa Direct, Mastercard Send, IACH, Wire, Stripe) with automatic fallback
- **Temporal workflows** ensure durable, deduplicated execution — one button click cannot produce two payouts
- A **double-entry ledger** records every payment lifecycle event as immutable balanced journal transactions
- **Reconciliation, ACH returns, and manual adjustments** are all first-class, audited operations

## Tech Stack

Next.js 16 (App Router) · TypeScript · Prisma + PostgreSQL · Temporal · Redis · Zod · `jose` · Docker Compose

## Core Design Principle

Agents are advisory only. They classify, flag, recommend, and explain — but they never write to the database, submit transfers, or override compliance blocks. The Policy Engine, Orchestrator, Ledger, and Temporal workflows are the only components that can change money-moving state.

## Key Components

| Component | Location | Role |
| --- | --- | --- |
| Payer Dashboard | `app/page.tsx` | Batch management, agent recommendations, policy decisions |
| Ops Console | `app/ops/page.tsx` | Ledger journal, reconciliation, audit events, returns/adjustments |
| API Routes | `app/api/` | Thin Temporal workflow starters; authentication and validation only |
| Agent Runtime | `lib/agents/runtime.ts` | 12 deterministic agents producing Zod-validated recommendations |
| Policy Engine | `lib/domain/policy.ts` | Pure-function compliance and approval evaluation |
| Rail Router | `lib/domain/rails.ts` | 9-rail eligibility, quoting, fallback selection, mock submission |
| Ledger | `lib/domain/ledger.ts` | Balanced double-entry transaction builders |
| Orchestrator | `lib/server/orchestrator.ts` | All state-mutating payment operations inside DB transactions |
| Temporal Workflows | `lib/workflows/` | Durable, retryable, idempotent payment workflow execution |
| Security | `lib/server/security/` | OIDC/API key auth, RBAC, step-up, idempotency, request signing |

## What's Missing / Needs Work

| Item | Where Documented |
| --- | --- |
| **`.env.example` file** — referenced in README but not in the repo | `TROUBLESHOOTING.md` |
| **OpenAPI specs are empty** — `openapi/internal-api.yaml` and `openapi/public-api.yaml` are blank stubs | `API.md`, `THIRD_PARTY_INTEGRATIONS.md` |
| **Outbox processor not implemented** — events enqueue but are never delivered to webhooks | `THIRD_PARTY_INTEGRATIONS.md`, `DEPLOYMENT.md` |
| **No CI/CD pipeline** — no automated type-check / test / build gating | `DEPLOYMENT.md` |
| **LLM narrative is a stub** — `OPENAI_API_KEY` enables a hardcoded mock, not a real OpenAI call | `TROUBLESHOOTING.md` |
| **No real rail adapters** — all transfers are mock; production requires provider SDK integration | `THIRD_PARTY_INTEGRATIONS.md` |
| **No UI component tests** — no Testing Library or jsdom setup | `TESTING.md` |
| **No Temporal worker integration tests** — worker connection is not tested | `TESTING.md` |
| **Nonce/Idempotency TTL cleanup** — tables grow indefinitely without a scheduled cleanup job | `DEPLOYMENT.md`, `TROUBLESHOOTING.md` |
| **Production secret rotation** — demo peppers/secrets must be replaced before any real deployment | `DEPLOYMENT.md`, `SECURITY_STANDARDS.md` |
| **OIDC not wired to a real provider** — production auth is stubbed in dev | `THIRD_PARTY_INTEGRATIONS.md` |

