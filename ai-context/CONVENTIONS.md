---
description: "Code style, naming patterns, folder structure conventions"
updated: 2026-05-17
---

# Conventions

## Language & Runtime

- **TypeScript** everywhere — strict mode (`tsconfig.json`)
- **Node.js 20+**
- **Next.js App Router** — server components by default; `"use client"` only when needed

## Folder Structure

```
app/              Next.js App Router pages and API routes
  api/            REST API routes (thin Temporal starters)
  ops/            Operations console page
  payee/          Payee management page
components/       React client components (actions, forms, badges)
lib/
  agents/         Agent runtime (runtime.ts)
  domain/         Pure business logic — no I/O
    contracts.ts  (external contract types, if any)
    guardrails.ts Policy constants and helper predicates
    ledger.ts     Pure ledger transaction builders
    payee-options.ts Rail option helpers
    policy.ts     Batch and request policy evaluation
    rails.ts      Rail profiles, routing, quoting, mock submission
    types.ts      All shared TypeScript types and Zod schemas
  server/         Server-only modules — Prisma, orchestrator, security
    security/     Auth, RBAC, idempotency, signing, tokenization
  workflows/      Temporal workflow definitions, activities, client, worker
openapi/          OpenAPI spec stubs (currently empty)
prisma/           Schema, seed, migrations
tests/            Vitest test suite
ai-context/       Living documentation for this project
```

## Naming Conventions

| Pattern | Convention |
| --- | --- |
| Files | `kebab-case.ts` |
| React components | `PascalCase.tsx` |
| Functions | `camelCase` |
| Types and interfaces | `PascalCase` |
| Constants (module-level) | `SCREAMING_SNAKE_CASE` |
| Database IDs | `cuid()` via Prisma |
| Idempotency keys | Colon-separated compound keys: `${base}:${event}:${ref}` |
| Temporal workflow IDs | `payfix-${action}-${batchId}-${Date.now()}` |

## Domain Layer Rules

- `lib/domain/` contains **pure functions only** — no Prisma, no fetch, no side effects
- Domain functions are tested independently (see `tests/`)
- All agent output must pass `recommendationSchema.parse()` before use
- All ledger transactions are validated to balance (debit sum = credit sum) before being returned — `assertBalancedTransaction()` throws if not

## Server Layer Rules

- `lib/server/` modules may import from `lib/domain/` but not vice versa
- Orchestrator functions always wrap mutations in `prisma.$transaction()`
- Every money-moving transition must produce an `AuditEvent` inside the same transaction
- Every money-moving transition must enqueue an `OutboxEvent` inside the same transaction

## API Route Rules

- API routes must authenticate first, then validate input, then start a Temporal workflow (or for reads: query directly)
- Routes return `202 Accepted` for all workflow-based mutations
- Routes must call `securityErrorResponse(error)` in the catch block
- Routes that mutate state must call `runIdempotentJson()` or explicitly handle `Idempotency-Key`

## Agent Guardrail Rules

Never write agent code that:
- Calls Prisma or any database client
- Calls `submitMockTransfer` or any transfer function
- Sets `canMutateMoneyMovement: true` in payload
- Returns an `action` other than `no_action` from an LLM narrative path
- Bypasses `recommendationSchema.parse()` validation

## TypeScript Patterns

- Prefer `type` over `interface` for domain shapes
- `as const` on enum-like arrays so union types can be derived
- `z.infer<typeof schema>` for Zod-derived types
- No `any` — use `unknown` and narrow
- Amounts are always **integer cents** (`number`) — conversion in `formatMoney()` in `types.ts`

## Testing Conventions

See `TESTING.md`. Tests use Vitest. No test should import from `lib/server/` — domain tests are pure.

## CSS Conventions

- Plain CSS in `app/globals.css`
- BEM-ish class names: `.button`, `.button.secondary`, `.badge`, `.badge.warn`, etc.
- No CSS-in-JS, no Tailwind
