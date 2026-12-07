import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { DRIVE_FOLDER_MIME, getDriveItem, getGoogleAccessToken, listDriveChildren, type DriveItem } from "@/lib/google-drive-api";
import { driveFolderRequestMatchesSaved } from "@/lib/google-drive-folder";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

type DriveNode = DriveItem & { folderPath: string; children?: DriveNode[]; driveStatus?: string; storagePath?: string; chapterId?: string | null };
const MAX_NODES = 5000;
const MAX_DEPTH = 10;
const MAX_FOLDERS = 1200;

function classFolder(name: string) {
  return /^(?:class|grade)\s*[-_]?\s*(?:\d{1,2}|[ivx]{1,5})$/i.test(name.trim()) || /^\d{1,2}$/.test(name.trim());
}

export async function POST(request: Request) {
  try {
    const supabase = await createSupabaseServerClient();
    const { data: { user }, error: authError } = await supabase.auth.getUser();
    if (authError || !user) return NextResponse.json({ error: "Sign in before scanning Google Drive." }, { status: 401 });
    const { data: connection, error: connectionError } = await supabase.from("drive_connections")
      .select("source_folder_id").eq("owner_id", user.id).eq("provider", "google_drive").maybeSingle();
    if (connectionError) throw new Error(connectionError.message);
    const rootId = connection?.source_folder_id || "";
    if (!/^[a-zA-Z0-9_-]{10,}$/.test(rootId)) return NextResponse.json({ error: "Paste and save a valid Google Drive folder link first." }, { status: 400 });
    const body = await request.json().catch(() => null) as { folderId?: unknown } | null;
    if (typeof body?.folderId !== "string" || !driveFolderRequestMatchesSaved(body.folderId, rootId)) {
      return NextResponse.json({ error: "The selected Drive folder changed. Save the folder again, then rescan." }, { status: 409 });
    }

    const accessToken = await getGoogleAccessToken(supabase, user.id);
    const rootInfo = await getDriveItem(accessToken, rootId);
    if (rootInfo.mimeType !== DRIVE_FOLDER_MIME) return NextResponse.json({ error: "The saved Google Drive link must point to a folder." }, { status: 422 });
    const root: DriveNode = { ...rootInfo, folderPath: rootInfo.name, children: [] };
    const queue: Array<{ node: DriveNode; depth: number }> = [{ node: root, depth: 0 }];
    const pdfRows: Array<Record<string, unknown>> = [];
    let folderCount = 1;
    let nodeCount = 1;

    while (queue.length) {
      const batch = queue.splice(0, 4);
      const childLists = await Promise.all(batch.map(async ({ node, depth }) => ({ node, depth, items: await listDriveChildren(accessToken, node.id) })));
      for (const { node, depth, items } of childLists) {
        for (const item of items) {
          nodeCount++;
          if (nodeCount > MAX_NODES) throw new Error(`Scan stopped at ${MAX_NODES} items. Split the Drive folder into smaller board folders and scan each one.`);
          const child: DriveNode = { ...item, folderPath: item.mimeType === DRIVE_FOLDER_MIME ? `${node.folderPath}/${item.name}` : node.folderPath };
          node.children ||= [];
          node.children.push(child);
          if (item.mimeType === DRIVE_FOLDER_MIME) {
            folderCount++;
            if (folderCount > MAX_FOLDERS) throw new Error(`Scan stopped at ${MAX_FOLDERS} folders. Scan separate board folders.`);
            if (depth >= MAX_DEPTH) throw new Error(`Folder nesting exceeds the supported ${MAX_DEPTH} levels at ${child.folderPath}.`);
            child.children = [];
            queue.push({ node: child, depth: depth + 1 });
          } else if (item.mimeType === "application/pdf") {
            pdfRows.push({
              owner_id: user.id, drive_file_id: item.id, file_name: item.name,
              mime_type: item.mimeType, size_bytes: item.size ? Number(item.size) : null,
              modified_time: item.modifiedTime || null, web_view_link: item.webViewLink || null,
              folder_path: node.folderPath, drive_folder_id: node.id,
            });
          }
        }
      }
    }

    for (let offset = 0; offset < pdfRows.length; offset += 100) {
      const { error } = await supabase.from("drive_sync_files").upsert(pdfRows.slice(offset, offset + 100), { onConflict: "owner_id,drive_file_id", ignoreDuplicates: false });
      if (error) throw new Error(`Unable to save Drive catalog: ${error.message}. Apply migration 0013_drive_chapter_catalog.sql first.`);
    }

    const fileState = new Map<string, { status: string; storage_path: string | null; chapter_id: string | null }>();
    for (let offset = 0; offset < pdfRows.length; offset += 500) {
      const ids = pdfRows.slice(offset, offset + 500).map((row) => String(row.drive_file_id));
      const { data: states, error } = await supabase.from("drive_sync_files")
        .select("drive_file_id,status,storage_path,chapter_id").eq("owner_id", user.id).in("drive_file_id", ids);
      if (error) throw new Error(`Unable to load Drive import status: ${error.message}`);
      for (const row of states || []) fileState.set(row.drive_file_id, { status: row.status, storage_path: row.storage_path, chapter_id: row.chapter_id });
    }
    function attachImportState(node: DriveNode) {
      const state = fileState.get(node.id);
      if (state) { node.driveStatus = state.status; node.storagePath = state.storage_path || undefined; node.chapterId = state.chapter_id; }
      for (const child of node.children || []) attachImportState(child);
    }
    attachImportState(root);

    const classIds = new Set<string>();
    let subjectCount = 0;
    function inspect(node: DriveNode) {
      const children = node.children || [];
      for (const child of children) {
        if (child.mimeType === DRIVE_FOLDER_MIME && classFolder(child.name)) {
          classIds.add(child.id);
          subjectCount += (child.children || []).filter((item) => item.mimeType === DRIVE_FOLDER_MIME).length;
        }
        if (child.children) inspect(child);
      }
    }
    inspect(root);
    await supabase.from("drive_connections").update({ connection_status: "connected", last_synced_at: new Date().toISOString() })
      .eq("owner_id", user.id).eq("provider", "google_drive");
    return NextResponse.json({
      rootName: rootInfo.name, selectedFolderId: rootId, tree: root, counts: { folders: folderCount, classes: classIds.size, subjects: subjectCount, chapters: pdfRows.length },
      pdfCount: pdfRows.length,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Google Drive scan failed.";
    return NextResponse.json({ error: message }, { status: message.includes("migration 0013") ? 503 : 502 });
  }
}
