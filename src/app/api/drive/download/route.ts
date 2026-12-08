import { NextResponse } from "next/server";
import { z } from "zod";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { downloadDrivePdf, getGoogleAccessToken } from "@/lib/google-drive-api";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 90;
const schema = z.object({ fileId: z.string().trim().min(10).max(200) });

export async function POST(request: Request) {
  try {
    const supabase = await createSupabaseServerClient();
    const { data: { user }, error: authError } = await supabase.auth.getUser();
    if (authError || !user) return NextResponse.json({ error: "Authentication required." }, { status: 401 });
    const parsed = schema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) return NextResponse.json({ error: "Choose a valid PDF from your Drive library." }, { status: 400 });
    const { data: file, error: fileError } = await supabase.from("drive_sync_files")
      .select("drive_file_id,file_name,mime_type").eq("owner_id", user.id).eq("drive_file_id", parsed.data.fileId).maybeSingle();
    if (fileError) throw new Error(fileError.message);
    if (!file || file.mime_type !== "application/pdf") return NextResponse.json({ error: "That PDF is not in your personal Drive library index. Refresh the Drive library and try again." }, { status: 404 });
    const token = await getGoogleAccessToken(supabase, user.id);
    const bytes = await downloadDrivePdf(token, file.drive_file_id);
    return new Response(bytes.buffer as ArrayBuffer, { status: 200, headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(file.file_name)}`,
      "Content-Length": String(bytes.byteLength),
      "Cache-Control": "private, no-store",
      "X-File-Name": encodeURIComponent(file.file_name),
    } });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unable to download the Drive PDF.";
    return NextResponse.json({ error: message }, { status: /connect your google|oauth is not configured/i.test(message) ? 503 : 502 });
  }
}
