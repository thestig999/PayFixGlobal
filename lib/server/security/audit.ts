import type { Prisma } from "@prisma/client";
import { redactSensitiveData } from "@/lib/server/redaction";
import { prisma } from "@/lib/server/prisma";
import type { AuthenticatedActor, RequestMetadata } from "./types";

type SecurityEventInput = {
  actor?: AuthenticatedActor;
  businessId?: string | null;
  action: string;
  outcome: "ALLOW" | "DENY" | "ERROR";
  reason?: string;
  metadata?: RequestMetadata;
  detail?: Record<string, unknown>;
};

export async function recordSecurityEvent(input: SecurityEventInput) {
  const redacted = redactSensitiveData(input.detail ?? {});
  try {
    await prisma.securityEvent.create({
      data: {
        businessId: input.businessId ?? input.actor?.businessId,
        actorType: input.actor?.type ?? "anonymous",
        actorId: input.actor?.id,
        action: input.action,
        outcome: input.outcome,
        reason: input.reason,
        ipAddress: input.metadata?.ipAddress,
        userAgent: input.metadata?.userAgent,
        requestId: input.metadata?.requestId,
        detail: redacted.redacted as Prisma.InputJsonValue
      }
    });
  } catch {
    // Security event persistence must not mask the enforcement decision.
  }
}

export function metadataFromRequest(request: Request): RequestMetadata {
  return {
    ipAddress: request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? request.headers.get("x-real-ip") ?? undefined,
    userAgent: request.headers.get("user-agent") ?? undefined,
    requestId: request.headers.get("x-request-id") ?? undefined
  };
}
