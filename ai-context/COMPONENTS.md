---
description: "Component library patterns and conventions (with notes on UX patterns and user workflows they support)"
updated: 2026-05-17
owner: send-team
---

# Components

All UI components live in `components/`. Pages live in `app/`. Styling is plain CSS in `app/globals.css` — no Tailwind, no component library.

## Component Index

### `BatchActions` (`components/BatchActions.tsx`)
Client component. Renders the primary action buttons for a payment batch:
- **Analyze** — calls `POST /api/payment-batches/:id/analyze`; disabled once batch is `SUBMITTED/SETTLED/RECONCILED/FAILED`
- **Approve** — calls `POST /api/payment-batches/:id/approve`; enabled only in `NEEDS_APPROVAL | APPROVED`
- **Submit** — calls `POST /api/payment-batches/:id/submit`; enabled only in `APPROVED`
- **Reconcile** — calls `POST /api/reconciliation`; enabled in `SUBMITTED | SETTLED | FAILED | PARTIALLY_SETTLED`

Shows a loading indicator (`busy` state) while any action is in flight. Calls `router.refresh()` on success to re-fetch server component data. Uses `lucide-react` icons.

---

### `CreateBatchButton` (`components/CreateBatchButton.tsx`)
Client component. Calls `POST /api/payment-batches` and navigates to the new batch on success. Entry point for the payer's primary workflow.

---

### `AddPaymentMethodForm` (`components/AddPaymentMethodForm.tsx`)
Client component. Form for adding a new payment method to a payee. Calls `POST /api/payees/:id/payment-methods`. Supports all 9 rails via a dropdown.

---

### `OpsLedgerActions` (`components/OpsLedgerActions.tsx`)
Client component. Ops console actions:
- **Simulate ACH Return** — calls `POST /api/payment-batches/:id/returns` for ACH transfers in `SUBMITTED | SETTLED`
- **Post Manual Adjustment** — calls `POST /api/payment-batches/:id/adjustments` with freeform account/amount/memo

Available only to Finance Ops users and only when transfer context allows it.

---

### `StatusBadge` (`components/StatusBadge.tsx`)
Pure display component. Renders colour-coded badges for `BatchStatus`, `RequestStatus`, `ReconciliationStatus`, and rail transfer statuses. CSS class driven — see `globals.css` for `.badge` variants.

---

## Pages

### Payer Dashboard (`app/page.tsx`)
Server component. Loads the demo business, all batches with their requests and agent recommendations, and renders:
- Batch list with status badges and totals
- Per-batch `BatchActions` (client)
- Agent recommendation cards with severity coloring
- Policy decision summaries
- Payment request table with rail, amount, and reconciliation status

### Operations Console (`app/ops/page.tsx`)
Server component. Loads batches with full detail (policy decisions, ledger entries, reconciliation runs, audit events, rail transfers) and renders:
- Policy decision table (outcome, reason, rules)
- Double-entry ledger journal entries per batch
- Reconciliation run history
- Audit event stream
- `OpsLedgerActions` (client) for returns and adjustments

### Payee Management (`app/payee/page.tsx`)
Server component. Lists payees for the demo business with their payment methods. Renders `AddPaymentMethodForm` (client).

## UX Patterns

- **Server components for data** — pages fetch directly via Prisma/fetch; no client-side data fetching except for actions
- **Client components for actions** — only components that need `useState`/`useRouter` are marked `"use client"`
- **Optimistic refresh** — action components call `router.refresh()` after API success rather than managing local state
- **Disabled-state guards** — buttons are disabled based on `BatchStatus` to prevent invalid transitions in the UI (server-side policy enforces these too)
- **No modal stack** — ops actions are inline forms or direct button triggers to keep the demo focused on the payment flow

## Icons

Uses `lucide-react` throughout: `Sparkles` (analyze), `CheckCircle2` (approve), `PlayCircle` (submit), `RefreshCcw` (reconcile), `Route` (loading).
