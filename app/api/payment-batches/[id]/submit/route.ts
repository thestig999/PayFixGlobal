import { NextResponse } from "next/server";
import { requirePermission, securityErrorResponse } from "@/lib/server/security/auth";
import { runIdempotentJson } from "@/lib/server/security/idempotency";
import { requireSignedRequest } from "@/lib/server/security/signed-requests";
import { startPaymentWorkflow } from "@/lib/workflows/client";

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const actor = await requirePermission(request, "payments:submit");
    const { id } = await params;
    await requireSignedRequest(request, actor, "");
    return runIdempotentJson(request, actor, "", "payment_batch.submit", async () => {
      const workflow = await startPaymentWorkflow("submit", workflowId("submit", id), [id, actor.id]);
      return { body: { ok: true, batchId: id, workflow }, status: 202 };
    });
  } catch (error) {
    return securityErrorResponse(error);
  }
}

function workflowId(action: string, batchId: string) {
  return `payfix-${action}-${batchId}-${Date.now()}`;
}
