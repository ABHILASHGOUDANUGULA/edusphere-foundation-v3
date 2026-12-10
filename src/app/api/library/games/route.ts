import { NextRequest, NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { validateGameHtml } from "@/lib/game-library";

export const runtime = "nodejs";
const fields = "id,title,description,board,grade,subject,chapter,topic,learning_objectives,difficulty,game_type,thumbnail_url,version,status,created_by,created_at,updated_at";

async function viewer() {
  const client = await createSupabaseServerClient();
  const { data: { user } } = await client.auth.getUser();
  if (!user) return { client, user: null, isAdmin: false };
  const { data } = await client.from("profiles").select("role").eq("id", user.id).maybeSingle();
  return { client, user, isAdmin: data?.role === "admin" };
}

export async function GET(request: NextRequest) {
  const { client, user, isAdmin } = await viewer();
  if (!user) return NextResponse.json({ error: "Sign in to browse games." }, { status: 401 });
  const adminView = request.nextUrl.searchParams.get("admin") === "1";
  if (adminView && !isAdmin) return NextResponse.json({ error: "Administrator access required." }, { status: 403 });
  let query = client.from("educational_games").select(fields).order("updated_at", { ascending: false });
  if (!adminView) query = query.eq("status", "published");
  const { data, error } = await query;
  if (error) return NextResponse.json({ error: error.message }, { status: 503 });
  return NextResponse.json({ games: data || [], isAdmin });
}

export async function POST(request: NextRequest) {
  const { client, user, isAdmin } = await viewer();
  if (!user) return NextResponse.json({ error: "Sign in first." }, { status: 401 });
  if (!isAdmin) return NextResponse.json({ error: "Administrator access required." }, { status: 403 });
  const body = await request.json().catch(() => null);
  const source = body?.htmlSource;
  if (!validateGameHtml(source)) return NextResponse.json({ error: "Upload a complete, self-contained HTML game under 2 MB. React project packages and nested iframes are not supported." }, { status: 422 });
  const metadata = body?.game;
  const required = ["title", "board", "grade", "subject", "chapter", "topic"];
  if (!metadata || required.some((key) => typeof metadata[key] !== "string" || !metadata[key].trim())) return NextResponse.json({ error: "Title, board, class, subject, chapter, and topic are required." }, { status: 400 });
  const values = {
    title: metadata.title.trim().slice(0,160), description: String(metadata.description || "").slice(0,4000),
    board: metadata.board.trim().slice(0,120), grade: metadata.grade.trim().slice(0,40), subject: metadata.subject.trim().slice(0,120),
    chapter: metadata.chapter.trim().slice(0,180), topic: metadata.topic.trim().slice(0,180),
    learning_objectives: Array.isArray(metadata.learning_objectives) ? metadata.learning_objectives.filter((x: unknown) => typeof x === "string").slice(0,20) : [],
    difficulty: ["easy","medium","hard"].includes(metadata.difficulty) ? metadata.difficulty : "medium",
    game_type: String(metadata.game_type || "interactive").slice(0,80), thumbnail_url: null,
    created_by: user.id,
  };
  try {
    const db = createSupabaseAdminClient();
    const { data: game, error } = await client.from("educational_games").insert(values).select(fields).single();
    if (error || !game) return NextResponse.json({ error: error?.message || "Unable to create game." }, { status: 400 });
    const { error: sourceError } = await db.from("educational_game_sources").insert({ game_id: game.id, html_source: source });
    if (sourceError) {
      await client.from("educational_games").delete().eq("id", game.id);
      return NextResponse.json({ error: sourceError.message }, { status: 503 });
    }
    const { error: versionError } = await db.from("educational_game_versions").insert({ game_id: game.id, version: 1, html_source: source, changed_by: user.id });
    if (versionError) {
      await db.from("educational_game_sources").delete().eq("game_id", game.id);
      await client.from("educational_games").delete().eq("id", game.id);
      return NextResponse.json({ error: versionError.message }, { status: 503 });
    }
    return NextResponse.json({ game }, { status: 201 });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Game source storage is unavailable." }, { status: 503 });
  }
}

export async function PATCH(request: NextRequest) {
  const { client, user, isAdmin } = await viewer();
  if (!user) return NextResponse.json({ error: "Sign in first." }, { status: 401 });
  if (!isAdmin) return NextResponse.json({ error: "Administrator access required." }, { status: 403 });
  const body = await request.json().catch(() => null);
  const id = body?.id;
  if (typeof id !== "string") return NextResponse.json({ error: "Game id is required." }, { status: 400 });
  if (body.action === "save") {
    const source = body?.htmlSource;
    if (!validateGameHtml(source)) return NextResponse.json({ error: "Upload a complete, self-contained HTML game under 2 MB. Nested iframes are not supported." }, { status: 422 });
    const metadata = body?.game;
    const required = ["title", "board", "grade", "subject", "chapter", "topic"];
    if (!metadata || required.some((key) => typeof metadata[key] !== "string" || !metadata[key].trim())) return NextResponse.json({ error: "Title, board, class, subject, chapter, and topic are required." }, { status: 400 });
    const { data: current, error: currentError } = await client.from("educational_games").select("version").eq("id", id).maybeSingle();
    if (currentError || !current) return NextResponse.json({ error: currentError?.message || "Game not found." }, { status: 404 });
    try {
      const db = createSupabaseAdminClient();
      const nextVersion = current.version + 1;
      const { error: sourceError } = await db.from("educational_game_sources").upsert({ game_id: id, html_source: source, updated_at: new Date().toISOString() });
      if (sourceError) throw sourceError;
      const { error: versionError } = await db.from("educational_game_versions").insert({ game_id: id, version: nextVersion, html_source: source, changed_by: user.id });
      if (versionError) throw versionError;
      const { error } = await client.from("educational_games").update({
        title: metadata.title.trim().slice(0,160), description: String(metadata.description || "").slice(0,4000),
        board: metadata.board.trim().slice(0,120), grade: metadata.grade.trim().slice(0,40), subject: metadata.subject.trim().slice(0,120),
        chapter: metadata.chapter.trim().slice(0,180), topic: metadata.topic.trim().slice(0,180),
        learning_objectives: Array.isArray(metadata.learning_objectives) ? metadata.learning_objectives.filter((x: unknown) => typeof x === "string").slice(0,20) : [],
        difficulty: ["easy","medium","hard"].includes(metadata.difficulty) ? metadata.difficulty : "medium",
        game_type: String(metadata.game_type || "interactive").slice(0,80), thumbnail_url: null,
        version: nextVersion, status: "draft", updated_at: new Date().toISOString(),
      }).eq("id", id);
      if (error) throw error;
      return NextResponse.json({ ok: true, version: nextVersion });
    } catch (reason) { return NextResponse.json({ error: reason instanceof Error ? reason.message : "Unable to save game version." }, { status: 503 }); }
  }
  if (body.action === "delete") {
    const { error } = await client.from("educational_games").delete().eq("id", id);
    return error ? NextResponse.json({ error: error.message }, { status: 400 }) : NextResponse.json({ ok: true });
  }
  if (!["draft","published","archived"].includes(body.status)) return NextResponse.json({ error: "Invalid game status." }, { status: 422 });
  const { data, error } = await client.from("educational_games").update({ status: body.status, updated_at: new Date().toISOString() }).eq("id", id).select(fields).single();
  return error ? NextResponse.json({ error: error.message }, { status: 400 }) : NextResponse.json({ game: data });
}
