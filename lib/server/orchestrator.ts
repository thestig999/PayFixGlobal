import { runDeterministicAgents, parseLlmNarrative } from "@/lib/agents/runtime";
import { nextFallbackRail, routePaymentRail, submitMockTransfer } from "@/lib/domain/rails";
import { evaluateBatch, evaluatePaymentRequest } from "@/lib/domain/policy";
import {
  achReturnTransaction,
  feeChargeTransaction,
  manualAdjustmentTransaction,
  payerFundingTransaction,
  payoutApprovalTransaction,
  payoutSettlementTransaction,
  payoutSubmissionTransaction
} from "@/lib/domain/ledger";
import type { AgentRecommendationInput, LedgerAccount, Rail } from "@/lib/domain/types";
import { prisma } from "./prisma";
import { getBatchForSnapshot } from "./queries";
import { toBatchSnapshot, toPaymentRequestSnapshot } from "./snapshots";
import { postLedgerTransaction } from "./ledger-posting";
import { logAiInteraction } from "./ai-logging";
import { enqueueDomainEvent } from "./outbox";

export async function analyzeBatch(batchId: string, actor = "payer_admin") {
  const batchRecord = await getBatchForSnapshot(batchId);
  const snapshot = toBatchSnapshot(batchRecord);
  const recommendations = [
    ...runDeterministicAgents(snapshot),
    ...optionalLlmNarratives(snapshot)
  ];
  const requestDecisions = snapshot.requests.map((request) => evaluatePaymentRequest(snapshot, request.id));
  const batchDecision = evaluateBatch(snapshot);

  await prisma.$transaction(async (tx) => {
    await tx.paymentBatch.update({ where: { id: batchId }, data: { status: "ANALYZING" } });
    await tx.agentRecommendation.deleteMany({ where: { batchId } });
    await tx.policyDecision.deleteMany({ where: { batchId } });

    for (const request of snapshot.requests) {
      const selected = routePaymentRail(snapshot, request);
      const decision = requestDecisions.find((item) => item.requestId === request.id);
      await tx.paymentRequest.update({
        where: { id: request.id },
        data: {
          selectedRail: selected.selectedRail ?? request.requestedRail ?? request.payee.preferredRail,
          status: decision?.outcome === "BLOCKED" ? "BLOCKED" : decision?.outcome === "NEEDS_APPROVAL" ? "NEEDS_APPROVAL" : "ANALYZED"
        }
      });
    }

    await tx.agentRecommendation.createMany({
      data: recommendations.map((item) => ({
        batchId,
        requestId: item.requestId,
        agentName: item.agentName,
        severity: item.severity,
        summary: item.summary,
        action: item.action,
        confidence: item.confidence,
        payload: JSON.stringify(item.payload)
      }))
    });

    await tx.policyDecision.createMany({
      data: [batchDecision, ...requestDecisions].map((item) => ({
        batchId,
        requestId: item.requestId,
        outcome: item.outcome,
        reason: item.reason,
        rules: JSON.stringify(item.rules)
      }))
    });

    await tx.paymentBatch.update({
      where: { id: batchId },
      data: {
        status: batchDecision.outcome === "BLOCKED" ? "BLOCKED" : batchDecision.outcome === "NEEDS_APPROVAL" ? "NEEDS_APPROVAL" : "APPROVED"
      }
    });

    await tx.auditEvent.create({
      data: {
        businessId: snapshot.businessId,
        batchId,
        actor,
        action: "BATCH_ANALYZED",
        detail: JSON.stringify({ recommendations: recommendations.length, outcome: batchDecision.outcome })
      }
    });
    await logAiInteraction(tx, {
      batchId,
      actor,
      purpose: "batch_agent_recommendations",
      provider: process.env.OPENAI_API_KEY ? "openai" : "deterministic",
      model: process.env.OPENAI_API_KEY ? "configured-openai-model" : "deterministic-runtime",
      prompt: { boundary: "recommendations_only", policyAuthority: "deterministic_policy" },
      aiInput: snapshot,
      output: recommendations
    });
    await enqueueDomainEvent(tx, {
      batchId,
      aggregateType: "PaymentBatch",
      aggregateId: batchId,
      eventType: "payment_batch.analyzed.v1",
      payload: { outcome: batchDecision.outcome, recommendations: recommendations.length },
      idempotencyKey: `${batchId}:payment_batch.analyzed.v1:${recommendations.length}:${batchDecision.outcome}`
    });
  });

  return getBatchForSnapshot(batchId);
}

export async function approveBatch(batchId: string, actor = "approver") {
  const batch = await getBatchForSnapshot(batchId);
  const snapshot = toBatchSnapshot(batch);

  if (snapshot.status === "BLOCKED") {
    throw new Error("Blocked batches cannot be approved");
  }

  const batchDecision = evaluateBatch(snapshot);
  if (batchDecision.outcome === "BLOCKED") {
    throw new Error(`Approval blocked by policy: ${batchDecision.reason}`);
  }

  await prisma.$transaction(async (tx) => {
    await tx.paymentBatch.update({ where: { id: batchId }, data: { status: "APPROVED" } });
    await tx.paymentRequest.updateMany({
      where: { batchId, status: { in: ["ANALYZED", "NEEDS_APPROVAL", "APPROVED"] } },
      data: { status: "APPROVED" }
    });

    for (const request of snapshot.requests.filter((item) => item.status !== "BLOCKED")) {
      await postLedgerTransaction(tx, batchId, payerFundingTransaction(request));
      await postLedgerTransaction(tx, batchId, payoutApprovalTransaction(request));
    }

    await tx.auditEvent.create({
      data: {
        businessId: snapshot.businessId,
        batchId,
        actor,
        action: "BATCH_APPROVED",
        detail: JSON.stringify({ previousStatus: snapshot.status })
      }
    });
    await enqueueDomainEvent(tx, {
      batchId,
      aggregateType: "PaymentBatch",
      aggregateId: batchId,
      eventType: "payment_batch.approved.v1",
      payload: { previousStatus: snapshot.status },
      idempotencyKey: `${batchId}:payment_batch.approved.v1`
    });
  });
}

export async function submitBatch(batchId: string, actor = "payment_orchestrator") {
  const batchRecord = await getBatchForSnapshot(batchId);
  const snapshot = toBatchSnapshot(batchRecord);

  if (snapshot.status !== "APPROVED") {
    throw new Error("Only approved batches can be submitted");
  }

  const batchDecision = evaluateBatch(snapshot);
  if (batchDecision.outcome === "BLOCKED") {
    throw new Error(`Submission blocked by policy: ${batchDecision.reason}`);
  }

  await prisma.$transaction(async (tx) => {
    for (const requestRecord of batchRecord.requests) {
      const existingTransfer = await tx.railTransfer.findFirst({ where: { requestId: requestRecord.id } });
      if (existingTransfer || requestRecord.status === "BLOCKED") continue;

      const request = toPaymentRequestSnapshot(requestRecord);
      const requestDecision = evaluatePaymentRequest(snapshot, request.id);
      if (requestDecision.outcome === "BLOCKED") {
        await tx.paymentRequest.update({ where: { id: request.id }, data: { status: "BLOCKED" } });
        continue;
      }

      const routing = routePaymentRail(snapshot, request);
      const attemptedRails: Rail[] = [];
      let transfer = submitMockTransfer(request, request.selectedRail ?? routing.selectedRail ?? request.payee.preferredRail);
      attemptedRails.push(transfer.rail);
      let createdTransfer = await tx.railTransfer.create({
        data: {
          requestId: request.id,
          rail: transfer.rail,
          externalRef: transfer.externalRef,
          status: transfer.status,
          reconciliationStatus: "UNRECONCILED",
          feeAmount: transfer.feeAmount,
          etaMinutes: transfer.etaMinutes,
          failureReason: transfer.failureReason
        }
      });

      if (transfer.status === "FAILED") {
        const fallback = nextFallbackRail(request, attemptedRails);
        if (fallback) {
          transfer = submitMockTransfer(request, fallback.rail);
          attemptedRails.push(transfer.rail);
          createdTransfer = await tx.railTransfer.create({
            data: {
              requestId: request.id,
              rail: transfer.rail,
              externalRef: transfer.externalRef,
              status: transfer.status,
              reconciliationStatus: "UNRECONCILED",
              feeAmount: transfer.feeAmount,
              etaMinutes: transfer.etaMinutes,
              failureReason: transfer.failureReason
            }
          });
        }
      }

      if (transfer.status !== "FAILED") {
        await postLedgerTransaction(tx, batchId, payoutSubmissionTransaction(request, transfer), {
          railTransferId: createdTransfer.id
        });
        if (transfer.feeAmount > 0) {
          await postLedgerTransaction(tx, batchId, feeChargeTransaction(request, transfer), {
            railTransferId: createdTransfer.id
          });
        }
        if (transfer.status === "SETTLED") {
          await postLedgerTransaction(tx, batchId, payoutSettlementTransaction(request, transfer), {
            railTransferId: createdTransfer.id
          });
        }
      }

      await tx.paymentRequest.update({
        where: { id: request.id },
        data: {
          selectedRail: transfer.rail,
          status: transfer.status === "FAILED" ? "FAILED" : transfer.status === "SETTLED" ? "SETTLED" : "SUBMITTED"
        }
      });
    }

    const statuses = await tx.paymentRequest.findMany({ where: { batchId }, select: { status: true } });
    const hasFailed = statuses.some((item) => item.status === "FAILED");
    const allSettled = statuses.every((item) => item.status === "SETTLED");
    await tx.paymentBatch.update({
      where: { id: batchId },
      data: { status: hasFailed ? "FAILED" : allSettled ? "SETTLED" : "SUBMITTED" }
    });
    await tx.auditEvent.create({
      data: {
        businessId: snapshot.businessId,
        batchId,
        actor,
        action: "BATCH_SUBMITTED",
        detail: JSON.stringify({ railAuthority: "orchestrator", agentsCanMutate: false })
      }
    });
    await enqueueDomainEvent(tx, {
      batchId,
      aggregateType: "PaymentBatch",
      aggregateId: batchId,
      eventType: "payment_batch.submitted.v1",
      payload: { status: hasFailed ? "FAILED" : allSettled ? "SETTLED" : "SUBMITTED" },
      idempotencyKey: `${batchId}:payment_batch.submitted.v1`
    });
  });
}

export async function reconcileBatch(batchId: string, actor = "reconciliation_agent") {
  const batch = await prisma.paymentBatch.findUniqueOrThrow({
    where: { id: batchId },
    include: {
      business: true,
      requests: {
        include: {
          payee: { include: { methods: true } },
          transfers: true
        }
      }
    }
  });

  await prisma.$transaction(async (tx) => {
    for (const request of batch.requests) {
      const submitted = request.transfers.find((transfer) => transfer.status === "SUBMITTED");
      if (!submitted) continue;
      await tx.railTransfer.update({ where: { id: submitted.id }, data: { status: "SETTLED" } });
      await tx.paymentRequest.update({ where: { id: request.id }, data: { status: "SETTLED" } });
      await postLedgerTransaction(
        tx,
        batchId,
        payoutSettlementTransaction(toPaymentRequestSnapshot(request), {
          rail: submitted.rail as Rail,
          externalRef: submitted.externalRef
        }),
        { railTransferId: submitted.id }
      );
    }

    const refreshed = await tx.paymentRequest.findMany({
      where: { batchId },
      include: { transfers: true }
    });

    let matchedCount = 0;
    let exceptionCount = 0;

    for (const request of refreshed) {
      const hasException = request.status === "FAILED" || request.status === "BLOCKED" || request.transfers.some((transfer) => transfer.status === "FAILED");
      const hasSettled = request.status === "SETTLED" || request.transfers.some((transfer) => transfer.status === "SETTLED");
      const nextStatus = hasException ? "EXCEPTION" : hasSettled ? "MATCHED" : "UNRECONCILED";

      if (nextStatus === "MATCHED") matchedCount += 1;
      if (nextStatus === "EXCEPTION") exceptionCount += 1;

      if (!["RETURNED", "ADJUSTED"].includes(request.reconciliationStatus)) {
        await tx.paymentRequest.update({ where: { id: request.id }, data: { reconciliationStatus: nextStatus } });
      }

      for (const transfer of request.transfers) {
        if (["RETURNED", "ADJUSTED"].includes(transfer.reconciliationStatus)) continue;
        const transferReconciliationStatus = transfer.status === "FAILED" ? "EXCEPTION" : transfer.status === "SETTLED" ? "MATCHED" : "UNRECONCILED";
        await tx.railTransfer.update({ where: { id: transfer.id }, data: { reconciliationStatus: transferReconciliationStatus } });
      }
    }

    const status = exceptionCount > 0 ? "EXCEPTIONS" : "MATCHED";

    await tx.reconciliationRun.create({
      data: {
        batchId,
        status,
        matchedCount,
        exceptionCount,
        notes: exceptionCount > 0 ? "Exceptions require ops review." : "All rail statuses match expected ledger state."
      }
    });

    const allSettled = refreshed.length > 0 && refreshed.every((request) => request.status === "SETTLED");
    if (allSettled) {
      await tx.paymentBatch.update({ where: { id: batchId }, data: { status: "SETTLED" } });
    }

    await tx.auditEvent.create({
      data: {
        businessId: batch.businessId,
        batchId,
        actor,
        action: "BATCH_RECONCILED",
        detail: JSON.stringify({ matchedCount, exceptionCount })
      }
    });
    await enqueueDomainEvent(tx, {
      batchId,
      aggregateType: "PaymentBatch",
      aggregateId: batchId,
      eventType: "payment_batch.reconciled.v1",
      payload: { matchedCount, exceptionCount },
      idempotencyKey: `${batchId}:payment_batch.reconciled.v1:${matchedCount}:${exceptionCount}`
    });
  });
}

export async function simulateAchReturn(batchId: string, transferId: string, actor = "finance_ops") {
  const transfer = await prisma.railTransfer.findUniqueOrThrow({
    where: { id: transferId },
    include: {
      request: {
        include: {
          payee: { include: { methods: true } }
        }
      }
    }
  });

  if (transfer.request.batchId !== batchId) {
    throw new Error("Transfer does not belong to this batch");
  }
  if (transfer.rail !== "ACH") {
    throw new Error("Only ACH transfers can be returned in this mock workflow");
  }
  if (!["SUBMITTED", "SETTLED"].includes(transfer.status)) {
    throw new Error("Only submitted or settled ACH transfers can be returned");
  }

  const request = toPaymentRequestSnapshot(transfer.request);

  await prisma.$transaction(async (tx) => {
    await postLedgerTransaction(
      tx,
      batchId,
      achReturnTransaction(request, { rail: transfer.rail as Rail, externalRef: transfer.externalRef }),
      { railTransferId: transfer.id }
    );
    await tx.railTransfer.update({ where: { id: transfer.id }, data: { reconciliationStatus: "RETURNED" } });
    await tx.paymentRequest.update({ where: { id: transfer.requestId }, data: { reconciliationStatus: "RETURNED" } });
    await tx.auditEvent.create({
      data: {
        businessId: transfer.request.payee.businessId,
        batchId,
        actor,
        action: "ACH_RETURN_POSTED",
        detail: JSON.stringify({ transferId: transfer.id, externalRef: transfer.externalRef })
      }
    });
    await enqueueDomainEvent(tx, {
      batchId,
      aggregateType: "RailTransfer",
      aggregateId: transfer.id,
      eventType: "rail_transfer.returned.v1",
      payload: { transferId: transfer.id, externalRef: transfer.externalRef },
      idempotencyKey: `${batchId}:rail_transfer.returned.v1:${transfer.id}`
    });
  });
}

export async function postManualAdjustment(
  batchId: string,
  input: {
    requestId?: string;
    transferId?: string;
    amount: number;
    currency?: string;
    debitAccount: LedgerAccount | string;
    creditAccount: LedgerAccount | string;
    memo: string;
    idempotencyKey?: string;
  },
  actor = "finance_ops"
) {
  if (input.debitAccount === input.creditAccount) {
    throw new Error("Debit and credit accounts must be different");
  }

  const context = input.transferId
    ? await prisma.railTransfer.findUniqueOrThrow({
        where: { id: input.transferId },
        include: {
          request: {
            include: {
              payee: { include: { methods: true } }
            }
          }
        }
      })
    : null;
  const requestRecord =
    context?.request ??
    (input.requestId
      ? await prisma.paymentRequest.findUniqueOrThrow({
          where: { id: input.requestId },
          include: { payee: { include: { methods: true } } }
        })
      : null);

  if (!requestRecord) {
    throw new Error("Manual adjustments require a payment request or transfer context");
  }
  if (requestRecord.batchId !== batchId) {
    throw new Error("Adjustment context does not belong to this batch");
  }

  const request = toPaymentRequestSnapshot(requestRecord);
  const idempotencyKey = input.idempotencyKey ?? `${request.idempotencyKey}:adjustment:${Date.now()}`;

  await prisma.$transaction(async (tx) => {
    await postLedgerTransaction(
      tx,
      batchId,
      manualAdjustmentTransaction({
        requestId: request.id,
        railTransferId: context?.id,
        externalRef: context?.externalRef,
        amount: input.amount,
        currency: input.currency ?? request.currency,
        debitAccount: input.debitAccount,
        creditAccount: input.creditAccount,
        memo: input.memo,
        idempotencyKey
      }),
      { railTransferId: context?.id }
    );

    await tx.paymentRequest.update({ where: { id: request.id }, data: { reconciliationStatus: "ADJUSTED" } });
    if (context) {
      await tx.railTransfer.update({ where: { id: context.id }, data: { reconciliationStatus: "ADJUSTED" } });
    }
    await tx.auditEvent.create({
      data: {
        businessId: requestRecord.payee.businessId,
        batchId,
        actor,
        action: "LEDGER_ADJUSTMENT_POSTED",
        detail: JSON.stringify({ requestId: request.id, transferId: context?.id, amount: input.amount })
      }
    });
    await enqueueDomainEvent(tx, {
      batchId,
      aggregateType: "LedgerTransaction",
      aggregateId: idempotencyKey,
      eventType: "ledger.adjustment_posted.v1",
      payload: { requestId: request.id, transferId: context?.id, amount: input.amount },
      idempotencyKey: `${batchId}:ledger.adjustment_posted.v1:${idempotencyKey}`
    });
  });
}

function optionalLlmNarratives(batch: ReturnType<typeof toBatchSnapshot>): AgentRecommendationInput[] {
  if (!process.env.OPENAI_API_KEY) return [];

  const raw = {
    agentName: "LLM Narrative Agent",
    severity: "info",
    summary: `Narrative only: ${batch.name} contains ${batch.requests.length} payment request(s). Deterministic controls remain authoritative.`,
    action: "no_action",
    confidence: 0.5,
    payload: { canMutateMoneyMovement: false }
  };
  const parsed = parseLlmNarrative(raw);
  return parsed ? [parsed] : [];
}
