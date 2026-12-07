import type { ReactNode } from "react";

function inlineText(value: string): ReactNode[] {
  return value.split(/(\*\*[^*]+\*\*)/g).filter(Boolean).map((part, index) => part.startsWith("**") && part.endsWith("**")
    ? <strong key={index}>{part.slice(2, -2)}</strong>
    : <span key={index}>{part.replace(/`([^`]+)`/g, "$1")}</span>);
}

export default function FormattedResource({ content }: { content: string }) {
  const lines = content.replace(/\r/g, "").split("\n");
  const blocks: ReactNode[] = [];
  for (let index = 0; index < lines.length;) {
    const line = lines[index].trim();
    if (!line) { index++; continue; }
    const heading = line.match(/^(#{1,3})\s+(.+)$/);
    if (heading) {
      const Heading = heading[1].length === 1 ? "h1" : heading[1].length === 2 ? "h2" : "h3";
      blocks.push(<Heading key={`h-${index}`}>{inlineText(heading[2])}</Heading>); index++; continue;
    }
    if (line.startsWith("> ")) { blocks.push(<blockquote key={`q-${index}`}>{inlineText(line.slice(2))}</blockquote>); index++; continue; }
    if (/^[-*]\s+/.test(line)) {
      const list: ReactNode[] = [];
      while (index < lines.length && /^\s*[-*]\s+/.test(lines[index])) { list.push(<li key={`li-${index}`}>{inlineText(lines[index].replace(/^\s*[-*]\s+/, ""))}</li>); index++; }
      blocks.push(<ul key={`ul-${index}`}>{list}</ul>); continue;
    }
    if (/^\d+[.)]\s+/.test(line)) {
      const list: ReactNode[] = [];
      while (index < lines.length && /^\s*\d+[.)]\s+/.test(lines[index])) { list.push(<li key={`oi-${index}`}>{inlineText(lines[index].replace(/^\s*\d+[.)]\s+/, ""))}</li>); index++; }
      blocks.push(<ol key={`ol-${index}`}>{list}</ol>); continue;
    }
    blocks.push(<p key={`p-${index}`}>{inlineText(line)}</p>); index++;
  }
  return <article className="es-formatted-resource">{blocks}</article>;
}
