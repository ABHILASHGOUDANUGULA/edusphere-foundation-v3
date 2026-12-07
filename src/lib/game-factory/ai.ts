import { z } from "zod";
import { parseAIJson } from "@/lib/ai/json";
import { AIProviderError, getConfiguredAIFallbackBudgetMs, requestChatCompletion } from "@/lib/ai/provider-router";

function validationSummary(issues: z.ZodIssue[]) {
  return issues.slice(0, 12).map((issue) => `${issue.path.join(".") || "response"}: ${issue.message}`).join("; ");
}

export async function requestStructuredAI<T>(system: string, prompt: string, schema: z.ZodType<T>, formatDescription: string): Promise<T> {
  const startedAt = Date.now();
  const messages = [
    { role: "system" as const, content: `${system}\nReturn only one valid JSON value. Do not use Markdown.` },
    { role: "user" as const, content: prompt },
  ];
  const first = await requestChatCompletion({ messages, temperature: 0.35, jsonMode: true, maxTokens: 8_000 });
  const parsedJson = parseAIJson(first.content);
  if (/^\s*(?:error|upstream error|provider error|request failed|model not found|context too large|invalid api key)\s*[:.-]/i.test(first.content)
    || ("value" in parsedJson && parsedJson.value && typeof parsedJson.value === "object" && "error" in parsedJson.value)) {
    throw new AIProviderError("The provider returned an error message instead of the requested structured data.", "malformed_response", first.provider, first.model);
  }
  const firstValidation = "value" in parsedJson ? schema.safeParse(parsedJson.value) : null;
  if (firstValidation?.success) return firstValidation.data;

  const issueText = "error" in parsedJson
    ? `JSON parse error: ${parsedJson.error}${parsedJson.truncated ? " (response appears truncated)" : ""}`
    : validationSummary(firstValidation?.error.issues || []);
  const invalidResponse = first.content.slice(0, 18_000);
  const repairMessages = [
    { role: "system" as const, content: "Repair the supplied AI response into valid JSON matching the requested schema. Preserve supported content only. Return JSON only; do not add facts or commentary." },
    { role: "user" as const, content: `Required JSON shape:\n${formatDescription}\n\nValidation issue:\n${issueText}\n\nOriginal response to repair:\n${invalidResponse}` },
  ];

  const remainingBudgetMs = getConfiguredAIFallbackBudgetMs() - (Date.now() - startedAt);
  if (remainingBudgetMs < 1_000) {
    throw new AIProviderError("The response failed validation after the configured AI fallback budget was used.", "malformed_response", first.provider, first.model);
  }
  let repaired: Awaited<ReturnType<typeof requestChatCompletion>>;
  try {
    repaired = await requestChatCompletion({ messages: repairMessages, temperature: 0, jsonMode: true, maxTokens: 8_000, timeBudgetMs: remainingBudgetMs });
  } catch (error) {
    if (error instanceof AIProviderError) throw error;
    throw new AIProviderError("The AI response was invalid and the one allowed repair attempt failed.", "malformed_response", first.provider, first.model);
  }
  const repairedJson = parseAIJson(repaired.content);
  if ("error" in repairedJson) {
    throw new AIProviderError(`AI returned malformed JSON after one repair attempt: ${repairedJson.error}`, "malformed_response", repaired.provider, repaired.model);
  }
  const result = schema.safeParse(repairedJson.value);
  if (!result.success) {
    throw new AIProviderError(`AI response failed schema validation after one repair attempt: ${validationSummary(result.error.issues)}`, "malformed_response", repaired.provider, repaired.model);
  }
  return result.data;
}

export const requestGameAI = requestStructuredAI;
