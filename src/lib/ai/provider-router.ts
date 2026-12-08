export type AIErrorCategory =
  | "context_too_large"
  | "model_not_found"
  | "authentication_error"
  | "rate_limit"
  | "insufficient_quota"
  | "upstream_error"
  | "network_timeout"
  | "malformed_response";

export class AIProviderError extends Error {
  readonly category: AIErrorCategory;
  readonly provider: string;
  readonly model: string;
  readonly status?: number;

  constructor(
    message: string,
    category: AIErrorCategory,
    provider: string,
    model: string,
    status?: number,
  ) {
    super(message);
    this.category = category;
    this.provider = provider;
    this.model = model;
    this.status = status;
    this.name = "AIProviderError";
  }
}

export type ChatContentPart =
  | { type: "text"; text: string }
  | { type: "image_url"; image_url: { url: string; detail?: "auto" | "low" | "high" } };
export type ChatMessage = { role: "system" | "user" | "assistant"; content: string | ChatContentPart[] };
export type ChatRequest = {
  messages: ChatMessage[];
  temperature?: number;
  jsonMode?: boolean;
  maxTokens?: number;
  timeBudgetMs?: number;
};
export type ChatResult = { content: string; provider: string; model: string };

const permanentlyInvalidModels = new Set<string>();
const transientRetryLimit = 2;
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

function boundedInteger(raw: string | undefined, fallback: number, min: number, max: number) {
  const parsed = Number(raw);
  return Number.isFinite(parsed) ? Math.min(max, Math.max(min, Math.floor(parsed))) : fallback;
}

type ProviderConfig = { apiKey: string; baseUrl: string; provider: string; prefix: string; models: string[]; timeout: number; jsonMode: boolean };

function getProviderConfigs() {
  const requested = (process.env.AI_PROVIDER_ORDER || process.env.FREELLMAPI_PROVIDER || "freellmapi")
    .split(",").map((item) => item.trim()).filter(Boolean);
  const names = [...new Set(requested.map((item) => item.replace(/[^a-zA-Z0-9_-]/g, "").toUpperCase()).filter(Boolean))];
  const providers: ProviderConfig[] = [];
  for (const prefix of names) {
    const apiKey = process.env[`${prefix}_API_KEY`];
    const baseUrl = process.env[`${prefix}_BASE_URL`]?.trim().replace(/\/+$/, "");
    if (!apiKey || !baseUrl) continue;
    const apiFormat = process.env[`${prefix}_API_FORMAT`]?.trim().toLowerCase();
    if (apiFormat && apiFormat !== "openai-compatible" && apiFormat !== "openai") continue;
    const primary = process.env[`${prefix}_MODEL`]?.trim() || (prefix === "FREELLMAPI" ? "auto" : "");
    const configuredFallbacks = (process.env[`${prefix}_FALLBACK_MODELS`] || "").split(",").map((model) => model.trim()).filter(Boolean);
    const models = [...new Set([primary, ...configuredFallbacks].filter(Boolean))]
      .filter((model) => !permanentlyInvalidModels.has(`${prefix}:${model}`));
    if (!models.length) continue;
    providers.push({
      apiKey, baseUrl, provider: prefix.toLocaleLowerCase(), prefix, models,
      timeout: boundedInteger(process.env[`${prefix}_TIMEOUT_MS`], 18_000, 1_000, 300_000),
      jsonMode: process.env[`${prefix}_JSON_MODE`] === "true" || (prefix === "FREELLMAPI" && process.env.FREELLMAPI_JSON_MODE === "true"),
    });
  }
  return {
    providers,
    budget: boundedInteger(process.env.FALLBACK_TIME_BUDGET_MS, 45_000, 1_000, 300_000),
  };
}

export function getConfiguredAIFallbackBudgetMs() {
  return boundedInteger(process.env.FALLBACK_TIME_BUDGET_MS, 45_000, 1_000, 300_000);
}

export function getAIProviderStatus() {
  const config = getProviderConfigs();
  return {
    configured: config.providers.length > 0,
    providers: config.providers.map(({ provider, models, timeout, jsonMode }) => ({ provider, models, timeoutMs: timeout, jsonMode })),
    fallbackBudgetMs: config.budget,
  };
}

function getErrorDetails(payload: unknown) {
  if (!payload || typeof payload !== "object") return { code: "", message: "" };
  const root = payload as Record<string, unknown>;
  const nested = root.error && typeof root.error === "object" ? root.error as Record<string, unknown> : {};
  return {
    code: String(nested.code || nested.type || root.code || "").toLowerCase(),
    message: String(nested.message || root.message || "").slice(0, 1_000),
  };
}

export function classifyAIError(status: number | undefined, code: string, message: string): AIErrorCategory {
  const text = `${code} ${message}`.toLowerCase();
  if (/context[_ -]?length|context[_ -]?window|too many tokens|maximum context|prompt is too long|token limit/.test(text)) return "context_too_large";
  if (/model[_ -]?not[_ -]?found|model[_ -]?(does not exist|unavailable)|unknown model|invalid model/.test(text)) return "model_not_found";
  if (/insufficient[_ -]?quota|billing|quota exceeded|credit balance/.test(text)) return "insufficient_quota";
  if (/rate[_ -]?limit|too many requests/.test(text) || status === 429) return "rate_limit";
  if (/unauthorized|invalid[_ -]?api[_ -]?key|authentication|permission denied/.test(text) || status === 401 || status === 403) return "authentication_error";
  if (status === undefined) return "network_timeout";
  return "upstream_error";
}

function shrinkLastUserMessage(messages: ChatMessage[]): ChatMessage[] | null {
  const index = messages.findLastIndex((message) => message.role === "user");
  if (index < 0) return null;
  const source = messages[index].content;
  if (typeof source !== "string" || source.length < 2_000) return null;
  let content: string;
  try {
    const payload = JSON.parse(source) as Record<string, unknown>;
    const sourceKeys = ["chapterText", "source", "extractedText", "chapterContent"];
    const candidates = Object.entries(payload).filter((entry): entry is [string, string] => typeof entry[1] === "string").map(([key, value]) => ({ key, value }));
    const candidate = candidates.filter((item) => sourceKeys.includes(item.key)).sort((a, b) => b.value.length - a.value.length)[0] || candidates.sort((a, b) => b.value.length - a.value.length)[0];
    if (candidate && candidate.value.length > 1_000) {
      const limit = Math.max(1_000, Math.floor(candidate.value.length * 0.55));
      const head = Math.floor(limit * 0.78);
      payload[candidate.key] = `${candidate.value.slice(0, head)}\n[Source context shortened after a context-limit response.]\n${candidate.value.slice(-(limit - head))}`;
      content = JSON.stringify(payload);
    } else throw new Error("No large source field exists in JSON prompt.");
  } catch {
    const nextLength = Math.max(1_000, Math.floor(source.length * 0.55));
    const headLength = Math.floor(nextLength * 0.78);
    const tailLength = nextLength - headLength;
    content = `${source.slice(0, headLength)}\n[Source context shortened after a context-limit response.]\n${source.slice(-tailLength)}`;
  }
  const next = [...messages];
  next[index] = { ...messages[index], content };
  return next;
}

function extractMessageContent(payload: unknown) {
  if (!payload || typeof payload !== "object") return "";
  const choices = (payload as { choices?: unknown }).choices;
  if (!Array.isArray(choices) || !choices.length || !choices[0] || typeof choices[0] !== "object") return "";
  const message = (choices[0] as { message?: unknown }).message;
  if (!message || typeof message !== "object") return "";
  const content = (message as { content?: unknown }).content;
  if (typeof content === "string") return content.trim();
  if (Array.isArray(content)) {
    return content.map((part) => part && typeof part === "object" && "text" in part ? String(part.text) : "").join("\n").trim();
  }
  return "";
}

export async function requestChatCompletion(request: ChatRequest): Promise<ChatResult> {
  const config = getProviderConfigs();
  if (!config.providers.length) throw new Error("No compatible AI provider is configured. Add an ordered provider's BASE_URL, API_KEY, and model on the server.");
  const startedAt = Date.now();
  const budget = Math.min(config.budget, request.timeBudgetMs ?? config.budget);
  const attempted = new Set<string>();
  let messages = request.messages;
  let contextShortened = false;
  let lastError: AIProviderError | null = null;

  for (const provider of config.providers) {
    for (const model of provider.models) {
      const attemptKey = `${provider.prefix}:${model}`;
      if (attempted.has(attemptKey)) continue;
      attempted.add(attemptKey);
      let transientRetries = 0;
      let contextRetryUsed = false;
      let providerUnavailable = false;

      while (Date.now() - startedAt < budget) {
      const remaining = budget - (Date.now() - startedAt);
      const timeout = Math.min(provider.timeout, remaining);
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeout);
      let response: Response;
      let payload: unknown;
      try {
        response = await fetch(`${provider.baseUrl}/chat/completions`, {
          method: "POST",
          headers: { Authorization: `Bearer ${provider.apiKey}`, "Content-Type": "application/json" },
          body: JSON.stringify({
            model,
            messages,
            temperature: request.temperature ?? 0.4,
            ...(request.maxTokens ? { max_tokens: request.maxTokens } : {}),
            ...(request.jsonMode && provider.jsonMode ? { response_format: { type: "json_object" } } : {}),
          }),
          cache: "no-store",
          signal: controller.signal,
        });
        payload = await response.json().catch(() => null);
      } catch (error) {
        const timedOut = controller.signal.aborted || (error instanceof Error && error.name === "TimeoutError");
        const category: AIErrorCategory = timedOut ? "network_timeout" : "upstream_error";
        lastError = new AIProviderError(timedOut ? "The AI provider timed out." : "The AI provider could not be reached.", category, provider.provider, model);
        console.warn("AI provider attempt failed", { provider: provider.provider, model, category });
        if (transientRetries < transientRetryLimit && Date.now() - startedAt + 250 < budget) {
          await sleep(200 * (2 ** transientRetries++));
          continue;
        }
        break;
      } finally {
        clearTimeout(timer);
      }

      if (!response.ok) {
        const details = getErrorDetails(payload);
        const category = classifyAIError(response.status, details.code, details.message);
        lastError = new AIProviderError(details.message || `AI provider returned HTTP ${response.status}.`, category, provider.provider, model, response.status);
        console.warn("AI provider attempt failed", { provider: provider.provider, model, category, status: response.status });
        if (category === "model_not_found") permanentlyInvalidModels.add(attemptKey);
        if (category === "authentication_error" || category === "insufficient_quota") { providerUnavailable = true; break; }
        if (category === "context_too_large" && !contextRetryUsed) {
          const shorter = shrinkLastUserMessage(messages);
          if (shorter) { messages = shorter; contextRetryUsed = true; contextShortened = true; continue; }
        }
        if ((category === "rate_limit" || category === "upstream_error" || category === "network_timeout") && transientRetries < transientRetryLimit && Date.now() - startedAt + 250 < budget) {
          await sleep(200 * (2 ** transientRetries++));
          continue;
        }
        break;
      }

      const content = extractMessageContent(payload);
      if (!content) {
        lastError = new AIProviderError("The AI provider returned no readable message content.", "malformed_response", provider.provider, model, response.status);
        console.warn("AI provider attempt failed", { provider: provider.provider, model, category: "malformed_response", status: response.status });
        break;
      }
      return { content, provider: provider.provider, model };
      }
      if (providerUnavailable) break;
    }
  }

  if (lastError) {
    if (Date.now() - startedAt >= budget) {
      console.warn("AI fallback budget exhausted", { provider: lastError.provider, category: lastError.category, budgetMs: budget, contextShortened });
    }
    throw lastError;
  }
  throw new Error(`AI fallback budget exhausted after ${budget} ms. Configure a lower-latency provider or model.`);
}

export function resetInvalidAIModelsForTests() {
  permanentlyInvalidModels.clear();
}
