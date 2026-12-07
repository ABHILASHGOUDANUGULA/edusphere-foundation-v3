import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { DRIVE_FOLDER_MIME, getDriveItem, getGoogleAccessToken } from "@/lib/google-drive-api";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const schema = z.object({ folderId: z.string().trim().regex(/^[a-zA-Z0-9_-]{10,200}$/) });

export async function POST(request: NextRequest) {
  try {
    const supabase = await createSupabaseServerClient();
    const { data: { user }, error: authError } = await supabase.auth.getUser();
    if (authError || !user) return NextResponse.json({ error: "Sign in before selecting a Google Drive folder." }, { status: 401 });
    const parsed = schema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) return NextResponse.json({ error: "Provide a valid Google Drive folder ID." }, { status: 400 });
    const token = await getGoogleAccessToken(supabase, user.id);
    const folder = await getDriveItem(token, parsed.data.folderId);
    if (folder.mimeType !== DRIVE_FOLDER_MIME) return NextResponse.json({ error: "That Drive link points to a file, not a folder." }, { status: 422 });
    return NextResponse.json({ folderId: folder.id, folderName: folder.name });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unable to verify that Drive folder.";
    const status = /connect your google|oauth is not configured/i.test(message) ? 503 : /denied access|authorization expired|not found|does not exist/i.test(message) ? 422 : 502;
    return NextResponse.json({ error: message }, { status });
  }
}
