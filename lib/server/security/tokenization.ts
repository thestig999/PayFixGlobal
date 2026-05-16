import { sha256 } from "./crypto";

const forbiddenDestinationKeys = [
  /account_?number/i,
  /^account$/i,
  /routing_?number/i,
  /^routing$/i,
  /\biban\b/i,
  /\bswift\b/i,
  /\bpan\b/i,
  /card_?number/i,
  /\bcvv\b/i,
  /\bcvc\b/i,
  /\bssn\b/i,
  /tax_?id/i,
  /wallet_?(credential|secret|private|seed|mnemonic)/i,
  /processor_?secret/i,
  /refresh_?token/i
];

export type TokenizedDestination = {
  token: string;
  label: string;
  metadata: Record<string, string | number | boolean | null>;
};

export interface TokenizationService {
  tokenize(input: {
    payeeId: string;
    rail: string;
    label?: string;
    destination?: Record<string, unknown>;
    metadata?: Record<string, unknown>;
  }): TokenizedDestination;
}

export class LocalTokenizationService implements TokenizationService {
  tokenize(input: {
    payeeId: string;
    rail: string;
    label?: string;
    destination?: Record<string, unknown>;
    metadata?: Record<string, unknown>;
  }) {
    assertNoRawSensitiveDestination(input.destination);
    assertNoRawSensitiveDestination(input.metadata);
    const label = input.label ?? defaultLabel(input.rail);
    const tokenSeed = `${input.payeeId}:${input.rail}:${label}:${JSON.stringify(input.destination ?? {})}`;
    return {
      token: `pm_${sha256(tokenSeed).slice(0, 24)}`,
      label: maskLabel(label),
      metadata: sanitizeDestinationMetadata(input.metadata)
    };
  }
}

export const tokenizationService: TokenizationService = new LocalTokenizationService();

export function assertNoRawSensitiveDestination(value: unknown, path = "destination") {
  if (!value || typeof value !== "object") return;
  if (Array.isArray(value)) {
    value.forEach((item, index) => assertNoRawSensitiveDestination(item, `${path}[${index}]`));
    return;
  }

  for (const [key, nested] of Object.entries(value)) {
    const childPath = `${path}.${key}`;
    if (forbiddenDestinationKeys.some((pattern) => pattern.test(key))) {
      throw new Error(`Raw sensitive payout destination field is not allowed: ${childPath}`);
    }
    assertNoRawSensitiveDestination(nested, childPath);
  }
}

export function sanitizeDestinationMetadata(metadata: Record<string, unknown> | undefined) {
  if (!metadata || Array.isArray(metadata)) return {};
  return Object.fromEntries(
    Object.entries(metadata).filter((entry): entry is [string, string | number | boolean | null] => {
      const value = entry[1];
      if (forbiddenDestinationKeys.some((pattern) => pattern.test(entry[0]))) return false;
      return value === null || ["string", "number", "boolean"].includes(typeof value);
    })
  );
}

function defaultLabel(rail: string) {
  return rail.replaceAll("_", " ");
}

function maskLabel(label: string) {
  return label.replace(/\b(\d{0,12})(\d{4})\b/g, "ending $2");
}
