---
description: "Tech stack, library versions, third-party services"
updated: 2026-05-17
---

# Dependencies

## Runtime Stack

| Package | Version | Role |
| --- | --- | --- |
| `next` | ^16.2.6 | Full-stack React framework (App Router) |
| `react` / `react-dom` | ^18.3.1 | UI rendering |
| `@prisma/client` | ^5.22.0 | PostgreSQL ORM and query client |
| `@temporalio/client` | ^1.17.2 | Temporal workflow client (starts workflows from API routes) |
| `@temporalio/worker` | ^1.17.2 | Temporal worker (runs workflows + activities) |
| `@temporalio/workflow` | ^1.17.2 | Temporal workflow SDK (workflow definitions) |
| `ioredis` | ^5.10.1 | Redis client (Temporal backend + workflow locking) |
| `jose` | ^6.2.3 | OIDC JWT verification (`jwtVerify`, `createRemoteJWKSet`) |
| `lucide-react` | ^0.468.0 | Icon set used in UI components |
| `zod` | ^3.23.8 | Schema validation (agent recommendations, API inputs) |

## Dev Dependencies

| Package | Version | Role |
| --- | --- | --- |
| `prisma` | ^5.22.0 | Prisma CLI (migrations, schema push, generate) |
| `tsx` | ^4.19.2 | TypeScript execution for scripts (worker, seed) |
| `typescript` | ^5.6.3 | TypeScript compiler |
| `vitest` | ^3.2.4 | Test runner |
| `concurrently` | ^9.2.1 | Run `npm run dev` + `npm run worker` together |
| `@types/node` | ^20.17.6 | Node.js type definitions |
| `@types/react` / `@types/react-dom` | ^18.x | React type definitions |

## Infrastructure Services

| Service | Version (local) | Purpose |
| --- | --- | --- |
| PostgreSQL | 16-alpine | Primary datastore (two schemas: `ops`, `ledger`) |
| Redis | 7-alpine | Temporal persistence backend + workflow locking |
| Temporal | 1.25 (auto-setup) | Durable workflow orchestration |
| Temporal UI | 2.31.2 | Workflow inspection at `localhost:8080` |

## Optional Integrations

| Service | Env Var | Notes |
| --- | --- | --- |
| OpenAI | `OPENAI_API_KEY` | Enables the LLM Narrative Agent (advisory `no_action` only); not required |
| OIDC Provider | `OIDC_ISSUER`, `OIDC_AUDIENCE`, `OIDC_JWKS_URL` | Required in production for user auth; falls back to local bearer in dev |

## Notable Absence of Dependencies

- **No UI component library** — plain CSS only
- **No Tailwind** — `app/globals.css` hand-built
- **No tRPC / GraphQL** — plain REST with `fetch`
- **No state management library** — React server components + `router.refresh()`
- **No ORM query builder beyond Prisma** — no raw SQL in application code
