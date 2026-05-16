import { describe, expect, it } from "vitest";
import {
  achReturnTransaction,
  assertBalancedTransaction,
  entriesBalance,
  feeChargeTransaction,
  manualAdjustmentTransaction,
  payerFundingTransaction,
  payoutApprovalTransaction,
  payoutSettlementTransaction,
  payoutSubmissionTransaction
} from "@/lib/domain/ledger";
import { submitMockTransfer } from "@/lib/domain/rails";
import { postLedgerTransaction } from "@/lib/server/ledger-posting";
import { makeRequest } from "./helpers";

describe("LedgerService", () => {
  it("creates balanced journal transactions for supported payout events", () => {
    const request = makeRequest();
    const transfer = submitMockTransfer(request, "ACH");
    const journals = [
      payerFundingTransaction(request),
      payoutApprovalTransaction(request),
      payoutSubmissionTransaction(request, transfer),
      payoutSettlementTransaction(request, transfer),
      feeChargeTransaction(request, transfer),
      achReturnTransaction(request, transfer),
      manualAdjustmentTransaction({
        requestId: request.id,
        amount: 1250,
        currency: request.currency,
        debitAccount: "payer_fee_expense",
        creditAccount: "adjustment_clearing",
        memo: "Ops-approved correction",
        idempotencyKey: "adjustment_1"
      })
    ];

    expect(journals.map((journal) => journal.eventType)).toEqual([
      "PAYER_FUNDS_PLATFORM_WALLET",
      "PAYOUT_APPROVED",
      "PAYOUT_SUBMITTED",
      "PAYOUT_SETTLED",
      "FEE_CHARGED",
      "ACH_RETURN",
      "ADJUSTMENT"
    ]);
    for (const journal of journals) {
      expect(entriesBalance(journal.entries)).toBe(0);
    }
  });

  it("uses stable idempotency keys for lifecycle journals", () => {
    const request = makeRequest();
    const transfer = submitMockTransfer(request, "ACH");

    expect(payoutApprovalTransaction(request).idempotencyKey).toBe("idem_1234567890:approval");
    expect(payoutSubmissionTransaction(request, transfer).idempotencyKey).toBe(`idem_1234567890:submission:${transfer.externalRef}`);
    expect(feeChargeTransaction(request, transfer).idempotencyKey).toBe(`idem_1234567890:fee:${transfer.externalRef}`);
  });

  it("does not duplicate persisted journals for the same idempotency key", async () => {
    const stored = new Map<string, unknown>();
    let createCount = 0;
    const fakeTx = {
      ledgerTransaction: {
        findUnique: async ({ where }: { where: { idempotencyKey: string } }) => stored.get(where.idempotencyKey) ?? null,
        create: async ({ data }: { data: { idempotencyKey: string; entries: { create: unknown[] } } }) => {
          createCount += 1;
          const record = { id: "journal_1", ...data, entries: data.entries.create };
          stored.set(data.idempotencyKey, record);
          return record;
        }
      }
    };
    const journal = payoutApprovalTransaction(makeRequest());

    const first = await postLedgerTransaction(fakeTx as never, "batch_1", journal);
    const second = await postLedgerTransaction(fakeTx as never, "batch_1", journal);

    expect(first).toBe(second);
    expect(createCount).toBe(1);
  });

  it("rejects invalid manual adjustments", () => {
    const request = makeRequest();

    expect(() =>
      manualAdjustmentTransaction({
        requestId: request.id,
        amount: 0,
        currency: request.currency,
        debitAccount: "payer_fee_expense",
        creditAccount: "adjustment_clearing",
        memo: "Zero amount",
        idempotencyKey: "adjustment_zero"
      })
    ).toThrow("positive integer cents");
    expect(() =>
      manualAdjustmentTransaction({
        requestId: request.id,
        amount: 10,
        currency: request.currency,
        debitAccount: "payer_fee_expense",
        creditAccount: "adjustment_clearing",
        memo: " ",
        idempotencyKey: "adjustment_no_memo"
      })
    ).toThrow("memo");
  });

  it("rejects unbalanced journal input", () => {
    expect(() =>
      assertBalancedTransaction({
        eventType: "ADJUSTMENT",
        idempotencyKey: "bad_adjustment",
        memo: "Bad adjustment",
        entries: [
          { account: "cash", direction: "DEBIT", amount: 10, currency: "USD" },
          { account: "platform_revenue", direction: "CREDIT", amount: 9, currency: "USD" }
        ]
      })
    ).toThrow("balance to zero");
  });
});
