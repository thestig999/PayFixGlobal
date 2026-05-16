"use client";

import { Save } from "lucide-react";
import { useRouter } from "next/navigation";
import { FormEvent, useState } from "react";
import { payeeOptionById, payeePayoutOptions, type PayeeOptionId } from "@/lib/domain/payee-options";

export function AddPaymentMethodForm({ payeeId }: { payeeId: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [selectedOptionId, setSelectedOptionId] = useState<PayeeOptionId>("ACH");
  const selectedOption = payeeOptionById[selectedOptionId];

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const option = payeeOptionById[(form.get("optionId") as PayeeOptionId) ?? "ACH"] ?? payeeOptionById.ACH;
    setBusy(true);
    try {
      const response = await fetch(`/api/payees/${payeeId}/payment-methods`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          rail: option.rail,
          label: form.get("label"),
          metadata: {
            payeeOptionId: option.id,
            payeeLabel: option.payeeLabel,
            ...option.metadata
          }
        })
      });
      if (!response.ok) throw new Error(await response.text());
      event.currentTarget.reset();
      setSelectedOptionId("ACH");
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="formGrid" onSubmit={submit}>
      <div className="field">
        <label htmlFor="optionId">Payout option</label>
        <select
          id="optionId"
          name="optionId"
          value={selectedOptionId}
          onChange={(event) => setSelectedOptionId(event.target.value as PayeeOptionId)}
        >
          {payeePayoutOptions.map((option) => (
            <option key={option.id} value={option.id}>
              {option.name} - {option.payeeLabel}
            </option>
          ))}
        </select>
      </div>
      <div className="field">
        <label htmlFor="label">{selectedOption.destinationLabel}</label>
        <input id="label" name="label" required placeholder={selectedOption.destinationPlaceholder} />
      </div>
      <button className="button" disabled={busy} title="Save payout method">
        <Save size={16} />
        Save
      </button>
    </form>
  );
}
