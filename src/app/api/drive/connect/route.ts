import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { makeOAuthState } from "@/lib/google-drive";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const supabase = await createSupabaseServerClient();
    const { data: { user }, error } = await supabase.auth.getUser();
    if (error || !user) return NextResponse.redirect(new URL("/login", request.url));

    const clientId = process.env.GOOGLE_CLIENT_ID;
    const redirectUri = process.env.GOOGLE_REDIRECT_URI ||
      new URL("/api/drive/callback", request.url).toString();
    if (!clientId || !process.env.GOOGLE_CLIENT_SECRET || !process.env.GOOGLE_OAUTH_STATE_SECRET) {
      return NextResponse.json({
        error: "Google OAuth is not configured. Add GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET and GOOGLE_OAUTH_STATE_SECRET to the server environment.",
      }, { status: 503 });
    }

    const state = makeOAuthState(user.id);
    const url = new URL("https://accounts.google.com/o/oauth2/v2/auth");
    url.searchParams.set("client_id", clientId);
    url.searchParams.set("redirect_uri", redirectUri);
    url.searchParams.set("response_type", "code");
    url.searchParams.set("scope", "openid email https://www.googleapis.com/auth/drive.readonly");
    url.searchParams.set("access_type", "offline");
    url.searchParams.set("prompt", "consent");
    url.searchParams.set("include_granted_scopes", "true");
    url.searchParams.set("state", state);

    const response = NextResponse.redirect(url);
    response.cookies.set("edusphere_google_state", state, {
      httpOnly: true, secure: process.env.NODE_ENV === "production",
      sameSite: "lax", path: "/", maxAge: 600,
    });
    return response;
  } catch (error) {
    console.error("Google OAuth start failed:", error);
    return NextResponse.json({ error: "Unable to start Google authorization." }, { status: 500 });
  }
}
