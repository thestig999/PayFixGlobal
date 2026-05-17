---
description: "Project overview, purpose, current status, key features"
updated: 2026-05-17
---

# PayFix Global — Project Overview

## Purpose

PayFix Global is an **agent-assisted payments operations MVP** for controlled business disbursements. It demonstrates how AI payout agents can inspect, recommend, route, monitor, and reconcile payment batches — while deterministic services retain exclusive authority over every money-moving state transition.

**Core design principle:** agents provide context and recommendations; only the Policy Engine, Orchestrator, Ledger, and Temporal workflows can mutate money or batch state.

## Current Status

MVP / local demo. All payment rails are **mock** (no real money movement). The project is scoped for demonstration and developer evaluation. Production-readiness checklist is in `DEPLOYMENT.md`.

## Key Features

| Feature | Description |
| --- | --- |
| **12-agent advisory runtime** | Deterministic agents produce schema-validated recommendations against normalized batch snapshots (no LLM required) |
| **Policy Engine** | Pure-function evaluation of payment requests and batches against hard-coded compliance constants |
| **Rail Router** | Quotes 9 payment rails, selects best eligible rail, applies typed fallback chains |
| **Double-entry ledger** | Immutable journal transactions with balanced debit/credit lines for every payment lifecycle event |
| **Temporal workflows** | Durable, idempotent payment workflows with Redis workflow locks to prevent duplicate payouts |
| **Reconciliation** | Rail transfer status matched against ledger state; ACH returns and manual adjustments |
| **Security model** | OIDC / API key / demo auth, RBAC roles, API scopes, step-up challenges, IP allowlists, request signing, idempotency |
| **Audit log** | Append-only `AuditEvent` and `SecurityEvent` records for every action |
| **Ops console** | Operations dashboard for policy decisions, journal entries, reconciliation evidence, and audit events |

## User Personas

- **Payer Admin** — creates batches, triggers analysis, submits payments
- **Approver** — reviews and approves `NEEDS_APPROVAL` batches
- **Finance Ops** — posts ACH returns and manual ledger adjustments; reconciles transfers
- **Support** — read-only view into payment status, policy decisions, and audit events
- **Payee** — receives payout; can have payment methods added via `POST /api/payees/:id/payment-methods`

## Local Entry Points

| Surface | URL |
| --- | --- |
| Payer dashboard | `http://localhost:3000` |
| Operations console | `http://localhost:3000/ops` |
| Temporal UI | `http://localhost:8080` |
