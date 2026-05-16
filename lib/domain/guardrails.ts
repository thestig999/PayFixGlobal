import type { PaymentMethodSnapshot, PaymentRequestSnapshot, Rail } from "./types";

export const HIGH_VALUE_AMOUNT_CENTS = 100_000_00;
export const BATCH_REVIEW_AMOUNT_CENTS = 250_000_00;
export const RISK_REVIEW_SCORE = 65;
export const RISK_BLOCK_SCORE = 85;
export const NEW_DESTINATION_WINDOW_DAYS = 7;
export const HIGH_RISK_DESTINATION_COUNTRIES = ["BR"] as const;
export const MANUAL_REVIEW_RAILS: Rail[] = ["WIRE", "IACH"];

export const AGENT_ALLOWED_CAPABILITIES = [
  "classify_payout_requests",
  "recommend_rails",
  "detect_anomalies",
  "summarize_failures",
  "generate_support_explanations",
  "recommend_retry_fallback_paths",
  "prioritize_manual_review_queues",
  "forecast_funding_needs",
  "explain_payment_statuses"
] as const;

export const AGENT_PROHIBITED_AUTONOMOUS_ACTIONS = [
  "override_compliance_blocks",
  "approve_sanctioned_payees",
  "move_funds_without_policy_authorization",
  "change_payee_destination_without_confirmation",
  "increase_limits",
  "disable_controls",
  "retry_indefinitely",
  "create_new_funding_sources",
  "approve_high_risk_wires"
] as const;

export const HUMAN_APPROVAL_REQUIREMENTS = [
  "high_value_wires",
  "new_payee_destination_with_high_value_payout",
  "sanctions_or_aml_potential_match",
  "repeated_failed_payout_attempts",
  "unusual_payer_batch_behavior",
  "international_high_risk_corridors",
  "risk_score_threshold_breach"
] as const;

export function selectedPaymentMethod(request: PaymentRequestSnapshot, rail: Rail): PaymentMethodSnapshot | undefined {
  const matchingMethods = request.payee.methods.filter((method) => method.rail === rail);
  return matchingMethods.find((method) => method.isDefault) ?? matchingMethods[0];
}

export function isNewDestination(method: PaymentMethodSnapshot | undefined, now = new Date()) {
  if (!method) return false;
  const ageMs = now.getTime() - method.createdAt.getTime();
  return ageMs >= 0 && ageMs <= NEW_DESTINATION_WINDOW_DAYS * 24 * 60 * 60 * 1000;
}

export function isHighRiskInternationalCorridor(request: PaymentRequestSnapshot, rail: Rail) {
  return MANUAL_REVIEW_RAILS.includes(rail) && HIGH_RISK_DESTINATION_COUNTRIES.some((country) => country === request.payee.country);
}
