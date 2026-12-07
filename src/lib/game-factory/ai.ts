export async function requestGameAI(system: string, prompt: string) {
  const apiKey = process.env.FREELLMAPI_API_KEY;
  const baseUrl = process.env.FREELLMAPI_BASE_URL;
  if (!apiKey || !baseUrl) throw new Error("AI service is not configured.");
  const response = await fetch(`${baseUrl.replace(/\/+$/, "")}/chat/completions`, {
    method: "POST",
    headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      model: process.env.FREELLMAPI_MODEL || "auto",
      temperature: 0.35,
      messages: [{ role: "system", content: system }, { role: "user", content: prompt }],
    }),
    signal: AbortSignal.timeout(180_000),
  });
  const payload = await response.json().catch(() => null);
  if (!response.ok) throw new Error(payload?.error?.message || `AI provider returned HTTP ${response.status}.`);
  const content = payload?.choices?.[0]?.message?.content;
  if (typeof content !== "string") throw new Error("AI provider returned no content.");
  const cleaned = content.trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "");
  try { return JSON.parse(cleaned) as unknown; }
  catch { throw new Error("AI response was not valid JSON. Please retry."); }
}
