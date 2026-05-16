import { createRemoteJWKSet, jwtVerify } from "jose";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/server/prisma";
import { hashApiKey, hashStepUpProof } from "./crypto";
import { strictSecurityEnabled } from "./config";
import { ipAllowed } from "./ip";
import { metadataFromRequest, recordSecurityEvent } from "./audit";
import type { ApiScope, AuthenticatedActor, UserActor, UserRole } from "./types";

export class SecurityError extends Error {
  constructor(
    message: string,
    public status = 403
  ) {
    super(message);
  }
}

export function securityErrorResponse(error: unknown) {
  if (error instanceof SecurityError) {
    return NextResponse.json({ error: error.message }, { status: error.status });
  }
  return NextResponse.json({ error: "Security check failed" }, { status: 403 });
}

export async function authenticateRequest(request: Request): Promise<AuthenticatedActor> {
  const authorization = request.headers.get("authorization");
  if (authorization?.startsWith("Bearer ")) {
    return authenticateOidcUser(authorization.slice("Bearer ".length));
  }

  const apiKey = request.headers.get("x-api-key");
  if (apiKey) {
    const apiClient = await prisma.apiClient.findUnique({ where: { apiKeyHash: hashApiKey(apiKey) } });
    if (!apiClient || apiClient.status !== "ACTIVE" || apiClient.revokedAt) {
      throw new SecurityError("Invalid API key", 401);
    }

    const allowedIpCidrs = parseStringList(apiClient.allowedIpCidrs);
    const metadata = metadataFromRequest(request);
    if (!ipAllowed(metadata.ipAddress, allowedIpCidrs)) {
      await recordSecurityEvent({
        action: "api_client.ip_allowlist",
        outcome: "DENY",
        businessId: apiClient.businessId,
        metadata,
        reason: "IP address is not allowlisted",
        detail: { keyId: apiClient.keyId }
      });
      throw new SecurityError("API client IP address is not allowlisted", 403);
    }

    return {
      type: "api_client",
      id: apiClient.id,
      keyId: apiClient.keyId,
      businessId: apiClient.businessId,
      scopes: parseStringList(apiClient.scopes) as ApiScope[],
      allowedIpCidrs,
      signatureSecretRef: apiClient.signatureSecretRef,
      signatureSecretHash: apiClient.signatureSecretHash
    };
  }

  if (!strictSecurityEnabled()) {
    const business = await prisma.business.findFirst({ select: { id: true } });
    return {
      type: "demo",
      id: "local-demo",
      businessId: business?.id ?? "local-demo-business",
      role: "PAYER_ADMIN",
      scopes: ["*"]
    };
  }

  throw new SecurityError("Authentication required", 401);
}

export async function requireRole(request: Request, roles: UserRole[]) {
  const actor = await authenticateRequest(request);
  if (actor.type === "demo" && !strictSecurityEnabled()) return actor;
  if (actor.type !== "user" || !roles.includes(actor.role)) {
    await deny(request, actor, "rbac.role", `Requires role ${roles.join(", ")}`);
    throw new SecurityError("Insufficient role", 403);
  }
  return actor;
}

export async function requirePermission(request: Request, scope: ApiScope) {
  const actor = await authenticateRequest(request);
  if (actor.type === "demo" && !strictSecurityEnabled()) return actor;
  if (actor.type !== "api_client" || (!actor.scopes.includes(scope) && !actor.scopes.includes("*"))) {
    await deny(request, actor, "api_client.scope", `Requires scope ${scope}`);
    throw new SecurityError("Insufficient API scope", 403);
  }
  return actor;
}

export async function requireRoleOrPermission(request: Request, roles: UserRole[], scope: ApiScope) {
  const actor = await authenticateRequest(request);
  if (actor.type === "demo" && !strictSecurityEnabled()) return actor;
  if (actor.type === "user" && roles.includes(actor.role)) return actor;
  if (actor.type === "api_client" && (actor.scopes.includes(scope) || actor.scopes.includes("*"))) return actor;
  await deny(request, actor, "rbac.role_or_scope", `Requires role ${roles.join(", ")} or scope ${scope}`);
  throw new SecurityError("Insufficient access", 403);
}

export async function requireStepUp(request: Request, actor: AuthenticatedActor, action: string, batchId?: string) {
  if (actor.type === "demo" && !strictSecurityEnabled()) return;
  if (actor.type !== "user") {
    throw new SecurityError("Step-up authentication requires a user actor", 403);
  }

  const proof = request.headers.get("x-step-up-proof");
  if (!proof) {
    throw new SecurityError("Step-up authentication is required", 403);
  }

  const challenge = await prisma.stepUpChallenge.findUnique({ where: { proofHash: hashStepUpProof(proof) } });
  if (
    !challenge ||
    challenge.businessId !== actor.businessId ||
    challenge.userId !== actor.id ||
    challenge.action !== action ||
    challenge.consumedAt ||
    challenge.expiresAt.getTime() <= Date.now() ||
    (batchId && challenge.batchId && challenge.batchId !== batchId)
  ) {
    throw new SecurityError("Invalid step-up proof", 403);
  }

  await prisma.stepUpChallenge.update({ where: { id: challenge.id }, data: { consumedAt: new Date() } });
}

async function authenticateOidcUser(token: string): Promise<UserActor> {
  const issuer = process.env.OIDC_ISSUER;
  const audience = process.env.OIDC_AUDIENCE;
  const jwksUrl = process.env.OIDC_JWKS_URL;
  if (!issuer || !audience || !jwksUrl) {
    if (strictSecurityEnabled()) throw new SecurityError("OIDC is not configured", 500);
    return authenticateLocalBearer(token);
  }

  const jwks = createRemoteJWKSet(new URL(jwksUrl));
  const verified = await jwtVerify(token, jwks, { issuer, audience });
  const email = typeof verified.payload.email === "string" ? verified.payload.email : undefined;
  const subject = verified.payload.sub;
  const user = email ? await prisma.user.findUnique({ where: { email } }) : null;
  if (!user || !user.businessId) {
    throw new SecurityError(`No PayFix user is mapped to OIDC subject ${subject ?? "unknown"}`, 403);
  }
  return {
    type: "user",
    id: user.id,
    businessId: user.businessId,
    payeeId: user.payeeId,
    email: user.email,
    role: normalizeRole(user.role)
  };
}

async function authenticateLocalBearer(token: string): Promise<UserActor> {
  const user = await prisma.user.findUnique({ where: { email: token } });
  if (!user || !user.businessId) {
    throw new SecurityError("Invalid local bearer user", 401);
  }
  return {
    type: "user",
    id: user.id,
    businessId: user.businessId,
    payeeId: user.payeeId,
    email: user.email,
    role: normalizeRole(user.role)
  };
}

function normalizeRole(role: string): UserRole {
  if (role === "PAYER_ADMIN" || role === "APPROVER" || role === "FINANCE_OPS" || role === "SUPPORT") return role;
  throw new SecurityError(`Unsupported role ${role}`, 403);
}

function parseStringList(value: string) {
  try {
    const parsed = JSON.parse(value) as unknown;
    if (Array.isArray(parsed)) return parsed.filter((item): item is string => typeof item === "string");
  } catch {
    // Fall through to comma parsing for manually inserted rows.
  }
  return value
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
}

async function deny(request: Request, actor: AuthenticatedActor, action: string, reason: string) {
  await recordSecurityEvent({
    actor,
    action,
    outcome: "DENY",
    reason,
    metadata: metadataFromRequest(request)
  });
}
