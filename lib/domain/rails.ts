import type {
  BatchSnapshot,
  PayeeSnapshot,
  PaymentRequestSnapshot,
  Rail,
  RailQuote,
  RailRoutingConfig,
  RailRoutingDecision,
  RailRoutingStep,
  RailTransferResult
} from "./types";
import { RISK_BLOCK_SCORE, RISK_REVIEW_SCORE } from "./guardrails";

type RailProfile = {
  rail: Rail;
  countries: string[] | "global";
  currencies: string[] | "global";
  maxAmount: number;
  baseFee: number;
  basisPoints: number;
  etaMinutes: number;
  requiresVerifiedPayee: boolean;
};

export type RailRiskControl = {
  rail: Rail;
  keyRisks: readonly string[];
  controls: readonly string[];
};

const profiles: RailProfile[] = [
  { rail: "ACH", countries: ["US"], currencies: ["USD"], maxAmount: 100_000_00, baseFee: 25, basisPoints: 0, etaMinutes: 1440, requiresVerifiedPayee: true },
  { rail: "PAYPAL", countries: ["US", "CA", "GB", "EU"], currencies: ["USD", "CAD", "GBP", "EUR"], maxAmount: 25_000_00, baseFee: 49, basisPoints: 90, etaMinutes: 60, requiresVerifiedPayee: false },
  { rail: "VENMO", countries: ["US"], currencies: ["USD"], maxAmount: 5_000_00, baseFee: 35, basisPoints: 80, etaMinutes: 20, requiresVerifiedPayee: false },
  { rail: "CASH_APP", countries: ["US"], currencies: ["USD"], maxAmount: 10_000_00, baseFee: 35, basisPoints: 85, etaMinutes: 20, requiresVerifiedPayee: false },
  { rail: "VISA_DIRECT", countries: "global", currencies: ["USD", "CAD", "EUR", "GBP"], maxAmount: 50_000_00, baseFee: 75, basisPoints: 110, etaMinutes: 15, requiresVerifiedPayee: true },
  { rail: "MASTERCARD_SEND", countries: "global", currencies: ["USD", "CAD", "EUR", "GBP"], maxAmount: 50_000_00, baseFee: 75, basisPoints: 105, etaMinutes: 15, requiresVerifiedPayee: true },
  { rail: "IACH", countries: "global", currencies: "global", maxAmount: 75_000_00, baseFee: 450, basisPoints: 35, etaMinutes: 4320, requiresVerifiedPayee: true },
  { rail: "WIRE", countries: "global", currencies: "global", maxAmount: 1_000_000_00, baseFee: 2500, basisPoints: 10, etaMinutes: 240, requiresVerifiedPayee: true },
  { rail: "STRIPE", countries: "global", currencies: ["USD", "CAD", "EUR", "GBP"], maxAmount: 100_000_00, baseFee: 30, basisPoints: 95, etaMinutes: 1440, requiresVerifiedPayee: true }
];

const railRiskControls: readonly RailRiskControl[] = [
  {
    rail: "ACH",
    keyRisks: ["Returns", "Account fraud", "Delayed settlement"],
    controls: ["Account verification", "Return monitoring", "Prefunding", "Limits"]
  },
  {
    rail: "PAYPAL",
    keyRisks: ["Wrong recipient email", "Wallet limitations"],
    controls: ["Recipient confirmation", "PayPal status webhooks", "Fallback"]
  },
  {
    rail: "VENMO",
    keyRisks: ["Handle mismatch", "Consumer wallet constraints"],
    controls: ["Handle verification", "Clear consent", "Fallback"]
  },
  {
    rail: "CASH_APP",
    keyRisks: ["Limited payout API availability"],
    controls: ["Treat as card-linked or partner-only"]
  },
  {
    rail: "VISA_DIRECT",
    keyRisks: ["Card eligibility", "Fraud", "Instant irreversibility"],
    controls: ["Card verification", "Limits", "Risk scoring"]
  },
  {
    rail: "MASTERCARD_SEND",
    keyRisks: ["Card/account eligibility", "Instant risk"],
    controls: ["Same as Visa Direct"]
  },
  {
    rail: "IACH",
    keyRisks: ["FX", "Local banking errors", "Sanctions"],
    controls: ["Corridor rules", "FX quote", "Sanctions screening"]
  },
  {
    rail: "WIRE",
    keyRisks: ["Irreversibility", "Beneficiary fraud"],
    controls: ["Dual approval", "Callback verification", "Templates"]
  },
  {
    rail: "STRIPE",
    keyRisks: ["Connected account onboarding", "Payout delays"],
    controls: ["Stripe account status checks", "Balance monitoring"]
  }
];

export const defaultRailRoutingConfig: RailRoutingConfig = {
  enabledRails: profiles.map((profile) => profile.rail),
  fallbackPolicy: "pre_and_post"
};

const fallbackRailOrder: Partial<Record<Rail, Rail[]>> = {
  VENMO: ["PAYPAL", "ACH"],
  PAYPAL: ["ACH", "VISA_DIRECT", "MASTERCARD_SEND"],
  VISA_DIRECT: ["MASTERCARD_SEND", "ACH"],
  MASTERCARD_SEND: ["VISA_DIRECT", "ACH"],
  CASH_APP: ["VISA_DIRECT", "MASTERCARD_SEND", "ACH"],
  WIRE: ["ACH"],
  IACH: ["WIRE"],
  STRIPE: ["ACH", "PAYPAL"]
};

function feeAmount(profile: RailProfile, request: PaymentRequestSnapshot) {
  return profile.baseFee + Math.ceil((request.amount * profile.basisPoints) / 10_000);
}

function quoteFromProfile(profile: RailProfile, request: PaymentRequestSnapshot, eligible: boolean, reason: string): RailQuote {
  return {
    rail: profile.rail,
    eligible,
    reason,
    feeAmount: feeAmount(profile, request),
    etaMinutes: profile.etaMinutes
  };
}

function failStep(step: RailRoutingStep["step"], rail: Rail, reason: string): RailRoutingStep {
  return { step, rail, passed: false, reason };
}

function passStep(step: RailRoutingStep["step"], rail: Rail, reason: string): RailRoutingStep {
  return { step, rail, passed: true, reason };
}

function evaluateRailSteps(
  rail: Rail,
  payee: PayeeSnapshot,
  request: PaymentRequestSnapshot,
  config: RailRoutingConfig = defaultRailRoutingConfig
): { quote: RailQuote; steps: RailRoutingStep[] } {
  const profile = profiles.find((item) => item.rail === rail);
  if (!profile) {
    return {
      quote: { rail, eligible: false, reason: "Rail is not registered", feeAmount: 0, etaMinutes: 0 },
      steps: [failStep("payer_enabled", rail, "Rail is not registered")]
    };
  }

  const steps: RailRoutingStep[] = [];
  const method = payee.methods.find((item) => item.rail === rail);
  if (!method) {
    steps.push(failStep("preferred_method", rail, "payee has no payout method for this rail"));
    return { quote: quoteFromProfile(profile, request, false, steps.at(-1)?.reason ?? "ineligible"), steps };
  }
  steps.push(passStep("preferred_method", rail, "payee has a payout method for this rail"));

  const enabled = config.enabledRails.includes(rail);
  if (!enabled) {
    steps.push(failStep("payer_enabled", rail, "rail is disabled for payer"));
    return { quote: quoteFromProfile(profile, request, false, steps.at(-1)?.reason ?? "ineligible"), steps };
  }
  steps.push(passStep("payer_enabled", rail, "rail is enabled for payer"));

  const countryOk = profile.countries === "global" || profile.countries.includes(payee.country);
  const currencyOk = profile.currencies === "global" || profile.currencies.includes(request.currency);
  const verificationOk = !profile.requiresVerifiedPayee || payee.verification === "verified";
  const methodCountryOk = method.country === payee.country;
  const methodCurrencyOk = method.currency === request.currency;
  const payeeEligibilityReasons = [
    countryOk ? null : `rail does not support ${payee.country}`,
    currencyOk ? null : `rail does not support ${request.currency}`,
    methodCountryOk ? null : `payment method country ${method.country} does not match payee country ${payee.country}`,
    methodCurrencyOk ? null : `payment method currency ${method.currency} does not match request currency ${request.currency}`,
    verificationOk ? null : "rail requires verified payee"
  ].filter(Boolean);

  if (payeeEligibilityReasons.length > 0) {
    steps.push(failStep("payee_eligible", rail, payeeEligibilityReasons.join("; ")));
    return { quote: quoteFromProfile(profile, request, false, steps.at(-1)?.reason ?? "ineligible"), steps };
  }
  steps.push(passStep("payee_eligible", rail, "payee is eligible for this rail"));

  const amountOk = request.amount <= profile.maxAmount;
  if (!amountOk) {
    steps.push(failStep("amount_limit", rail, "amount exceeds rail limit"));
    return { quote: quoteFromProfile(profile, request, false, steps.at(-1)?.reason ?? "ineligible"), steps };
  }
  steps.push(passStep("amount_limit", rail, "amount fits rail limits"));

  return { quote: quoteFromProfile(profile, request, true, "eligible"), steps };
}

export function quoteRail(
  rail: Rail,
  payee: PayeeSnapshot,
  request: PaymentRequestSnapshot,
  config: RailRoutingConfig = defaultRailRoutingConfig
): RailQuote {
  return evaluateRailSteps(rail, payee, request, config).quote;
}

export function quoteEligibleRails(
  payee: PayeeSnapshot,
  request: PaymentRequestSnapshot,
  config: RailRoutingConfig = defaultRailRoutingConfig
) {
  return profiles.map((profile) => quoteRail(profile.rail, payee, request, config));
}

function sortedFallbackCandidates(
  payee: PayeeSnapshot,
  request: PaymentRequestSnapshot,
  preferredRail: Rail,
  excludedRails: Rail[] = [],
  config: RailRoutingConfig = defaultRailRoutingConfig
) {
  const candidates = quoteEligibleRails(payee, request, config)
    .filter((quote) => quote.eligible && !excludedRails.includes(quote.rail))
    .sort((a, b) => a.feeAmount - b.feeAmount || a.etaMinutes - b.etaMinutes);
  const preferredOrder = fallbackRailOrder[preferredRail];
  if (!preferredOrder) return candidates;

  const rank = new Map(preferredOrder.map((rail, index) => [rail, index]));
  return candidates.sort((a, b) => {
    const aRank = rank.get(a.rail) ?? Number.MAX_SAFE_INTEGER;
    const bRank = rank.get(b.rail) ?? Number.MAX_SAFE_INTEGER;
    return aRank - bRank || a.feeAmount - b.feeAmount || a.etaMinutes - b.etaMinutes;
  });
}

export function chooseBestRail(
  payee: PayeeSnapshot,
  request: PaymentRequestSnapshot,
  config: RailRoutingConfig = defaultRailRoutingConfig
): RailQuote {
  const preferred = request.requestedRail ?? payee.preferredRail;
  const preferredQuote = quoteRail(preferred, payee, request, config);
  if (preferredQuote.eligible) return preferredQuote;

  return sortedFallbackCandidates(payee, request, preferred, [preferred], config)[0] ?? preferredQuote;
}

function buildBlockedRoutingDecision(
  request: PaymentRequestSnapshot,
  preferredRail: Rail,
  steps: RailRoutingStep[],
  fallbackCandidates: RailQuote[],
  reason: string,
  selectedQuote?: RailQuote,
  fallbackUsed = false
): RailRoutingDecision {
  return {
    requestId: request.id,
    preferredRail,
    selectedRail: selectedQuote?.eligible ? selectedQuote.rail : undefined,
    outcome: "BLOCKED",
    reason,
    failureReason: reason,
    selectedQuote,
    fallbackCandidates,
    fallbackUsed,
    steps
  };
}

export function routePaymentRail(
  batch: BatchSnapshot,
  request: PaymentRequestSnapshot,
  config: RailRoutingConfig = defaultRailRoutingConfig
): RailRoutingDecision {
  const preferredRail = request.requestedRail ?? request.payee.preferredRail;
  const preferredEvaluation = evaluateRailSteps(preferredRail, request.payee, request, config);
  const steps = [...preferredEvaluation.steps];
  const fallbackCandidates = sortedFallbackCandidates(request.payee, request, preferredRail, [preferredRail], config);
  let selectedQuote = preferredEvaluation.quote;
  let fallbackUsed = false;

  if (!selectedQuote.eligible) {
    const fallbackAllowed = config.fallbackPolicy === "pre_and_post" || config.fallbackPolicy === "pre_submit_only";
    if (!fallbackAllowed || fallbackCandidates.length === 0) {
      steps.push({
        step: "fallback_policy",
        rail: preferredRail,
        passed: false,
        reason: fallbackAllowed ? "no eligible fallback rail is available" : "fallback policy requires manual review"
      });
      return buildBlockedRoutingDecision(
        request,
        preferredRail,
        steps,
        fallbackCandidates,
        selectedQuote.reason,
        selectedQuote
      );
    }

    selectedQuote = fallbackCandidates[0];
    fallbackUsed = true;
    steps.push({
      step: "fallback_policy",
      rail: selectedQuote.rail,
      passed: true,
      reason: `fallback selected ${selectedQuote.rail} after ${preferredRail} failed: ${preferredEvaluation.quote.reason}`
    });
  }

  if (!request.payee.sanctionsClear || request.purpose.trim().length === 0) {
    const reason = !request.payee.sanctionsClear ? "Payee failed sanctions control" : "Payment purpose is required for compliance";
    steps.push({ step: "compliance", rail: selectedQuote.rail, passed: false, reason });
    return buildBlockedRoutingDecision(request, preferredRail, steps, fallbackCandidates, reason, selectedQuote, fallbackUsed);
  }
  steps.push({
    step: "compliance",
    rail: selectedQuote.rail,
    passed: true,
    reason: request.payee.amlPotentialMatch ? "compliance approved with AML manual review requirement" : "compliance controls approved"
  });

  if (request.payee.riskScore >= RISK_BLOCK_SCORE) {
    const reason = "Payee risk score exceeds payment policy";
    steps.push({ step: "risk", rail: selectedQuote.rail, passed: false, reason });
    return buildBlockedRoutingDecision(request, preferredRail, steps, fallbackCandidates, reason, selectedQuote, fallbackUsed);
  }
  const requiresApproval = request.payee.riskScore >= RISK_REVIEW_SCORE || request.payee.amlPotentialMatch;
  steps.push({
    step: "risk",
    rail: selectedQuote.rail,
    passed: true,
    reason: requiresApproval ? "risk approved with manual approval requirement" : "risk approved"
  });

  if (batch.totalAmount > batch.fundingBalance) {
    const reason = "Batch exceeds available funding balance";
    steps.push({ step: "funds", rail: selectedQuote.rail, passed: false, reason });
    return buildBlockedRoutingDecision(request, preferredRail, steps, fallbackCandidates, reason, selectedQuote, fallbackUsed);
  }
  steps.push({ step: "funds", rail: selectedQuote.rail, passed: true, reason: "payer has available funds" });

  steps.push({ step: "route_payment", rail: selectedQuote.rail, passed: true, reason: `route payment via ${selectedQuote.rail}` });

  return {
    requestId: request.id,
    preferredRail,
    selectedRail: selectedQuote.rail,
    outcome: requiresApproval ? "NEEDS_APPROVAL" : "ROUTED",
    reason: requiresApproval ? "Payment requires manual approval under payer policy" : "Payment routed",
    selectedQuote,
    fallbackCandidates,
    fallbackUsed,
    steps
  };
}

export function nextFallbackRail(
  request: PaymentRequestSnapshot,
  failedRails: Rail[],
  config: RailRoutingConfig = defaultRailRoutingConfig
): RailQuote | null {
  if (config.fallbackPolicy !== "pre_and_post") return null;
  const lastFailedRail = failedRails.at(-1) ?? request.selectedRail ?? request.requestedRail ?? request.payee.preferredRail;
  return sortedFallbackCandidates(request.payee, request, lastFailedRail, failedRails, config)[0] ?? null;
}

export function submitMockTransfer(request: PaymentRequestSnapshot, rail: Rail): RailTransferResult {
  const quote = quoteRail(rail, request.payee, request);
  const externalRef = `mock_${rail.toLowerCase()}_${request.idempotencyKey.slice(0, 10)}`;

  if (!quote.eligible) {
    return {
      rail,
      status: "FAILED",
      externalRef,
      feeAmount: 0,
      etaMinutes: 0,
      failureReason: quote.reason
    };
  }

  if (request.payee.riskScore >= 75 && rail !== "WIRE") {
    return {
      rail,
      status: "FAILED",
      externalRef,
      feeAmount: quote.feeAmount,
      etaMinutes: quote.etaMinutes,
      failureReason: "mock network rejected elevated-risk instant payout"
    };
  }

  const settlesImmediately = rail === "VENMO" || rail === "CASH_APP" || rail === "VISA_DIRECT" || rail === "MASTERCARD_SEND";
  return {
    rail,
    status: settlesImmediately ? "SETTLED" : "SUBMITTED",
    externalRef,
    feeAmount: quote.feeAmount,
    etaMinutes: quote.etaMinutes
  };
}

export function listRailProfiles() {
  return profiles;
}

export function listRailRiskControls() {
  return railRiskControls;
}
