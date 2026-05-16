import { NextResponse } from "next/server";
import { requireRole, requireStepUp, securityErrorResponse } from "@/lib/server/security/auth";
import { runIdempotentJson } from "@/lib/server/security/idempotency";
import { startPaymentWorkflow } from "@/lib/workflows/client";

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const actor = await requireRole(request, ["APPROVER"]);
    const { id } = await params;
    await requireStepUp(request, actor, "payment_batch.approve", id);
    return runIdempotentJson(request, actor, "", "payment_batch.approve", async () => {
      const workflow = await startPaymentWorkflow("approve", workflowId("approve", id), [id, actor.id]);
      return { body: { ok: true, batchId: id, workflow }, status: 202 };
    });
  } catch (error) {
    return securityErrorResponse(error);
  }
}

function workflowId(action: string, batchId: string) {
  return `payfix-${action}-${batchId}-${Date.now()}`;
}
