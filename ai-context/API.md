---
description: "Your REST/GraphQL endpoints, auth, response formats, and links to the corresponding OpenAPI specs in openapi/ (with notes on which endpoints serve which business flows)"
updated: 2026-05-17
owner: send-team
---

# API Reference

## Authentication

All routes run through `authenticateRequest()` in `lib/server/security/auth.ts`.

| Method | Header | Notes |
| --- | --- | --- |
| OIDC JWT | `Authorization: Bearer <token>` | Verifies against `OIDC_ISSUER` / `OIDC_JWKS_URL` in production; falls back to email-as-token in local dev |
| API Key | `x-api-key: <key>` | Hashed with `API_KEY_PEPPER`; checked against `ApiClient` table; IP allowlist enforced |
| Demo | _(no header)_ | Auto-granted when `REQUIRE_STRICT_SECURITY` is not `true` and `NODE_ENV !== "production"` |

**Step-up authentication** for sensitive operations: `x-step-up-proof` header containing a one-time challenge token consumed from `StepUpChallenge`.

**Idempotency**: include `Idempotency-Key` header on mutation requests. Responses are stored in `IdempotencyRecord` and replayed on duplicate submission.

**Request signing** (API clients): HMAC-SHA256 signature in `x-payfix-signature` header; nonce in `x-payfix-nonce`; verified in `signed-requests.ts`.

## Role & Scope Requirements

| Route | Required Role / Scope |
| --- | --- |
| `POST /api/payment-batches` | `PAYER_ADMIN` |
| `GET /api/payment-batches` | `PAYER_ADMIN`, `FINANCE_OPS` |
| `GET /api/payment-batches/:id` | `PAYER_ADMIN`, `FINANCE_OPS`, `SUPPORT` |
| `POST /api/payment-batches/:id/analyze` | `PAYER_ADMIN`, `FINANCE_OPS` |
| `POST /api/payment-batches/:id/approve` | `APPROVER`, `PAYER_ADMIN` |
| `POST /api/payment-batches/:id/submit` | `PAYER_ADMIN` |
| `POST /api/payment-batches/:id/returns` | `FINANCE_OPS` |
| `POST /api/payment-batches/:id/adjustments` | `FINANCE_OPS` |
| `POST /api/reconciliation` | `FINANCE_OPS`, `PAYER_ADMIN` |
| `POST /api/payees/:id/payment-methods` | `PAYER_ADMIN` |

API scope equivalents for machine clients: `payments:read`, `payments:create`, `payments:analyze`, `payments:submit`, `payments:adjust`, `payments:return`, `payments:reconcile`, `payees:payment-methods:create`.

## Endpoints

### Payment Batches

#### `POST /api/payment-batches`
Create a new draft batch with generated payment requests.

**Body** (optional):
```json
{ "name": "May contractor run", "payeeIds": ["payee_abc", "payee_xyz"] }
```
If `payeeIds` is omitted, the API auto-selects up to 3 low-risk verified payees.

**Response `201`**:
```json
{ "id": "...", "status": "DRAFT", "totalAmount": 112750, "requests": [...] }
```

---

#### `GET /api/payment-batches`
List all batches for the authenticated business.

**Response `200`**: Array of `PaymentBatch` records.

---

#### `GET /api/payment-batches/:id`
Get a single batch with requests, recommendations, policy decisions, transfers, ledger entries, and audit events.

---

#### `POST /api/payment-batches/:id/analyze`
Start the analysis Temporal workflow. Runs 12 agents + policy engine.

**Response `202`**: `{ "ok": true, "batchId": "...", "workflow": { "workflowId": "..." } }`

Batch transitions: `DRAFT → ANALYZING → APPROVED | NEEDS_APPROVAL | BLOCKED`

---

#### `POST /api/payment-batches/:id/approve`
Approve the batch (human sign-off). Posts funding + approval ledger transactions.

**Response `202`**: `{ "ok": true, "batchId": "..." }`

Batch transitions: `NEEDS_APPROVAL | APPROVED → APPROVED`

---

#### `POST /api/payment-batches/:id/submit`
Submit all approved requests through rail router + mock adapter. Posts submission/fee/settlement ledger transactions.

**Response `202`**: `{ "ok": true, "batchId": "..." }`

Batch transitions: `APPROVED → SUBMITTED | SETTLED | FAILED`

---

#### `POST /api/payment-batches/:id/returns`
Simulate an ACH return for a transfer in this batch.

**Body**: `{ "transferId": "..." }`

Posts `ACH_RETURN` ledger transaction; marks transfer and request as `RETURNED`.

---

#### `POST /api/payment-batches/:id/adjustments`
Post a manual double-entry ledger adjustment.

**Body**:
```json
{
  "requestId": "...",
  "transferId": "...",
  "amount": 50000,
  "currency": "USD",
  "debitAccount": "adjustment_clearing",
  "creditAccount": "payee_payable",
  "memo": "Correction for duplicate fee",
  "idempotencyKey": "adj-20260517-001"
}
```

---

### Reconciliation

#### `POST /api/reconciliation`
Reconcile submitted transfers against ledger state for a batch.

**Body**: `{ "batchId": "..." }`

Marks `SUBMITTED` transfers as `SETTLED`, computes `MATCHED/EXCEPTION` status, creates `ReconciliationRun`.

---

### Payees

#### `POST /api/payees/:id/payment-methods`
Add a new payment method to a payee.

**Body**:
```json
{
  "rail": "ACH",
  "label": "Main checking",
  "token": "tok_...",
  "country": "US",
  "currency": "USD",
  "isDefault": true,
  "metadata": {}
}
```

---

## OpenAPI Specs

Both OpenAPI spec files currently exist as empty stubs:
- `openapi/internal-api.yaml` — intended for internal API documentation
- `openapi/public-api.yaml` — intended for external / API client documentation

**These need to be populated.** See `TROUBLESHOOTING.md` for the gap list.

## Response Format

All responses are JSON. Error responses:
```json
{ "error": "Human-readable error message" }
```
HTTP status codes: `200` (read), `201` (create), `202` (async workflow started), `400` (bad request), `401` (unauthenticated), `403` (forbidden / insufficient scope), `409` (idempotency conflict), `500` (server error).
