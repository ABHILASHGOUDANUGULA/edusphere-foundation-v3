import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { decryptGoogleToken } from "@/lib/google-drive";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

async function refreshAccessToken(refreshToken: string) {
  const response = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: process.env.GOOGLE_CLIENT_ID || "",
      client_secret: process.env.GOOGLE_CLIENT_SECRET || "",
      refresh_token: refreshToken,
      grant_type: "refresh_token",
    }),
    cache: "no-store",
  });
  const body = await response.json();
  if (!response.ok || !body.access_token) {
    throw new Error(body.error_description || body.error || "Google access token refresh failed.");
  }
  return String(body.access_token);
}

export async function POST(request: Request) {
  try {
    const requestBody = await request.json().catch(() => ({})) as { pageToken?: string };
    const supabase = await createSupabaseServerClient();
    const { data: { user }, error: authError } = await supabase.auth.getUser();
    if (authError || !user) {
      return NextResponse.json({ error: "Authentication required." }, { status: 401 });
    }

    const [{ data: connection, error: connectionError }, { data: credentials, error: credentialError }] =
      await Promise.all([
        supabase.from("drive_connections")
          .select("source_folder_id,connection_status")
          .eq("owner_id", user.id).eq("provider", "google_drive").maybeSingle(),
        supabase.from("drive_oauth_credentials")
          .select("encrypted_refresh_token")
          .eq("owner_id", user.id).maybeSingle(),
      ]);

    if (connectionError) throw connectionError;
    if (credentialError) throw credentialError;
    if (!connection?.source_folder_id) {
      return NextResponse.json({ error: "Save a Google Drive source folder before syncing." }, { status: 400 });
    }
    if (!credentials?.encrypted_refresh_token) {
      return NextResponse.json({ error: "Connect your Google account first." }, { status: 409 });
    }

    const refreshToken = decryptGoogleToken(credentials.encrypted_refresh_token);
    const accessToken = await refreshAccessToken(refreshToken);
    const folderId = connection.source_folder_id;
    if (!/^[a-zA-Z0-9_-]+$/.test(folderId)) {
      return NextResponse.json({ error: "The saved Drive folder ID is invalid. Save the folder again." }, { status: 400 });
    }

    const q = `'${folderId}' in parents and trashed = false and mimeType = 'application/pdf'`;
    const listUrl = new URL("https://www.googleapis.com/drive/v3/files");
    listUrl.searchParams.set("q", q);
    listUrl.searchParams.set("pageSize", "20");
    if (requestBody.pageToken) listUrl.searchParams.set("pageToken", requestBody.pageToken);
    listUrl.searchParams.set("orderBy", "modifiedTime desc");
    listUrl.searchParams.set("fields", "files(id,name,mimeType,size,modifiedTime,webViewLink),nextPageToken");
    const listResponse = await fetch(listUrl, {
      headers: { Authorization: `Bearer ${accessToken}` }, cache: "no-store",
    });
    const listing = await listResponse.json();
    if (!listResponse.ok) {
      throw new Error(listing.error?.message || `Google Drive list failed (${listResponse.status}).`);
    }

    const files = Array.isArray(listing.files) ? listing.files : [];
    let imported = 0;
    let alreadyKnown = 0;
    const results: Array<{ id: string; name: string; status: string; detail?: string }> = [];

    for (const file of files) {
      const fileId = String(file.id || "");
      const fileName = String(file.name || "Untitled.pdf");
      if (!fileId) continue;

      const { data: existing, error: existingError } = await supabase
        .from("drive_sync_files").select("id,status,storage_path")
        .eq("owner_id", user.id).eq("drive_file_id", fileId).maybeSingle();
      if (existingError) throw existingError;
      if (existing?.status === "imported" || existing?.status === "processed" || existing?.status === "processing") {
        alreadyKnown++;
        results.push({ id: fileId, name: fileName, status: existing.status });
        continue;
      }

      const { error: rowError } = await supabase.from("drive_sync_files").upsert({
        owner_id: user.id,
        drive_file_id: fileId,
        file_name: fileName,
        mime_type: String(file.mimeType || "application/pdf"),
        size_bytes: file.size ? Number(file.size) : null,
        modified_time: file.modifiedTime || null,
        web_view_link: file.webViewLink || null,
        status: "importing",
        error_message: null,
      }, { onConflict: "owner_id,drive_file_id" });
      if (rowError) throw rowError;

      try {
        const downloadResponse = await fetch(
          `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?alt=media`,
          { headers: { Authorization: `Bearer ${accessToken}` }, cache: "no-store" },
        );
        if (!downloadResponse.ok) {
          throw new Error(`Drive download failed (${downloadResponse.status}).`);
        }
        const bytes = await downloadResponse.arrayBuffer();
        if (bytes.byteLength === 0 || bytes.byteLength > 20 * 1024 * 1024) {
          throw new Error("PDF is empty or exceeds the 20 MB import limit.");
        }
        const signature = new TextDecoder().decode(new Uint8Array(bytes.slice(0, 5)));
        if (signature !== "%PDF-") throw new Error("The Drive file does not contain a valid PDF signature.");

        const safeName = fileName.replace(/[^a-zA-Z0-9._-]/g, "_");
        const storagePath = `${user.id}/drive-${fileId}-${safeName}`;
        const { error: uploadError } = await supabase.storage
          .from("source-pdfs")
          .upload(storagePath, new Blob([bytes], { type: "application/pdf" }), {
            contentType: "application/pdf", upsert: true,
          });
        if (uploadError) throw uploadError;

        const { error: updateError } = await supabase.from("drive_sync_files").update({
          storage_path: storagePath, status: "imported", imported_at: new Date().toISOString(),
          error_message: null,
        }).eq("owner_id", user.id).eq("drive_file_id", fileId);
        if (updateError) throw updateError;

        imported++;
        results.push({ id: fileId, name: fileName, status: "imported" });
      } catch (fileError) {
        const message = fileError instanceof Error ? fileError.message : "Unknown import error";
        await supabase.from("drive_sync_files").update({
          status: "failed", error_message: message,
        }).eq("owner_id", user.id).eq("drive_file_id", fileId);
        results.push({ id: fileId, name: fileName, status: "failed", detail: message });
      }
    }

    await supabase.from("drive_connections").update({
      connection_status: "connected", last_synced_at: new Date().toISOString(),
    }).eq("owner_id", user.id).eq("provider", "google_drive");

    const { data: inbox } = await supabase.from("drive_sync_files")
      .select("id,drive_file_id,file_name,status,storage_path,error_message,discovered_at,imported_at")
      .eq("owner_id", user.id).order("discovered_at", { ascending: false }).limit(50);

    return NextResponse.json({
      success: true, scanned: files.length, imported, alreadyKnown,
      nextPageAvailable: Boolean(listing.nextPageToken),
      nextPageToken: listing.nextPageToken || null,
      results, inbox: inbox || [],
      message: "Drive PDFs were scanned and imported to the private source-pdfs bucket. Chapter mapping and AI generation still require teacher review.",
    });
  } catch (error) {
    console.error("Google Drive sync failed:", error);
    return NextResponse.json({
      error: error instanceof Error ? error.message : "Google Drive sync failed.",
    }, { status: 500 });
  }
}
