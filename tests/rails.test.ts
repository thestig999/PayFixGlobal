import { describe, expect, it } from "vitest";
import { chooseBestRail, listRailRiskControls, quoteRail, routePaymentRail, submitMockTransfer } from "@/lib/domain/rails";
import { rails } from "@/lib/domain/types";
import { makeBatch, makeRequest } from "./helpers";

describe("RailAdapterRegistry", () => {
  it("quotes eligible rails from payee methods and rail constraints", () => {
    const request = makeRequest();

    expect(quoteRail("ACH", request.payee, request)).toMatchObject({
      eligible: true,
      rail: "ACH"
    });
    expect(quoteRail("VENMO", request.payee, request).eligible).toBe(false);
  });

  it("falls back to a supported rail when preferred rail is unavailable", () => {
    const request = makeRequest({
      requestedRail: "VENMO",
      payee: {
        ...makeRequest().payee,
        preferredRail: "VENMO"
      }
    });

    expect(chooseBestRail(request.payee, request).rail).toBe("ACH");
  });

  it("records ordered gate failure when the preferred method is missing", () => {
    const request = makeRequest({ requestedRail: "VENMO" });
    const decision = routePaymentRail(makeBatch([request]), request, {
      enabledRails: ["VENMO", "ACH"],
      fallbackPolicy: "manual_review"
    });

    expect(decision.outcome).toBe("BLOCKED");
    expect(decision.steps[0]).toMatchObject({
      step: "preferred_method",
      rail: "VENMO",
      passed: false,
      reason: "payee has no payout method for this rail"
    });
  });

  it("records payer rail enablement failures before payee eligibility", () => {
    const request = makeRequest();
    const decision = routePaymentRail(makeBatch([request]), request, {
      enabledRails: ["VISA_DIRECT"],
      fallbackPolicy: "manual_review"
    });

    expect(decision.outcome).toBe("BLOCKED");
    expect(decision.steps.map((step) => step.step)).toEqual(["preferred_method", "payer_enabled", "fallback_policy"]);
    expect(decision.steps[1]).toMatchObject({ rail: "ACH", passed: false, reason: "rail is disabled for payer" });
  });

  it("records payee eligibility failures before amount checks", () => {
    const request = makeRequest({
      payee: {
        ...makeRequest().payee,
        verification: "pending"
      }
    });
    const decision = routePaymentRail(makeBatch([request]), request, {
      enabledRails: ["ACH"],
      fallbackPolicy: "manual_review"
    });

    expect(decision.steps.map((step) => step.step)).toEqual(["preferred_method", "payer_enabled", "payee_eligible", "fallback_policy"]);
    expect(decision.steps[2]).toMatchObject({ passed: false, reason: "rail requires verified payee" });
  });

  it("records amount limit failures after payee eligibility", () => {
    const request = makeRequest({
      amount: 6_000_00,
      requestedRail: "VENMO",
      payee: {
        ...makeRequest().payee,
        preferredRail: "VENMO",
        methods: [
          {
            id: "method_venmo",
            rail: "VENMO",
            label: "Venmo",
            country: "US",
            currency: "USD",
            isDefault: true,
            createdAt: new Date("2020-01-01T00:00:00.000Z")
          }
        ]
      }
    });
    const decision = routePaymentRail(makeBatch([request]), request, {
      enabledRails: ["VENMO"],
      fallbackPolicy: "manual_review"
    });

    expect(decision.steps.map((step) => step.step)).toEqual([
      "preferred_method",
      "payer_enabled",
      "payee_eligible",
      "amount_limit",
      "fallback_policy"
    ]);
    expect(decision.steps[3]).toMatchObject({ passed: false, reason: "amount exceeds rail limit" });
  });

  it("uses the configured fallback sequence before fee and ETA sorting", () => {
    const base = makeRequest();
    const request = makeRequest({
      amount: 6_000_00,
      requestedRail: "VENMO",
      payee: {
        ...base.payee,
        preferredRail: "VENMO",
        methods: [
          {
            id: "method_venmo",
            rail: "VENMO",
            label: "Venmo",
            country: "US",
            currency: "USD",
            isDefault: true,
            createdAt: new Date("2020-01-01T00:00:00.000Z")
          },
          {
            id: "method_paypal",
            rail: "PAYPAL",
            label: "PayPal",
            country: "US",
            currency: "USD",
            isDefault: false,
            createdAt: new Date("2020-01-01T00:00:00.000Z")
          },
          {
            id: "method_ach",
            rail: "ACH",
            label: "Checking",
            country: "US",
            currency: "USD",
            isDefault: false,
            createdAt: new Date("2020-01-01T00:00:00.000Z")
          }
        ]
      }
    });

    const decision = routePaymentRail(makeBatch([request]), request);

    expect(decision.fallbackUsed).toBe(true);
    expect(decision.selectedRail).toBe("PAYPAL");
    expect(decision.fallbackCandidates.map((quote) => quote.rail).slice(0, 2)).toEqual(["PAYPAL", "ACH"]);
  });

  it("returns a deterministic mock transfer result", () => {
    const request = makeRequest({ requestedRail: "VISA_DIRECT" });
    const result = submitMockTransfer(request, "VISA_DIRECT");

    expect(result.externalRef).toContain("mock_visa_direct");
    expect(result.status).toBe("SETTLED");
  });

  it("documents risk controls for every supported rail", () => {
    const riskControls = listRailRiskControls();
    const railsWithControls = riskControls.map((item) => item.rail);

    expect(new Set(railsWithControls)).toHaveProperty("size", rails.length);
    expect([...railsWithControls].sort()).toEqual([...rails].sort());
    expect(riskControls.every((item) => item.keyRisks.length > 0 && item.controls.length > 0)).toBe(true);
  });
});
