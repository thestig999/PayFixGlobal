---
description: "Known issues, debugging tips, common gotchas (business impact of critical bugs)"
updated: 2026-05-17
---

# Troubleshooting

## Known Gaps (MVP / Demo Status)

| Gap | Impact | Notes |
| --- | --- | --- |
| OpenAPI specs are empty | No contract documentation for API clients | `openapi/internal-api.yaml` and `openapi/public-api.yaml` are empty stubs |
| Outbox processor not implemented | Webhook events are enqueued but never delivered | `OutboxEvent` records accumulate with `status: PENDING`; no consumer process exists |
| No CI/CD pipeline | No automated type check, test, or build gating on PRs | See `DEPLOYMENT.md` for intended pipeline |
| `.env.example` referenced in README but not in repo | First-time setup may fail without it | Create `.env` manually with `DATABASE_URL=postgresql://payfix:payfix@localhost:5432/payfix` |
| No real rail adapters | All transfers are mock | `submitMockTransfer()` simulates outcomes; replacing it requires implementing real provider SDKs |
| LLM narrative is a placeholder | `OPENAI_API_KEY` enables a hardcoded stub narrative | Real OpenAI call is not implemented — `optionalLlmNarratives()` returns a mock object |
| No component tests | UI behavior is not covered by automated tests | Component tests would require a testing library (e.g., Testing Library + jsdom) |
| Nonce/idempotency TTL cleanup not scheduled | `RequestNonce` and `IdempotencyRecord` tables grow indefinitely | Add a periodic cleanup job in production |

---

## Common Local Setup Issues

### Docker services not starting
```bash
docker compose ps          # check which services are unhealthy
docker compose logs postgres  # inspect Postgres startup errors
```
Postgres requires the healthcheck to pass before Temporal starts. If it hangs, check port 5432 is not already in use.

### Prisma client not generated
```bash
npm run db:push    # re-pushes schema and regenerates client
```
Or: `npx prisma generate` if you only need to regenerate without schema changes.

### Temporal worker not connecting
The worker connects to `localhost:7233` by default. Ensure the Temporal Docker service is running:
```bash
docker compose up -d temporal
npm run worker
```
If running `npm run dev:all`, both processes start together — watch for worker connection errors in the console.

### "No business found" errors in the dashboard
The seed data has not been run:
```bash
npm run db:seed
```

### Batch stuck in ANALYZING
The Temporal worker is not running, or the workflow failed. Check:
1. Is the worker running? (`npm run worker`)
2. Open Temporal UI at `http://localhost:8080` and inspect the workflow execution for errors.

---

## Debugging Tips

### Inspect agent recommendations and policy decisions
All recommendations and policy decisions are stored in `AgentRecommendation` and `PolicyDecision` tables. The ops console at `http://localhost:3000/ops` shows them per batch. You can also query directly:
```sql
SELECT * FROM ops."AgentRecommendation" WHERE "batchId" = '...' ORDER BY "createdAt";
SELECT * FROM ops."PolicyDecision" WHERE "batchId" = '...' ORDER BY "createdAt";
```

### Inspect the ledger
```sql
SELECT * FROM ledger."LedgerTransaction" WHERE "batchId" = '...' ORDER BY "createdAt";
SELECT * FROM ledger."LedgerEntry" WHERE "batchId" = '...' ORDER BY "createdAt";
```
Every balanced transaction should have exactly two entries (debit = credit sum).

### Inspect audit events
```sql
SELECT * FROM ops."AuditEvent" WHERE "batchId" = '...' ORDER BY "createdAt";
```

### View outbox events
```sql
SELECT * FROM ops."OutboxEvent" ORDER BY "createdAt" DESC LIMIT 20;
```
In the local demo, these will remain `PENDING` (no outbox processor).

### Temporal workflow inspection
Open `http://localhost:8080` and search by workflow ID (format: `payfix-{action}-{batchId}-{timestamp}`). Shows workflow history, activity results, and failure reasons.

---

## Critical Bug Impacts

| Scenario | Business Impact | Detection |
| --- | --- | --- |
| Ledger transaction fails to balance | Payment posted without matching journal entry; financial records corrupted | `assertBalancedTransaction()` throws in the same DB transaction — the whole transaction rolls back |
| Duplicate payment submission | Payout sent twice; funds lost | `PaymentRequest.idempotencyKey` unique constraint + `RailTransfer` existence check in `submitBatch()` prevent this |
| Agent recommendation bypasses policy | Fraudulent or non-compliant payment proceeds | Policy is re-evaluated at approve and submit time independently of agent output |
| Demo actor granted in production | All API routes accessible without credentials | `strictSecurityEnabled()` returns `true` in production; demo actor path throws `SecurityError` |
| Mock transfer used in production | No real fund movement despite apparent success | Rail adapter must be replaced before production — `submitMockTransfer()` is in `lib/domain/rails.ts` |

---

## TypeScript / Build Errors

### `PrismaClientKnownRequestError` on `db:push`
Likely the database doesn't exist yet or Docker isn't running.

### `Type error: Cannot find module '@/lib/...'`
Run `npm run db:push` to regenerate the Prisma client (includes postinstall hook).

### Temporal type errors
Ensure `@temporalio/workflow` is not imported directly in activities or non-workflow files — it uses a sandboxed Node.js runtime.
