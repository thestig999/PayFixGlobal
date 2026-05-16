import type { Prisma } from "@prisma/client";
import { contractVersions, type DomainEvent } from "@/lib/domain/contracts";
import { prisma } from "./prisma";

type OutboxTx = Pick<Prisma.TransactionClient, "outboxEvent">;

export async function enqueueDomainEvent(
  tx: OutboxTx,
  input: {
    batchId?: string;
    aggregateType: string;
    aggregateId: string;
    eventType: string;
    payload: Record<string, unknown>;
    idempotencyKey: string;
  }
) {
  const event: DomainEvent = {
    version: contractVersions.domainEvent,
    eventId: input.idempotencyKey,
    eventType: input.eventType,
    aggregateType: input.aggregateType,
    aggregateId: input.aggregateId,
    occurredAt: new Date().toISOString(),
    payload: input.payload
  };

  return tx.outboxEvent.upsert({
    where: { idempotencyKey: input.idempotencyKey },
    create: {
      batchId: input.batchId,
      aggregateType: input.aggregateType,
      aggregateId: input.aggregateId,
      eventType: input.eventType,
      payload: event as Prisma.InputJsonValue,
      idempotencyKey: input.idempotencyKey
    },
    update: {}
  });
}

export async function publishPendingOutboxEvents(limit = 50) {
  const events = await prisma.outboxEvent.findMany({
    where: { status: "PENDING" },
    orderBy: { createdAt: "asc" },
    take: limit
  });

  for (const event of events) {
    // Local V1 publisher: prove the event boundary without requiring AWS credentials.
    console.log("[outbox:local]", event.eventType, event.aggregateType, event.aggregateId);
    await prisma.outboxEvent.update({
      where: { id: event.id },
      data: {
        status: "PUBLISHED",
        attempts: { increment: 1 },
        publishedAt: new Date()
      }
    });
  }

  return events.length;
}
