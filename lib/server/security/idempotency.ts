import type { Prisma } from "@prisma/client";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/server/prisma";
import { jsonFingerprint } from "./crypto";
import { SecurityError } from "./auth";
import type { AuthenticatedActor } from "./types";

type IdempotentResult = {
  status?: number;
  body: Record<string, unknown>;
};

export async function runIdempotentJson(
  request: Request,
  actor: AuthenticatedActor,
  rawBody: string,
  action: string,
  handler: () => Promise<IdempotentResult>
) {
  const idempotencyKey = request.headers.get("idempotency-key");
  if (!idempotencyKey) {
    throw new SecurityError("Idempotency-Key header is required", 400);
  }

  const url = new URL(request.url);
  const route = `${request.method.toUpperCase()} ${url.pathname}:${action}`;
  const fingerprint = jsonFingerprint(request.method, url.pathname + url.search, rawBody);
  const existing = await prisma.idempotencyRecord.findUnique({ where: { route_idempotencyKey: { route, idempotencyKey } } });
  if (existing) {
    if (existing.fingerprint !== fingerprint) {
      throw new SecurityError("Idempotency key was already used with a different request", 409);
    }
    return NextResponse.json(existing.response, {
      status: existing.statusCode,
      headers: { "Idempotency-Replayed": "true" }
    });
  }

  const result = await handler();
  const statusCode = result.status ?? 200;
  await prisma.idempotencyRecord.create({
    data: {
      businessId: actor.businessId,
      actorType: actor.type,
      actorId: actor.id,
      idempotencyKey,
      route,
      fingerprint,
      statusCode,
      response: result.body as Prisma.InputJsonValue,
      expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000)
    }
  });

  return NextResponse.json(result.body, { status: statusCode });
}
