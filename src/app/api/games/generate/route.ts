import { NextRequest, NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { requestGameAI } from "@/lib/game-factory/ai";
import { categoryForEngine, gameIdeaInputSchema, immersiveGameSpecSchema, inferGameEngine } from "@/lib/game-factory/schema";
import { buildChapterContext } from "@/lib/ai/chapter-context";
import { AIProviderError } from "@/lib/ai/provider-router";

export const runtime = "nodejs";
export const maxDuration = 60;

export async function POST(request: NextRequest) {
  try {
    const supabase = await createSupabaseServerClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return NextResponse.json({ error: "Sign in before generating games." }, { status: 401 });
    const body = await request.json().catch(() => null);
    const runId = typeof body?.runId === "string" ? body.runId : "";
    const format = body?.format === "3d" ? "3d" : body?.format === "2d" ? "2d" : null;
    const idea = gameIdeaInputSchema.safeParse(body?.idea);
    if (!runId || !format || !idea.success) return NextResponse.json({ error: "A valid plan, idea, and 2D/3D format are required." }, { status: 400 });
    if (format !== "3d") return NextResponse.json({ error: "New generated games must use the playable 3D engine. Existing 2D quiz activities remain available in the library." }, { status: 422 });
    const engine = inferGameEngine(idea.data);
    const gameCategory = categoryForEngine(engine);

    const { data: run, error: runError } = await supabase.from("game_factory_runs")
      .select("id,chapter_id,ideas").eq("id", runId).eq("owner_id", user.id).maybeSingle();
    if (runError || !run) return NextResponse.json({ error: "Game plan not found." }, { status: 404 });
    const planIdea = (Array.isArray(run.ideas) ? run.ideas : []).find((item) => item && typeof item === "object" && (item as { id?: string }).id === idea.data.id);
    if (!planIdea) return NextResponse.json({ error: "This idea is not part of the selected chapter plan." }, { status: 400 });
    const { data: chapter } = await supabase.from("chapters").select("id,lesson_name,extracted_content").eq("id", run.chapter_id).eq("owner_id", user.id).maybeSingle();
    if (!chapter) return NextResponse.json({ error: "Chapter not found." }, { status: 404 });

    const { data: existingIdea, error: ideaLoadError } = await supabase.from("game_factory_ideas").select("id,attempts")
      .eq("run_id", run.id).eq("owner_id", user.id).eq("idea_id", idea.data.id).eq("format", format).maybeSingle();
    if (ideaLoadError) return NextResponse.json({ error: `Could not load game status. Apply supabase/migrations/0014_game_idea_jobs.sql if it has not been applied. ${ideaLoadError.message}` }, { status: 503 });
    const attempt = (existingIdea?.attempts || 0) + 1;
    const statusWrite = existingIdea
      ? await supabase.from("game_factory_ideas").update({ status: "generating", attempts: attempt, error_message: null, updated_at: new Date().toISOString() }).eq("id", existingIdea.id).eq("owner_id", user.id).select("id").single()
      : await supabase.from("game_factory_ideas").insert({ owner_id: user.id, chapter_id: chapter.id, run_id: run.id, idea_id: idea.data.id, format, title: idea.data.title, mechanic: idea.data.mechanic, status: "generating", attempts: attempt }).select("id").single();
    if (statusWrite.error || !statusWrite.data) return NextResponse.json({ error: `Could not start game tracking. Apply supabase/migrations/0014_game_idea_jobs.sql if needed. ${statusWrite.error?.message || "No status record returned."}` }, { status: 503 });
    const ideaStatusId = statusWrite.data.id;

    try {
      const result = await requestGameAI(
      `Design a complete immersive GAME DESIGN DOCUMENT for the supplied chapter and implementable engine. Do NOT write source code and do NOT return a question/answer game. Return specVersion 2, title, description, learningGoal, format "3d", gameCategory "${gameCategory}", engine "${engine}", designDocument, missions, scoring and completion. The designDocument must include chapterAnalysis, storyline, protagonist, world, learningOutcomes, outcomeMapping, controls, accessibility and mobileSupport. Map EVERY learning outcome to at least one mission ID. Include at least 3 progressively difficult missions. The missions must use engine-supported interactions: inspect-and-classify, collect-and-discover, construct-and-test, rotate-and-pair, experiment-and-observe or solve-puzzle. Provide a target per mission that references an actual world object or learning concept, plus useful successFeedback. Set win/lose conditions. No mission may consist only of answering multiple-choice questions. The selected engine and category are fixed; plan within them. Ground every interaction in the chapter and do not invent unsupported curriculum facts.`,
      JSON.stringify({ task: "plan the complete learning game; the client runtime will execute the selected engine as actual gameplay", engine, gameCategory, format, idea: planIdea, chapter: chapter.lesson_name, chapterText: buildChapterContext(chapter.extracted_content || "", `${idea.data.title} ${idea.data.learningGoal} ${idea.data.mechanic}`, 20_000) }),
      immersiveGameSpecSchema,
      '{"specVersion":2,"title":"...","description":"...","learningGoal":"...","format":"3d","gameCategory":"3d-exploration|3d-construction|3d-puzzle|3d-adventure","engine":"angle-hunt-classroom|frame-builder|opposite-faces-cube|concept-expedition","designDocument":{"chapterAnalysis":"...","storyline":"...","protagonist":"...","world":"...","learningOutcomes":["..."],"outcomeMapping":[{"outcome":"...","missionIds":["mission-1"]}],"controls":["...","..."],"accessibility":["..."],"mobileSupport":"..."},"missions":[{"id":"mission-1","title":"...","objective":"...","interaction":"inspect-and-classify|collect-and-discover|construct-and-test|rotate-and-pair|experiment-and-observe|solve-puzzle","target":"...","successFeedback":"..."},{"id":"mission-2","title":"...","objective":"...","interaction":"...","target":"...","successFeedback":"..."},{"id":"mission-3","title":"...","objective":"...","interaction":"...","target":"...","successFeedback":"..."}],"scoring":{"correctInteraction":10,"exploration":2,"completionBonus":30},"completion":{"winCondition":"...","loseCondition":"..."}}',
      );
      const spec = { ...result, format, mechanic: idea.data.mechanic };

      const { data: game, error: gameError } = await supabase.from("game_factory_games").insert({
      owner_id: user.id, chapter_id: chapter.id, run_id: run.id,
      idea_id: idea.data.id, status: "draft", current_version: 1,
      title: spec.title, format, spec,
      }).select("id,title,format,status,spec,current_version,idea_id,run_id").single();
      if (gameError || !game) throw new Error(`Could not save game: ${gameError?.message || "unknown error"}`);
      const { error: versionError } = await supabase.from("game_factory_versions").insert({
      owner_id: user.id, game_id: game.id, version: 1, spec, change_note: "Initial generated draft",
      });
      if (versionError) {
        await supabase.from("game_factory_games").delete().eq("id", game.id).eq("owner_id", user.id);
        throw new Error(`Could not save game version: ${versionError.message}`);
      }
      const { error: statusUpdateError } = await supabase.from("game_factory_ideas").update({ status: "draft", game_id: game.id, error_message: null, updated_at: new Date().toISOString() }).eq("id", ideaStatusId).eq("owner_id", user.id);
      if (statusUpdateError) throw new Error(`Game was saved, but its status record could not be updated: ${statusUpdateError.message}`);
      return NextResponse.json({ game });
    } catch (error) {
      const message = error instanceof Error ? error.message : "Game generation failed.";
      await supabase.from("game_factory_ideas").update({ status: "failed", error_message: message.slice(0, 1_000), updated_at: new Date().toISOString() }).eq("id", ideaStatusId).eq("owner_id", user.id);
      throw error;
    }
  } catch (error) {
    if (error instanceof AIProviderError) {
      console.warn("Game generation failed", { provider: error.provider, model: error.model, category: error.category, status: error.status });
      return NextResponse.json({ error: error.message, category: error.category }, { status: error.category === "authentication_error" ? 503 : 502 });
    }
    const message = error instanceof Error ? error.message : "Unable to generate this game.";
    return NextResponse.json({ error: message }, { status: message.includes("configured") ? 503 : 502 });
  }
}
