import { describe, expect, it } from "vitest";
import { evaluateBatch } from "@/lib/domain/policy";
import { parseLlmNarrative, runDeterministicAgents } from "@/lib/agents/runtime";
import { recommendationSchema } from "@/lib/domain/types";
import { makeBatch, makeRequest } from "./helpers";

describe("AgentRuntime", () => {
  const expectedAgents = [
    "Intake Agent",
    "Payee Identity & Eligibility Agent",
    "Compliance Agent",
    "Risk & Fraud Agent",
    "Rail Eligibility Agent",
    "Cost & Speed Optimization Agent",
    "Funding & Liquidity Agent",
    "Payment Execution Agent",
    "Exception & Retry Agent",
    "Notification Agent",
    "Reconciliation Agent",
    "Support Intelligence Agent"
  ];

  it("schema-validates all specialized advisory agents", () => {
    const recommendations = runDeterministicAgents(makeBatch());
    const names = new Set(recommendations.map((item) => item.agentName));

    for (const agentName of expectedAgents) {
      expect(names.has(agentName)).toBe(true);
    }
    expect(recommendations.every((item) => recommendationSchema.safeParse(item).success)).toBe(true);
    expect(recommendations.every((item) => item.payload)).toBe(true);
  });

  it("keeps payment execution advisory instead of directly mutating money movement", () => {
    const recommendations = runDeterministicAgents(makeBatch());
    const execution = recommendations.find((item) => item.agentName === "Payment Execution Agent");

    expect(execution?.action).toBe("submit_via_orchestrator");
    expect(execution?.payload).toMatchObject({
      canMutateMoneyMovement: false,
      stateGuard: "orchestrator_policy_ledger"
    });
  });

  it("rejects LLM narratives that request payment actions", () => {
    const parsed = parseLlmNarrative({
      agentName: "LLM Narrative Agent",
      severity: "info",
      summary: "Looks good, ship the money.",
      action: "submit_via_orchestrator",
      confidence: 0.7,
      payload: {}
    });

    expect(parsed).toBeNull();
  });

  it("keeps agent recommendations from bypassing blocked policy outcomes", () => {
    const request = makeRequest({
      payee: {
        ...makeRequest().payee,
        sanctionsClear: false
      }
    });
    const batch = makeBatch([request]);
    const recommendations = runDeterministicAgents(batch);

    expect(evaluateBatch(batch).outcome).toBe("BLOCKED");
    expect(recommendations.some((item) => item.action === "block_payment")).toBe(true);
    expect(recommendations.every((item) => item.payload.canMutateMoneyMovement !== true)).toBe(true);
  });

  it("accepts LLM narratives with no action", () => {
    const parsed = parseLlmNarrative({
      agentName: "LLM Narrative Agent",
      severity: "info",
      summary: "Narrative only.",
      action: "no_action",
      confidence: 0.7,
      payload: {}
    });

    expect(parsed?.action).toBe("no_action");
  });
});
