"use client";

import { PlusCircle } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";

export function CreateBatchButton() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);

  async function createBatch() {
    setBusy(true);
    try {
      const response = await fetch("/api/payment-batches", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({})
      });
      if (!response.ok) throw new Error(await response.text());
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  return (
    <button className="button" disabled={busy} onClick={createBatch} title="Create a seeded payout batch">
      <PlusCircle size={16} />
      New Batch
    </button>
  );
}
