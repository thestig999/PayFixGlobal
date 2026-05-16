import { describe, expect, it } from "vitest";
import { runDeterministicAgents } from "@/lib/agents/runtime";
import { entriesBalance, feeChargeTransaction, payoutApprovalTransaction, payoutSubmissionTransaction } from "@/lib/domain/ledger";
import { evaluateBatch, evaluatePaymentRequest } from "@/lib/domain/policy";
import { chooseBestRail, nextFallbackRail, submitMockTransfer } from "@/lib/domain/rails";
import type { RailTransferResult } from "@/lib/domain/types";
import { makeBatch, makeRequest } from "./helpers";

function successfulTransfer(transfer: RailTransferResult | null): transfer is RailTransferResult {
  return Boolean(transfer && transfer.status !== "FAILED");
}

describe("multi-agent payflow", () => {
  it("keeps agents advisory while deterministic services approve, submit, and balance ledger entries", () => {
    const request = makeRequest();
    const batch = makeBatch([request]);
    const recommendations = runDeterministicAgents(batch);
    const requestDecision = evaluatePaymentRequest(batch, request.id);
    const batchDecision = evaluateBatch(batch);
    const selectedRail = chooseBestRail(request.payee, request);
    const transfer = submitMockTransfer(request, selectedRail.rail);
    const ledgerTransactions = [
      payoutApprovalTransaction(request),
      payoutSubmissionTransaction(request, transfer),
      feeChargeTransaction(request, transfer)
    ];

    expect(recommendations.find((item) => item.agentName === "Payment Execution Agent")?.payload).toMatchObject({
      canMutateMoneyMovement: false,
      stateGuard: "orchestrator_policy_ledger"
    });
    expect(recommendations.find((item) => item.agentName === "Intake Agent")?.action).toBe("no_action");
    expect(requestDecision.outcome).toBe("APPROVED");
    expect(batchDecision.outcome).toBe("APPROVED");
    expect(transfer.status).toBe("SUBMITTED");
    expect(ledgerTransactions.every((transaction) => transaction.requestId === request.id)).toBe(true);
    expect(payoutSubmissionTransaction(request, transfer).externalRef).toBe(transfer.externalRef);
    expect(ledgerTransactions.every((transaction) => entriesBalance(transaction.entries) === 0)).toBe(true);
    expect(new Set(ledgerTransactions.map((transaction) => transaction.idempotencyKey)).size).toBe(ledgerTransactions.length);
  });

  it("tries one post-submit fallback and posts ledger entries only for the successful transfer", () => {
    const request = makeRequest({
      selectedRail: "ACH",
      payee: {
        ...makeRequest().payee,
        riskScore: 75,
        methods: [
          {
            id: "method_ach",
            rail: "ACH",
            label: "Checking",
            country: "US",
            currency: "USD",
            isDefault: true,
            createdAt: new Date("2020-01-01T00:00:00.000Z")
          },
          {
            id: "method_wire",
            rail: "WIRE",
            label: "Wire",
            country: "US",
            currency: "USD",
            isDefault: false,
            createdAt: new Date("2020-01-01T00:00:00.000Z")
          }
        ]
      }
    });
    const firstAttempt = submitMockTransfer(request, "ACH");
    const fallback = nextFallbackRail(request, [firstAttempt.rail]);
    const secondAttempt = fallback ? submitMockTransfer(request, fallback.rail) : null;
    const successfulTransfers = [firstAttempt, secondAttempt].filter(successfulTransfer);
    const ledgerTransactions = successfulTransfers.flatMap((transfer) => [
      payoutSubmissionTransaction(request, transfer),
      feeChargeTransaction(request, transfer)
    ]);

    expect(firstAttempt).toMatchObject({
      rail: "ACH",
      status: "FAILED",
      failureReason: "mock network rejected elevated-risk instant payout"
    });
    expect(fallback?.rail).toBe("WIRE");
    expect(secondAttempt).toMatchObject({ rail: "WIRE", status: "SUBMITTED" });
    expect(successfulTransfers).toHaveLength(1);
    expect(ledgerTransactions).toHaveLength(2);
    expect(new Set(ledgerTransactions.map((transaction) => transaction.idempotencyKey)).size).toBe(ledgerTransactions.length);
  });
});
