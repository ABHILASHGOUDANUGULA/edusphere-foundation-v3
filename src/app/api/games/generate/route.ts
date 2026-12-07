import { NextRequest, NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { requestGameAI } from "@/lib/game-factory/ai";
import { gameIdeaSchema, gameSpecSchema } from "@/lib/game-factory/schema";

export const runtime = "nodejs";

export async function POST(request: NextRequest) {
  try {
    const supabase = await createSupabaseServerClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return NextResponse.json({ error: "Sign in before generating games." }, { status: 401 });
    const body = await request.json().catch(() => null);
    const runId = typeof body?.runId === "string" ? body.runId : "";
    const format = body?.format === "3d" ? "3d" : body?.format === "2d" ? "2d" : null;
    const idea = gameIdeaSchema.safeParse(body?.idea);
    if (!runId || !format || !idea.success) return NextResponse.json({ error: "A valid plan, idea, and 2D/3D format are required." }, { status: 400 });

    const { data: run, error: runError } = await supabase.from("game_factory_runs")
      .select("id,chapter_id,ideas").eq("id", runId).eq("owner_id", user.id).maybeSingle();
    if (runError || !run) return NextResponse.json({ error: "Game plan not found." }, { status: 404 });
    const planIdea = (Array.isArray(run.ideas) ? run.ideas : []).find((item) => item && typeof item === "object" && (item as { id?: string }).id === idea.data.id);
    if (!planIdea) return NextResponse.json({ error: "This idea is not part of the selected chapter plan." }, { status: 400 });
    const { data: chapter } = await supabase.from("chapters").select("id,lesson_name,extracted_content").eq("id", run.chapter_id).eq("owner_id", user.id).maybeSingle();
    if (!chapter) return NextResponse.json({ error: "Chapter not found." }, { status: 404 });

    const result = await requestGameAI(
      "Create classroom-ready playable game CONTENT as JSON. Return title, description, learningGoal, format, mechanic, questions. Choice questions use type choice, prompt, options (2-4 choices), answerIndex (0-based), explanation. For a sequence mechanic, each question uses type sequence, options (2-4 steps/items), answerOrder (array of option indexes in correct order), and explanation; make the tasks genuinely orderable from chapter facts. For scenario mechanics, frame questions as classroom or real-life decisions and explain consequences. For challenge mechanics, create concise questions suitable for a timed round. Include 6-10 factual, age-appropriate tasks supported by the chapter. Avoid unsupported claims and repetitive questions. Do not return HTML, JavaScript, code, or external URLs.",
      JSON.stringify({ task: "create one complete playable learning game", format, idea: planIdea, chapter: chapter.lesson_name, chapterText: (chapter.extracted_content || "").slice(0, 50000) }),
    );
    const parsed = gameSpecSchema.safeParse(result);
    if (!parsed.success) return NextResponse.json({ error: "The AI game did not pass content validation. Retry this game." }, { status: 502 });
    const spec = { ...parsed.data, format, mechanic: idea.data.mechanic };

    const { data: game, error: gameError } = await supabase.from("game_factory_games").insert({
      owner_id: user.id, chapter_id: chapter.id, run_id: run.id,
      idea_id: idea.data.id, status: "draft", current_version: 1,
      title: spec.title, format, spec,
    }).select("id,title,format,status,spec,current_version,idea_id,run_id").single();
    if (gameError || !game) return NextResponse.json({ error: "Could not save game: " + (gameError?.message || "unknown error") }, { status: 400 });
    const { error: versionError } = await supabase.from("game_factory_versions").insert({
      owner_id: user.id, game_id: game.id, version: 1, spec, change_note: "Initial generated draft",
    });
    if (versionError) {
      await supabase.from("game_factory_games").delete().eq("id", game.id).eq("owner_id", user.id);
      return NextResponse.json({ error: "Could not save game version: " + versionError.message }, { status: 400 });
    }
    return NextResponse.json({ game });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unable to generate this game.";
    return NextResponse.json({ error: message }, { status: message.includes("configured") ? 503 : 502 });
  }
}
