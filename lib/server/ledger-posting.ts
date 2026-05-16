import type { Prisma } from "@prisma/client";
import { assertBalancedTransaction, type LedgerTransactionInput } from "@/lib/domain/ledger";

export async function postLedgerTransaction(
  tx: Prisma.TransactionClient,
  batchId: string,
  input: LedgerTransactionInput,
  options: { railTransferId?: string } = {}
) {
  assertBalancedTransaction(input);

  const existing = await tx.ledgerTransaction.findUnique({
    where: { idempotencyKey: input.idempotencyKey },
    include: { entries: true }
  });
  if (existing) return existing;

  return tx.ledgerTransaction.create({
    data: {
      batchId,
      requestId: input.requestId,
      railTransferId: options.railTransferId ?? input.railTransferId,
      eventType: input.eventType,
      externalRef: input.externalRef,
      idempotencyKey: input.idempotencyKey,
      memo: input.memo,
      entries: {
        create: input.entries.map((entry) => ({
          batchId,
          requestId: input.requestId,
          account: entry.account,
          direction: entry.direction,
          amount: entry.amount,
          currency: entry.currency
        }))
      }
    },
    include: { entries: true }
  });
}
