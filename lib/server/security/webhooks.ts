import { webhookSigningSecret } from "./config";
import { signHmac } from "./crypto";

export function signWebhookPayload(payload: string, timestamp = new Date().toISOString()) {
  const signature = signHmac(webhookSigningSecret(), `${timestamp}.${payload}`);
  return {
    timestamp,
    signature,
    header: `t=${timestamp},v1=${signature}`
  };
}

export function verifyWebhookSignature(payload: string, header: string) {
  const parts = Object.fromEntries(
    header.split(",").map((part) => {
      const [key, value] = part.split("=");
      return [key, value];
    })
  );
  if (!parts.t || !parts.v1) return false;
  return signWebhookPayload(payload, parts.t).signature === parts.v1;
}
