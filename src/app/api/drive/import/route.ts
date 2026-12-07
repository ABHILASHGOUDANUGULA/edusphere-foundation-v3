import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { downloadDrivePdf, getGoogleAccessToken } from "@/lib/google-drive-api";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;
const requestSchema = z.object({ fileIds: z.array(z.string().trim().min(10).max(200)).min(1).max(100) });

export async function POST(request: NextRequest) {
  try {
    const supabase = await createSupabaseServerClient();
    const { data: { user }, error: authError } = await supabase.auth.getUser();
    if (authError || !user) return NextResponse.json({ error: "Sign in before importing Drive PDFs." }, { status: 401 });
    const parsed = requestSchema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) return NextResponse.json({ error: "Choose between 1 and 100 scanned PDFs." }, { status: 400 });
    const fileIds = [...new Set(parsed.data.fileIds)];
    const { data: rows, error: rowsError } = await supabase.from("drive_sync_files")
      .select("drive_file_id,file_name,status,storage_path")
      .eq("owner_id", user.id).in("drive_file_id", fileIds);
    if (rowsError) throw new Error(`Unable to read scanned Drive files: ${rowsError.message}`);
    if ((rows || []).length !== fileIds.length) return NextResponse.json({ error: "Some selected files are not in your scanned Drive catalog. Rescan the folder." }, { status: 403 });
    const accessToken = await getGoogleAccessToken(supabase, user.id);
    const results: Array<{ driveFileId: string; fileName: string; storagePath?: string; error?: string }> = [];
    for (const row of rows || []) {
      if ((row.status === "imported" || row.status === "processed") && row.storage_path) {
        results.push({ driveFileId: row.drive_file_id, fileName: row.file_name, storagePath: row.storage_path });
        continue;
      }
      await supabase.from("drive_sync_files").update({ status: "importing", error_message: null })
        .eq("owner_id", user.id).eq("drive_file_id", row.drive_file_id);
      try {
        const bytes = await downloadDrivePdf(accessToken, row.drive_file_id);
        const safeName = row.file_name.replace(/[^a-zA-Z0-9._-]/g, "_").slice(-140) || "chapter.pdf";
        const storagePath = `${user.id}/drive-${row.drive_file_id}-${safeName}`;
        const { error: uploadError } = await supabase.storage.from("source-pdfs").upload(storagePath, new Blob([bytes], { type: "application/pdf" }), {
          contentType: "application/pdf", upsert: true,
        });
        if (uploadError) throw new Error(uploadError.message);
        const { error: updateError } = await supabase.from("drive_sync_files").update({
          status: "imported", storage_path: storagePath, imported_at: new Date().toISOString(), error_message: null,
        }).eq("owner_id", user.id).eq("drive_file_id", row.drive_file_id);
        if (updateError) throw new Error(updateError.message);
        results.push({ driveFileId: row.drive_file_id, fileName: row.file_name, storagePath });
      } catch (error) {
        const message = error instanceof Error ? error.message : "PDF import failed.";
        await supabase.from("drive_sync_files").update({ status: "failed", error_message: message })
          .eq("owner_id", user.id).eq("drive_file_id", row.drive_file_id);
        results.push({ driveFileId: row.drive_file_id, fileName: row.file_name, error: message });
      }
    }
    return NextResponse.json({ results });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Drive PDF import failed.";
    return NextResponse.json({ error: message }, { status: message.includes("Connect") || message.includes("configured") ? 503 : 502 });
  }
}
