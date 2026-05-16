import { NextResponse } from "next/server";
import { rails } from "@/lib/domain/types";
import { prisma } from "@/lib/server/prisma";
import { authenticateRequest, securityErrorResponse, SecurityError } from "@/lib/server/security/auth";
import { readJsonBody } from "@/lib/server/security/http";
import { tokenizationService } from "@/lib/server/security/tokenization";

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const actor = await authenticateRequest(request);
    const { id } = await params;
    const { body } = await readJsonBody<{
      rail: string;
      label?: string;
      token?: string;
      country?: string;
      currency?: string;
      destination?: Record<string, unknown>;
      metadata?: Record<string, unknown>;
    }>(request);

    if (!rails.includes(body.rail as never)) {
      return NextResponse.json({ error: "Unsupported rail" }, { status: 400 });
    }

    const payee = await prisma.payee.findUniqueOrThrow({ where: { id } });
    const isPayeeOwner = actor.type === "user" && actor.payeeId === payee.id;
    const canApiCreate = actor.type === "api_client" && (actor.scopes.includes("payees:payment-methods:create") || actor.scopes.includes("*"));
    const canDemo = actor.type === "demo";
    if (!isPayeeOwner && !canApiCreate && !canDemo) {
      throw new SecurityError("Only the payee owner or a scoped API client can add payment methods", 403);
    }

    const tokenized = tokenizationService.tokenize({
      payeeId: payee.id,
      rail: body.rail,
      label: body.label,
      destination: body.destination,
      metadata: body.metadata
    });
    const method = await prisma.paymentMethod.create({
      data: {
        payeeId: payee.id,
        rail: body.rail as never,
        label: tokenized.label,
        token: tokenized.token,
        country: body.country ?? payee.country,
        currency: body.currency ?? payee.currency,
        metadata: JSON.stringify({ source: "payee_portal", ...tokenized.metadata })
      }
    });

    await prisma.auditEvent.create({
      data: {
        businessId: payee.businessId,
        actor: actor.id,
        actorType: actor.type,
        actorId: actor.id,
        action: "PAYMENT_METHOD_ADDED",
        outcome: "ALLOW",
        detail: JSON.stringify({ payeeId: payee.id, rail: method.rail, token: method.token })
      }
    });

    return NextResponse.json(method, { status: 201 });
  } catch (error) {
    if (error instanceof Error && error.message.startsWith("Raw sensitive payout destination field")) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }
    return securityErrorResponse(error);
  }
}
