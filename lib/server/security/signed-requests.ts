import { prisma } from "@/lib/server/prisma";
import { resolveSecret, strictSecurityEnabled } from "./config";
import { hashSignatureSecret } from "./crypto";
import { metadataFromRequest, recordSecurityEvent } from "./audit";
import { SecurityError } from "./auth";
import { sha256, signHmac, secureEquals } from "./crypto";
import type { AuthenticatedActor } from "./types";

const SIGNATURE_TTL_MS = 5 * 60 * 1000;

export async function requireSignedRequest(request: Request, actor: AuthenticatedActor, rawBody: string) {
  if (actor.type === "demo" && !strictSecurityEnabled()) return;
  if (actor.type !== "api_client") {
    throw new SecurityError("Signed request authentication requires an API client", 403);
  }

  const keyId = requiredHeader(request, "x-payfix-key-id");
  const timestamp = requiredHeader(request, "x-payfix-timestamp");
  const nonce = requiredHeader(request, "x-payfix-nonce");
  const signature = requiredHeader(request, "x-payfix-signature");
  if (keyId !== actor.keyId) {
    throw new SecurityError("Signature key does not match API client", 403);
  }

  const timestampMs = Date.parse(timestamp);
  if (!Number.isFinite(timestampMs) || Math.abs(Date.now() - timestampMs) > SIGNATURE_TTL_MS) {
    throw new SecurityError("Signed request timestamp is outside the replay window", 401);
  }

  const replay = await prisma.requestNonce.findUnique({ where: { keyId_nonce: { keyId, nonce } } });
  if (replay) {
    throw new SecurityError("Signed request nonce was already used", 409);
  }

  const secret = resolveSecret(actor.signatureSecretRef);
  if (!secureEquals(hashSignatureSecret(secret), actor.signatureSecretHash)) {
    throw new SecurityError("Configured request signing secret does not match client metadata", 500);
  }

  const url = new URL(request.url);
  const payload = canonicalSignaturePayload(request.method, url.pathname + url.search, timestamp, nonce, rawBody);
  const expected = signHmac(secret, payload);
  if (!secureEquals(signature, expected)) {
    await recordSecurityEvent({
      actor,
      action: "signed_request.verify",
      outcome: "DENY",
      metadata: metadataFromRequest(request),
      reason: "Signature mismatch",
      detail: { keyId, path: url.pathname }
    });
    throw new SecurityError("Invalid request signature", 401);
  }

  await prisma.requestNonce.create({
    data: {
      keyId,
      nonce,
      expiresAt: new Date(Date.now() + SIGNATURE_TTL_MS)
    }
  });
}

export function canonicalSignaturePayload(method: string, pathWithSearch: string, timestamp: string, nonce: string, rawBody: string) {
  return [method.toUpperCase(), pathWithSearch, timestamp, nonce, sha256(rawBody)].join("\n");
}

function requiredHeader(request: Request, name: string) {
  const value = request.headers.get(name);
  if (!value) throw new SecurityError(`${name} header is required`, 401);
  return value;
}
