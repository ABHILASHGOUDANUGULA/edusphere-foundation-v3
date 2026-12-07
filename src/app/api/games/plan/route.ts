import { NextRequest, NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { requestGameAI } from "@/lib/game-factory/ai";
import { chapterAnalysisSchema, gameIdeasSchema } from "@/lib/game-factory/schema";

export const runtime = "nodejs";

export async function GET(request: NextRequest) {
  try {
    const supabase = await createSupabaseServerClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return NextResponse.json({ error: "Sign in to load chapter plans." }, { status: 401 });
    const chapterId = request.nextUrl.searchParams.get("chapterId") || "";
    if (!chapterId) return NextResponse.json({ error: "Select a chapter first." }, { status: 400 });
    const { data: chapter } = await supabase.from("chapters").select("id").eq("id", chapterId).eq("owner_id", user.id).maybeSingle();
    if (!chapter) return NextResponse.json({ error: "Chapter not found in your workspace." }, { status: 404 });
    const { data: run, error } = await supabase.from("game_factory_runs").select("id,ideas,chapter_analysis")
      .eq("chapter_id", chapterId).eq("owner_id", user.id).order("created_at", { ascending: false }).limit(1).maybeSingle();
    if (error) return NextResponse.json({ error: error.message }, { status: 400 });
    return NextResponse.json({ runId: run?.id || "", ideas: Array.isArray(run?.ideas) ? run.ideas : [], analysis: run?.chapter_analysis || null });
  } catch {
    return NextResponse.json({ error: "Unable to load the saved chapter game plan." }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  try {
    const supabase = await createSupabaseServerClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return NextResponse.json({ error: "Sign in before analyzing a chapter." }, { status: 401 });
    const body = await request.json().catch(() => null);
    const chapterId = typeof body?.chapterId === "string" ? body.chapterId : "";
    if (!chapterId) return NextResponse.json({ error: "Select a chapter first." }, { status: 400 });

    const { data: chapter, error } = await supabase.from("chapters")
      .select("id,owner_id,lesson_name,extracted_content,class_id,subject_id,curriculum")
      .eq("id", chapterId).eq("owner_id", user.id).maybeSingle();
    if (error) return NextResponse.json({ error: "Unable to read chapter: " + error.message }, { status: 400 });
    if (!chapter) return NextResponse.json({ error: "Chapter not found in your workspace." }, { status: 404 });
    const source = (chapter.extracted_content || "").trim();
    if (source.length < 100) return NextResponse.json({ error: "This chapter needs at least 100 extracted characters. Upload and analyze its source PDF first." }, { status: 422 });

    const [{ data: classRow }, { data: subjectRow }] = await Promise.all([
      supabase.from("academic_classes").select("name").eq("id", chapter.class_id).maybeSingle(),
      supabase.from("subjects").select("subjects").eq("id", chapter.subject_id).maybeSingle(),
    ]);
    const result = await requestGameAI(
      "You are a curriculum analyst and game designer. Analyze only the supplied chapter and return JSON with analysis and ideas. analysis has summary, concepts (key chapter concepts), learningOutcomes (observable learner outcomes), vocabulary (objects with term and meaning), formulasAndRules (equations, procedures, or governing rules; empty if none), examples (worked/example patterns; empty if none), difficulty (foundational, developing, advanced, or mixed). ideas is an array of 8 to 20 DISTINCT game concepts. Each idea has id (short unique slug), title, learningGoal, mechanic (one of multiple-choice, sequence, scenario, challenge, exploration), and rationale. Vary cognitive tasks and actual interaction mechanics. Ground every idea in chapter details; do not create a generic quiz list. Do not emit code.",
      JSON.stringify({ task: "analyze chapter and identify distinct suitable learning games", class: classRow?.name, subject: subjectRow?.subjects, chapter: chapter.lesson_name, curriculum: chapter.curriculum, chapterText: source.slice(0, 60000) }),
    );
    const resultObject = result as { ideas?: unknown; analysis?: unknown };
    const parsed = gameIdeasSchema.safeParse(resultObject?.ideas);
    const analysis = chapterAnalysisSchema.safeParse(resultObject?.analysis);
    if (!parsed.success || !analysis.success) return NextResponse.json({ error: "The chapter analysis did not meet the required content format. Please retry the analysis." }, { status: 502 });
    const ideas = parsed.data.map((idea, index) => ({ ...idea, id: `${index + 1}-${idea.id.replace(/[^a-z0-9-]/gi, "-").slice(0, 48)}` }));
    const { data: run, error: insertError } = await supabase.from("game_factory_runs").insert({
      owner_id: user.id, chapter_id: chapter.id, status: "planned",
      chapter_analysis: { ...analysis.data, class: classRow?.name, subject: subjectRow?.subjects, curriculum: chapter.curriculum, sourceCharacters: source.length },
      ideas,
    }).select("id").single();
    if (insertError || !run) return NextResponse.json({ error: "Could not save the game plan: " + (insertError?.message || "unknown error") }, { status: 400 });
    return NextResponse.json({ runId: run.id, ideas, analysis: analysis.data });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unable to analyze this chapter.";
    return NextResponse.json({ error: message }, { status: message.includes("configured") ? 503 : 502 });
  }
}
