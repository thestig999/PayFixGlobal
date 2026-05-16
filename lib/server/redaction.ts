const sensitiveKeyPatterns = [
  /token/i,
  /secret/i,
  /password/i,
  /api[_-]?key/i,
  /authorization/i,
  /email/i,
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

export function redactSensitiveData(value: unknown): { redacted: unknown; redaction: { redactedFields: string[] } } {
  const redactedFields: string[] = [];

  function walk(input: unknown, path: string): unknown {
    if (Array.isArray(input)) {
      return input.map((item, index) => walk(item, `${path}[${index}]`));
    }

    if (input && typeof input === "object") {
      return Object.fromEntries(
        Object.entries(input).map(([key, nested]) => {
          const childPath = path ? `${path}.${key}` : key;
          if (sensitiveKeyPatterns.some((pattern) => pattern.test(key))) {
            redactedFields.push(childPath);
            return [key, "[REDACTED]"];
          }
          return [key, walk(nested, childPath)];
        })
      );
    }

    return input;
  }

  return {
    redacted: walk(value, ""),
    redaction: { redactedFields }
  };
}
