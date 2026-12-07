import { NextRequest, NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { gameSpecSchema } from "@/lib/game-factory/schema";

export const runtime = "nodejs";

export async function PATCH(request: NextRequest, context: { params: Promise<{ gameId: string }> }) {
  try {
    const supabase = await createSupabaseServerClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return NextResponse.json({ error: "Sign in to update games." }, { status: 401 });
    const { gameId } = await context.params;
    const body = await request.json().catch(() => null);
    const { data: game } = await supabase.from("game_factory_games")
      .select("id,chapter_id,current_version,status,format").eq("id", gameId).eq("owner_id", user.id).maybeSingle();
    if (!game) return NextResponse.json({ error: "Game not found." }, { status: 404 });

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
