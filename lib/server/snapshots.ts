import type { Business, PaymentBatch, PaymentMethod, PaymentRequest, Payee, RailTransfer } from "@prisma/client";
import type { BatchSnapshot, BatchStatus, PaymentRequestSnapshot, Rail, ReconciliationStatus, RequestStatus } from "@/lib/domain/types";

type BatchWithGraph = PaymentBatch & {
  business: Business;
  requests: Array<
    PaymentRequest & {
      payee: Payee & {
        methods: PaymentMethod[];
      };
      transfers: RailTransfer[];
    }
  >;
};

export function toBatchSnapshot(batch: BatchWithGraph): BatchSnapshot {
  return {
    id: batch.id,
    businessId: batch.businessId,
    name: batch.name,
    status: batch.status as BatchStatus,
    totalAmount: batch.totalAmount,
    currency: batch.currency,
    fundingBalance: batch.business.fundingBalance,
    requests: batch.requests.map(toPaymentRequestSnapshot)
  };
}

export function toPaymentRequestSnapshot(
  request: PaymentRequest & {
    payee: Payee & {
      methods: PaymentMethod[];
    };
    transfers?: RailTransfer[];
  }
): PaymentRequestSnapshot {
  return {
    id: request.id,
    payeeId: request.payeeId,
    amount: request.amount,
    currency: request.currency,
    purpose: request.purpose,
    requestedRail: request.requestedRail as Rail | null,
    selectedRail: request.selectedRail as Rail | null,
    status: request.status as RequestStatus,
    reconciliationStatus: request.reconciliationStatus as ReconciliationStatus,
    idempotencyKey: request.idempotencyKey,
    transfers: (request.transfers ?? []).map((transfer) => ({
      id: transfer.id,
      rail: transfer.rail as Rail,
      externalRef: transfer.externalRef,
      status: transfer.status as "QUEUED" | "SUBMITTED" | "SETTLED" | "FAILED",
      reconciliationStatus: transfer.reconciliationStatus as ReconciliationStatus,
      feeAmount: transfer.feeAmount,
      etaMinutes: transfer.etaMinutes,
      failureReason: transfer.failureReason
    })),
    payee: {
      id: request.payee.id,
      displayName: request.payee.displayName,
      type: request.payee.type,
      country: request.payee.country,
      currency: request.payee.currency,
      verification: request.payee.verification,
      riskScore: request.payee.riskScore,
      sanctionsClear: request.payee.sanctionsClear,
      amlPotentialMatch: request.payee.amlPotentialMatch,
      preferredRail: request.payee.preferredRail as Rail,
      methods: request.payee.methods.map((method) => ({
        id: method.id,
        rail: method.rail as Rail,
        label: method.label,
        country: method.country,
        currency: method.currency,
        isDefault: method.isDefault,
        createdAt: method.createdAt
      }))
    }
  };
}
