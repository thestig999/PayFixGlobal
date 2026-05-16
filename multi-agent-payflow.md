# Multi-Agent Payflow Design

This repository implements a deterministic advisory agent model for payout operations. Agents inspect normalized batch snapshots and emit schema-validated recommendations. They do not directly move money, approve high-risk payments, override compliance, post ledger entries, send notifications, or retry transfers.

Authoritative mutation stays in deterministic services:

- Policy decides whether a payment is approved, blocked, or needs manual approval.
- The orchestrator owns approval, submission, return simulation, and reconciliation workflows.
- Ledger posting owns balanced journal transactions and idempotent ledger writes.
- Rail adapters own processor submission behavior, currently through mock transfer functions.

That division is deliberate. Agent output is useful context; money movement still goes through the boring, auditable path. Boring is good here. Boring keeps the finance team from developing a facial twitch.

## Enforceable Guardrails

Agents may:

- Classify payout requests.
- Recommend rails.
- Detect anomalies.
- Summarize failures.
- Generate support explanations.
- Recommend retry and fallback paths.
- Prioritize manual review queues.
- Forecast funding needs.
- Explain payment statuses.

Agents must not autonomously:

- Override compliance blocks.
- Approve sanctioned payees.
- Move funds without policy authorization.
- Change payee destination without confirmation.
- Increase limits.
- Disable controls.
- Retry indefinitely.
- Create new funding sources.
- Approve high-risk wires.

Manual approval is required for:

- High-value wires.
- New payee destination with a high-value payout.
- Sanctions or AML potential match.
- Repeated failed payout attempts.
- Unusual payer batch behavior.
- International high-risk corridors.
- Any risk-score threshold breach.

V1 enforcement lives in `lib/domain/guardrails.ts` and `lib/domain/policy.ts`. The current policy thresholds are `$100,000` for high-value request review, `$250,000` for unusual batch review, risk review at `65`, risk block at `85`, a 7-day new-destination window, and `BR` as the initial demo high-risk destination country.

## Runtime Contract

Every agent returns an `AgentRecommendationInput`:

```json
{
  "agentName": "Rail Eligibility Agent",
  "severity": "info",
  "summary": "ACH is executable for this payout.",
  "action": "select_rail",
  "confidence": 0.94,
  "requestId": "req_123",
  "payload": {}
}
```

The `action` field is advisory. For example, `submit_via_orchestrator` means "the orchestrator may submit this after policy approval and funding controls pass." It does not grant the agent mutation authority.

LLM-generated narratives, when enabled, are even more restricted: they may only return `no_action`.

## Agent Chain

### 1. Intake Agent

Normalizes incoming payout instructions from API, CSV, HRIS, payroll, ERP, or the admin portal.

Responsibilities:

- Validate required fields.
- Check amount and currency shape.
- Detect duplicate idempotency keys inside the batch.
- Preserve normalized amount, currency, purpose, and idempotency context in the recommendation payload.
- Flag malformed requests before approval.

### 2. Payee Identity & Eligibility Agent

Confirms whether the payee profile is usable for payout review.

Responsibilities:

- Validate profile completeness from available snapshot fields.
- Check verification status.
- Confirm at least one payout destination is present.
- Report eligible and ineligible rails using the rail quote engine.
- Recommend payee verification when identity or destination data is incomplete.

### 3. Compliance Agent

Applies available compliance controls before funds move.

Responsibilities:

- Check sanctions status.
- Confirm a payment purpose is present.
- Record jurisdiction from payee country.
- Classify simple tax-reporting context from payee type.
- Emit audit notes that explain the decision inputs.

This mock runtime does not call external KYC, KYB, OFAC, tax, or AML providers.

### 4. Risk & Fraud Agent

Scores transaction risk before execution.

Signals:

- Payee risk score.
- First-time payee, inferred from no transfer history in the snapshot.
- High-value payment amount.
- Large batch amount.
- Prior failed transfer context.

Risk decisions are advisory. High-risk recommendations still route through policy and the orchestrator.

### 5. Rail Eligibility Agent

Determines which configured rails can execute the payout.

Evaluation factors implemented today:

- Payee payout method availability.
- Payee country.
- Request currency.
- Amount limit.
- Verification requirement.
- Fee and ETA from the rail profile table.

The agent uses `quoteEligibleRails` and `chooseBestRail`, so its recommendation matches the deterministic rail engine.

### 6. Cost & Speed Optimization Agent

Recommends the best eligible rail based on existing rail quote behavior.

Current optimization rule:

- Prefer the requested or payee-preferred rail when eligible.
- Otherwise choose the lowest-cost eligible rail, with ETA as the tie-breaker.

Future payer rules can add urgency, wallet preference, international payout strategy, or high-value wire preference without changing the advisory contract.

### 7. Funding & Liquidity Agent

Ensures a batch is covered before payout submission.

Critical rule:

No payout leaves the platform unless funds are prefunded, reserved, or covered under an approved credit/risk model.

The current implementation compares `totalAmount` to `fundingBalance` and recommends `reserve_funds` only when the batch is covered. The alternative is "trust me, bro" treasury management, which is less a strategy and more a confession.

### 8. Payment Execution Agent

Prepares execution context but does not submit payouts.

Responsibilities:

- Identify selected rail and idempotency key.
- Report existing transfer count.
- Preserve the state guard: `orchestrator_policy_ledger`.
- Recommend `submit_via_orchestrator` only as advisory output.

The orchestrator remains the only submit path.

### 9. Exception & Retry Agent

Handles failed, delayed, returned, or uncertain payment context.

Retry requirements:

- Temporary processor timeout: retry through the orchestrator with the same idempotency key.
- ACH return: mark returned, notify payer, optionally reissue through a new controlled flow.
- Invalid card or wallet destination: ask payee for updated destination details.
- Compliance hold: route to manual review.
- Duplicate detected: stop execution.

Every retry must use idempotency, payment-state locking, and duplicate detection. Otherwise the platform becomes a generosity cannon.

### 10. Notification Agent

Identifies lifecycle events that should notify payers and payees.

Events:

- Payee invited.
- Destination verified.
- Payout submitted.
- Payout completed.
- Payout failed.
- Payee action required.
- Payment returned.
- Manual review needed.

Channels are represented as advisory payload data only. This pass does not add email, SMS, Slack, Teams, webhook, or event-stream integrations.

### 11. Reconciliation Agent

Matches internal state against transfer and ledger context.

Responsibilities:

- Count submitted, settled, failed, returned, and exception transfers.
- Recommend reconciliation when transfer data exists.
- Preserve a ledger-first settlement integrity model.
- Keep daily close and accounting export concerns outside this v1 mock runtime.

### 12. Support Intelligence Agent

Summarizes payout context for payer operations teams.

Supported questions:

- Why did this payout fail?
- Has this payee been paid?
- Which rail was used?
- Was this payment returned?
- What action is needed from the payee?
- Why was this held?

Important limitation: this agent explains and summarizes only. It cannot approve high-risk payments, override compliance controls, or make any money-moving state change.

## State Flow

The intended payout lifecycle is:

```text
CREATED
VALIDATED
APPROVED
FUNDS_RESERVED
SUBMITTED
PROCESSING
SETTLED
RECONCILED
```

The app's current statuses map this into the existing batch, request, transfer, ledger, and reconciliation models without a database migration.

## V1 Boundaries

Included:

- Deterministic 12-agent advisory runtime.
- Transfer-aware payment request snapshots.
- Recommendation payloads grounded in current domain fields.
- Full agent visibility in the dashboard.
- Tests for schema validity, advisory-only execution, policy/orchestrator ownership, ledger balance, and idempotent ledger posting.

Excluded:

- External compliance, processor, HRIS, payroll, ERP, notification, or webhook integrations.
- Autonomous agent actions.
- New database tables or migrations.
- Agent override paths for policy, compliance, funding, execution, retries, or reconciliation.
