import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { apiKeyPepper, signaturePepper } from "./config";

export function sha256(value: string) {
  return createHash("sha256").update(value).digest("hex");
}

export function hashApiKey(apiKey: string) {
  return createHmac("sha256", apiKeyPepper()).update(apiKey).digest("hex");
}

export function hashSignatureSecret(secret: string) {
  return createHmac("sha256", signaturePepper()).update(secret).digest("hex");
}

export function hashStepUpProof(proof: string) {
  return createHmac("sha256", apiKeyPepper()).update(proof).digest("hex");
}

export function signHmac(secret: string, payload: string) {
  return createHmac("sha256", secret).update(payload).digest("hex");
}

export function secureEquals(left: string, right: string) {
  const leftBuffer = Buffer.from(left);
  const rightBuffer = Buffer.from(right);
  return leftBuffer.length === rightBuffer.length && timingSafeEqual(leftBuffer, rightBuffer);
}

export function jsonFingerprint(method: string, path: string, rawBody: string) {
  return sha256(`${method.toUpperCase()}\n${path}\n${sha256(rawBody)}`);
}
