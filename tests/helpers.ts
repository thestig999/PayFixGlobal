import type { BatchSnapshot, PaymentRequestSnapshot } from "@/lib/domain/types";

export function makeRequest(overrides: Partial<PaymentRequestSnapshot> = {}): PaymentRequestSnapshot {
  const request: PaymentRequestSnapshot = {
    id: "req_1",
    payeeId: "payee_1",
    amount: 4_800_00,
    currency: "USD",
    purpose: "Contractor payout",
    requestedRail: "ACH",
    selectedRail: null,
    status: "DRAFT",
    reconciliationStatus: "UNRECONCILED",
    idempotencyKey: "idem_1234567890",
    transfers: [],
    payee: {
      id: "payee_1",
      displayName: "Nora Patel",
      type: "contractor",
      country: "US",
      currency: "USD",
      verification: "verified",
      riskScore: 20,
      sanctionsClear: true,
      amlPotentialMatch: false,
      preferredRail: "ACH",
      methods: [
        {
          id: "method_ach",
          rail: "ACH",
          label: "Checking",
          country: "US",
          currency: "USD",
          isDefault: true,
          createdAt: new Date("2020-01-01T00:00:00.000Z")
        },
        {
          id: "method_visa",
          rail: "VISA_DIRECT",
          label: "Debit card",
          country: "US",
          currency: "USD",
          isDefault: false,
          createdAt: new Date("2020-01-01T00:00:00.000Z")
        }
      ]
    }
  };

  return {
    ...request,
    ...overrides,
    payee: {
      ...request.payee,
      ...overrides.payee,
      methods: overrides.payee?.methods ?? request.payee.methods
    }
  };
}

export function makeBatch(requests = [makeRequest()], overrides: Partial<BatchSnapshot> = {}): BatchSnapshot {
  return {
    id: "batch_1",
    businessId: "biz_1",
    name: "Test batch",
    status: "DRAFT",
    totalAmount: requests.reduce((sum, request) => sum + request.amount, 0),
    currency: "USD",
    fundingBalance: 100_000_00,
    requests,
    ...overrides
  };
}
