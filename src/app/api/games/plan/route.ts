import { NextRequest, NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { requestGameAI } from "@/lib/game-factory/ai";
import { chapterAnalysisSchema, gameIdeasSchema } from "@/lib/game-factory/schema";
import { z } from "zod";
import { buildChapterContext } from "@/lib/ai/chapter-context";
import { AIProviderError } from "@/lib/ai/provider-router";

export const runtime = "nodejs";
export const maxDuration = 60;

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
    const { data: ideaStatuses, error: statusError } = run?.id
      ? await supabase.from("game_factory_ideas").select("idea_id,format,status,attempts,error_message,game_id,updated_at").eq("run_id", run.id).eq("owner_id", user.id)
      : { data: [], error: null };
    if (statusError) return NextResponse.json({ error: statusError.message }, { status: 400 });
    return NextResponse.json({ runId: run?.id || "", ideas: Array.isArray(run?.ideas) ? run.ideas : [], analysis: run?.chapter_analysis || null, ideaStatuses: ideaStatuses || [] });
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
      "You are an educational game architect. First analyze the complete supplied chapter, then plan 8 to 20 distinct game experiences. Do not start from MCQs and do not generate question lists. Each idea must include id, title, learningGoal, rationale, mechanic, gameCategory, and engine. Choose ONLY a playable engine: angle-hunt-classroom (3d-exploration), frame-builder (3d-construction), opposite-faces-cube (3d-puzzle), or concept-expedition (3d-adventure). Make the category match the engine exactly. Use angle-hunt only when angles/geometry objects fit; frame-builder only when construction/structure/stability concepts fit; opposite-faces-cube only for spatial cube concepts; otherwise choose concept-expedition. Every idea must teach a chapter outcome through movement, inspection, collecting, construction, experimentation, or puzzle interaction. A quiz may be a small challenge but never the full game. Return analysis with summary, concepts, learningOutcomes, vocabulary, formulasAndRules, examples, difficulty. Do not emit code.",
      JSON.stringify({ task: "analyze chapter and identify distinct suitable learning games", class: classRow?.name, subject: subjectRow?.subjects, chapter: chapter.lesson_name, curriculum: chapter.curriculum, chapterText: buildChapterContext(source, `chapter analysis concepts learning outcomes vocabulary formulas examples games`, 24_000) }),
      z.object({ analysis: chapterAnalysisSchema, ideas: gameIdeasSchema }),
      '{"analysis":{"summary":"...","concepts":["..."],"learningOutcomes":["..."],"vocabulary":[{"term":"...","meaning":"..."}],"formulasAndRules":[],"examples":[],"difficulty":"foundational|developing|advanced|mixed"},"ideas":[{"id":"slug","title":"...","learningGoal":"...","mechanic":"exploration|challenge|scenario|sequence|multiple-choice","rationale":"...","gameCategory":"3d-exploration|3d-construction|3d-puzzle|3d-adventure","engine":"angle-hunt-classroom|frame-builder|opposite-faces-cube|concept-expedition"}]}',
    );
    const ideas = result.ideas.map((idea, index) => ({ ...idea, id: `${index + 1}-${idea.id.replace(/[^a-z0-9-]/gi, "-").slice(0, 48)}` }));
    const { data: run, error: insertError } = await supabase.from("game_factory_runs").insert({
      owner_id: user.id, chapter_id: chapter.id, status: "planned",
      chapter_analysis: { ...result.analysis, class: classRow?.name, subject: subjectRow?.subjects, curriculum: chapter.curriculum, sourceCharacters: source.length },
      ideas,
    }).select("id").single();
    if (insertError || !run) return NextResponse.json({ error: "Could not save the game plan: " + (insertError?.message || "unknown error") }, { status: 400 });
    return NextResponse.json({ runId: run.id, ideas, analysis: result.analysis });
  } catch (error) {
    if (error instanceof AIProviderError) {
      console.warn("Game chapter analysis failed", { provider: error.provider, model: error.model, category: error.category, status: error.status });
      return NextResponse.json({ error: error.message, category: error.category }, { status: error.category === "authentication_error" ? 503 : 502 });
    }
    const message = error instanceof Error ? error.message : "Unable to analyze this chapter.";
    return NextResponse.json({ error: message }, { status: message.includes("configured") ? 503 : 502 });
  }
}
