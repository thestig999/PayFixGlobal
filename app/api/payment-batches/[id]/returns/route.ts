import { NextResponse } from "next/server";
import { requireRoleOrPermission, securityErrorResponse } from "@/lib/server/security/auth";
import { readJsonBody } from "@/lib/server/security/http";
import { runIdempotentJson } from "@/lib/server/security/idempotency";
import { requireSignedRequest } from "@/lib/server/security/signed-requests";
import { startPaymentWorkflow } from "@/lib/workflows/client";

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const actor = await requireRoleOrPermission(request, ["FINANCE_OPS"], "payments:return");
    const { id } = await params;
    const { rawBody, body } = await readJsonBody<{ transferId?: string }>(request);
    if (actor.type === "api_client") await requireSignedRequest(request, actor, rawBody);
    if (!body.transferId) {
      return NextResponse.json({ error: "transferId is required" }, { status: 400 });
    }

    const transferId = body.transferId;

    return runIdempotentJson(request, actor, rawBody, "payment_batch.return", async () => {
      const workflow = await startPaymentWorkflow("achReturn", workflowId("ach-return", id, transferId), [id, transferId, actor.id]);
      return { body: { ok: true, batchId: id, transferId, workflow }, status: 202 };
    });
  } catch (error) {
    return securityErrorResponse(error);
  }
}

function workflowId(action: string, batchId: string, suffix: string) {
  return `payfix-${action}-${batchId}-${suffix}`;
}
