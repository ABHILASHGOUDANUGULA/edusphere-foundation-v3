"use client";

import { useEffect, useMemo, useState } from "react";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import { AlertCircle, CheckCircle2, FolderPlus, HardDrive, UploadCloud } from "lucide-react";

const BOARDS = [
  "CBSE", "CISCE / ICSE", "Andhra Pradesh State Board", "Arunachal Pradesh State Board", "Assam State Board",
  "Bihar School Examination Board", "Chhattisgarh Board of Secondary Education", "Goa Board of Secondary and Higher Secondary Education",
  "Gujarat State Board", "Haryana Board of School Education", "Himachal Pradesh Board of School Education", "Jharkhand Academic Council",
  "Karnataka State Board", "Kerala State Board", "Madhya Pradesh Board of Secondary Education", "Maharashtra State Board",
  "Manipur Council of Higher Secondary Education", "Meghalaya Board of School Education", "Mizoram Board of School Education",
  "Nagaland Board of School Education", "Odisha Board of Secondary Education", "Punjab School Education Board",
  "Rajasthan Board of Secondary Education", "Sikkim State Board", "Tamil Nadu State Board", "Telangana State Board",
  "Tripura Board of Secondary Education", "Uttar Pradesh State Board", "Uttarakhand Board of School Education",
  "West Bengal State Board", "Delhi Board of School Education", "Jammu and Kashmir Board", "Puducherry State Board",
  "NIOS", "Cambridge (IGCSE)", "International Baccalaureate (IB)",
];

async function readJson(response: Response) {
  const body = await response.json().catch(() => null);
  if (!response.ok) throw new Error(body?.error || `Request failed (${response.status}).`);
  return body;
}

export default function DriveManualUpload({ onResourcesSaved }: { onResourcesSaved: () => void }) {
  const supabase = useMemo(() => createSupabaseBrowserClient(), []);
  const [userId, setUserId] = useState("");
  const [rootFolderId, setRootFolderId] = useState("");
  const [driveConnected, setDriveConnected] = useState(false);
  const [driveUploadScope, setDriveUploadScope] = useState(false);
  const [classes, setClasses] = useState<string[]>([]);
  const [subjects, setSubjects] = useState<string[]>([]);
  const [board, setBoard] = useState("CBSE");
  const [grade, setGrade] = useState("Class 5");
  const [subject, setSubject] = useState("Mathematics");
  const [chapter, setChapter] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  useEffect(() => {
    if (!supabase) return;
    let alive = true;
    void (async () => {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user || !alive) return;
      setUserId(user.id);
      const [{ data: classRows }, { data: subjectRows }, { data: connection }, { data: credential }] = await Promise.all([
        supabase.from("academic_classes").select("name").order("sort_order"),
        supabase.from("subjects").select("subjects").order("subjects"),
        supabase.from("drive_connections").select("source_folder_id,connection_status").eq("owner_id", user.id).eq("provider", "google_drive").maybeSingle(),
        supabase.from("drive_oauth_credentials").select("scopes").eq("owner_id", user.id).maybeSingle(),
      ]);
      if (!alive) return;
      setClasses([...new Set((classRows || []).map((row) => row.name))]);
      setSubjects([...new Set((subjectRows || []).map((row) => row.subjects))]);
      setRootFolderId(connection?.source_folder_id || "");
      setDriveConnected(connection?.connection_status === "connected");
      setDriveUploadScope(Boolean(credential?.scopes && String(credential.scopes).split(/\s+/).includes("https://www.googleapis.com/auth/drive")));
    })().catch((reason) => { if (alive) setError(reason instanceof Error ? reason.message : "Unable to load the upload workspace."); });
    return () => { alive = false; };
  }, [supabase]);

  async function uploadPdf() {
    if (!file) { setError("Choose a PDF file first."); return; }
    if (!rootFolderId || !driveConnected) { setError("Open the Google Drive tab, connect Google and save your library root folder first."); return; }
    if (!driveUploadScope) { setError("Reconnect Google in the Google Drive tab and approve the new upload and folder-creation permission."); return; }
    if (!board.trim() || !grade.trim() || !subject.trim() || !chapter.trim()) { setError("Enter the board, class, subject and chapter folder names."); return; }
    setBusy(true); setError(""); setNotice("");
    try {
      const form = new FormData();
      form.append("file", file);
      form.append("folderPath", JSON.stringify([board, grade, subject, chapter]));
      const result = await readJson(await fetch("/api/drive/upload", { method: "POST", body: form }));
      setNotice(`Uploaded ${result.file.name} to ${result.folderPath}. Any missing board, class, subject or chapter folders were created automatically.`);
      setFile(null); setChapter("");
      const picker = document.getElementById("manual-drive-pdf") as HTMLInputElement | null;
      if (picker) picker.value = "";
      onResourcesSaved();
    } catch (reason) { setError(reason instanceof Error ? reason.message : "PDF upload failed."); }
    finally { setBusy(false); }
  }

  return <div className="es-page-stack drive-library">
    <div className="es-feature-card es-drive-feature"><div className="es-feature-icon"><FolderPlus size={27}/></div><div><span className="es-badge es-badge-purple">CREATE MANUALLY</span><h2>Upload a PDF and choose exactly where it belongs.</h2><p>Enter a board, class, subject and chapter. EDUSPHERE creates any missing folders inside your saved Google Drive library root.</p></div><span className={`es-badge ${driveConnected && rootFolderId ? "es-badge-success" : "es-badge-warning"}`}>{driveConnected && rootFolderId && driveUploadScope ? "Drive root ready" : "Drive setup required"}</span></div>

    <section className="es-panel"><div className="es-eyebrow">DESTINATION · GOOGLE DRIVE</div><h2>Choose the PDF destination</h2><p className="es-muted">The folder hierarchy is created in this exact order: Board → Class → Subject → Chapter. Type a new name even if it is not already in the suggestion list.</p>
      <div className="dl-upload-grid"><label>Board<input list="manual-drive-boards" value={board} onChange={(event) => setBoard(event.target.value)} placeholder="Choose or type a board"/><datalist id="manual-drive-boards">{BOARDS.map((value) => <option key={value} value={value}/>)}</datalist></label><label>Class<input list="manual-drive-classes" value={grade} onChange={(event) => setGrade(event.target.value)} placeholder="e.g. Class VI"/><datalist id="manual-drive-classes">{classes.map((value) => <option key={value} value={value}/>)}</datalist></label><label>Subject<input list="manual-drive-subjects" value={subject} onChange={(event) => setSubject(event.target.value)} placeholder="e.g. Mathematics"/><datalist id="manual-drive-subjects">{subjects.map((value) => <option key={value} value={value}/>)}</datalist></label><label>Chapter folder<input value={chapter} onChange={(event) => setChapter(event.target.value)} placeholder="e.g. Chapter 1 - Shapes Around Us"/></label></div>
      <div className="dl-path-preview"><HardDrive size={15}/>{["Library root", board || "Board", grade || "Class", subject || "Subject", chapter || "Chapter"].join(" / ")}</div>
      <label className="dl-file-picker" htmlFor="manual-drive-pdf"><UploadCloud size={22}/><span><strong>{file?.name || "Choose a PDF from your computer"}</strong><small>PDF only · Maximum 20 MB · Saved directly to Google Drive</small></span><input id="manual-drive-pdf" type="file" accept="application/pdf,.pdf" onChange={(event) => { const selected = event.target.files?.[0] || null; setError(""); if (selected && selected.size > 20 * 1024 * 1024) { setFile(null); setError("PDF files must be 20 MB or smaller."); if (event.target) event.target.value = ""; } else setFile(selected); }}/></label>
      <div className="dc-actions"><button className="es-primary-button" type="button" onClick={() => void uploadPdf()} disabled={busy || !file || !rootFolderId || !driveConnected || !driveUploadScope || !userId || !board.trim() || !grade.trim() || !subject.trim() || !chapter.trim()}><UploadCloud size={16}/>{busy ? "Uploading…" : "Create missing folders and upload PDF"}</button></div>
      {(!rootFolderId || !driveConnected || !driveUploadScope) && <div className="es-alert es-alert-info"><AlertCircle size={17}/><span>Open the <strong>Google Drive</strong> tab, connect or reconnect your Google account, approve upload permission and save your main library folder.</span></div>}
      {error && <div className="es-alert es-alert-error"><AlertCircle size={17}/><span>{error}</span></div>}
      {notice && <div className="es-alert es-alert-info"><CheckCircle2 size={17}/><span>{notice}</span></div>}
    </section>
  </div>;
}
