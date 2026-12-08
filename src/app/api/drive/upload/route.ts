import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { findOrCreateDriveFolder, getGoogleAccessToken, getDriveItem, DRIVE_FOLDER_MIME, uploadDrivePdf } from "@/lib/google-drive-api";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 120;

const MAX_PDF_BYTES = 20 * 1024 * 1024;
const SAFE_SEGMENT = /^[^\\/\\\\\u0000-\u001f]{1,100}$/;

export async function POST(request: Request) {
  try {
    const supabase = await createSupabaseServerClient();
    const { data: { user }, error: authError } = await supabase.auth.getUser();
    if (authError || !user) return NextResponse.json({ error: "Sign in before uploading to Google Drive." }, { status: 401 });

    const { data: connection, error: connectionError } = await supabase.from("drive_connections")
      .select("source_folder_id").eq("owner_id", user.id).eq("provider", "google_drive").maybeSingle();
    if (connectionError) throw new Error(connectionError.message);
    const rootId = connection?.source_folder_id || "";
    if (!/^[a-zA-Z0-9_-]{10,200}$/.test(rootId)) return NextResponse.json({ error: "Connect Google and save your main Drive folder before uploading." }, { status: 409 });

    const form = await request.formData();
    const file = form.get("file");
    const rawPath = form.get("folderPath");
    if (!(file instanceof File)) return NextResponse.json({ error: "Choose a PDF file." }, { status: 400 });
    if (file.type !== "application/pdf" && !file.name.toLowerCase().endsWith(".pdf")) return NextResponse.json({ error: "Only PDF files can be saved in the Drive library." }, { status: 415 });
    if (!file.size || file.size > MAX_PDF_BYTES) return NextResponse.json({ error: "PDF must be between 1 byte and 20 MB." }, { status: 413 });
    if (typeof rawPath !== "string") return NextResponse.json({ error: "Choose a board, class, subject and chapter folder." }, { status: 400 });

    let folderPath: unknown;
    try { folderPath = JSON.parse(rawPath); } catch { return NextResponse.json({ error: "Folder path must be valid JSON." }, { status: 400 }); }
    if (!Array.isArray(folderPath) || folderPath.length !== 4 || !folderPath.every((part) => typeof part === "string" && SAFE_SEGMENT.test(part.trim()))) {
      return NextResponse.json({ error: "Enter four valid folder names: board, class, subject and chapter." }, { status: 400 });
    }
    const segments = (folderPath as string[]).map((part) => part.trim());
    const bytes = new Uint8Array(await file.arrayBuffer());
    if (new TextDecoder().decode(bytes.slice(0, 5)) !== "%PDF-") return NextResponse.json({ error: "The selected file does not have a valid PDF signature." }, { status: 415 });

    const accessToken = await getGoogleAccessToken(supabase, user.id);
    const root = await getDriveItem(accessToken, rootId);
    if (root.mimeType !== DRIVE_FOLDER_MIME) return NextResponse.json({ error: "The saved Drive root is no longer a folder. Select it again." }, { status: 409 });

    let parentId = root.id;
    for (const segment of segments) {
      const folder = await findOrCreateDriveFolder(accessToken, parentId, segment);
      parentId = folder.id;
    }
    const safeFileName = file.name.replace(/[\\/\\\\\u0000-\u001f]/g, "_").slice(0, 180) || "chapter.pdf";
    const uploaded = await uploadDrivePdf(accessToken, parentId, safeFileName, bytes);
    const relativePath = [root.name, ...segments].join("/");
    const { error: catalogError } = await supabase.from("drive_sync_files").upsert({
      owner_id: user.id,
      drive_file_id: uploaded.id,
      file_name: uploaded.name || safeFileName,
      mime_type: "application/pdf",
      size_bytes: Number(uploaded.size || file.size),
      modified_time: uploaded.modifiedTime || new Date().toISOString(),
      web_view_link: uploaded.webViewLink || null,
      folder_path: relativePath,
      drive_folder_id: parentId,
      status: "discovered",
      error_message: null,
    }, { onConflict: "owner_id,drive_file_id" });
    if (catalogError) throw new Error(`PDF uploaded, but its library index could not be updated: ${catalogError.message}`);

    return NextResponse.json({ success: true, file: { id: uploaded.id, name: uploaded.name || safeFileName, webViewLink: uploaded.webViewLink || null }, folderPath: relativePath });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Google Drive upload failed.";
    const status = /connect your google|oauth is not configured/i.test(message) ? 503 : /authorization expired/i.test(message) ? 401 : 502;
    return NextResponse.json({ error: message }, { status });
  }
}
