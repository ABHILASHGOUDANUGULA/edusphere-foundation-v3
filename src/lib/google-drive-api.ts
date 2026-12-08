import type { SupabaseClient } from "@supabase/supabase-js";
import { decryptGoogleToken } from "@/lib/google-drive";

export const DRIVE_FOLDER_MIME = "application/vnd.google-apps.folder";

export type DriveItem = {
  id: string;
  name: string;
  mimeType: string;
  size?: string;
  modifiedTime?: string;
  webViewLink?: string;
  parents?: string[];
};

async function driveJson<T>(url: URL, accessToken: string): Promise<T> {
  const response = await fetch(url, {
    headers: { Authorization: `Bearer ${accessToken}` },
    cache: "no-store",
    signal: AbortSignal.timeout(45_000),
  });
  const payload = await response.json().catch(() => null);
  if (!response.ok) {
    const message = payload?.error?.message || `Google Drive API returned HTTP ${response.status}.`;
    if (response.status === 401) throw new Error("Google authorization expired. Reconnect your Google account.");
    if (response.status === 403) throw new Error(`Google Drive denied access: ${message}`);
    throw new Error(message);
  }
  return payload as T;
}

export async function getGoogleAccessToken(supabase: SupabaseClient, ownerId: string) {
  const { data: credentials, error } = await supabase.from("drive_oauth_credentials")
    .select("encrypted_refresh_token").eq("owner_id", ownerId).maybeSingle();
  if (error) throw new Error(`Unable to read Google credentials: ${error.message}`);
  if (!credentials?.encrypted_refresh_token) throw new Error("Connect your Google account first.");

  const clientId = process.env.GOOGLE_CLIENT_ID;
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET;
  if (!clientId || !clientSecret) throw new Error("Google OAuth is not configured on the server.");
  const response = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: clientId,
      client_secret: clientSecret,
      refresh_token: decryptGoogleToken(credentials.encrypted_refresh_token),
      grant_type: "refresh_token",
    }),
    cache: "no-store",
    signal: AbortSignal.timeout(30_000),
  });
  const payload = await response.json().catch(() => null);
  if (!response.ok || !payload?.access_token) {
    throw new Error(payload?.error_description || "Google access token refresh failed. Reconnect your account if the refresh token was revoked.");
  }
  return String(payload.access_token);
}

export async function getDriveItem(accessToken: string, fileId: string) {
  const url = new URL(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}`);
  url.searchParams.set("fields", "id,name,mimeType,size,modifiedTime,webViewLink,parents");
  url.searchParams.set("supportsAllDrives", "true");
  return driveJson<DriveItem>(url, accessToken);
}

export async function listDriveChildren(accessToken: string, folderId: string) {
  const items: DriveItem[] = [];
  let pageToken: string | undefined;
  let pages = 0;
  do {
    const url = new URL("https://www.googleapis.com/drive/v3/files");
    url.searchParams.set("q", `'${folderId}' in parents and trashed = false`);
    url.searchParams.set("pageSize", "1000");
    url.searchParams.set("orderBy", "name");
    url.searchParams.set("supportsAllDrives", "true");
    url.searchParams.set("includeItemsFromAllDrives", "true");
    url.searchParams.set("fields", "nextPageToken,files(id,name,mimeType,size,modifiedTime,webViewLink,parents)");
    if (pageToken) url.searchParams.set("pageToken", pageToken);
    const payload = await driveJson<{ files?: DriveItem[]; nextPageToken?: string }>(url, accessToken);
    items.push(...(payload.files || []));
    pageToken = payload.nextPageToken;
    pages++;
    if (pages >= 50 && pageToken) throw new Error("This Drive folder has more than 50,000 direct children. Divide it into smaller class folders and scan each separately.");
  } while (pageToken);
  return items;
}

export async function downloadDrivePdf(accessToken: string, fileId: string) {
  const response = await fetch(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?alt=media&supportsAllDrives=true`, {
    headers: { Authorization: `Bearer ${accessToken}` },
    cache: "no-store",
    signal: AbortSignal.timeout(90_000),
  });
  if (!response.ok) {
    const payload = await response.json().catch(() => null);
    throw new Error(payload?.error?.message || `Google Drive PDF download failed (${response.status}).`);
  }
  const bytes = new Uint8Array(await response.arrayBuffer());
  if (!bytes.length || bytes.length > 20 * 1024 * 1024) throw new Error("PDF is empty or exceeds the 20 MB import limit.");
  if (new TextDecoder().decode(bytes.slice(0, 5)) !== "%PDF-") throw new Error("The Drive file does not contain a valid PDF signature.");
  return bytes;
}


/** Find a child folder by exact name or create it beneath the supplied parent. */
export async function findOrCreateDriveFolder(accessToken: string, parentId: string, name: string) {
  const escapedName = name.replace(/\\/g, "\\\\").replace(/'/g, "\\'");
  const url = new URL("https://www.googleapis.com/drive/v3/files");
  url.searchParams.set("q", `'${parentId}' in parents and name = '${escapedName}' and mimeType = '${DRIVE_FOLDER_MIME}' and trashed = false`);
  url.searchParams.set("pageSize", "100");
  url.searchParams.set("fields", "files(id,name,mimeType)");
  url.searchParams.set("supportsAllDrives", "true");
  url.searchParams.set("includeItemsFromAllDrives", "true");
  const existing = await driveJson<{ files?: DriveItem[] }>(url, accessToken);
  const match = (existing.files || []).find((item) => item.name === name);
  if (match) return match;

  const response = await fetch("https://www.googleapis.com/drive/v3/files?supportsAllDrives=true&fields=id,name,mimeType", {
    method: "POST",
    headers: { Authorization: `Bearer ${accessToken}`, "Content-Type": "application/json" },
    body: JSON.stringify({ name, mimeType: DRIVE_FOLDER_MIME, parents: [parentId] }),
    cache: "no-store",
    signal: AbortSignal.timeout(45_000),
  });
  const payload = await response.json().catch(() => null);
  if (!response.ok || !payload?.id) throw new Error(payload?.error?.message || `Could not create Drive folder ${name}.`);
  return payload as DriveItem;
}

/** Upload a PDF with Drive's resumable protocol (suitable for files above 5 MB). */
export async function uploadDrivePdf(accessToken: string, parentId: string, fileName: string, bytes: Uint8Array) {
  const init = await fetch("https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&supportsAllDrives=true&fields=id,name,mimeType,size,webViewLink,modifiedTime,parents", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json; charset=UTF-8",
      "X-Upload-Content-Type": "application/pdf",
      "X-Upload-Content-Length": String(bytes.byteLength),
    },
    body: JSON.stringify({ name: fileName, mimeType: "application/pdf", parents: [parentId] }),
    cache: "no-store",
    signal: AbortSignal.timeout(45_000),
  });
  if (!init.ok) {
    const payload = await init.json().catch(() => null);
    throw new Error(payload?.error?.message || `Google Drive upload could not be started (${init.status}).`);
  }
  const uploadUrl = init.headers.get("location");
  if (!uploadUrl) throw new Error("Google Drive did not return a resumable upload URL.");
  const uploaded = await fetch(uploadUrl, {
    method: "PUT",
    headers: { "Content-Type": "application/pdf", "Content-Length": String(bytes.byteLength) },
    body: new Blob([bytes.buffer as ArrayBuffer], { type: "application/pdf" }),
    cache: "no-store",
    signal: AbortSignal.timeout(120_000),
  });
  const payload = await uploaded.json().catch(() => null);
  if (!uploaded.ok || !payload?.id) throw new Error(payload?.error?.message || `Google Drive PDF upload failed (${uploaded.status}).`);
  return payload as DriveItem;
}
