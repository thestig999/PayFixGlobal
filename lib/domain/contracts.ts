import { z } from "zod";

export const contractVersions = {
  agentRecommendation: "agent-recommendation.v1",
  policyDecision: "policy-decision.v1",
  ledgerTransaction: "ledger-transaction.v1",
  paymentWorkflowCommand: "payment-workflow-command.v1",
  domainEvent: "domain-event.v1"
} as const;

export const paymentWorkflowCommandSchema = z.object({
  version: z.literal(contractVersions.paymentWorkflowCommand),
  commandId: z.string().min(1),
  type: z.enum(["ANALYZE_BATCH", "APPROVE_BATCH", "SUBMIT_BATCH", "RECONCILE_BATCH", "POST_ACH_RETURN", "POST_MANUAL_ADJUSTMENT"]),
  batchId: z.string().min(1),
  actor: z.string().min(1),
  payload: z.record(z.unknown()).default({})
});

export type PaymentWorkflowCommand = z.infer<typeof paymentWorkflowCommandSchema>;

export const domainEventSchema = z.object({
  version: z.literal(contractVersions.domainEvent),
  eventId: z.string().min(1),
  eventType: z.string().min(1),
  aggregateType: z.string().min(1),
  aggregateId: z.string().min(1),
  occurredAt: z.string().datetime(),
  payload: z.record(z.unknown())
});

export type DomainEvent = z.infer<typeof domainEventSchema>;
