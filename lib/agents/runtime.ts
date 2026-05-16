import { chooseBestRail, quoteEligibleRails } from "@/lib/domain/rails";
import { BATCH_REVIEW_AMOUNT_CENTS, HIGH_VALUE_AMOUNT_CENTS, RISK_BLOCK_SCORE, RISK_REVIEW_SCORE } from "@/lib/domain/guardrails";
import {
  rails,
  recommendationSchema,
  type AgentRecommendationInput,
  type BatchSnapshot,
  type PaymentRequestSnapshot,
  type RailQuote
} from "@/lib/domain/types";

type Agent = {
  name: string;
  run(batch: BatchSnapshot): AgentRecommendationInput[];
};

type RiskTier = "LOW" | "MEDIUM" | "HIGH";

function recommendation(input: AgentRecommendationInput): AgentRecommendationInput {
  return recommendationSchema.parse(input);
}

function hasRequiredRequestFields(request: PaymentRequestSnapshot) {
  return Boolean(request.payeeId && request.amount > 0 && request.currency && request.purpose && request.idempotencyKey);
}

function duplicateIdempotencyKeys(batch: BatchSnapshot) {
  const counts = new Map<string, number>();
  for (const request of batch.requests) {
    counts.set(request.idempotencyKey, (counts.get(request.idempotencyKey) ?? 0) + 1);
  }
  return new Set([...counts.entries()].filter(([, count]) => count > 1).map(([key]) => key));
}

function profileCompleteness(request: PaymentRequestSnapshot) {
  const missing = [
    request.payee.displayName ? null : "display_name",
    request.payee.type ? null : "payee_type",
    request.payee.country ? null : "country",
    request.payee.currency ? null : "currency",
    request.payee.methods.length > 0 ? null : "payout_method"
  ].filter(Boolean);

  return { complete: missing.length === 0, missing };
}

function riskTier(score: number): RiskTier {
  if (score >= RISK_BLOCK_SCORE) return "HIGH";
  if (score >= RISK_REVIEW_SCORE) return "MEDIUM";
  return "LOW";
}

function ineligibleRails(quotes: RailQuote[]) {
  return quotes.filter((quote) => !quote.eligible).map((quote) => ({ rail: quote.rail, reason: quote.reason }));
}

function eligibleRails(quotes: RailQuote[]) {
  return quotes.filter((quote) => quote.eligible).map((quote) => quote.rail);
}

const agents: Agent[] = [
  {
    name: "Intake Agent",
    run: (batch) => {
      const duplicates = duplicateIdempotencyKeys(batch);
      return batch.requests.map((request) => {
        const requiredFieldsPresent = hasRequiredRequestFields(request);
        const amountValid = Number.isInteger(request.amount) && request.amount > 0;
        const currencyValid = request.currency.length === 3;
        const duplicateDetected = duplicates.has(request.idempotencyKey);
        const malformed = !requiredFieldsPresent || !amountValid || !currencyValid || duplicateDetected;

        return recommendation({
          agentName: "Intake Agent",
          severity: malformed ? "critical" : "info",
          summary: malformed ? "Payout instruction needs intake correction before approval." : "Payout instruction is normalized for policy review.",
          action: malformed ? "block_payment" : "no_action",
          confidence: 0.95,
          requestId: request.id,
          payload: {
            requiredFieldsPresent,
            amountValid,
            currencyValid,
            duplicateDetected,
            normalized: {
              amount: request.amount,
              currency: request.currency.toUpperCase(),
              purpose: request.purpose.trim(),
              idempotencyKey: request.idempotencyKey
            }
          }
        });
      });
    }
  },
  {
    name: "Payee Identity & Eligibility Agent",
    run: (batch) =>
      batch.requests.map((request) => {
        const completeness = profileCompleteness(request);
        const quotes = quoteEligibleRails(request.payee, request);
        const payeeEligible = completeness.complete && request.payee.verification === "verified" && eligibleRails(quotes).length > 0;

        return recommendation({
          agentName: "Payee Identity & Eligibility Agent",
          severity: payeeEligible ? "info" : "warning",
          summary: payeeEligible ? `${request.payee.displayName} is eligible for at least one payout rail.` : "Payee profile or destination needs attention.",
          action: payeeEligible ? "no_action" : "verify_payee",
          confidence: 0.96,
          requestId: request.id,
          payload: {
            payeeEligible,
            profileComplete: completeness.complete,
            missingFields: completeness.missing,
            verification: request.payee.verification,
            eligibleRails: eligibleRails(quotes),
            ineligibleRails: ineligibleRails(quotes),
            destinationOwnershipChecked: request.payee.methods.length > 0
          }
        });
      })
  },
  {
    name: "Compliance Agent",
    run: (batch) =>
      batch.requests.map((request) => {
        const purposeAllowed = request.purpose.trim().length > 0;
        const requiresTaxMetadata = ["contractor", "employee"].includes(request.payee.type.toLowerCase());
        const complianceDecision = !request.payee.sanctionsClear ? "BLOCK" : request.payee.amlPotentialMatch || !purposeAllowed ? "REVIEW" : "APPROVE";

        return recommendation({
          agentName: "Compliance Agent",
          severity: complianceDecision === "BLOCK" ? "critical" : complianceDecision === "REVIEW" ? "warning" : "info",
          summary: complianceDecision === "APPROVE" ? "Compliance controls passed for available profile data." : "Compliance review is required before payout release.",
          action: complianceDecision === "BLOCK" ? "block_payment" : complianceDecision === "REVIEW" ? "require_approval" : "no_action",
          confidence: 0.99,
          requestId: request.id,
          payload: {
            complianceDecision,
            sanctionsClear: request.payee.sanctionsClear,
            amlPotentialMatch: request.payee.amlPotentialMatch,
            jurisdiction: request.payee.country,
            purpose: request.purpose,
            purposeAllowed,
            taxReportingClassification: requiresTaxMetadata ? request.payee.type : "not_classified",
            auditNotes: [
              request.payee.sanctionsClear ? "Payee screening passed" : "Payee screening failed",
              request.payee.amlPotentialMatch ? "Potential AML match requires manual review" : "No AML potential match present",
              purposeAllowed ? "Payment purpose present" : "Payment purpose missing",
              `Jurisdiction observed: ${request.payee.country}`
            ]
          }
        });
      })
  },
  {
    name: "Risk & Fraud Agent",
    run: (batch) =>
      batch.requests.map((request) => {
        const tier = riskTier(request.payee.riskScore);
        const firstTimePayee = request.transfers.length === 0;
        const highValue = request.amount >= HIGH_VALUE_AMOUNT_CENTS;
        const signals = [
          firstTimePayee ? "first_time_payee" : null,
          highValue ? "high_value_payment" : null,
          request.payee.riskScore >= RISK_REVIEW_SCORE ? "watchlist_or_prior_risk_signal" : null,
          request.payee.amlPotentialMatch ? "aml_potential_match" : null,
          batch.totalAmount >= BATCH_REVIEW_AMOUNT_CENTS ? "large_batch" : null,
          request.transfers.some((transfer) => transfer.status === "FAILED") ? "prior_failed_transfer" : null
        ].filter(Boolean);

        return recommendation({
          agentName: "Risk & Fraud Agent",
          severity: tier === "HIGH" ? "critical" : tier === "MEDIUM" || highValue ? "warning" : "info",
          summary: tier === "HIGH" ? "High transaction risk; hold for review." : `Risk score ${request.payee.riskScore} is ${tier.toLowerCase()}.`,
          action: tier === "HIGH" ? "block_payment" : tier === "MEDIUM" || highValue || request.payee.amlPotentialMatch ? "require_approval" : "no_action",
          confidence: 0.91,
          requestId: request.id,
          payload: {
            riskScore: request.payee.riskScore,
            riskTier: tier,
            decision: tier === "HIGH" ? "HOLD_FOR_REVIEW" : tier === "MEDIUM" || highValue ? "REVIEW" : "ALLOW",
            signals
          }
        });
      })
  },
  {
    name: "Rail Eligibility Agent",
    run: (batch) =>
      batch.requests.map((request) => {
        const selected = chooseBestRail(request.payee, request);
        const quotes = quoteEligibleRails(request.payee, request);

        return recommendation({
          agentName: "Rail Eligibility Agent",
          severity: selected.eligible ? "info" : "critical",
          summary: selected.eligible ? `${selected.rail} is executable for this payout.` : selected.reason,
          action: selected.eligible ? "select_rail" : "block_payment",
          confidence: 0.94,
          requestId: request.id,
          payload: {
            selectedRail: selected.rail,
            availableRails: quotes.map((quote) => ({
              rail: quote.rail,
              eligible: quote.eligible,
              reason: quote.reason,
              estimatedCost: quote.feeAmount,
              etaMinutes: quote.etaMinutes
            })),
            evaluatedRails: rails
          }
        });
      })
  },
  {
    name: "Cost & Speed Optimization Agent",
    run: (batch) =>
      batch.requests.map((request) => {
        const selected = chooseBestRail(request.payee, request);
        const requestedRail = request.requestedRail ?? request.payee.preferredRail;

        return recommendation({
          agentName: "Cost & Speed Optimization Agent",
          severity: selected.eligible ? "info" : "warning",
          summary: selected.eligible
            ? `${selected.rail} balances fee ${selected.feeAmount} cents and ETA ${selected.etaMinutes} minutes.`
            : "No eligible rail is available for optimization.",
          action: selected.eligible ? "select_rail" : "no_action",
          confidence: 0.88,
          requestId: request.id,
          payload: {
            recommendedRail: selected.rail,
            requestedRail,
            reason: selected.eligible
              ? `${selected.rail} is the best eligible rail under current cost and speed rules.`
              : selected.reason,
            feeAmount: selected.feeAmount,
            etaMinutes: selected.etaMinutes
          }
        });
      })
  },
  {
    name: "Funding & Liquidity Agent",
    run: (batch) => [
      recommendation({
        agentName: "Funding & Liquidity Agent",
        severity: batch.totalAmount > batch.fundingBalance ? "critical" : "info",
        summary: batch.totalAmount > batch.fundingBalance ? "Batch exceeds available funding." : "Funding is sufficient for reservation before submission.",
        action: batch.totalAmount > batch.fundingBalance ? "block_payment" : "reserve_funds",
        confidence: 0.98,
        payload: {
          totalAmount: batch.totalAmount,
          fundingBalance: batch.fundingBalance,
          fundsCovered: batch.totalAmount <= batch.fundingBalance,
          releaseRule: "prefunded_or_reserved_or_approved_credit_only"
        }
      })
    ]
  },
  {
    name: "Payment Execution Agent",
    run: (batch) =>
      batch.requests.map((request) =>
        recommendation({
          agentName: "Payment Execution Agent",
          severity: request.status === "APPROVED" ? "info" : "warning",
          summary: "Execution is delegated to the orchestrator after policy approval and fund reservation.",
          action: "submit_via_orchestrator",
          confidence: 0.87,
          requestId: request.id,
          payload: {
            canMutateMoneyMovement: false,
            selectedRail: request.selectedRail,
            idempotencyKey: request.idempotencyKey,
            existingTransferCount: request.transfers.length,
            stateGuard: "orchestrator_policy_ledger"
          }
        })
      )
  },
  {
    name: "Exception & Retry Agent",
    run: (batch) =>
      batch.requests.map((request) => {
        const failedTransfers = request.transfers.filter((transfer) => transfer.status === "FAILED");
        const returnedTransfers = request.transfers.filter((transfer) => transfer.reconciliationStatus === "RETURNED");
        const needsRetryReview = failedTransfers.length > 0 || returnedTransfers.length > 0 || request.payee.riskScore >= 75;

        return recommendation({
          agentName: "Exception & Retry Agent",
          severity: needsRetryReview ? "warning" : "info",
          summary: needsRetryReview ? "Retry or return handling must be routed through policy with the same idempotency controls." : "No retry concern detected.",
          action: needsRetryReview ? "retry_via_orchestrator" : "no_action",
          confidence: 0.82,
          requestId: request.id,
          payload: {
            failedTransfers: failedTransfers.map((transfer) => ({ id: transfer.id, reason: transfer.failureReason })),
            returnedTransfers: returnedTransfers.map((transfer) => transfer.id),
            retriesRequirePolicy: true,
            duplicatePayoutGuard: ["idempotency_key", "payment_state_lock", "existing_transfer_check"]
          }
        });
      })
  },
  {
    name: "Notification Agent",
    run: (batch) => [
      recommendation({
        agentName: "Notification Agent",
        severity: "info",
        summary: "Notify payers and payees from lifecycle events; delivery remains outside this mock runtime.",
        action: "notify_party",
        confidence: 0.86,
        payload: {
          events: ["payee_invited", "destination_verified", "payout_submitted", "payout_completed", "payout_failed", "payee_action_required", "payment_returned", "manual_review_needed"],
          channels: ["email", "sms", "in_app", "webhook", "payer_ops"],
          canSendDirectly: false,
          currentBatchStatus: batch.status
        }
      })
    ]
  },
  {
    name: "Reconciliation Agent",
    run: (batch) => {
      const transfers = batch.requests.flatMap((request) => request.transfers);
      const unsettledCount = transfers.filter((transfer) => transfer.status === "SUBMITTED").length;
      const exceptionCount = transfers.filter((transfer) => transfer.status === "FAILED" || transfer.reconciliationStatus === "EXCEPTION").length;

      return [
        recommendation({
          agentName: "Reconciliation Agent",
          severity: exceptionCount > 0 ? "warning" : "info",
          summary: transfers.length > 0 ? "Match rail transfer status against ledger and reconciliation records." : "No submitted transfers are available for reconciliation.",
          action: transfers.length > 0 ? "reconcile" : "no_action",
          confidence: 0.9,
          payload: {
            transferCount: transfers.length,
            unsettledCount,
            exceptionCount,
            settlementIntegrity: "ledger_first"
          }
        })
      ];
    }
  },
  {
    name: "Support Intelligence Agent",
    run: (batch) => [
      recommendation({
        agentName: "Support Intelligence Agent",
        severity: "info",
        summary: "Prepare support context from policy decisions, rail status, audit events, and reconciliation state.",
        action: "support_context",
        confidence: 0.84,
        payload: {
          supportedQuestions: ["why_failed", "has_payee_been_paid", "which_rail", "was_returned", "payee_action_needed", "why_held"],
          canOverrideCompliance: false,
          exposeSensitiveTokens: false,
          requestStatuses: batch.requests.map((request) => ({ requestId: request.id, status: request.status, reconciliationStatus: request.reconciliationStatus }))
        }
      })
    ]
  }
];

export function runDeterministicAgents(batch: BatchSnapshot): AgentRecommendationInput[] {
  return agents.flatMap((agent) => agent.run(batch));
}

export function parseLlmNarrative(raw: unknown) {
  const parsed = zodNarrative.safeParse(raw);
  if (!parsed.success) return null;
  return parsed.data;
}

const zodNarrative = recommendationSchema
  .pick({ agentName: true, severity: true, summary: true, confidence: true, payload: true })
  .extend({
    action: recommendationSchema.shape.action.refine((action) => action === "no_action", "LLM narratives cannot request payment actions")
  });
