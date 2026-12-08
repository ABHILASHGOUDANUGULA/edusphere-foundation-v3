import { NextRequest, NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { GAME_CSP, secureGameHtml } from "@/lib/game-library";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: NextRequest, context: { params: Promise<{ gameId: string }> }) {
  const client = await createSupabaseServerClient();
  const { data: { user } } = await client.auth.getUser();
  if (!user) return new NextResponse("Authentication required", { status: 401 });
  const { gameId } = await context.params;
  const { data: profile } = await client.from("profiles").select("role").eq("id", user.id).maybeSingle();
  const preview = request.nextUrl.searchParams.get("preview") === "1";
  if (preview && profile?.role !== "admin") return new NextResponse("Administrator access required", { status: 403 });
  const { data: game, error } = await client.from("educational_games").select("id,status").eq("id", gameId).maybeSingle();
  if (error || !game || (game.status !== "published" && !(preview && profile?.role === "admin"))) return new NextResponse("Game not found", { status: 404 });
  try {
    const db = createSupabaseAdminClient();
    const { data: source } = await db.from("educational_game_sources").select("html_source").eq("game_id", gameId).maybeSingle();
    if (!source) return new NextResponse("Game package unavailable", { status: 404 });
    if (request.nextUrl.searchParams.get("source") === "1") {
      if (profile?.role !== "admin") return NextResponse.json({ error: "Administrator access required." }, { status: 403 });
      return NextResponse.json({ htmlSource: source.html_source }, { headers: { "Cache-Control": "no-store" } });
    }
    return new NextResponse(secureGameHtml(source.html_source), { headers: {
      "Content-Type": "text/html; charset=utf-8", "Content-Security-Policy": `${GAME_CSP}; sandbox allow-scripts`,
      "X-Content-Type-Options": "nosniff", "Cache-Control": "private, no-store",
    } });
  } catch (reason) {
    return new NextResponse(reason instanceof Error ? reason.message : "Game source unavailable", { status: 503 });
  }
}
