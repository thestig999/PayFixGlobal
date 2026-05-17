---
description: "Security requirements and constraints (do not modify)"
updated: 2026-05-17
owner: send-team
---

# Security Standards

> **Do not modify these rules.** They define inviolable constraints for the entire codebase. Any code change that violates these standards must be blocked.

## Authentication

- All API routes must call `authenticateRequest()` before reading any request body or query params
- In production (`NODE_ENV=production` or `REQUIRE_STRICT_SECURITY=true`), the demo actor is **never** granted; all requests must carry valid credentials
- Supported auth methods: OIDC JWT (`Authorization: Bearer`), API key (`x-api-key`), local bearer (dev only)
- API keys are stored as `SHA-256(key + pepper)` — the raw key is never persisted
- OIDC tokens are verified against `OIDC_JWKS_URL` with issuer + audience validation via `jose`

## Authorization

- Role-based access control (RBAC) enforced via `requireRole()` — user roles: `PAYER_ADMIN | APPROVER | FINANCE_OPS | SUPPORT`
- API scope enforcement via `requirePermission()` — scopes: `payments:read | payments:create | payments:analyze | payments:submit | payments:adjust | payments:return | payments:reconcile | payees:payment-methods:create`
- Step-up authentication required for high-risk operations (`requireStepUp()`); challenges are single-use and time-limited
- IP allowlist enforced for API clients — checked before any business logic

## Agent Guardrails (Non-Negotiable)

**Agents are advisory only. Agents must never:**
- Write to any database
- Call any function that submits, approves, retries, cancels, or mutates money movement
- Override compliance blocks (sanctions, AML)
- Approve sanctioned payees
- Change payee destinations without human confirmation
- Increase payment limits
- Disable security controls
- Retry indefinitely
- Create new funding sources
- Approve high-risk wires without human review
- Set `canMutateMoneyMovement: true` in recommendation payload
- Return an `action` other than `no_action` from any LLM path

LLM narratives are validated through a separate stricter schema (`zodNarrative`) that rejects any `action` except `"no_action"`.

All agent output is validated by `recommendationSchema.parse()` before storage — invalid output throws, it is never silently dropped.

## Human Approval Requirements

The following situations **must** require human approval before payment is released (enforced as deterministic constants in `guardrails.ts`):

1. High-value payouts (≥ $100,000)
2. High-value payouts to new payee destinations (method age ≤ 7 days)
3. Sanctions or AML potential matches
4. Repeated failed payout attempts (≥ 2 failures)
5. Unusual payer batch behavior (batch total ≥ $250,000)
6. International high-risk corridors (WIRE or IACH to high-risk destination countries)
7. Risk score threshold breach (payee risk score ≥ 65)

These are code constants, not configuration — they cannot be overridden by request parameters or agent output.

## Idempotency

- All mutation API routes must use `runIdempotentJson()` or explicitly handle `Idempotency-Key`
- `PaymentRequest.idempotencyKey` is a unique database constraint — duplicate submission is blocked at DB level
- `LedgerTransaction.idempotencyKey` is a unique database constraint — duplicate ledger posting is blocked at DB level
- `OutboxEvent.idempotencyKey` is a unique database constraint — duplicate event publishing is blocked at DB level
- Idempotency responses are cached in `IdempotencyRecord` and replayed on duplicate submission (same status code + body)

## Request Integrity

- API clients must sign requests with HMAC-SHA256 (`x-payfix-signature` header)
- Nonces in `x-payfix-nonce` are stored in `RequestNonce` and rejected on replay
- `RequestNonce` records expire and should be periodically cleaned up

## Ledger Integrity

- Ledger transactions must balance (debits = credits) — `assertBalancedTransaction()` throws if not, blocking the transaction before DB write
- `LedgerTransaction` and `LedgerEntry` records are **never updated or deleted** — append-only
- Corrections are made via `manualAdjustmentTransaction()` which creates new balanced entries
- Every ledger transaction is posted inside a `prisma.$transaction()` — no partial writes

## Audit Requirements

- Every money-moving state transition must create an `AuditEvent` in the **same database transaction**
- Every money-moving state transition must enqueue an `OutboxEvent` in the **same database transaction**
- `SecurityEvent` records are written for all auth denials, IP blocks, and scope violations
- `AiInteractionLog` records are written for every agent run with redacted input/output

## Data Privacy

- Payment method account numbers are never stored — only opaque tokens via `tokenization.ts`
- `AiInteractionLog` input/output must be redacted before storage (`redaction.ts`)
- `AuditEvent.ipAddress` / `userAgent` are captured for SIEM but must be subject to data retention policy

## Secret Management

- All secrets referenced in `WebhookEndpoint.signingSecretRef` and `ApiClient.signatureSecretRef` must resolve to non-null values in production
- `API_KEY_PEPPER` and `REQUEST_SIGNATURE_PEPPER` must be rotated before any production deployment
- Default demo values (e.g., `"local-demo-api-key-pepper"`) must never appear in production

## Security Failure Modes

- Auth failures return `401` (unauthenticated) or `403` (forbidden) — never `404` for auth-gated resources
- All security errors are handled by `securityErrorResponse()` — raw stack traces are never returned to clients
- IP allowlist violations result in a `SecurityEvent` record before the `403` response
