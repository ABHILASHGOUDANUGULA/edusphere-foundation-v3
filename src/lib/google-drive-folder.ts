export type ParsedDriveFolder = { id: string; source: "url" | "id" };

const DRIVE_ID_PATTERN = /^[a-zA-Z0-9_-]{10,200}$/;

export function parseDriveFolderSelection(input: string): ParsedDriveFolder {
  const value = input.trim();
  if (!value) throw new Error("Paste a Google Drive folder link or folder ID.");

  if (!/^[a-zA-Z][a-zA-Z\d+.-]*:\/\//.test(value)) {
    if (!DRIVE_ID_PATTERN.test(value)) throw new Error("That does not look like a Google Drive folder ID.");
    return { id: value, source: "id" };
  }

  let url: URL;
  try { url = new URL(value); }
  catch { throw new Error("Paste a complete Google Drive folder URL."); }
  if (url.protocol !== "https:" || !["drive.google.com", "www.drive.google.com"].includes(url.hostname.toLowerCase())) {
    throw new Error("Use a secure Google Drive URL such as https://drive.google.com/drive/folders/…");
  }
  const pathMatch = url.pathname.match(/(?:^|\/)folders\/([a-zA-Z0-9_-]{10,200})(?:\/|$)/);
  const id = pathMatch?.[1] || (url.pathname === "/open" ? url.searchParams.get("id") || "" : "");
  if (!id || !DRIVE_ID_PATTERN.test(id)) {
    throw new Error("This link is not a supported Google Drive folder URL. Open the folder in Drive and copy its folder link.");
  }
  return { id, source: "url" };
}

export function driveFolderRequestMatchesSaved(requestedId: string, savedId: string | null | undefined) {
  return Boolean(savedId) && requestedId === savedId;
}
