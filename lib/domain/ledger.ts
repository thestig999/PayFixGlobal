import type { LedgerAccount, LedgerDirection, LedgerEventType, PaymentRequestSnapshot, RailTransferResult } from "./types";

export type LedgerLineInput = {
  account: LedgerAccount | string;
  direction: LedgerDirection;
  amount: number;
  currency: string;
};

export type LedgerTransactionInput = {
  requestId?: string;
  railTransferId?: string;
  eventType: LedgerEventType;
  externalRef?: string;
  idempotencyKey: string;
  memo: string;
  entries: LedgerLineInput[];
};

export type ManualAdjustmentInput = {
  requestId?: string;
  railTransferId?: string;
  externalRef?: string;
  amount: number;
  currency: string;
  debitAccount: LedgerAccount | string;
  creditAccount: LedgerAccount | string;
  memo: string;
  idempotencyKey: string;
};

export type LedgerEntryInput = {
  requestId?: string;
  account: string;
  direction: LedgerDirection;
  amount: number;
  currency: string;
  eventType: string;
  memo: string;
};

export function payerFundingTransaction(request: PaymentRequestSnapshot): LedgerTransactionInput {
  return transaction({
    requestId: request.id,
    eventType: "PAYER_FUNDS_PLATFORM_WALLET",
    idempotencyKey: `${request.idempotencyKey}:funding`,
    memo: `Payer funded platform wallet for ${request.payee.displayName}`,
    entries: [
      debit("cash", request.amount, request.currency),
      credit("payer_liability", request.amount, request.currency)
    ]
  });
}

export function payoutApprovalTransaction(request: PaymentRequestSnapshot): LedgerTransactionInput {
  return transaction({
    requestId: request.id,
    eventType: "PAYOUT_APPROVED",
    idempotencyKey: `${request.idempotencyKey}:approval`,
    memo: `Approved payout for ${request.payee.displayName}`,
    entries: [
      debit("payer_liability", request.amount, request.currency),
      credit("payee_payable", request.amount, request.currency)
    ]
  });
}

export function payoutSubmissionTransaction(request: PaymentRequestSnapshot, transfer: RailTransferResult): LedgerTransactionInput {
  return transaction({
    requestId: request.id,
    eventType: "PAYOUT_SUBMITTED",
    externalRef: transfer.externalRef,
    idempotencyKey: `${request.idempotencyKey}:submission:${transfer.externalRef}`,
    memo: `Submitted ${transfer.rail} payout ${transfer.externalRef}`,
    entries: [
      debit("payee_payable", request.amount, request.currency),
      credit("rail_clearing", request.amount, request.currency)
    ]
  });
}

export function payoutSettlementTransaction(
  request: PaymentRequestSnapshot,
  transfer: Pick<RailTransferResult, "rail" | "externalRef">
): LedgerTransactionInput {
  return transaction({
    requestId: request.id,
    eventType: "PAYOUT_SETTLED",
    externalRef: transfer.externalRef,
    idempotencyKey: `${request.idempotencyKey}:settlement:${transfer.externalRef}`,
    memo: `Settled ${transfer.rail} payout ${transfer.externalRef}`,
    entries: [
      debit("rail_clearing", request.amount, request.currency),
      credit("cash", request.amount, request.currency)
    ]
  });
}

export function feeChargeTransaction(request: PaymentRequestSnapshot, transfer: RailTransferResult): LedgerTransactionInput {
  return transaction({
    requestId: request.id,
    eventType: "FEE_CHARGED",
    externalRef: transfer.externalRef,
    idempotencyKey: `${request.idempotencyKey}:fee:${transfer.externalRef}`,
    memo: `${transfer.rail} fee for ${transfer.externalRef}`,
    entries: [
      debit("payer_fee_expense", transfer.feeAmount, request.currency),
      credit("platform_revenue", transfer.feeAmount, request.currency)
    ]
  });
}

export function achReturnTransaction(
  request: PaymentRequestSnapshot,
  transfer: Pick<RailTransferResult, "rail" | "externalRef">
): LedgerTransactionInput {
  if (transfer.rail !== "ACH") {
    throw new Error("Only ACH transfers can use ACH return accounting");
  }

  return transaction({
    requestId: request.id,
    eventType: "ACH_RETURN",
    externalRef: transfer.externalRef,
    idempotencyKey: `${request.idempotencyKey}:return:${transfer.externalRef}`,
    memo: `ACH return for ${transfer.externalRef}`,
    entries: [
      debit("rail_receivable", request.amount, request.currency),
      credit("payee_payable", request.amount, request.currency)
    ]
  });
}

export function manualAdjustmentTransaction(input: ManualAdjustmentInput): LedgerTransactionInput {
  const memo = input.memo.trim();
  if (!memo) {
    throw new Error("Manual adjustments require a memo");
  }

  return transaction({
    requestId: input.requestId,
    railTransferId: input.railTransferId,
    eventType: "ADJUSTMENT",
    externalRef: input.externalRef,
    idempotencyKey: input.idempotencyKey,
    memo,
    entries: [
      debit(input.debitAccount, input.amount, input.currency),
      credit(input.creditAccount, input.amount, input.currency)
    ]
  });
}

export function reservationEntries(request: PaymentRequestSnapshot): LedgerEntryInput[] {
  return transactionToEntryInputs(payerFundingTransaction(request));
}

export function transferEntries(request: PaymentRequestSnapshot, transfer: RailTransferResult): LedgerEntryInput[] {
  if (transfer.status === "FAILED") {
    return [
      {
        requestId: request.id,
        account: "payee_payable",
        direction: "DEBIT",
        amount: request.amount,
        currency: request.currency,
        eventType: "PAYOUT_FAILED",
        memo: transfer.failureReason ?? "Transfer failed"
      },
      {
        requestId: request.id,
        account: "payer_liability",
        direction: "CREDIT",
        amount: request.amount,
        currency: request.currency,
        eventType: "PAYOUT_FAILED",
        memo: "Released payout liability after failure"
      }
    ];
  }

  return [
    ...transactionToEntryInputs(payoutApprovalTransaction(request)),
    ...transactionToEntryInputs(payoutSubmissionTransaction(request, transfer)),
    ...transactionToEntryInputs(feeChargeTransaction(request, transfer)),
    ...(transfer.status === "SETTLED" ? transactionToEntryInputs(payoutSettlementTransaction(request, transfer)) : [])
  ];
}

export function entriesBalance(entries: Array<Pick<LedgerLineInput, "direction" | "amount">>) {
  return entries.reduce((sum, entry) => sum + (entry.direction === "DEBIT" ? entry.amount : -entry.amount), 0);
}

export function assertBalancedTransaction(input: LedgerTransactionInput) {
  if (input.entries.length < 2) {
    throw new Error("Ledger transactions require at least two entries");
  }

  for (const entry of input.entries) {
    if (!Number.isInteger(entry.amount) || entry.amount <= 0) {
      throw new Error("Ledger entry amounts must be positive integer cents");
    }
  }

  if (entriesBalance(input.entries) !== 0) {
    throw new Error("Ledger transaction must balance to zero");
  }
}

function transaction(input: LedgerTransactionInput): LedgerTransactionInput {
  assertBalancedTransaction(input);
  return input;
}

function debit(account: LedgerAccount | string, amount: number, currency: string): LedgerLineInput {
  return { account, direction: "DEBIT", amount, currency };
}

function credit(account: LedgerAccount | string, amount: number, currency: string): LedgerLineInput {
  return { account, direction: "CREDIT", amount, currency };
}

function transactionToEntryInputs(input: LedgerTransactionInput): LedgerEntryInput[] {
  return input.entries.map((entry) => ({
    requestId: input.requestId,
    account: entry.account,
    direction: entry.direction,
    amount: entry.amount,
    currency: entry.currency,
    eventType: input.eventType,
    memo: input.memo
  }));
}
