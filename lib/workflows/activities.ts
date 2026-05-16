import {
  analyzeBatch,
  approveBatch,
  postManualAdjustment,
  reconcileBatch,
  simulateAchReturn,
  submitBatch
} from "../server/orchestrator";
import { publishPendingOutboxEvents } from "../server/outbox";
import { withRedisLock } from "../server/redis";

const lockTtlMs = 120_000;

async function runLocked<T>(batchId: string, action: string, task: () => Promise<T>) {
  const result = await withRedisLock(`payment-workflow:${batchId}:${action}`, lockTtlMs, task);
  await publishPendingOutboxEvents();
  return result;
}

export async function analyzeBatchActivity(batchId: string, actor: string) {
  const batch = await runLocked(batchId, "analyze", () => analyzeBatch(batchId, actor));
  return { batchId: batch.id, status: batch.status };
}

export async function approveBatchActivity(batchId: string, actor: string) {
  await runLocked(batchId, "approve", () => approveBatch(batchId, actor));
  return { batchId, status: "APPROVED" };
}

export async function submitBatchActivity(batchId: string, actor: string) {
  await runLocked(batchId, "submit", () => submitBatch(batchId, actor));
  return { batchId, status: "SUBMITTED" };
}

export async function reconcileBatchActivity(batchId: string, actor: string) {
  await runLocked(batchId, "reconcile", () => reconcileBatch(batchId, actor));
  return { batchId, status: "RECONCILED" };
}

export async function postAchReturnActivity(batchId: string, transferId: string, actor: string) {
  await runLocked(batchId, `ach-return:${transferId}`, () => simulateAchReturn(batchId, transferId, actor));
  return { batchId, transferId, status: "RETURNED" };
}

export async function postManualAdjustmentActivity(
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
  actor: string
) {
  await runLocked(batchId, `manual-adjustment:${input.idempotencyKey ?? "generated"}`, () => postManualAdjustment(batchId, input, actor));
  return { batchId, status: "ADJUSTED" };
}
