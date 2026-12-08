"use client";

import { useEffect, useMemo, useState, type ReactNode } from "react";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import { parseDriveFolderSelection } from "@/lib/google-drive-folder";
import { AlertCircle, CheckCircle2, ExternalLink, FileText, Folder, FolderTree, HardDrive, RefreshCw } from "lucide-react";

type DriveNode = { id: string; name: string; mimeType: string; folderPath: string; size?: string; children?: DriveNode[]; webViewLink?: string };
type CatalogFile = { drive_file_id: string; file_name: string; folder_path: string; status: string; size_bytes: number | null; web_view_link: string | null };
const FOLDER_MIME = "application/vnd.google-apps.folder";

async function readJson(response: Response) {
  const body = await response.json().catch(() => null);
  if (!response.ok) throw new Error(body?.error || `Request failed (${response.status}).`);
  return body;
}

function TreeNode({ node, depth = 0 }: { node: DriveNode; depth?: number }) {
  const isFolder = node.mimeType === FOLDER_MIME;
  return <div className="dl-tree-node" style={{ marginLeft: depth ? 18 : 0 }}>
    {isFolder ? <details open={depth < 2}><summary><Folder size={15}/><strong>{node.name}</strong><span>{node.children?.length || 0} items</span></summary><div className="dl-tree-children">{(node.children || []).map((child) => <TreeNode key={child.id} node={child} depth={depth + 1}/>)}</div></details> : <div className="dl-tree-file"><FileText size={15}/><span>{node.name}</span><small>{node.size ? `${(Number(node.size) / 1024).toFixed(0)} KB` : "PDF"}</small>{node.webViewLink && <a href={node.webViewLink} target="_blank" rel="noreferrer" aria-label={`Open ${node.name} in Google Drive`}><ExternalLink size={13}/></a>}</div>}
  </div>;
}

function Notice({ children, tone = "info" }: { children: ReactNode; tone?: "info" | "error" }) {
  return <div className={`es-alert ${tone === "error" ? "es-alert-error" : "es-alert-info"}`}>{tone === "error" ? <AlertCircle size={17}/> : <CheckCircle2 size={17}/>}<span>{children}</span></div>;
}

export default function DriveCatalog({ onResourcesSaved }: { onResourcesSaved: () => void }) {
  const supabase = useMemo(() => createSupabaseBrowserClient(), []);
  const [userId, setUserId] = useState("");
  const [folderLink, setFolderLink] = useState("");
  const [savedFolderId, setSavedFolderId] = useState("");
  const [resolvedFolder, setResolvedFolder] = useState<{ id: string; name: string } | null>(null);
  const [driveConnected, setDriveConnected] = useState(false);
  const [tree, setTree] = useState<DriveNode | null>(null);
  const [rootName, setRootName] = useState("");
  const [counts, setCounts] = useState({ folders: 0, classes: 0, subjects: 0, chapters: 0 });
  const [catalogFiles, setCatalogFiles] = useState<CatalogFile[]>([]);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  useEffect(() => {
    if (!supabase) return;
    let alive = true;
    void (async () => {
      const { data: { user } } = await supabase.auth.getUser();
      if (!alive || !user) return;
      setUserId(user.id);
      const [{ data: connection }, { data: credential }] = await Promise.all([
        supabase.from("drive_connections").select("source_folder_id,connection_status").eq("owner_id", user.id).eq("provider", "google_drive").maybeSingle(),
        supabase.from("drive_oauth_credentials").select("scopes").eq("owner_id", user.id).maybeSingle(),
      ]);
      if (!alive) return;
      setFolderLink(connection?.source_folder_id || "");
      setSavedFolderId(connection?.source_folder_id || "");
      setDriveConnected(connection?.connection_status === "connected");
      if (credential?.scopes && !String(credential.scopes).split(/\s+/).includes("https://www.googleapis.com/auth/drive")) setNotice("Google Drive was previously connected with read-only access. Reconnect Google to enable PDF uploads and folder creation.");
      if (connection?.source_folder_id && connection?.connection_status === "connected") {
        const [{ data: indexedFiles }, scanResponse] = await Promise.all([
          supabase.from("drive_sync_files").select("drive_file_id,file_name,folder_path,status,size_bytes,web_view_link").eq("owner_id", user.id).eq("mime_type", "application/pdf").order("file_name"),
          fetch("/api/drive/catalog", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ folderId: connection.source_folder_id }) }),
        ]);
        if (!alive) return;
        setCatalogFiles((indexedFiles || []) as CatalogFile[]);
        if (scanResponse.ok) {
          const result = await scanResponse.json();
          setTree(result.tree); setRootName(result.rootName); setCounts(result.counts);
          onResourcesSaved();
        }
      }
    })().catch((reason) => { if (alive) setError(reason instanceof Error ? reason.message : "Unable to load Drive settings."); });
    return () => { alive = false; };
  }, [supabase, onResourcesSaved]);

  async function loadCatalogFiles() {
    if (!supabase || !userId) return;
    const { data, error: queryError } = await supabase.from("drive_sync_files")
      .select("drive_file_id,file_name,folder_path,status,size_bytes,web_view_link")
      .eq("owner_id", userId).eq("mime_type", "application/pdf").order("file_name");
    if (!queryError) setCatalogFiles((data || []) as CatalogFile[]);
  }

  async function reviewFolder() {
    let folderId = "";
    try { folderId = parseDriveFolderSelection(folderLink).id; }
    catch (reason) { setError(reason instanceof Error ? reason.message : "Enter a valid Google Drive folder link."); return; }
    setBusy(true); setError(""); setNotice(""); setProgress("Checking folder access…"); setResolvedFolder(null);
    try {
      if (!driveConnected) throw new Error("Connect your Google account first.");
      const result = await readJson(await fetch("/api/drive/resolve", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ folderId }) }));
      setResolvedFolder({ id: result.folderId, name: result.folderName });
      setNotice(`Folder verified: ${result.folderName}. Confirm to save it as your library root.`);
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Unable to verify folder."); }
    finally { setBusy(false); setProgress(""); }
  }

  async function scanFolder(folderId = savedFolderId) {
    if (!folderId || !supabase || !userId) return;
    setBusy(true); setError(""); setProgress("Reading board, class, subject and chapter folders from Google Drive…");
    try {
      const result = await readJson(await fetch("/api/drive/catalog", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ folderId }) }));
      setTree(result.tree); setRootName(result.rootName); setCounts(result.counts);
      await loadCatalogFiles();
      onResourcesSaved();
      setNotice(`Library refreshed: ${result.counts.folders} folders and ${result.counts.chapters} PDF files found.`);
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Unable to scan the Drive library."); }
    finally { setBusy(false); setProgress(""); }
  }

  async function saveRootAndScan() {
    if (!supabase || !userId || !resolvedFolder) return;
    setBusy(true); setError(""); setProgress("Saving your library root…");
    try {
      const { error: saveError } = await supabase.from("drive_connections").upsert({ owner_id: userId, provider: "google_drive", source_folder_id: resolvedFolder.id, connection_status: "connected", updated_at: new Date().toISOString() }, { onConflict: "owner_id,provider" });
      if (saveError) throw new Error(saveError.message);
      setSavedFolderId(resolvedFolder.id); setFolderLink(resolvedFolder.id);
      await scanFolder(resolvedFolder.id);
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Unable to save the Drive root."); }
    finally { setBusy(false); setProgress(""); }
  }

  return <div className="es-page-stack drive-library">
    <div className="es-feature-card es-drive-feature"><div className="es-feature-icon"><HardDrive size={27}/></div><div><span className="es-badge es-badge-purple">GOOGLE DRIVE LIBRARY</span><h2>Your PDFs stay organised in your own Google Drive.</h2><p>Connect one root folder. EDUSPHERE mirrors the board → class → subject → chapter hierarchy. Use the separate Create Manually tab to upload PDFs and create missing folders.</p></div><span className={`es-badge ${driveConnected ? "es-badge-success" : "es-badge-warning"}`}>{driveConnected ? "Google connected" : "Connect required"}</span></div>

    <section className="es-panel"><div className="es-eyebrow">STEP 1 · CONNECT GOOGLE DRIVE</div><h2>Choose the main library folder</h2><p className="es-muted">Create a folder in Google Drive (for example, EDUSPHERE Library), copy its folder link and connect your Google account.</p><label className="es-field-label">Google Drive folder URL or ID<input value={folderLink} onChange={(event) => { setFolderLink(event.target.value); setResolvedFolder(null); }} placeholder="https://drive.google.com/drive/folders/…"/></label>
      <div className="dc-actions"><a className="es-primary-button" href="/api/drive/connect"><ExternalLink size={15}/> {driveConnected ? "Reconnect Google with upload access" : "Connect Google account"}</a><button type="button" className="es-secondary-button" onClick={() => void reviewFolder()} disabled={busy || !driveConnected}><FolderTree size={15}/> Verify folder</button>{resolvedFolder && <button type="button" className="es-primary-button" onClick={() => void saveRootAndScan()} disabled={busy}>Save root and scan</button>}{savedFolderId && <button type="button" className="es-secondary-button" onClick={() => void scanFolder()} disabled={busy}><RefreshCw size={15}/> Refresh library</button>}</div>
      {savedFolderId && <p className="dc-progress">Saved root folder ID: <code>{savedFolderId}</code></p>}
      {resolvedFolder && <Notice>Verified folder: <strong>{resolvedFolder.name}</strong>. Confirm to use this as the library root.</Notice>}
    </section>

    {(progress || error || notice) && <section>{progress && <p className="dc-progress"><RefreshCw size={15} className="es-spin"/>{progress}</p>}{error && <Notice tone="error">{error}</Notice>}{notice && !error && <Notice>{notice}</Notice>}</section>}

    <section className="es-panel"><div className="es-panel-heading"><div><div className="es-eyebrow">STEP 2 · DRIVE FOLDER EXPLORER</div><h2>{rootName || "Your Google Drive library"}</h2><p>Folder names are shown in their original Drive hierarchy. This tab stores and organises source PDFs only.</p></div><span className="es-badge es-badge-blue">{catalogFiles.length} indexed PDFs</span></div>
      <div className="dc-counts"><div><strong>{counts.folders}</strong><span>Folders</span></div><div><strong>{counts.classes}</strong><span>Class folders</span></div><div><strong>{counts.subjects}</strong><span>Subject folders</span></div><div><strong>{counts.chapters}</strong><span>PDF files</span></div></div>
      {tree ? <div className="dl-tree-root"><TreeNode node={tree}/></div> : <div className="es-empty-state es-empty-compact"><div className="es-empty-icon"><FolderTree size={24}/></div><h2>Connect and scan your Drive folder</h2><p>Your board, class, subject and chapter folder structure will appear here.</p></div>}
      {catalogFiles.length > 0 && <div className="dl-index-list"><h3>PDF index</h3>{catalogFiles.map((item) => <div key={item.drive_file_id}><FileText size={15}/><span><strong>{item.file_name}</strong><small>{item.folder_path}</small></span><span className="es-badge es-badge-neutral">{item.status}</span>{item.web_view_link && <a href={item.web_view_link} target="_blank" rel="noreferrer"><ExternalLink size={14}/></a>}</div>)}</div>}
    </section>
  </div>;
}
