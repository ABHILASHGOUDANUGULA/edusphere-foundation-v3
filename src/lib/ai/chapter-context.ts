type Passage = { label: string; text: string; start: number; end: number };

const COMMON_WORDS = new Set("about after again against all also and any are because been before being between both but can chapter class could does each from have into just more most other should some than that their them then there these they this through under very was were what when where which while with would your".split(" "));

function tokenize(value: string) {
  return new Set(value.toLocaleLowerCase().match(/[\p{L}\p{N}]{3,}/gu) || []);
}

function splitPassages(source: string): Passage[] {
  const matches = [...source.matchAll(/(?:^|\n)---\s*Page\s+(\d+)(?:\s*\(([^)]+)\))?\s*---\s*\n/gi)];
  if (!matches.length) {
    const paragraphs = source.split(/\n\s*\n/);
    const passages: Passage[] = [];
    let offset = 0;
    for (let index = 0; index < paragraphs.length; index++) {
      const text = paragraphs[index].trim();
      const start = source.indexOf(paragraphs[index], offset);
      if (text) passages.push({ label: `passage ${index + 1}`, text, start: Math.max(0, start), end: Math.max(0, start) + text.length });
      offset = Math.max(offset, start + paragraphs[index].length);
    }
    return passages;
  }
  return matches.map((match, index) => {
    const start = (match.index || 0) + match[0].length;
    const end = index + 1 < matches.length ? matches[index + 1].index || source.length : source.length;
    const number = match[1];
    const method = match[2] ? `, ${match[2]}` : "";
    return { label: `page ${number}${method}`, text: source.slice(start, end).trim(), start, end };
  }).filter((passage) => passage.text.length > 30);
}

export function buildChapterContext(source: string, hints: string, maxCharacters = 28_000) {
  const passages = splitPassages(source).filter((passage) => passage.text.length > 0);
  if (source.length <= maxCharacters) return source;
  if (!passages.length) return `[Source excerpt shortened to ${maxCharacters} characters; the complete chapter remains saved in the workspace.]\n${source.slice(0, maxCharacters)}`;

  const hintTokens = [...tokenize(hints)].filter((token) => !COMMON_WORDS.has(token));
  const selectionLimit = Math.max(500, maxCharacters - 500);
  const ranked = passages.map((passage, index) => {
    const tokens = tokenize(passage.text);
    const overlap = hintTokens.reduce((score, token) => score + (tokens.has(token) ? 1 : 0), 0);
    const earlyChapterBonus = index < 2 ? 1 : 0;
    return { passage, index, score: overlap + earlyChapterBonus };
  });
  const chosen = new Map<number, Passage>();
  let used = 0;
  for (const candidate of [ranked[0], ranked[ranked.length - 1]]) {
    if (candidate && !chosen.has(candidate.index) && used + candidate.passage.text.length < selectionLimit * 0.45) {
      chosen.set(candidate.index, candidate.passage); used += candidate.passage.text.length;
    }
  }
  for (const candidate of [...ranked].sort((a, b) => b.score - a.score || a.index - b.index)) {
    if (chosen.has(candidate.index)) continue;
    const allowance = selectionLimit - used;
    if (allowance < 500) break;
    const text = candidate.passage.text.length > allowance - 80
      ? `${candidate.passage.text.slice(0, Math.max(0, allowance - 80))} [passage shortened]`
      : candidate.passage.text;
    chosen.set(candidate.index, { ...candidate.passage, text });
    used += text.length;
  }
  const selected = [...chosen.entries()].sort(([a], [b]) => a - b);
  const selectedPageLabels = selected.map(([, passage]) => passage.label).join(", ");
  const omitted = Math.max(0, passages.length - selected.length);
  return `[Relevant source selection: ${selected.length} of ${passages.length} passages; selected ${selectedPageLabels || "none"}; ${omitted} omitted because context is bounded. Full page text remains saved.]\n`
    + selected
    .map(([, passage]) => `[Source ${passage.label}; character offsets ${passage.start}-${passage.end}]\n${passage.text}`)
    .join("\n\n");
}
