import { NextResponse } from "next/server";
import { requireRole, securityErrorResponse } from "@/lib/server/security/auth";
import { startPaymentWorkflow } from "@/lib/workflows/client";

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const actor = await requireRole(request, ["PAYER_ADMIN", "FINANCE_OPS"]);
    const { id } = await params;
    const workflow = await startPaymentWorkflow("analyze", workflowId("analyze", id), [id, actor.id]);
    return NextResponse.json({ ok: true, batchId: id, workflow }, { status: 202 });
  } catch (error) {
    return securityErrorResponse(error);
  }
}

function workflowId(action: string, batchId: string) {
  return `payfix-${action}-${batchId}-${Date.now()}`;
}
