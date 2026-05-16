import { Client, Connection, WorkflowExecutionAlreadyStartedError } from "@temporalio/client";

import type {
  analyzeBatchWorkflow,
  approveBatchWorkflow,
  postAchReturnWorkflow,
  postManualAdjustmentWorkflow,
  reconcileBatchWorkflow,
  submitBatchWorkflow
} from "./payment-workflows";

const workflowByAction = {
  analyze: "analyzeBatchWorkflow",
  approve: "approveBatchWorkflow",
  submit: "submitBatchWorkflow",
  reconcile: "reconcileBatchWorkflow",
  achReturn: "postAchReturnWorkflow",
  manualAdjustment: "postManualAdjustmentWorkflow"
} as const;

type PaymentWorkflowName = keyof typeof workflowByAction;

type WorkflowArgMap = {
  analyze: Parameters<typeof analyzeBatchWorkflow>;
  approve: Parameters<typeof approveBatchWorkflow>;
  submit: Parameters<typeof submitBatchWorkflow>;
  reconcile: Parameters<typeof reconcileBatchWorkflow>;
  achReturn: Parameters<typeof postAchReturnWorkflow>;
  manualAdjustment: Parameters<typeof postManualAdjustmentWorkflow>;
};

export async function startPaymentWorkflow<TName extends PaymentWorkflowName>(
  name: TName,
  workflowId: string,
  args: WorkflowArgMap[TName]
) {
  const client = await getTemporalClient();
  const taskQueue = process.env.TEMPORAL_TASK_QUEUE ?? "payfix-v1";

  try {
    const handle = await client.workflow.start(workflowByAction[name], {
      workflowId,
      taskQueue,
      args
    });
    return { workflowId: handle.workflowId, runId: handle.firstExecutionRunId, alreadyStarted: false };
  } catch (error) {
    if (error instanceof WorkflowExecutionAlreadyStartedError) {
      return { workflowId, alreadyStarted: true };
    }
    throw error;
  }
}

async function getTemporalClient() {
  const address = process.env.TEMPORAL_ADDRESS ?? "localhost:7233";
  const namespace = process.env.TEMPORAL_NAMESPACE ?? "default";
  const connection = await Connection.connect({ address });
  return new Client({ connection, namespace });
}
