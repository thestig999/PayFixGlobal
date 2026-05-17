---
description: "Build, CI/CD, environment configuration"
updated: 2026-05-17
---

# Deployment

## Environment Matrix

| Environment | Purpose | Rails | Auth | Notes |
| --- | --- | --- | --- | --- |
| **Local** | Developer runtime | Mock (all rails) | Demo actor (no credentials required) | Docker Compose for all services |
| **Sandbox** | Cloud integration testing | Mock + provider sandbox | OIDC + API key | Managed Postgres/Redis/Temporal equivalents |
| **QA** | Release candidate validation | Mock / production-like | Full security stack | Stable fixtures, full test suites |
| **Production** | Live money movement | Real rail adapters | OIDC + API key + step-up + MFA | KMS secrets, WAF, SIEM, audit retention, runbooks |

## Local Setup

```bash
npm i
cp .env.example .env
docker compose up -d
npm run db:push      # push schema + generate Prisma client
npm run db:seed      # seed demo business, payees, and one batch
npm run dev          # Next.js at localhost:3000
npm run worker       # Temporal worker (separate terminal)
# OR:
npm run dev:all      # both together via concurrently
```

## Environment Variables

### Required Everywhere
| Variable | Description |
| --- | --- |
| `DATABASE_URL` | PostgreSQL connection string |

### Required in Production (`REQUIRE_STRICT_SECURITY=true` or `NODE_ENV=production`)
| Variable | Description |
| --- | --- |
| `OIDC_ISSUER` | OIDC provider issuer URL |
| `OIDC_AUDIENCE` | Expected `aud` claim |
| `OIDC_JWKS_URL` | JWKS endpoint for JWT verification |
| `API_KEY_PEPPER` | Server-side pepper for API key hashing |
| `REQUEST_SIGNATURE_PEPPER` | Server-side pepper for HMAC request signing |
| `WEBHOOK_SIGNING_SECRET_REF` | Reference to webhook signing secret (KMS ref or env var name) |

### Optional
| Variable | Description |
| --- | --- |
| `OPENAI_API_KEY` | Enables LLM Narrative Agent (advisory only; not required) |
| `REQUIRE_STRICT_SECURITY` | `"true"` to force strict mode outside production; `"false"` to disable in production (not recommended) |
| `PAYFIX_LOCAL_WEBHOOK_SECRET` | Local dev webhook signing secret (overridden by `WEBHOOK_SIGNING_SECRET_REF` in production) |
| `TEMPORAL_ADDRESS` | Temporal server address (default: `localhost:7233`) |

## Build

```bash
npm run build    # Next.js production build
```

This runs `prisma generate` via the `postinstall` script.

## Database Operations

```bash
npm run db:push       # Dev: push schema directly (no migration files)
npm run db:migrate    # Production: apply pending migrations + generate
npm run db:seed       # Run prisma/seed.ts to populate demo data
```

## CI/CD Checklist (Not Yet Implemented)

The following are the expected CI/CD steps for a production pipeline:

1. **Type check** — `tsc --noEmit`
2. **Test** — `npm test` (Vitest, must pass all suites)
3. **Build** — `npm run build`
4. **Database migration** — `prisma migrate deploy` against the target environment
5. **Deploy** — push Next.js app to managed platform (e.g., Vercel, ECS, Cloud Run)
6. **Deploy worker** — push Temporal worker as a separate long-running process
7. **Health checks** — verify Temporal worker is connected, Postgres/Redis reachable

## Production Hardening Requirements

Before going live:
- [ ] Rotate all demo/default secrets (`API_KEY_PEPPER`, signature peppers, webhook secret)
- [ ] Configure `OIDC_ISSUER` / `OIDC_JWKS_URL` / `OIDC_AUDIENCE`
- [ ] Enable WAF and rate limiting on API routes
- [ ] Set up SIEM export for `SecurityEvent` and `AuditEvent` tables
- [ ] Configure KMS for `signingSecretRef` in `WebhookEndpoint` and `ApiClient`
- [ ] Set up backup and PITR for PostgreSQL
- [ ] Implement outbox processor for `OutboxEvent` table (currently not running)
- [ ] Set up nonce/idempotency record TTL cleanup jobs
- [ ] Replace mock rail adapters with real payment provider integrations
- [ ] Populate `openapi/internal-api.yaml` and `openapi/public-api.yaml`
- [ ] Set up data retention policy for PII in `AuditEvent.ipAddress` / `userAgent`
