import { describe, expect, it } from "vitest";
import { contractVersions, domainEventSchema, paymentWorkflowCommandSchema } from "@/lib/domain/contracts";
import { enqueueDomainEvent } from "@/lib/server/outbox";
import { redactSensitiveData } from "@/lib/server/redaction";

describe("local-first V1 infrastructure contracts", () => {
  it("validates versioned workflow command contracts", () => {
    expect(
      paymentWorkflowCommandSchema.safeParse({
        version: contractVersions.paymentWorkflowCommand,
        commandId: "cmd_1",
        type: "SUBMIT_BATCH",
        batchId: "batch_1",
        actor: "payment_orchestrator",
        payload: {}
      }).success
    ).toBe(true);
  });

  it("redacts sensitive AI log fields", () => {
    const result = redactSensitiveData({
      payee: { email: "nora@example.com" },
      paymentMethod: { token: "tok_secret" },
      safe: "visible"
    });

    expect(result.redacted).toEqual({
      payee: { email: "[REDACTED]" },
      paymentMethod: { token: "[REDACTED]" },
      safe: "visible"
    });
    expect(result.redaction.redactedFields).toEqual(["payee.email", "paymentMethod.token"]);
  });

  it("stores outbox payloads as versioned domain events", async () => {
    let capturedPayload: unknown;
    const fakeTx = {
      outboxEvent: {
        upsert: async ({ create }: { create: { payload: unknown } }) => {
          capturedPayload = create.payload;
          return create;
        }
      }
    };

    await enqueueDomainEvent(fakeTx as never, {
      batchId: "batch_1",
      aggregateType: "PaymentBatch",
      aggregateId: "batch_1",
      eventType: "payment_batch.submitted.v1",
      payload: { status: "SUBMITTED" },
      idempotencyKey: "evt_1"
    });

    expect(domainEventSchema.safeParse(capturedPayload).success).toBe(true);
  });
});
