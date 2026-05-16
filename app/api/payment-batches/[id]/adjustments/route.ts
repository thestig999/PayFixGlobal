import { NextResponse } from "next/server";
import { requireRoleOrPermission, securityErrorResponse } from "@/lib/server/security/auth";
import { readJsonBody } from "@/lib/server/security/http";
import { runIdempotentJson } from "@/lib/server/security/idempotency";
import { requireSignedRequest } from "@/lib/server/security/signed-requests";
import { startPaymentWorkflow } from "@/lib/workflows/client";

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const actor = await requireRoleOrPermission(request, ["FINANCE_OPS"], "payments:adjust");
    const { id } = await params;
    const { rawBody, body } = await readJsonBody<{
      requestId?: string;
      transferId?: string;
      amount?: number;
      currency?: string;
      debitAccount?: string;
      creditAccount?: string;
      memo?: string;
      idempotencyKey?: string;
    }>(request);
    if (actor.type === "api_client") await requireSignedRequest(request, actor, rawBody);

    if (!body.requestId && !body.transferId) {
      return NextResponse.json({ error: "requestId or transferId is required" }, { status: 400 });
    }
    if (!body.amount || !Number.isInteger(body.amount) || body.amount <= 0) {
      return NextResponse.json({ error: "amount must be a positive integer cent amount" }, { status: 400 });
    }
    if (!body.debitAccount || !body.creditAccount || !body.memo) {
      return NextResponse.json({ error: "debitAccount, creditAccount, and memo are required" }, { status: 400 });
    }

    const amount: number = body.amount;
    const debitAccount: string = body.debitAccount;
    const creditAccount: string = body.creditAccount;
    const memo: string = body.memo;

    return runIdempotentJson(request, actor, rawBody, "payment_batch.adjustment", async () => {
      const idempotencyKey = request.headers.get("idempotency-key")!;
      const adjustment = {
        requestId: body.requestId,
        transferId: body.transferId,
        amount,
        currency: body.currency,
        debitAccount,
        creditAccount,
        memo,
        idempotencyKey: body.idempotencyKey ?? idempotencyKey
      };
      const workflow = await startPaymentWorkflow("manualAdjustment", workflowId("manual-adjustment", id, idempotencyKey), [
        id,
        adjustment,
        actor.id
      ]);
      return { body: { ok: true, batchId: id, workflow }, status: 202 };
    });
  } catch (error) {
    return securityErrorResponse(error);
  }
}

function workflowId(action: string, batchId: string, suffix: string) {
  return `payfix-${action}-${batchId}-${suffix}`;
}
