import { beforeEach, describe, expect, it, vi } from "vitest";

const prismaMock = vi.hoisted(() => ({
  user: {
    findUnique: vi.fn()
  },
  business: {
    findFirst: vi.fn()
  },
  apiClient: {
    findUnique: vi.fn()
  },
  securityEvent: {
    create: vi.fn()
  },
  stepUpChallenge: {
    findUnique: vi.fn(),
    update: vi.fn()
  },
  requestNonce: {
    findUnique: vi.fn(),
    create: vi.fn()
  },
  idempotencyRecord: {
    findUnique: vi.fn(),
    create: vi.fn()
  }
}));

vi.mock("@/lib/server/prisma", () => ({ prisma: prismaMock }));

import { authenticateRequest, requireRole } from "@/lib/server/security/auth";
import { hashApiKey, hashSignatureSecret, hashStepUpProof, signHmac } from "@/lib/server/security/crypto";
import { runIdempotentJson } from "@/lib/server/security/idempotency";
import { ipAllowed } from "@/lib/server/security/ip";
import { canonicalSignaturePayload, requireSignedRequest } from "@/lib/server/security/signed-requests";
import { tokenizationService } from "@/lib/server/security/tokenization";
import { redactSensitiveData } from "@/lib/server/redaction";

describe("security enforcement primitives", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubEnv("REQUIRE_STRICT_SECURITY", "false");
    vi.stubEnv("API_KEY_PEPPER", "test-api-pepper");
    vi.stubEnv("REQUEST_SIGNATURE_PEPPER", "test-signature-pepper");
    vi.stubEnv("TEST_SIGNING_SECRET", "client-signing-secret");
    prismaMock.securityEvent.create.mockResolvedValue({});
  });

  it("maps local OIDC bearer identities to PayFix users and enforces RBAC", async () => {
    prismaMock.user.findUnique.mockResolvedValue({
      id: "user_1",
      businessId: "biz_1",
      payeeId: null,
      email: "maya@acme.example",
      role: "PAYER_ADMIN"
    });

    const request = new Request("http://localhost/api/payment-batches", {
      headers: { authorization: "Bearer maya@acme.example" }
    });

    await expect(authenticateRequest(request)).resolves.toMatchObject({ type: "user", role: "PAYER_ADMIN" });
    await expect(requireRole(request, ["PAYER_ADMIN"])).resolves.toMatchObject({ id: "user_1" });
    await expect(requireRole(request, ["FINANCE_OPS"])).rejects.toThrow("Insufficient role");
  });

  it("hashes API keys and applies IPv4 allowlists", () => {
    expect(hashApiKey("client-key")).toHaveLength(64);
    expect(hashApiKey("client-key")).toBe(hashApiKey("client-key"));
    expect(ipAllowed("203.0.113.10", ["203.0.113.0/24"])).toBe(true);
    expect(ipAllowed("203.0.114.10", ["203.0.113.0/24"])).toBe(false);
  });

  it("verifies signed requests with timestamp, nonce, and body hash", async () => {
    const body = JSON.stringify({ batchId: "batch_1" });
    const timestamp = new Date().toISOString();
    const nonce = "nonce_1";
    const payload = canonicalSignaturePayload("POST", "/api/payment-batches/batch_1/submit", timestamp, nonce, body);
    const signature = signHmac("client-signing-secret", payload);
    prismaMock.requestNonce.findUnique.mockResolvedValue(null);
    prismaMock.requestNonce.create.mockResolvedValue({});

    const request = new Request("http://localhost/api/payment-batches/batch_1/submit", {
      method: "POST",
      headers: {
        "x-payfix-key-id": "client_1",
        "x-payfix-timestamp": timestamp,
        "x-payfix-nonce": nonce,
        "x-payfix-signature": signature
      },
      body
    });

    await expect(
      requireSignedRequest(
        request,
        {
          type: "api_client",
          id: "api_1",
          keyId: "client_1",
          businessId: "biz_1",
          scopes: ["payments:submit"],
          allowedIpCidrs: ["*"],
          signatureSecretRef: "TEST_SIGNING_SECRET",
          signatureSecretHash: hashSignatureSecret("client-signing-secret")
        },
        body
      )
    ).resolves.toBeUndefined();
  });

  it("rejects tampered signed request bodies", async () => {
    const timestamp = new Date().toISOString();
    const nonce = "nonce_2";
    const signature = signHmac("client-signing-secret", canonicalSignaturePayload("POST", "/api/reconciliation", timestamp, nonce, "{\"ok\":true}"));
    prismaMock.requestNonce.findUnique.mockResolvedValue(null);

    const request = new Request("http://localhost/api/reconciliation", {
      method: "POST",
      headers: {
        "x-payfix-key-id": "client_1",
        "x-payfix-timestamp": timestamp,
        "x-payfix-nonce": nonce,
        "x-payfix-signature": signature
      },
      body: "{\"ok\":false}"
    });

    await expect(
      requireSignedRequest(
        request,
        {
          type: "api_client",
          id: "api_1",
          keyId: "client_1",
          businessId: "biz_1",
          scopes: ["payments:reconcile"],
          allowedIpCidrs: ["*"],
          signatureSecretRef: "TEST_SIGNING_SECRET",
          signatureSecretHash: hashSignatureSecret("client-signing-secret")
        },
        "{\"ok\":false}"
      )
    ).rejects.toThrow("Invalid request signature");
  });

  it("returns stored responses for repeated idempotency keys and rejects changed fingerprints", async () => {
    const actor = { type: "demo" as const, id: "local-demo" as const, businessId: "biz_1", role: "PAYER_ADMIN" as const, scopes: ["*" as const] };
    prismaMock.idempotencyRecord.findUnique.mockResolvedValueOnce(null);
    prismaMock.idempotencyRecord.create.mockResolvedValue({});
    const first = await runIdempotentJson(
      new Request("http://localhost/api/payment-batches", {
        method: "POST",
        headers: { "idempotency-key": "idem_1" },
        body: "{}"
      }),
      actor,
      "{}",
      "payment_batch.create",
      async () => ({ body: { ok: true }, status: 201 })
    );
    expect(first.status).toBe(201);

    prismaMock.idempotencyRecord.findUnique.mockResolvedValueOnce({
      fingerprint: "different",
      statusCode: 201,
      response: { ok: true }
    });
    await expect(
      runIdempotentJson(
        new Request("http://localhost/api/payment-batches", {
          method: "POST",
          headers: { "idempotency-key": "idem_1" },
          body: "{\"changed\":true}"
        }),
        actor,
        "{\"changed\":true}",
        "payment_batch.create",
        async () => ({ body: { ok: false }, status: 201 })
      )
    ).rejects.toThrow("different request");
  });

  it("redacts and rejects raw sensitive payout destination fields", () => {
    expect(
      redactSensitiveData({
        bank: { accountNumber: "123456789", routingNumber: "021000021" },
        card: { cardNumber: "4111111111111111", cvv: "123" },
        tax: { ssn: "111-22-3333", taxId: "12-3456789" },
        oauth: { refreshToken: "refresh_secret" }
      }).redacted
    ).toEqual({
      bank: { accountNumber: "[REDACTED]", routingNumber: "[REDACTED]" },
      card: { cardNumber: "[REDACTED]", cvv: "[REDACTED]" },
      tax: { ssn: "[REDACTED]", taxId: "[REDACTED]" },
      oauth: { refreshToken: "[REDACTED]" }
    });

    expect(() =>
      tokenizationService.tokenize({
        payeeId: "payee_1",
        rail: "ACH",
        destination: { accountNumber: "123456789" }
      })
    ).toThrow("Raw sensitive payout destination field");

    expect(
      tokenizationService.tokenize({
        payeeId: "payee_1",
        rail: "ACH",
        label: "Checking ending 7742",
        metadata: { accountType: "checking" }
      })
    ).toMatchObject({ token: expect.stringMatching(/^pm_/) });
  });

  it("hashes and validates step-up proof values without storing raw proofs", () => {
    expect(hashStepUpProof("approval-code")).toHaveLength(64);
    expect(hashStepUpProof("approval-code")).not.toContain("approval-code");
  });
});
