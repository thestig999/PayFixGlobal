import { proxyActivities } from "@temporalio/workflow";

import type * as activities from "./activities";

const paymentActivities = proxyActivities<typeof activities>({
  startToCloseTimeout: "2 minutes",
  retry: {
    maximumAttempts: 3,
    initialInterval: "2 seconds"
  }
});

export async function analyzeBatchWorkflow(batchId: string, actor = "payer_admin") {
  return paymentActivities.analyzeBatchActivity(batchId, actor);
}

export async function approveBatchWorkflow(batchId: string, actor = "approver") {
  return paymentActivities.approveBatchActivity(batchId, actor);
}

export async function submitBatchWorkflow(batchId: string, actor = "payment_orchestrator") {
  return paymentActivities.submitBatchActivity(batchId, actor);
}

export async function reconcileBatchWorkflow(batchId: string, actor = "reconciliation_agent") {
  return paymentActivities.reconcileBatchActivity(batchId, actor);
}

export async function postAchReturnWorkflow(batchId: string, transferId: string, actor = "finance_ops") {
  return paymentActivities.postAchReturnActivity(batchId, transferId, actor);
}

export async function postManualAdjustmentWorkflow(
  batchId: string,
  input: {
    requestId?: string;
    transferId?: string;
    amount: number;
    currency?: string;
    debitAccount: string;
    creditAccount: string;
    memo: string;
    idempotencyKey?: string;
  },
  actor = "finance_ops"
) {
  return paymentActivities.postManualAdjustmentActivity(batchId, input, actor);
}
