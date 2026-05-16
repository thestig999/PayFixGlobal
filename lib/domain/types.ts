import { z } from "zod";

export const rails = [
  "ACH",
  "PAYPAL",
  "VENMO",
  "CASH_APP",
  "VISA_DIRECT",
  "MASTERCARD_SEND",
  "IACH",
  "WIRE",
  "STRIPE"
] as const;

export type Rail = (typeof rails)[number];

export type BatchStatus =
  | "DRAFT"
  | "ANALYZING"
  | "NEEDS_APPROVAL"
  | "BLOCKED"
  | "APPROVED"
  | "SUBMITTED"
  | "PARTIALLY_SETTLED"
  | "SETTLED"
  | "FAILED"
  | "RECONCILING"
  | "RECONCILED";

export type RequestStatus =
  | "DRAFT"
  | "ANALYZED"
  | "NEEDS_APPROVAL"
  | "BLOCKED"
  | "APPROVED"
  | "SUBMITTED"
  | "SETTLED"
  | "FAILED"
  | "RECONCILED";

export const reconciliationStatuses = ["UNRECONCILED", "MATCHED", "EXCEPTION", "RETURNED", "ADJUSTED"] as const;
export type ReconciliationStatus = (typeof reconciliationStatuses)[number];

export const ledgerDirections = ["DEBIT", "CREDIT"] as const;
export type LedgerDirection = (typeof ledgerDirections)[number];

export const ledgerAccounts = [
  "cash",
  "payer_liability",
  "payee_payable",
  "rail_clearing",
  "payer_fee_expense",
  "platform_revenue",
  "rail_receivable",
  "adjustment_clearing"
] as const;
export type LedgerAccount = (typeof ledgerAccounts)[number];

export const ledgerEventTypes = [
  "PAYER_FUNDS_PLATFORM_WALLET",
  "PAYOUT_APPROVED",
  "PAYOUT_SUBMITTED",
  "PAYOUT_SETTLED",
  "FEE_CHARGED",
  "ACH_RETURN",
  "ADJUSTMENT"
] as const;
export type LedgerEventType = (typeof ledgerEventTypes)[number];

export type PolicyOutcome = "APPROVED" | "NEEDS_APPROVAL" | "BLOCKED";

export type RailRoutingOutcome = "ROUTED" | "NEEDS_APPROVAL" | "BLOCKED";

export type RailFallbackPolicy = "pre_and_post" | "pre_submit_only" | "manual_review";

export type RailRoutingConfig = {
  enabledRails: Rail[];
  fallbackPolicy: RailFallbackPolicy;
};

export type PaymentMethodSnapshot = {
  id: string;
  rail: Rail;
  label: string;
  country: string;
  currency: string;
  isDefault: boolean;
  createdAt: Date;
};

export type RailTransferSnapshot = {
  id: string;
  rail: Rail;
  externalRef: string;
  status: "QUEUED" | "SUBMITTED" | "SETTLED" | "FAILED";
  reconciliationStatus: ReconciliationStatus;
  feeAmount: number;
  etaMinutes: number;
  failureReason?: string | null;
};

export type PayeeSnapshot = {
  id: string;
  displayName: string;
  type: string;
  country: string;
  currency: string;
  verification: string;
  riskScore: number;
  sanctionsClear: boolean;
  amlPotentialMatch: boolean;
  preferredRail: Rail;
  methods: PaymentMethodSnapshot[];
};

export type PaymentRequestSnapshot = {
  id: string;
  payeeId: string;
  amount: number;
  currency: string;
  purpose: string;
  requestedRail?: Rail | null;
  selectedRail?: Rail | null;
  status: RequestStatus;
  reconciliationStatus: ReconciliationStatus;
  idempotencyKey: string;
  payee: PayeeSnapshot;
  transfers: RailTransferSnapshot[];
};

export type BatchSnapshot = {
  id: string;
  businessId: string;
  name: string;
  status: BatchStatus;
  totalAmount: number;
  currency: string;
  fundingBalance: number;
  requests: PaymentRequestSnapshot[];
};

export const recommendationSchema = z.object({
  agentName: z.string().min(2),
  severity: z.enum(["info", "warning", "critical"]),
  summary: z.string().min(1),
  action: z.enum([
    "verify_payee",
    "block_payment",
    "require_approval",
    "select_rail",
    "reserve_funds",
    "submit_via_orchestrator",
    "retry_via_orchestrator",
    "notify_party",
    "reconcile",
    "support_context",
    "no_action"
  ]),
  confidence: z.number().min(0).max(1),
  requestId: z.string().optional(),
  payload: z.record(z.unknown())
});

export type AgentRecommendationInput = z.infer<typeof recommendationSchema>;

export type PolicyDecisionInput = {
  requestId?: string;
  outcome: PolicyOutcome;
  reason: string;
  rules: Record<string, unknown>;
};

export type RailQuote = {
  rail: Rail;
  eligible: boolean;
  reason: string;
  feeAmount: number;
  etaMinutes: number;
};

export type RailRoutingStepName =
  | "preferred_method"
  | "payer_enabled"
  | "payee_eligible"
  | "amount_limit"
  | "compliance"
  | "risk"
  | "funds"
  | "route_payment"
  | "fallback_policy";

export type RailRoutingStep = {
  step: RailRoutingStepName;
  passed: boolean;
  rail?: Rail;
  reason: string;
};

export type RailRoutingDecision = {
  requestId: string;
  preferredRail: Rail;
  selectedRail?: Rail;
  outcome: RailRoutingOutcome;
  reason: string;
  failureReason?: string;
  selectedQuote?: RailQuote;
  fallbackCandidates: RailQuote[];
  fallbackUsed: boolean;
  steps: RailRoutingStep[];
};

export type RailTransferResult = {
  rail: Rail;
  status: "SUBMITTED" | "SETTLED" | "FAILED";
  externalRef: string;
  feeAmount: number;
  etaMinutes: number;
  failureReason?: string;
};

export const railLabels: Record<Rail, string> = {
  ACH: "ACH",
  PAYPAL: "PayPal",
  VENMO: "Venmo",
  CASH_APP: "Cash App",
  VISA_DIRECT: "Visa Direct",
  MASTERCARD_SEND: "Mastercard Send",
  IACH: "International ACH",
  WIRE: "Wire",
  STRIPE: "Stripe"
};

export function railLabel(rail: string | null | undefined) {
  if (!rail) return "Unselected";
  return railLabels[rail as Rail] ?? rail.replaceAll("_", " ");
}

export function formatMoney(cents: number, currency = "USD") {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency
  }).format(cents / 100);
}
