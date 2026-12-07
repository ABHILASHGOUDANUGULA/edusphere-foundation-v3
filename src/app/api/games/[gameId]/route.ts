import { NextRequest, NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { categoryForEngine, gameSpecSchema, immersiveGameSpecSchema, inferGameEngine, isImmersiveGameSpec } from "@/lib/game-factory/schema";
import { requestGameAI } from "@/lib/game-factory/ai";
import { buildChapterContext } from "@/lib/ai/chapter-context";

export const runtime = "nodejs";
export const maxDuration = 60;

export async function PATCH(request: NextRequest, context: { params: Promise<{ gameId: string }> }) {
  try {
    const supabase = await createSupabaseServerClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return NextResponse.json({ error: "Sign in to update games." }, { status: 401 });
    const { gameId } = await context.params;
    const body = await request.json().catch(() => null);
    const { data: game } = await supabase.from("game_factory_games")
      .select("id,chapter_id,current_version,status,format,spec,title,run_id,idea_id").eq("id", gameId).eq("owner_id", user.id).maybeSingle();
    if (!game) return NextResponse.json({ error: "Game not found." }, { status: 404 });

    if (body?.action === "upgrade") {
      if (isImmersiveGameSpec(game.spec)) return NextResponse.json({ error: "This game already uses the immersive game engine." }, { status: 409 });
      if (game.format !== "3d") return NextResponse.json({ error: "This saved game is a 2D quiz activity. It can remain in your library, but cannot be upgraded into a 3D game without changing its format." }, { status: 422 });
      const { data: chapter } = await supabase.from("chapters").select("lesson_name,extracted_content").eq("id", game.chapter_id).eq("owner_id", user.id).maybeSingle();
      if (!chapter) return NextResponse.json({ error: "The source chapter is unavailable to rebuild this game." }, { status: 404 });
      const legacy = game.spec as { learningGoal?: string; mechanic?: string };
      const engine = inferGameEngine({ title: game.title, learningGoal: legacy.learningGoal || "" });
      const gameCategory = categoryForEngine(engine);
      const immersive = await requestGameAI(
        `Rebuild this legacy quiz as a fully playable immersive 3D learning game using engine ${engine} and category ${gameCategory}. Do not return questions or answer options. Create a complete Game Design Document with chapter analysis, story/world, protagonist, mapped learning outcomes, accessible controls, at least three progressive missions, scoring and win/lose conditions. Every learning outcome must map to one or more mission IDs. Missions must be enacted by the actual engine through inspect-and-classify, collect-and-discover, construct-and-test, rotate-and-pair, experiment-and-observe or solve-puzzle interactions. Use only chapter-supported facts. The app runtime implements the engine, so do not return source code.`,
        JSON.stringify({ task: "upgrade a stored quiz into a playable world-based game", engine, gameCategory, legacyTitle: game.title, legacyLearningGoal: legacy.learningGoal, chapter: chapter.lesson_name, chapterText: buildChapterContext(chapter.extracted_content || "", `${game.title} ${legacy.learningGoal || ""}`, 20_000) }),
        immersiveGameSpecSchema,
        '{"specVersion":2,"title":"...","description":"...","learningGoal":"...","format":"3d","gameCategory":"...","engine":"...","designDocument":{"chapterAnalysis":"...","storyline":"...","protagonist":"...","world":"...","learningOutcomes":["..."],"outcomeMapping":[{"outcome":"...","missionIds":["mission-1"]}],"controls":["...","..."],"accessibility":["..."],"mobileSupport":"..."},"missions":[{"id":"mission-1","title":"...","objective":"...","interaction":"...","target":"...","successFeedback":"..."},{"id":"mission-2","title":"...","objective":"...","interaction":"...","target":"...","successFeedback":"..."},{"id":"mission-3","title":"...","objective":"...","interaction":"...","target":"...","successFeedback":"..."}],"scoring":{"correctInteraction":10,"exploration":2,"completionBonus":30},"completion":{"winCondition":"...","loseCondition":"..."}}',
      );
      const { data: latestVersions, error: latestError } = await supabase.from("game_factory_versions").select("version").eq("game_id", game.id).eq("owner_id", user.id).order("version", { ascending: false }).limit(1);
      if (latestError) return NextResponse.json({ error: `Immersive design generated but version history could not be read: ${latestError.message}` }, { status: 400 });
      const version = Math.max(game.current_version, latestVersions?.[0]?.version || 0) + 1;
      const { error: versionError } = await supabase.from("game_factory_versions").insert({ owner_id: user.id, game_id: game.id, version, spec: immersive, change_note: "Upgraded legacy quiz to immersive Three.js game" });
      if (versionError) return NextResponse.json({ error: `Could not save the upgraded game version: ${versionError.message}` }, { status: 400 });
      const { error: updateError } = await supabase.from("game_factory_games").update({ title: immersive.title, spec: immersive, current_version: version, status: "draft", updated_at: new Date().toISOString() }).eq("id", game.id).eq("owner_id", user.id);
      if (updateError) return NextResponse.json({ error: `Version ${version} is safely stored in history, but activating it failed: ${updateError.message}` }, { status: 400 });
      return NextResponse.json({ version, spec: immersive, title: immersive.title, status: "draft", gameCategory: immersive.gameCategory });
    }

    if (body?.action === "tested") {
      const { data: current } = await supabase.from("game_factory_games").select("spec,format").eq("id", game.id).single();
      const validated = gameSpecSchema.safeParse(current?.spec);
      if (!validated.success || validated.data.format !== game.format) return NextResponse.json({ error: "Game content failed its save-time validation." }, { status: 422 });
      const { error } = await supabase.from("game_factory_games").update({ status: "tested", updated_at: new Date().toISOString() }).eq("id", game.id).eq("owner_id", user.id);
      if (error) return NextResponse.json({ error: error.message }, { status: 400 });
      return NextResponse.json({ status: "tested" });
    }

    if (body?.action === "approve" || body?.action === "publish") {
      if (body.action === "approve" && game.status !== "tested" && game.status !== "approved" && game.status !== "published") {
        return NextResponse.json({ error: "Complete the game play test before approval." }, { status: 409 });
      }
      if (body.action === "publish" && game.status !== "approved" && game.status !== "published") {
        return NextResponse.json({ error: "Approve this game before publishing it." }, { status: 409 });
      }
      const status = body.action === "approve" ? "approved" : "published";
      const { error } = await supabase.from("game_factory_games").update({ status, updated_at: new Date().toISOString() }).eq("id", game.id).eq("owner_id", user.id);
      if (error) return NextResponse.json({ error: error.message }, { status: 400 });
      return NextResponse.json({ status });
    }

    if (body?.action !== "save") return NextResponse.json({ error: "Unsupported game action." }, { status: 400 });
    const parsed = gameSpecSchema.safeParse(body.spec);
    if (!parsed.success || parsed.data.format !== game.format) return NextResponse.json({ error: "Game content is invalid or its format changed." }, { status: 422 });
    const version = game.current_version + 1;
    const spec = parsed.data;
    const { error: versionError } = await supabase.from("game_factory_versions").insert({ owner_id: user.id, game_id: game.id, version, spec, change_note: "Teacher-edited game content" });
    if (versionError) return NextResponse.json({ error: versionError.message }, { status: 400 });
    const { error } = await supabase.from("game_factory_games").update({ title: spec.title, spec, current_version: version, status: "draft", updated_at: new Date().toISOString() }).eq("id", game.id).eq("owner_id", user.id);
    if (error) {
      await supabase.from("game_factory_versions").delete().eq("game_id", game.id).eq("owner_id", user.id).eq("version", version);
      return NextResponse.json({ error: error.message }, { status: 400 });
    }
    return NextResponse.json({ version, spec, status: "draft" });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Unable to update game." }, { status: 500 });
  }
}
