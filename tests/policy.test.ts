import { describe, expect, it } from "vitest";
import { evaluateBatch, evaluatePaymentRequest } from "@/lib/domain/policy";
import { makeBatch, makeRequest } from "./helpers";

describe("PolicyEngine", () => {
  it("approves a verified low-risk ACH payout", () => {
    const batch = makeBatch();

    expect(evaluatePaymentRequest(batch, "req_1").outcome).toBe("APPROVED");
    expect(evaluateBatch(batch).outcome).toBe("APPROVED");
  });

  it("blocks high-risk payees before submission", () => {
    const request = makeRequest({
      payee: {
        ...makeRequest().payee,
        riskScore: 91
      }
    });
    const batch = makeBatch([request]);

    expect(evaluatePaymentRequest(batch, request.id)).toMatchObject({
      outcome: "BLOCKED",
      reason: "Payee risk score exceeds payment policy"
    });
    expect(evaluateBatch(batch).outcome).toBe("BLOCKED");
  });

  it("blocks sanctioned payees before approval", () => {
    const request = makeRequest({
      payee: {
        ...makeRequest().payee,
        sanctionsClear: false
      }
    });
    const batch = makeBatch([request]);

    expect(evaluatePaymentRequest(batch, request.id)).toMatchObject({
      outcome: "BLOCKED",
      reason: "Payee failed sanctions control"
    });
    expect(evaluateBatch(batch).outcome).toBe("BLOCKED");
  });

  it("requires approval for AML potential matches", () => {
    const request = makeRequest({
      payee: {
        ...makeRequest().payee,
        amlPotentialMatch: true
      }
    });
    const batch = makeBatch([request]);
    const decision = evaluatePaymentRequest(batch, request.id);

    expect(decision.outcome).toBe("NEEDS_APPROVAL");
    expect(decision.rules.manualReviewReasons).toContain("aml_potential_match");
  });

  it("blocks requests that fail compliance routing gates", () => {
    const request = makeRequest({ purpose: " " });
    const batch = makeBatch([request]);
    const decision = evaluatePaymentRequest(batch, request.id);

    expect(decision).toMatchObject({
      outcome: "BLOCKED",
      reason: "Payment purpose is required for compliance"
    });
    expect(decision.rules.routing).toMatchObject({
      outcome: "BLOCKED",
      failureReason: "Payment purpose is required for compliance"
    });
  });

  it("requires approval when the routing risk gate allows a medium-risk payee", () => {
    const request = makeRequest({
      payee: {
        ...makeRequest().payee,
        riskScore: 70
      }
    });
    const batch = makeBatch([request]);
    const decision = evaluatePaymentRequest(batch, request.id);

    expect(decision.outcome).toBe("NEEDS_APPROVAL");
    expect(decision.rules.routing).toMatchObject({
      outcome: "NEEDS_APPROVAL",
      selectedRail: "ACH"
    });
  });

  it("blocks insufficient funding at batch level", () => {
    const request = makeRequest({ amount: 50_000_00 });
    const batch = makeBatch([request], { fundingBalance: 10_000_00 });

    expect(evaluatePaymentRequest(batch, request.id)).toMatchObject({
      outcome: "BLOCKED",
      reason: "Batch exceeds available funding balance"
    });
    expect(evaluateBatch(batch)).toMatchObject({
      outcome: "BLOCKED",
      reason: "Batch exceeds available funding balance"
    });
  });

  it("requires approval for wires and large payments", () => {
    const request = makeRequest({
      amount: 120_000_00,
      requestedRail: "WIRE",
      payee: {
        ...makeRequest().payee,
        preferredRail: "WIRE",
        methods: [
          {
            id: "method_wire",
            rail: "WIRE",
            label: "Wire",
            country: "US",
            currency: "USD",
            isDefault: true,
            createdAt: new Date("2020-01-01T00:00:00.000Z")
          }
        ]
      }
    });
    const batch = makeBatch([request], { fundingBalance: 200_000_00 });

    const decision = evaluatePaymentRequest(batch, request.id);

    expect(decision.outcome).toBe("NEEDS_APPROVAL");
    expect(decision.rules.manualReviewReasons).toEqual(expect.arrayContaining(["high_value_payout", "rail_requires_manual_review:WIRE"]));
    expect(evaluateBatch(batch).outcome).toBe("NEEDS_APPROVAL");
  });

  it("requires approval for high-value payouts to new destinations", () => {
    const request = makeRequest({
      amount: 100_000_00,
      payee: {
        ...makeRequest().payee,
        methods: [
          {
            id: "method_new_ach",
            rail: "ACH",
            label: "New checking",
            country: "US",
            currency: "USD",
            isDefault: true,
            createdAt: new Date()
          }
        ]
      }
    });
    const batch = makeBatch([request], { fundingBalance: 200_000_00 });
    const decision = evaluatePaymentRequest(batch, request.id);

    expect(decision.outcome).toBe("NEEDS_APPROVAL");
    expect(decision.rules.manualReviewReasons).toContain("new_destination_high_value_payout");
  });

  it("requires approval for repeated failed payout attempts", () => {
    const request = makeRequest({
      transfers: [
        {
          id: "transfer_failed_1",
          rail: "ACH",
          externalRef: "ext_failed_1",
          status: "FAILED",
          reconciliationStatus: "EXCEPTION",
          feeAmount: 0,
          etaMinutes: 0,
          failureReason: "account closed"
        },
        {
          id: "transfer_failed_2",
          rail: "ACH",
          externalRef: "ext_failed_2",
          status: "FAILED",
          reconciliationStatus: "EXCEPTION",
          feeAmount: 0,
          etaMinutes: 0,
          failureReason: "retry rejected"
        }
      ]
    });
    const batch = makeBatch([request]);
    const decision = evaluatePaymentRequest(batch, request.id);

    expect(decision.outcome).toBe("NEEDS_APPROVAL");
    expect(decision.rules.manualReviewReasons).toContain("repeated_failed_payout_attempts");
  });

  it("requires approval for high-risk international corridors", () => {
    const request = makeRequest({
      requestedRail: "IACH",
      payee: {
        ...makeRequest().payee,
        country: "BR",
        preferredRail: "IACH",
        methods: [
          {
            id: "method_br_iach",
            rail: "IACH",
            label: "BR iACH corridor",
            country: "BR",
            currency: "USD",
            isDefault: true,
            createdAt: new Date("2020-01-01T00:00:00.000Z")
          }
        ]
      }
    });
    const batch = makeBatch([request]);
    const decision = evaluatePaymentRequest(batch, request.id);

    expect(decision.outcome).toBe("NEEDS_APPROVAL");
    expect(decision.rules.manualReviewReasons).toContain("international_high_risk_corridor");
  });

  it("requires approval at risk 65 and blocks at risk 85", () => {
    const reviewRequest = makeRequest({
      payee: {
        ...makeRequest().payee,
        riskScore: 65
      }
    });
    const blockedRequest = makeRequest({
      id: "req_blocked",
      idempotencyKey: "idem_blocked",
      payee: {
        ...makeRequest().payee,
        riskScore: 85
      }
    });

    expect(evaluatePaymentRequest(makeBatch([reviewRequest]), reviewRequest.id).outcome).toBe("NEEDS_APPROVAL");
    expect(evaluatePaymentRequest(makeBatch([blockedRequest]), blockedRequest.id).outcome).toBe("BLOCKED");
  });
});
