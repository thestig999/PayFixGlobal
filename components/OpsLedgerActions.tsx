"use client";

import { RotateCcw, SlidersHorizontal } from "lucide-react";
import { useRouter } from "next/navigation";
import type { FormEvent } from "react";
import { useState } from "react";
import { ledgerAccounts, railLabel } from "@/lib/domain/types";

type OpsTransfer = {
  id: string;
  requestId: string;
  rail: string;
  status: string;
  reconciliationStatus: string;
  externalRef: string;
  payeeName: string;
  amount: number;
  currency: string;
};

type OpsLedgerActionsProps = {
  batchId?: string;
  transfers: OpsTransfer[];
};

export function OpsLedgerActions({ batchId, transfers }: OpsLedgerActionsProps) {
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const eligibleReturns = transfers.filter(
    (transfer) => transfer.rail === "ACH" && ["SUBMITTED", "SETTLED"].includes(transfer.status) && transfer.reconciliationStatus !== "RETURNED"
  );

  async function post(label: string, url: string, body: unknown) {
    setBusy(label);
    try {
      const response = await fetch(url, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body)
      });
      if (!response.ok) {
        throw new Error(await response.text());
      }
      router.refresh();
    } finally {
      setBusy(null);
    }
  }

  async function submitAdjustment(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!batchId) return;
    const formData = new FormData(event.currentTarget);
    await post("adjustment", `/api/payment-batches/${batchId}/adjustments`, {
      transferId: String(formData.get("transferId")),
      amount: Number(formData.get("amount")),
      debitAccount: String(formData.get("debitAccount")),
      creditAccount: String(formData.get("creditAccount")),
      memo: String(formData.get("memo")),
      idempotencyKey: `ui_adjustment_${Date.now()}`
    });
  }

  return (
    <div className="eventList">
      <div className="eventRow">
        <div className="rowTitle">
          <strong>ACH returns</strong>
          {busy === "return" ? <span className="status warn">posting</span> : null}
        </div>
        <div className="actions">
          {eligibleReturns.map((transfer) => (
            <button
              className="button secondary"
              disabled={!batchId || busy !== null}
              key={transfer.id}
              onClick={() => batchId ? post("return", `/api/payment-batches/${batchId}/returns`, { transferId: transfer.id }) : undefined}
              title={`Post ACH return for ${transfer.externalRef}`}
            >
              <RotateCcw size={16} />
              {transfer.payeeName}
            </button>
          ))}
          {eligibleReturns.length === 0 ? <span className="muted">No eligible ACH transfers.</span> : null}
        </div>
      </div>

      <form onSubmit={submitAdjustment} className="eventRow">
        <div className="rowTitle">
          <strong>Manual adjustment</strong>
          {busy === "adjustment" ? <span className="status warn">posting</span> : null}
        </div>
        <div className="formGrid compactForm">
          <div className="field">
            <label htmlFor="transferId">Context</label>
            <select id="transferId" name="transferId" required>
              {transfers.map((transfer) => (
                <option key={transfer.id} value={transfer.id}>
                  {transfer.payeeName} / {railLabel(transfer.rail)}
                </option>
              ))}
            </select>
          </div>
          <div className="field">
            <label htmlFor="amount">Amount, cents</label>
            <input id="amount" min={1} name="amount" required step={1} type="number" />
          </div>
          <div className="field">
            <label htmlFor="debitAccount">Debit</label>
            <select id="debitAccount" name="debitAccount" required>
              {ledgerAccounts.map((account) => (
                <option key={account} value={account}>{account}</option>
              ))}
            </select>
          </div>
          <div className="field">
            <label htmlFor="creditAccount">Credit</label>
            <select id="creditAccount" name="creditAccount" required defaultValue="adjustment_clearing">
              {ledgerAccounts.map((account) => (
                <option key={account} value={account}>{account}</option>
              ))}
            </select>
          </div>
          <div className="field spanAll">
            <label htmlFor="memo">Memo</label>
            <input id="memo" name="memo" placeholder="Ops-approved adjustment" required />
          </div>
        </div>
        <button className="button" disabled={!batchId || transfers.length === 0 || busy !== null} title="Post balanced manual adjustment">
          <SlidersHorizontal size={16} />
          Post adjustment
        </button>
      </form>
    </div>
  );
}
