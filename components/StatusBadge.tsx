type StatusBadgeProps = {
  status: string;
};

export function StatusBadge({ status }: StatusBadgeProps) {
  const tone =
    status.includes("BLOCKED") || status.includes("FAILED") || status.includes("EXCEPTION") || status.includes("RETURNED")
      ? "danger"
      : status.includes("NEEDS") || status.includes("PARTIALLY") || status.includes("RECONCILING") || status.includes("ADJUSTED") || status.includes("UNRECONCILED")
        ? "warn"
        : status.includes("APPROVED") || status.includes("SETTLED") || status.includes("RECONCILED") || status.includes("MATCHED")
          ? "ok"
          : "";

  return <span className={`status ${tone}`}>{status.replaceAll("_", " ")}</span>;
}
