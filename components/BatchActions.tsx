"use client";

import { useRouter } from "next/navigation";
import { CheckCircle2, PlayCircle, RefreshCcw, Route, Sparkles } from "lucide-react";
import { useState } from "react";

type BatchActionsProps = {
  batchId: string;
  status: string;
};

export function BatchActions({ batchId, status }: BatchActionsProps) {
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);

  async function run(label: string, url: string, body?: unknown) {
    setBusy(label);
    try {
      const response = await fetch(url, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: body ? JSON.stringify(body) : undefined
      });
      if (!response.ok) {
        const text = await response.text();
        throw new Error(text);
      }
      router.refresh();
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="actions">
      <button
        className="button secondary"
        disabled={busy !== null || ["SUBMITTED", "SETTLED", "RECONCILED", "FAILED"].includes(status)}
        onClick={() => run("analyze", `/api/payment-batches/${batchId}/analyze`)}
        title="Run specialized agents and deterministic policy"
      >
        <Sparkles size={16} />
        Analyze
      </button>
      <button
        className="button"
        disabled={busy !== null || !["NEEDS_APPROVAL", "APPROVED"].includes(status)}
        onClick={() => run("approve", `/api/payment-batches/${batchId}/approve`)}
        title="Approve through payer policy"
      >
        <CheckCircle2 size={16} />
        Approve
      </button>
      <button
        className="button"
        disabled={busy !== null || status !== "APPROVED"}
        onClick={() => run("submit", `/api/payment-batches/${batchId}/submit`)}
        title="Submit through orchestrator"
      >
        <PlayCircle size={16} />
        Submit
      </button>
      <button
        className="button secondary"
        disabled={busy !== null || !["SUBMITTED", "SETTLED", "FAILED", "PARTIALLY_SETTLED"].includes(status)}
        onClick={() => run("reconcile", "/api/reconciliation", { batchId })}
        title="Reconcile mock rail status to ledger"
      >
        <RefreshCcw size={16} />
        Reconcile
      </button>
      {busy ? (
        <span className="status warn">
          <Route size={12} />
          {busy}
        </span>
      ) : null}
    </div>
  );
}
