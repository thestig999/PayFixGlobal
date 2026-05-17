---
description: "Test structure, coverage expectations, testing patterns"
updated: 2026-05-17
---

# Testing

## Test Runner

**Vitest** (`vitest.config.ts`). Run all tests: `npm test` (alias for `vitest run`).

## Test Files

All tests live in `tests/`. Helper factories in `tests/helpers.ts`.

| File | What It Covers |
| --- | --- |
| `agents.test.ts` | Agent runtime: all 12 agents present, schema validation, guardrail enforcement |
| `policy.test.ts` | Policy engine: APPROVED / NEEDS_APPROVAL / BLOCKED outcomes for all rule branches |
| `rails.test.ts` | Rail eligibility quoting, routing, fallback selection, mock transfer submission |
| `ledger.test.ts` | Double-entry ledger builder: balanced transactions, event types, assertion behavior |
| `orchestrator-flow.test.ts` | Orchestrator integration: analyze → approve → submit flow in-memory |
| `security.test.ts` | Auth, RBAC, step-up, idempotency, request signing |
| `v1-infra.test.ts` | Infrastructure layer: Prisma queries, snapshots, outbox, AI logging |

## Test Helpers (`tests/helpers.ts`)

- `makeBatch(requests?)` — builds a valid `BatchSnapshot` with sensible defaults
- `makeRequest(overrides?)` — builds a valid `PaymentRequestSnapshot`; supports overrides for payee, amount, rail, transfers, etc.

These helpers create in-memory snapshots — no database required for domain tests.

## Coverage Expectations

| Area | Expected Coverage |
| --- | --- |
| `lib/domain/` | All public functions tested; all policy branches covered |
| `lib/agents/runtime.ts` | All 12 agents triggered; schema validation confirmed; guardrail rejection confirmed |
| `lib/server/orchestrator.ts` | Full analyze→approve→submit flow; returns; adjustments |
| `lib/server/security/` | Auth paths, RBAC, step-up, idempotency, request signing |
| API routes | Not unit tested — tested via orchestrator flow tests |

## Testing Patterns

### Domain tests are pure
Tests for `lib/domain/` import only from `lib/domain/` and `tests/helpers.ts`. No Prisma, no fetch, no side effects. These tests run fast and in parallel.

### Agent guardrail tests
Critical invariants tested explicitly:
- `canMutateMoneyMovement` is never `true` in any agent payload
- `Payment Execution Agent` always returns `action: "submit_via_orchestrator"` (never submits itself)
- LLM narratives with payment actions are rejected (`parseLlmNarrative()` returns `null`)
- Blocked policy outcomes cannot be bypassed by agent recommendations

### Ledger tests
- Every ledger builder function produces a balanced transaction (debit sum = credit sum)
- `assertBalancedTransaction()` throws on unbalanced entries
- Idempotency keys are deterministic and stable for the same input

### Policy tests
All branching conditions covered:
- Sanctions block
- AML flag → NEEDS_APPROVAL
- Risk score tiers (LOW / MEDIUM / HIGH)
- High-value amount threshold
- New destination detection
- International high-risk corridor
- Insufficient funding
- Rail routing blocked

### Rail tests
- Preferred rail selected when eligible
- Fallback rail selected when preferred is ineligible
- Mock transfer: instant rails settle immediately; ACH submits only
- Elevated-risk payee mock-fails non-WIRE rails

## What Is Not Tested (Gaps)

- UI components (no component tests)
- Temporal worker integration (no worker integration tests)
- Real database queries via Prisma (orchestrator tests mock or use the in-memory snapshot pattern)
- API route layer (thin starters; tested via orchestrator flow tests only)
- OpenAPI spec contract tests (specs are currently empty)

## Running Tests

```bash
npm test            # run all tests once
npx vitest          # watch mode
npx vitest run --reporter=verbose   # verbose output
```
