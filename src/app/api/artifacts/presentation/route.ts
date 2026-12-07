import PptxGenJS from "pptxgenjs";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const requestSchema = z.object({
  title: z.string().trim().min(1).max(200),
  content: z.string().trim().min(1).max(500_000),
  grade: z.string().max(80).optional(),
  subject: z.string().max(120).optional(),
  chapter: z.string().max(240).optional(),
  curriculum: z.string().max(120).optional(),
});

type SlideContent = { title: string; body: string[]; notes: string[] };

function parseSlides(content: string): SlideContent[] {
  const slides: SlideContent[] = [];
  let current: SlideContent | null = null;
  for (const raw of content.replace(/\r/g, "").split("\n")) {
    const line = raw.trim();
    if (!line) continue;
    const explicitSlide = line.match(/^(?:#{1,3}\s*)?slide\s*\d+\s*[:.)-]?\s*(.+)$/i);
    const markdownHeading = line.match(/^#{1,3}\s+(.+)$/);
    if (explicitSlide || markdownHeading) {
      current = { title: (explicitSlide?.[1] || markdownHeading?.[1] || "Slide").replace(/[*_`]/g, "").trim(), body: [], notes: [] };
      slides.push(current);
      continue;
    }
    if (!current) {
      current = { title: "Chapter overview", body: [], notes: [] };
      slides.push(current);
    }
    const note = line.match(/^(?:speaker\s*notes?|teacher\s*notes?)\s*:\s*(.+)$/i);
    if (note) current.notes.push(note[1]);
    else current.body.push(line.replace(/^[-*]\s+/, "").replace(/^\d+[.)]\s+/, "").replace(/\*\*/g, "").replace(/`/g, ""));
  }
  const valid = slides.map((slide) => ({ ...slide, body: slide.body.slice(0, 10) })).filter((slide) => slide.title || slide.body.length);
  if (!valid.length) throw new Error("Presentation content did not contain any slide material.");
  return valid.slice(0, 100);
}

export async function POST(request: NextRequest) {
  try {
    const supabase = await createSupabaseServerClient();
    const { data: { user }, error: authError } = await supabase.auth.getUser();
    if (authError || !user) return NextResponse.json({ error: "Authentication required." }, { status: 401 });
    const parsed = requestSchema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) return NextResponse.json({ error: "A presentation title and valid slide content are required." }, { status: 400 });
    const input = parsed.data;
    const slides = parseSlides(input.content);
    const deck = new PptxGenJS();
    deck.layout = "LAYOUT_WIDE";
    deck.author = "EDUSPHERE";
    deck.subject = [input.curriculum, input.grade, input.subject, input.chapter].filter(Boolean).join(" · ");
    deck.title = input.title;
    deck.company = "EDUSPHERE";
    deck.theme = { headFontFace: "Aptos Display", bodyFontFace: "Aptos" };
    const metadata = [input.curriculum, input.grade, input.subject, input.chapter].filter(Boolean).join("  ·  ");

    for (let index = 0; index < slides.length; index++) {
      const entry = slides[index];
      const slide = deck.addSlide();
      slide.background = { color: "F7F8FC" };
      slide.addShape(deck.ShapeType.rect, { x: 0, y: 0, w: 13.333, h: 0.18, line: { color: "5147D9", transparency: 100 }, fill: { color: "5147D9" } });
      slide.addText(input.title, { x: 0.65, y: 0.32, w: 12, h: 0.24, fontFace: "Aptos", fontSize: 10, color: "6B7390", margin: 0, breakLine: false });
      slide.addText(entry.title.slice(0, 160), { x: 0.65, y: 0.82, w: 12, h: 0.78, fontFace: "Aptos Display", fontSize: 27, bold: true, color: "1F2A44", margin: 0.02, fit: "shrink" });
      if (entry.body.length) {
        const text = entry.body.map((line) => ({ text: line.slice(0, 700), options: { bullet: { indent: 18 }, hanging: 4, breakLine: true } }));
        slide.addText(text, { x: 0.78, y: 1.95, w: 11.75, h: 4.65, fontFace: "Aptos", fontSize: 19, color: "34415E", margin: 0.08, paraSpaceAfter: 14, breakLine: false, fit: "shrink", valign: "middle" });
      }
      slide.addShape(deck.ShapeType.line, { x: 0.65, y: 6.93, w: 12, h: 0, line: { color: "DCE1EC", width: 1 } });
      slide.addText(metadata || "EDUSPHERE · Teacher review draft", { x: 0.65, y: 7.02, w: 10.8, h: 0.22, fontFace: "Aptos", fontSize: 9, color: "6B7390", margin: 0 });
      slide.addText(`${index + 1} / ${slides.length}`, { x: 11.65, y: 7.02, w: 1, h: 0.22, align: "right", fontFace: "Aptos", fontSize: 9, color: "6B7390", margin: 0 });
      if (entry.notes.length) slide.addNotes(entry.notes.join("\n"));
    }

    const output = await deck.write({ outputType: "nodebuffer", compression: true });
    const bytes = output instanceof Uint8Array ? new Uint8Array(output) : new Uint8Array(output as ArrayBuffer);
    const filename = input.title.replace(/[^a-zA-Z0-9-_ ]/g, "").trim().replace(/\s+/g, "-").slice(0, 80) || "EDUSPHERE-Presentation";
    return new NextResponse(bytes, { status: 200, headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.presentationml.presentation",
      "Content-Disposition": `attachment; filename="${filename}.pptx"`,
      "Cache-Control": "no-store",
    } });
  } catch (error) {
    console.error("PowerPoint generation failed:", error);
    return NextResponse.json({ error: error instanceof Error ? error.message : "PowerPoint generation failed." }, { status: 500 });
  }
}
