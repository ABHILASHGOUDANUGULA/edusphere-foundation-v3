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

## OpenAI / ChatGPT API provider

The generic provider router also supports OpenAI's Chat Completions endpoint. Add these server-side values to `.env.local`:

- `OPENAI_BASE_URL=https://api.openai.com/v1`
- `OPENAI_API_KEY=...`
- `OPENAI_MODEL=...` (an exact model ID enabled in your API project)
- `OPENAI_API_FORMAT=openai-compatible`
- `OPENAI_JSON_MODE=true`

Set `AI_PROVIDER_ORDER=openai,freellmapi` to prefer OpenAI and fall back to FreeLLMAPI. This is an API integration, not a ChatGPT website login; API usage is billed separately from normal ChatGPT app usage.

## Direct PDF visual analysis

If you also set `OPENAI_VISION_MODEL` to a model that accepts PDF/image inputs, the PDF analysis route sends the original PDF bytes to the OpenAI Responses API as an `input_file` at high detail. The model can inspect page images, diagrams, charts, tables and photographs in addition to PDF.js text extraction and Tesseract OCR. `OPENAI_VISION_MODEL` must be set explicitly and can be different from `OPENAI_MODEL`; leaving it blank prevents source PDFs from being sent to OpenAI. If OpenAI is not configured or the request fails, PDF.js/Tesseract extraction still completes and the UI reports the fallback.

The app limits PDFs to 20 MB and the OpenAI visual call has a bounded timeout/output limit. PDF page images increase token usage. The source PDF is sent to OpenAI only when this feature is configured; it is not stored in Supabase Storage by the new workflow.

See `GOOGLE_DRIVE_SETUP.md` for the full Google Drive and OpenAI setup.
