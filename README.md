# PayFix Global

PayFix Global is an agent-assisted payments operations MVP for controlled business disbursements. It demonstrates how payout agents can inspect, recommend, route, monitor, and reconcile while deterministic services retain authority over every money-moving state transition.

Agents provide context. The Payment Orchestrator, Policy Engine, Ledger, Temporal workflows, and mock Rail Adapters make the decisions that matter. Finance systems need useful intelligence, not a vibes-based wire transfer button.

## Local setup

Prerequisites:

* Node.js 20+
* Docker with Compose

Start the local services and seed the demo data:

```bash
npm i
cp .env.example .env
docker compose up -d
npm run db:push
npm run db:seed
```

Run the app:

```bash
npm run dev
```

For the full workflow demo, run the Next.js app and Temporal worker together:

```bash
npm run dev:all
```

Local URLs:

| Surface | URL |
| --- | --- |
| Payer dashboard | `http://localhost:3000` |
| Operations console | `http://localhost:3000/ops` |
| Temporal UI | `http://localhost:8080` |

Local V1 uses Dockerized PostgreSQL, Redis, Temporal, and Temporal UI. AWS credentials are not required locally.

## Demo walkthrough

After seeding, the app loads a demo business, payees, payout methods, and one payment batch.

1. Open the payer dashboard at `http://localhost:3000`.
2. Review the seeded batch and payment requests.
3. Analyze the batch to generate deterministic agent recommendations.
4. Approve eligible payments through the policy and orchestrator flow.
5. Submit the batch to create mock rail transfers and ledger postings.
6. Reconcile submitted transfers from the dashboard flow.
7. Open the operations console at `http://localhost:3000/ops` to inspect policy decisions, journal entries, rail transfer status, reconciliation evidence, and audit events.
8. From ops, simulate ACH returns or post manual ledger adjustments where the current transfer context allows it.

Most payment actions are started by API routes and executed through Temporal activities. The worker calls the deterministic orchestrator behind Redis workflow locks so duplicate clicks do not become duplicate payouts. Tiny mercy.

## Architecture

PayFix is built around a strict separation between advisory intelligence and authoritative mutation.

* **Next.js app**: payer dashboard, operations console, and API routes.
* **Prisma + PostgreSQL**: business, payee, batch, request, transfer, policy, ledger, reconciliation, audit, and outbox records.
* **Temporal + Redis**: durable payment workflows and workflow-level locking.
* **Deterministic domain services**: policy evaluation, rail quote selection, mock transfer submission, ledger posting, reconciliation, returns, adjustments, and audit/event recording.
* **Agent runtime**: 12 deterministic agents produce schema-validated recommendations against normalized batch snapshots.
* **Optional LLM narrative**: when `OPENAI_API_KEY` is set, an LLM narrative may be recorded, but it is restricted to `no_action`; policy still decides.

The API surface supports payment batch create/read/analyze/approve/submit, reconciliation, ACH returns, manual adjustments, and payee payment method updates. Routes are intentionally thin workflow starters; domain services own the real behavior.

For the deeper agent design, see [`multi-agent-payflow.md`](./multi-agent-payflow.md).

## Agentic AI guardrails

No agent can submit, approve, retry, cancel, or mutate money movement. Agent output is stored as recommendations, schema-validated, logged for review, and rechecked by deterministic policy before the orchestrator acts.

Agents may classify payout requests, recommend rails, detect anomalies, summarize failures, generate support explanations, recommend retry or fallback paths, prioritize manual review queues, forecast funding needs, and explain payment statuses.

Agents must not autonomously override compliance blocks, approve sanctioned payees, move funds without policy authorization, change payee destinations without confirmation, increase limits, disable controls, retry indefinitely, create funding sources, or approve high-risk wires.

Manual approval is required for high-value wires, high-value payouts to new payee destinations, sanctions or AML potential matches, repeated failed payout attempts, unusual payer batch behavior, international high-risk corridors, and risk-score threshold breaches. These are enforced in deterministic policy constants, not prompt text with a fake mustache.

The important rule is simple: recommendations can explain what should happen; only controlled workflows can make it happen.

## Ledger and accounting model

PayFix uses a double-entry journal model. Each ledger event creates an immutable `LedgerTransaction` with balanced debit and credit `LedgerEntry` lines, a stable idempotency key, and links back to the internal batch/request plus the external rail reference when one exists.

Ledger principles:

* Double-entry ledger
* Immutable journal transactions and append-only ledger lines
* Separate funding, payout approval, payout submission, settlement, fee, return, and adjustment events
* Every payout maps to one or more ledger transactions
* Every external rail reference maps back to internal payment request, batch, rail transfer, and journal IDs
* Reconciliation status is tracked independently from payout and rail status

Example ledger entries:

| Event | Debit | Credit |
| --- | --- | --- |
| Payer funds platform wallet | Cash | Payer liability |
| Payout approved | Payer liability | Payee payable |
| Payout submitted | Payee payable | Rail clearing |
| Payout settled | Rail clearing | Cash |
| Fee charged | Payer fee expense | Platform revenue |
| ACH return | Rail receivable | Payee payable reversal |
| Manual adjustment | Selected debit account | Selected credit account |

## Environments

| Environment | Purpose | Data and integrations | Controls |
| --- | --- | --- | --- |
| Local | Developer runtime | Docker Compose services, seeded demo data, mock rails | Console logs plus database audit records |
| Sandbox | Cloud integration testing | Synthetic data, mock/provider sandbox rails, sandbox webhooks | Managed Postgres/Redis/Temporal equivalents |
| QA | Release candidate validation | Sanitized stable fixtures, production-like queues/workers | Workflow, ledger, reconciliation, idempotency, and regression suites |
| Production | Live money movement | Production data, real rail adapters | Managed services, KMS/secrets, WAF, SIEM export, audit retention, backups, and runbooks |

## Tests

Run the test suite:

```bash
npm test
```

Current tests cover the deterministic agent contract, policy outcomes, rail eligibility and mock submission, double-entry ledger behavior, idempotent ledger posting, and the orchestrator flow.
