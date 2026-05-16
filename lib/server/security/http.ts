import { SecurityError } from "./auth";

export async function readJsonBody<T>(request: Request): Promise<{ rawBody: string; body: T }> {
  const rawBody = await request.text();
  if (!rawBody.trim()) return { rawBody, body: {} as T };
  try {
    return { rawBody, body: JSON.parse(rawBody) as T };
  } catch {
    throw new SecurityError("Request body must be valid JSON", 400);
  }
}
