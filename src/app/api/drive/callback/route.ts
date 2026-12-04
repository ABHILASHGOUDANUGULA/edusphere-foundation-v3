import { NextRequest, NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { encryptGoogleToken, verifyOAuthState } from "@/lib/google-drive";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const origin = request.nextUrl.origin;
  const cleanRedirect = (path: string) => {
    const response = NextResponse.redirect(new URL(path, origin));
    response.cookies.delete("edusphere_google_state");
    return response;
  };

  try {
    const code = request.nextUrl.searchParams.get("code");
    const state = request.nextUrl.searchParams.get("state");
    const cookieState = request.cookies.get("edusphere_google_state")?.value;
    if (!code || !state || !cookieState || state !== cookieState) {
      return cleanRedirect("/?drive_error=invalid_oauth_state");
    }

    const stateUserId = verifyOAuthState(state);
    if (!stateUserId) return cleanRedirect("/?drive_error=expired_oauth_state");

    const supabase = await createSupabaseServerClient();
    const { data: { user }, error: authError } = await supabase.auth.getUser();
    if (authError || !user || user.id !== stateUserId) {
      return cleanRedirect("/login?error=google_account_session_mismatch");
    }

    const clientId = process.env.GOOGLE_CLIENT_ID;
    const clientSecret = process.env.GOOGLE_CLIENT_SECRET;
    const redirectUri = process.env.GOOGLE_REDIRECT_URI || `${origin}/api/drive/callback`;
    if (!clientId || !clientSecret) return cleanRedirect("/?drive_error=google_oauth_not_configured");

    const tokenResponse = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        code, client_id: clientId, client_secret: clientSecret,
        redirect_uri: redirectUri, grant_type: "authorization_code",
      }),
      cache: "no-store",
    });
    const tokens = await tokenResponse.json();
    if (!tokenResponse.ok || !tokens.refresh_token) {
      console.error("Google token exchange failed:", tokens);
      return cleanRedirect("/?drive_error=google_token_exchange_failed");
    }

    const profileResponse = await fetch("https://www.googleapis.com/oauth2/v2/userinfo", {
      headers: { Authorization: `Bearer ${tokens.access_token}` }, cache: "no-store",
    });
    const profile = profileResponse.ok ? await profileResponse.json() : {};
    const encrypted = encryptGoogleToken(tokens.refresh_token);

    const { error: credentialError } = await supabase
      .from("drive_oauth_credentials")
      .upsert({
        owner_id: user.id,
        encrypted_refresh_token: encrypted,
        scopes: String(tokens.scope || ""),
        token_type: String(tokens.token_type || "Bearer"),
        updated_at: new Date().toISOString(),
      }, { onConflict: "owner_id" });
    if (credentialError) {
      console.error("Unable to store encrypted Google credential:", credentialError);
      return cleanRedirect("/?drive_error=credential_storage_failed");
    }

    const { error: connectionError } = await supabase
      .from("drive_connections")
      .upsert({
        owner_id: user.id,
        provider: "google_drive",
        account_email: typeof profile.email === "string" ? profile.email : null,
        connection_status: "connected",
        updated_at: new Date().toISOString(),
      }, { onConflict: "owner_id,provider" });
    if (connectionError) {
      console.error("Unable to update Drive connection:", connectionError);
      return cleanRedirect("/?drive_error=connection_update_failed");
    }

    return cleanRedirect("/?drive_connected=1");
  } catch (error) {
    console.error("Google OAuth callback failed:", error);
    return cleanRedirect("/?drive_error=oauth_callback_failed");
  }
}
