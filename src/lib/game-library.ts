export const GAME_SOURCE_MAX_BYTES = 2 * 1024 * 1024;
export const GAME_CSP = "default-src 'none'; script-src 'unsafe-inline' 'unsafe-eval' blob: data:; style-src 'unsafe-inline' data:; img-src data: blob:; media-src data: blob:; font-src data:; connect-src 'none'; object-src 'none'; form-action 'none'; base-uri 'none'; frame-src 'none'; worker-src blob:; navigate-to 'none'";

export function validateGameHtml(source: unknown): source is string {
  if (typeof source !== "string" || new TextEncoder().encode(source).byteLength > GAME_SOURCE_MAX_BYTES) return false;
  return /<html(?:\s|>)/i.test(source) && /<\/html\s*>/i.test(source) && !/<iframe\b/i.test(source);
}

export function secureGameHtml(source: string) {
  const csp = `<meta http-equiv="Content-Security-Policy" content="${GAME_CSP}">`;
  const document = /<head[^>]*>/i.test(source)
    ? source.replace(/<head[^>]*>/i, (head) => `${head}${csp}`)
    : source.replace(/<html[^>]*>/i, (html) => `${html}<head>${csp}</head>`);
  return document;
}
