---
description: "External service integrations and APIs, each referencing its OpenAPI spec in openapi/ (why each integration exists and how it affects user experience)"
updated: 2026-05-17
---

# Third-Party Integrations

## Current Status

All payment rail integrations are **mock** in this MVP. No real money moves. Real integrations are listed here to document the intended production surface.

---

## Payment Rails (Mock)

All 9 rails are simulated via `submitMockTransfer()` in `lib/domain/rails.ts`. Each has a defined profile (fee structure, ETA, country/currency eligibility, max amount).

| Rail | Type | Countries | Max Amount | ETA | Notes |
| --- | --- | --- | --- | --- | --- |
| **ACH** | Bank transfer | US | $1,000,000 | 24 hrs | Settles as `SUBMITTED`; supports returns |
| **PayPal** | Digital wallet | US, CA, GB, EU | $250,000 | 1 hr | Wallet-based; email recipient |
| **Venmo** | Digital wallet | US | $50,000 | 20 min | Settles immediately in mock |
| **Cash App** | Digital wallet | US | $100,000 | 20 min | Settles immediately in mock |
| **Visa Direct** | Card push | Global | $500,000 | 15 min | Settles immediately in mock; requires verified payee |
| **Mastercard Send** | Card push | Global | $500,000 | 15 min | Settles immediately in mock; requires verified payee |
| **IACH (International ACH)** | International bank | Global | $750,000 | 72 hrs | Requires manual review; sanctions screening critical |
| **Wire** | Bank wire | Global | $10,000,000 | 4 hrs | Requires manual review; dual approval for high-value |
| **Stripe** | Stripe Connect | Global | $1,000,000 | 24 hrs | Requires verified payee; Stripe Connected Account |

### Production Integration Notes

- **ACH**: Real integration would use a bank sponsor or ACH originator API (e.g., Plaid, Dwolla, Stripe ACH, bank direct). Return handling (R codes) maps directly to the `simulateAchReturn()` flow.
- **Visa Direct / Mastercard Send**: Card network push-to-card APIs. Require card bin validation and PCI compliance scope.
- **IACH / Wire**: International and high-value — require SWIFT/SEPA connectivity, FX quote integration, and enhanced compliance screening.
- **PayPal / Venmo / Cash App**: Partner APIs with OAuth-based recipient linking.
- **Stripe**: Stripe Connect payout API; requires connected account onboarding flow.

---

## Authentication / Identity (OIDC)

**Env vars**: `OIDC_ISSUER`, `OIDC_AUDIENCE`, `OIDC_JWKS_URL`

Used for user authentication via JWT bearer tokens. In production, connect to any OIDC-compliant provider (Auth0, Okta, Cognito, etc.). JWT is verified against `OIDC_JWKS_URL` using `jose`.

**User impact**: Users log in via the OIDC provider; their `email` claim maps to a `User` record in the database. Role is stored in the `User.role` column (not in the JWT claim).

---

## OpenAI (Optional LLM Narratives)

**Env var**: `OPENAI_API_KEY`

When set, the orchestrator's `optionalLlmNarratives()` function generates a single advisory narrative recommendation. This narrative is:
- Restricted to `action: "no_action"` — it cannot trigger any payment action
- Validated through `parseLlmNarrative()` — rejected if it requests any payment action
- Logged in `AiInteractionLog`

**User impact**: When enabled, a "LLM Narrative Agent" recommendation appears in the analysis results alongside the 12 deterministic agents. It provides a natural-language batch summary. Deterministic controls remain authoritative.

> Not required. The 12 deterministic agents operate without OpenAI.

---

## Temporal Cloud (Production Option)

**Local**: Temporal runs in Docker Compose (`temporalio/auto-setup:1.25`, backed by the same PostgreSQL + Redis stack).

**Production**: Replace the local Temporal server with Temporal Cloud or a managed Temporal deployment. Update `TEMPORAL_ADDRESS` and configure mTLS credentials. Worker connects to Temporal; no other change needed.

---

## Webhooks (Outbound)

The `WebhookEndpoint` model and `lib/server/security/webhooks.ts` implement outbound webhook delivery with HMAC-SHA256 payload signing. The `OutboxEvent` table contains the event queue.

**Status**: Outbox processor is **not yet implemented** — events are enqueued but not delivered. In production, an outbox worker process would poll `OutboxEvent` (status=PENDING) and POST to registered webhook URLs.

**Events emitted**:
- `payment_batch.analyzed.v1`
- `payment_batch.approved.v1`
- `payment_batch.submitted.v1`
- `payment_batch.reconciled.v1`
- `rail_transfer.returned.v1`
- `ledger.adjustment_posted.v1`

---

## KMS / Secrets Manager (Production)

Secret references in `WebhookEndpoint.signingSecretRef` and `ApiClient.signatureSecretRef` are resolved via `resolveSecret()` in `config.ts`. In production, this should resolve to a KMS or secrets manager (AWS Secrets Manager, GCP Secret Manager, HashiCorp Vault) rather than a plain env var.

---

## OpenAPI Specifications

Both spec files are **empty stubs** and need to be written:
- `openapi/internal-api.yaml` — internal API (ops, admin)
- `openapi/public-api.yaml` — external API (payer/payee integrations, API clients)
