import type { Rail } from "./types";

export type PayeeOptionId =
  | "ACH"
  | "SAME_DAY_ACH"
  | "VISA_DIRECT"
  | "MASTERCARD_SEND"
  | "PAYPAL"
  | "VENMO"
  | "WIRE"
  | "IACH"
  | "STRIPE"
  | "CASH_APP_LINKED_CARD";

export type PayeePayoutOption = {
  id: PayeeOptionId;
  rail: Rail;
  name: string;
  payeeLabel: string;
  destinationLabel: string;
  destinationPlaceholder: string;
  metadata: Record<string, string | boolean>;
};

export const payeePayoutOptions: PayeePayoutOption[] = [
  {
    id: "ACH",
    rail: "ACH",
    name: "ACH",
    payeeLabel: "Bank transfer, 1-3 business days",
    destinationLabel: "Bank account",
    destinationPlaceholder: "Checking ending 1234",
    metadata: { subtype: "standard_ach" }
  },
  {
    id: "SAME_DAY_ACH",
    rail: "ACH",
    name: "Same-day ACH",
    payeeLabel: "Faster bank transfer",
    destinationLabel: "Bank account",
    destinationPlaceholder: "Same-day checking ending 1234",
    metadata: { subtype: "same_day_ach" }
  },
  {
    id: "VISA_DIRECT",
    rail: "VISA_DIRECT",
    name: "Visa Direct",
    payeeLabel: "Instant debit card payout",
    destinationLabel: "Visa debit card",
    destinationPlaceholder: "Debit card ending 4242",
    metadata: { cardNetwork: "visa" }
  },
  {
    id: "MASTERCARD_SEND",
    rail: "MASTERCARD_SEND",
    name: "Mastercard Send",
    payeeLabel: "Instant debit card payout",
    destinationLabel: "Mastercard debit card",
    destinationPlaceholder: "Debit card ending 5555",
    metadata: { cardNetwork: "mastercard" }
  },
  {
    id: "PAYPAL",
    rail: "PAYPAL",
    name: "PayPal",
    payeeLabel: "PayPal wallet",
    destinationLabel: "PayPal email",
    destinationPlaceholder: "name@example.com",
    metadata: { wallet: "paypal" }
  },
  {
    id: "VENMO",
    rail: "VENMO",
    name: "Venmo",
    payeeLabel: "Venmo",
    destinationLabel: "Venmo handle",
    destinationPlaceholder: "@handle",
    metadata: { wallet: "venmo" }
  },
  {
    id: "WIRE",
    rail: "WIRE",
    name: "Wire",
    payeeLabel: "Bank wire",
    destinationLabel: "Wire destination",
    destinationPlaceholder: "Wire ending 0091",
    metadata: { subtype: "wire" }
  },
  {
    id: "IACH",
    rail: "IACH",
    name: "iACH",
    payeeLabel: "International bank transfer",
    destinationLabel: "International bank account",
    destinationPlaceholder: "BR iACH corridor",
    metadata: { subtype: "international_ach" }
  },
  {
    id: "STRIPE",
    rail: "STRIPE",
    name: "Stripe",
    payeeLabel: "Stripe connected account",
    destinationLabel: "Stripe account",
    destinationPlaceholder: "acct_...",
    metadata: { wallet: "stripe_connected_account" }
  },
  {
    id: "CASH_APP_LINKED_CARD",
    rail: "CASH_APP",
    name: "Cash App-linked card",
    payeeLabel: "Instant debit card payout, if eligible",
    destinationLabel: "Cash App card",
    destinationPlaceholder: "Cash App card ending 1024",
    metadata: { wallet: "cash_app", linkedCard: true }
  }
];

export const payeeOptionById = Object.fromEntries(
  payeePayoutOptions.map((option) => [option.id, option])
) as Record<PayeeOptionId, PayeePayoutOption>;

export function getPayeeOptionLabel(rail: Rail) {
  return payeePayoutOptions.find((option) => option.rail === rail)?.payeeLabel ?? rail.replaceAll("_", " ");
}
