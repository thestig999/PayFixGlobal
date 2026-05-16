import { NextResponse } from "next/server";
import { requireRoleOrPermission, securityErrorResponse } from "@/lib/server/security/auth";
import { readJsonBody } from "@/lib/server/security/http";
import { runIdempotentJson } from "@/lib/server/security/idempotency";
import { requireSignedRequest } from "@/lib/server/security/signed-requests";
import { startPaymentWorkflow } from "@/lib/workflows/client";

export async function POST(request: Request) {
  try {
    const actor = await requireRoleOrPermission(request, ["FINANCE_OPS"], "payments:reconcile");
    const { rawBody, body } = await readJsonBody<{ batchId: string }>(request);
    if (actor.type === "api_client") await requireSignedRequest(request, actor, rawBody);
    if (!body.batchId) {
      return NextResponse.json({ error: "batchId is required" }, { status: 400 });
    }

    return runIdempotentJson(request, actor, rawBody, "payment_batch.reconcile", async () => {
      const workflow = await startPaymentWorkflow("reconcile", workflowId("reconcile", body.batchId), [body.batchId, actor.id]);
      return { body: { ok: true, batchId: body.batchId, workflow }, status: 202 };
    });
  } catch (error) {
    return securityErrorResponse(error);
  }
}

function workflowId(action: string, batchId: string) {
  return `payfix-${action}-${batchId}-${Date.now()}`;
}
