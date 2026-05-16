import type { Prisma } from "@prisma/client";
import { redactSensitiveData } from "./redaction";

type AiLogTx = Pick<Prisma.TransactionClient, "aiInteractionLog">;

export async function logAiInteraction(
  tx: AiLogTx,
  input: {
    batchId?: string;
    actor: string;
    purpose: string;
    model?: string;
    provider?: string;
    policyVersion?: string;
    prompt: unknown;
    aiInput: unknown;
    output: unknown;
  }
) {
  const prompt = redactSensitiveData(input.prompt);
  const aiInput = redactSensitiveData(input.aiInput);
  const output = redactSensitiveData(input.output);

  return tx.aiInteractionLog.create({
    data: {
      batchId: input.batchId,
      actor: input.actor,
      purpose: input.purpose,
      model: input.model,
      provider: input.provider,
      policyVersion: input.policyVersion ?? "payment-policy.v1",
      prompt: prompt.redacted as Prisma.InputJsonValue,
      input: aiInput.redacted as Prisma.InputJsonValue,
      output: output.redacted as Prisma.InputJsonValue,
      redaction: {
        prompt: prompt.redaction,
        input: aiInput.redaction,
        output: output.redaction
      }
    }
  });
}
