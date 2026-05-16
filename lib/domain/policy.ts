import { routePaymentRail } from "./rails";
import {
  BATCH_REVIEW_AMOUNT_CENTS,
  HIGH_VALUE_AMOUNT_CENTS,
  MANUAL_REVIEW_RAILS,
  RISK_BLOCK_SCORE,
  RISK_REVIEW_SCORE,
  isHighRiskInternationalCorridor,
  isNewDestination,
  selectedPaymentMethod
} from "./guardrails";
import type { BatchSnapshot, PolicyDecisionInput } from "./types";

export function evaluatePaymentRequest(batch: BatchSnapshot, requestId: string): PolicyDecisionInput {
  const request = batch.requests.find((item) => item.id === requestId);
  if (!request) {
    return {
      requestId,
      outcome: "BLOCKED",
      reason: "Payment request was not found",
      rules: { requestExists: false }
    };
  }

  const payee = request.payee;
  const routing = routePaymentRail(batch, request);
  const selectedRail = routing.selectedRail ?? routing.selectedQuote?.rail ?? request.requestedRail ?? payee.preferredRail;
  const paymentMethod = selectedPaymentMethod(request, selectedRail);
  const failedTransferCount = request.transfers.filter((transfer) => transfer.status === "FAILED").length;
  const newDestination = isNewDestination(paymentMethod);
  const highRiskCorridor = isHighRiskInternationalCorridor(request, selectedRail);
  const manualReviewReasons = [
    request.amount >= HIGH_VALUE_AMOUNT_CENTS ? "high_value_payout" : null,
    MANUAL_REVIEW_RAILS.includes(selectedRail) ? `rail_requires_manual_review:${selectedRail}` : null,
    request.amount >= HIGH_VALUE_AMOUNT_CENTS && newDestination ? "new_destination_high_value_payout" : null,
    payee.amlPotentialMatch ? "aml_potential_match" : null,
    failedTransferCount >= 2 ? "repeated_failed_payout_attempts" : null,
    highRiskCorridor ? "international_high_risk_corridor" : null,
    payee.riskScore >= RISK_REVIEW_SCORE ? "risk_score_threshold_breach" : null,
    routing.outcome === "NEEDS_APPROVAL" ? "routing_requires_manual_approval" : null
  ].filter(Boolean);
  const rules = {
    sanctionsClear: payee.sanctionsClear,
    amlPotentialMatch: payee.amlPotentialMatch,
    riskScore: payee.riskScore,
    verification: payee.verification,
    selectedRail,
    railEligible: routing.selectedQuote?.eligible ?? false,
    amount: request.amount,
    selectedPaymentMethodId: paymentMethod?.id,
    selectedPaymentMethodCreatedAt: paymentMethod?.createdAt.toISOString(),
    newDestination,
    failedTransferCount,
    highRiskCorridor,
    manualReviewReasons,
    routing,
    thresholds: {
      highValueAmount: HIGH_VALUE_AMOUNT_CENTS,
      riskReviewScore: RISK_REVIEW_SCORE,
      riskBlockScore: RISK_BLOCK_SCORE
    }
  };

  if (routing.outcome === "BLOCKED") {
    return { requestId, outcome: "BLOCKED", reason: routing.failureReason ?? routing.reason, rules };
  }

  if (request.amount > 50_000_00 && payee.verification !== "verified") {
    return { requestId, outcome: "BLOCKED", reason: "Large payment requires verified payee", rules };
  }

  if (manualReviewReasons.length > 0) {
    return { requestId, outcome: "NEEDS_APPROVAL", reason: "Payment requires manual approval under payer policy", rules };
  }

  return { requestId, outcome: "APPROVED", reason: "Payment satisfies deterministic policy", rules };
}

export function evaluateBatch(batch: BatchSnapshot): PolicyDecisionInput {
  const requestDecisions = batch.requests.map((request) => evaluatePaymentRequest(batch, request.id));
  const blockedCount = requestDecisions.filter((decision) => decision.outcome === "BLOCKED").length;
  const approvalCount = requestDecisions.filter((decision) => decision.outcome === "NEEDS_APPROVAL").length;
  const unusualBatchBehavior = batch.totalAmount >= BATCH_REVIEW_AMOUNT_CENTS;
  const manualReviewReasons = [
    ...requestDecisions.flatMap((decision) => {
      const reasons = decision.rules.manualReviewReasons;
      return Array.isArray(reasons) ? reasons.map((reason) => `${decision.requestId}:${reason}`) : [];
    }),
    unusualBatchBehavior ? "unusual_payer_batch_behavior" : null
  ].filter(Boolean);

  if (batch.totalAmount > batch.fundingBalance) {
    return {
      outcome: "BLOCKED",
      reason: "Batch exceeds available funding balance",
      rules: { totalAmount: batch.totalAmount, fundingBalance: batch.fundingBalance, manualReviewReasons }
    };
  }

  if (blockedCount > 0) {
    return {
      outcome: "BLOCKED",
      reason: `${blockedCount} payment request(s) blocked by policy`,
      rules: { blockedCount, approvalCount, manualReviewReasons }
    };
  }

  if (approvalCount > 0 || unusualBatchBehavior) {
    return {
      outcome: "NEEDS_APPROVAL",
      reason: "Batch requires payer approval before submission",
      rules: { totalAmount: batch.totalAmount, approvalCount, unusualBatchBehavior, manualReviewReasons }
    };
  }

  return {
    outcome: "APPROVED",
    reason: "Batch satisfies deterministic policy",
    rules: { totalAmount: batch.totalAmount, approvalCount, manualReviewReasons }
  };
}
