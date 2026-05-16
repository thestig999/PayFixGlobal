import { NextResponse } from "next/server";
import { prisma } from "@/lib/server/prisma";
import { RISK_REVIEW_SCORE } from "@/lib/domain/guardrails";
import { requireRole, securityErrorResponse } from "@/lib/server/security/auth";
import { readJsonBody } from "@/lib/server/security/http";
import { runIdempotentJson } from "@/lib/server/security/idempotency";

export async function POST(request: Request) {
  try {
    const actor = await requireRole(request, ["PAYER_ADMIN"]);
    const { rawBody, body } = await readJsonBody<{
      name?: string;
      payeeIds?: string[];
    }>(request);

    return runIdempotentJson(request, actor, rawBody, "payment_batch.create", async () => {
      const idempotencyKey = request.headers.get("idempotency-key")!;
      const business = await prisma.business.findUnique({ where: { id: actor.businessId }, include: { payees: true } }).then((item) => item ?? prisma.business.findFirstOrThrow({ include: { payees: true } }));
      const selectedPayees = body.payeeIds?.length
        ? business.payees.filter((payee) => body.payeeIds?.includes(payee.id))
        : business.payees
            .filter((payee) => payee.verification === "verified" && payee.sanctionsClear && !payee.amlPotentialMatch && payee.riskScore < RISK_REVIEW_SCORE)
            .slice(0, 3);
      const requests = selectedPayees.map((payee, index) => ({
        payeeId: payee.id,
        amount: [5200_00, 18500_00, 1275_00, 87500_00][index] ?? 1000_00,
        currency: "USD",
        purpose: `Generated payout for ${payee.displayName}`,
        requestedRail: payee.preferredRail,
        idempotencyKey: `${idempotencyKey}:${payee.id}`
      }));

      const batch = await prisma.paymentBatch.create({
        data: {
          businessId: business.id,
          name: body.name ?? `Generated payout run ${new Date().toLocaleDateString("en-US")}`,
          totalAmount: requests.reduce((sum, item) => sum + item.amount, 0),
          currency: "USD",
          requests: { create: requests }
        },
        include: { requests: true }
      });

      await prisma.auditEvent.create({
        data: {
          businessId: business.id,
          batchId: batch.id,
          actor: actor.id,
          actorType: actor.type,
          actorId: actor.id,
          action: "BATCH_CREATED",
          outcome: "ALLOW",
          detail: JSON.stringify({ requestCount: batch.requests.length })
        }
      });

      return { body: JSON.parse(JSON.stringify(batch)), status: 201 };
    });
  } catch (error) {
    return securityErrorResponse(error);
  }
}
