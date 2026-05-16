export function strictSecurityEnabled() {
  if (process.env.REQUIRE_STRICT_SECURITY === "true") return true;
  if (process.env.REQUIRE_STRICT_SECURITY === "false") return false;
  return process.env.NODE_ENV === "production";
}

export function requireSecurityEnv(name: string) {
  const value = process.env[name];
  if (!value && strictSecurityEnabled()) {
    throw new Error(`${name} is required when strict security is enabled`);
  }
  return value;
}

export function apiKeyPepper() {
  return requireSecurityEnv("API_KEY_PEPPER") ?? "local-demo-api-key-pepper";
}

export function signaturePepper() {
  return requireSecurityEnv("REQUEST_SIGNATURE_PEPPER") ?? "local-demo-request-signature-pepper";
}

export function webhookSigningSecret() {
  return process.env.WEBHOOK_SIGNING_SECRET_REF ? resolveSecret(process.env.WEBHOOK_SIGNING_SECRET_REF) : process.env.PAYFIX_LOCAL_WEBHOOK_SECRET ?? "local-demo-webhook-secret";
}

export function resolveSecret(ref: string) {
  const value = process.env[ref];
  if (!value && strictSecurityEnabled()) {
    throw new Error(`Secret reference ${ref} is not configured`);
  }
  return value ?? ref;
}
