# EDUSPHERE AI provider setup

AI calls use server environment variables. Never expose provider keys in browser variables such as `NEXT_PUBLIC_*`.

## Existing single provider

The current setup works with the existing OpenAI-compatible FreeLLMAPI endpoint:

- `FREELLMAPI_BASE_URL`
- `FREELLMAPI_API_KEY`
- `FREELLMAPI_MODEL`
- Optional `FREELLMAPI_FALLBACK_MODELS` (comma-separated model IDs supported by that same endpoint)
- Optional `FREELLMAPI_TIMEOUT_MS`
- Optional `FREELLMAPI_JSON_MODE=true` only if the endpoint supports `response_format: { type: "json_object" }`
- Optional `FALLBACK_TIME_BUDGET_MS` (total time for provider/model attempts; default 45 seconds)

## Ordered compatible providers

To enable failover across multiple endpoints, set `AI_PROVIDER_ORDER` to comma-separated environment prefixes, for example `freellmapi,secondary`. For every prefix, provide `<PREFIX>_BASE_URL`, `<PREFIX>_API_KEY`, and `<PREFIX>_MODEL`. Optional settings are `<PREFIX>_FALLBACK_MODELS`, `<PREFIX>_TIMEOUT_MS`, `<PREFIX>_API_FORMAT=openai-compatible`, and `<PREFIX>_JSON_MODE=true`.

Every endpoint must implement the OpenAI-compatible `/chat/completions` API. Use only exact model IDs documented as available for that endpoint. This project does not select, invent, or bundle model identifiers. Keep a provider prefix out of `AI_PROVIDER_ORDER` until its URL, key and model are configured.

The router deduplicates attempts, remembers `model_not_found` failures for the lifetime of the server process, retries transient errors at most twice with exponential delays, shortens large user context after a context-limit response, and logs only provider/model/category/status metadata. A 401/403 or quota failure skips the rest of that endpoint and continues to the next configured provider. A server restart clears the in-memory invalid-model cache.

## Troubleshooting

- `model_not_found`: verify the exact ID in that provider's model list; the failed ID is skipped until the app restarts.
- `context_too_large`: the app retries with a smaller source context. If it continues, use a model with a larger context window or reduce the chapter source.
- `authentication_error`: verify the key and its access to the endpoint/model. The key is not displayed in the application.
- `rate_limit` / `insufficient_quota`: wait or review provider limits; the router can continue to the next configured provider.
- `malformed_response`: the provider did not return the expected content shape. Structured game and worksheet responses receive one schema-guided repair attempt; invalid output is not saved as a successful resource.

The Resource Hub's **AI Provider Settings** view reports configuration status, prefixes, model candidates, timeouts and fallback budget. It never returns credentials.
