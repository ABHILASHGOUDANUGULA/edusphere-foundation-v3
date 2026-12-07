export type JsonParseResult = { value: unknown } | { error: string; truncated: boolean };

function stripOuterFence(input: string) {
  const trimmed = input.trim();
  if (!trimmed.startsWith("```")) return trimmed;
  const firstNewline = trimmed.indexOf("\n");
  const closing = trimmed.lastIndexOf("```");
  if (firstNewline < 0 || closing <= firstNewline) return trimmed;
  return trimmed.slice(firstNewline + 1, closing).trim();
}

function findJsonRange(input: string) {
  let start = -1;
  let depth = 0;
  let inString = false;
  let escaped = false;
  for (let index = 0; index < input.length; index++) {
    const char = input[index];
    if (start < 0) {
      if (char === "{" || char === "[") { start = index; depth = 1; }
      continue;
    }
    if (inString) {
      if (escaped) escaped = false;
      else if (char === "\\") escaped = true;
      else if (char === '"') inString = false;
      continue;
    }
    if (char === '"') { inString = true; continue; }
    if (char === "{" || char === "[") depth++;
    if (char === "}" || char === "]") {
      depth--;
      if (depth === 0) return { start, end: index + 1, balanced: true };
      if (depth < 0) return null;
    }
  }
  return start < 0 ? null : { start, end: input.length, balanced: false };
}

export function parseAIJson(input: string): JsonParseResult {
  const cleaned = stripOuterFence(input);
  try { return { value: JSON.parse(cleaned) as unknown }; }
  catch (firstError) {
    const range = findJsonRange(cleaned);
    if (!range) return { error: firstError instanceof Error ? firstError.message : "No JSON value was found.", truncated: false };
    try { return { value: JSON.parse(cleaned.slice(range.start, range.end)) as unknown }; }
    catch (secondError) {
      return {
        error: secondError instanceof Error ? secondError.message : "The JSON value could not be parsed.",
        truncated: !range.balanced,
      };
    }
  }
}
