"use client";

import { useEffect, useMemo, useState } from "react";
import type { ReactNode } from "react";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import { savePowerPointArtifact } from "@/lib/presentation-client";
import { parseDriveFolderSelection } from "@/lib/google-drive-folder";
import { AlertCircle, CheckCircle2, ExternalLink, FolderTree, RefreshCw, Sparkles } from "lucide-react";

type AcademicClass = { id: string; name: string; sort_order: number };
type AcademicSubject = { id: string; class_id: string; subjects: string };
type ResourceType = "Lesson Plan" | "Worksheet" | "Student Notes" | "Assessment" | "Learning Game" | "Mind Map" | "Presentation" | "Teaching Aid" | "Interactive Worksheet" | "MCQ";
type DriveNode = {
  id: string; name: string; mimeType: string; folderPath: string; size?: string;
  children?: DriveNode[]; driveStatus?: string; storagePath?: string; chapterId?: string | null;
};
type ChapterGroup = { key: string; classFolder: string; subjectFolder: string; chapter: string; files: DriveNode[] };
type Mapping = { classId: string; subjectId: string; curriculum: string; chapter: string };
type ImportedFile = { driveFileId: string; fileName: string; storagePath?: string; error?: string };

const RESOURCE_TYPES: ResourceType[] = ["Lesson Plan", "Worksheet", "Student Notes", "Assessment", "Learning Game", "Mind Map", "Presentation", "Teaching Aid", "Interactive Worksheet", "MCQ"];
const PDF_MIME = "application/pdf";
const tidy = (value: string) => value.trim().toLocaleLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
const classPattern = /^(?:class|grade)\s*[-_]?\s*(?:\d{1,2}|[ivx]{1,5})$/i;

function AppBadge({ children, tone = "neutral" }: { children: ReactNode; tone?: "neutral" | "success" | "warning" | "purple" }) {
  return <span className={`es-badge es-badge-${tone}`}>{children}</span>;
}

function subjectMatch(folder: string, subject: string) {
  const left = tidy(folder).replace(/\bmaths\b/g, "mathematics").replace(/\bphy\b/g, "physics");
  const right = tidy(subject).replace(/\bmaths\b/g, "mathematics").replace(/\bphy\b/g, "physics");
  return left === right;
}

function makeChapterGroups(root: DriveNode | null): ChapterGroup[] {
  if (!root) return [];
  const groups = new Map<string, ChapterGroup>();
  function visit(node: DriveNode) {
    if (node.mimeType === PDF_MIME) {
      const parts = node.folderPath.split("/").filter(Boolean).slice(1);
      const classIndex = parts.findIndex((part) => classPattern.test(part) || /^\d{1,2}$/.test(part));
      const classFolder = classIndex >= 0 ? parts[classIndex] : "";
      const subjectFolder = classIndex >= 0 ? parts[classIndex + 1] || "" : parts[0] || "";
      const chapterFolders = classIndex >= 0 ? parts.slice(classIndex + 2) : parts.slice(1);
      const fileChapter = node.name.replace(/\.pdf$/i, "").replace(/[_-]+/g, " ").trim();
      const chapter = chapterFolders.length ? chapterFolders.join(" / ") : fileChapter;
      const key = `${classFolder}\u0000${subjectFolder}\u0000${chapter}`;
      const group = groups.get(key) || { key, classFolder, subjectFolder, chapter, files: [] };
      group.files.push(node); groups.set(key, group);
    }
    for (const child of node.children || []) visit(child);
  }
  visit(root);
  return [...groups.values()].sort((a, b) => a.classFolder.localeCompare(b.classFolder, undefined, { numeric: true }) || a.subjectFolder.localeCompare(b.subjectFolder) || a.chapter.localeCompare(b.chapter, undefined, { numeric: true }));
}

async function readJson(response: Response) {
  const body = await response.json().catch(() => null);
  if (!response.ok) throw new Error(body?.error || `Request failed (${response.status}).`);
  return body;
}

export default function DriveCatalog({ onResourcesSaved }: { onResourcesSaved: () => void }) {
  const supabase = useMemo(() => createSupabaseBrowserClient(), []);
  const [folderLink, setFolderLink] = useState("");
  const [savedFolderId, setSavedFolderId] = useState("");
  const [resolvedFolder, setResolvedFolder] = useState<{ id: string; name: string } | null>(null);
  const [driveConnected, setDriveConnected] = useState(false);
  const [userId, setUserId] = useState("");
  const [classes, setClasses] = useState<AcademicClass[]>([]);
  const [subjects, setSubjects] = useState<AcademicSubject[]>([]);
  const [curricula, setCurricula] = useState<string[]>(["NCERT / CBSE", "Telangana State Board", "ICSE", "Custom curriculum"]);
  const [rootName, setRootName] = useState("");
  const [tree, setTree] = useState<DriveNode | null>(null);
  const [counts, setCounts] = useState({ folders: 0, classes: 0, subjects: 0, chapters: 0 });
  const [selectedFileIds, setSelectedFileIds] = useState<Set<string>>(new Set());
  const [resourceTypes, setResourceTypes] = useState<ResourceType[]>([...RESOURCE_TYPES]);
  const [mappings, setMappings] = useState<Record<string, Mapping>>({});
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  useEffect(() => {
    if (!supabase) return;
    let active = true;
    void (async () => {
      const { data: { user } } = await supabase.auth.getUser();
      if (!active || !user) return;
      setUserId(user.id);
      const [{ data: classRows }, { data: subjectRows }, { data: curriculumRows }, { data: connection }] = await Promise.all([
        supabase.from("academic_classes").select("id,name,sort_order").order("sort_order"),
        supabase.from("subjects").select("id,class_id,subjects").order("subjects"),
        supabase.from("curricula").select("name,board_name").eq("is_active", true),
        supabase.from("drive_connections").select("source_folder_id,connection_status").eq("owner_id", user.id).eq("provider", "google_drive").maybeSingle(),
      ]);
      if (!active) return;
      setClasses(classRows || []); setSubjects(subjectRows || []);
      const boardNames = (curriculumRows || []).map((row) => row.board_name || row.name).filter(Boolean);
      if (boardNames.length) setCurricula([...new Set(boardNames)]);
      setFolderLink(connection?.source_folder_id || "");
      setSavedFolderId(connection?.source_folder_id || "");
      setDriveConnected(connection?.connection_status === "connected");
    })().catch((reason) => { if (active) setError(reason instanceof Error ? reason.message : "Unable to load Drive setup."); });
    return () => { active = false; };
  }, [supabase]);

  const groups = useMemo(() => makeChapterGroups(tree), [tree]);
  const classFolders = [...new Set(groups.map((group) => group.classFolder || "Unmapped class"))];

  function inferredMapping(group: ChapterGroup): Mapping {
    const matchedClass = classes.find((row) => subjectMatch(group.classFolder, row.name));
    const matchedSubject = subjects.find((row) => row.class_id === matchedClass?.id && subjectMatch(group.subjectFolder, row.subjects));
    const board = rootName.toLocaleLowerCase() === "ncert" ? "NCERT / CBSE" : curricula.find((item) => subjectMatch(rootName, item)) || curricula[0] || rootName;
    return { classId: matchedClass?.id || "", subjectId: matchedSubject?.id || "", curriculum: board, chapter: group.chapter };
  }
  function groupMapping(group: ChapterGroup) { return mappings[group.key] || inferredMapping(group); }
  function updateMapping(group: ChapterGroup, change: Partial<Mapping>) {
    setMappings((current) => ({ ...current, [group.key]: { ...groupMapping(group), ...change } }));
  }
  function toggleFiles(fileIds: string[]) {
    setSelectedFileIds((current) => {
      const next = new Set(current);
      const select = !fileIds.every((id) => next.has(id));
      fileIds.forEach((id) => select ? next.add(id) : next.delete(id));
      return next;
    });
  }
  function toggleResource(type: ResourceType) {
    setResourceTypes((current) => current.includes(type) ? current.filter((item) => item !== type) : [...current, type]);
  }

  async function resolveFolder() {
    if (!supabase || !userId) { setError("Sign in to connect a Google Drive folder."); return; }
    let folderId: string;
    try { folderId = parseDriveFolderSelection(folderLink).id; }
    catch (reason) { setResolvedFolder(null); setError(reason instanceof Error ? reason.message : "Paste a supported Google Drive folder link."); return; }
    setBusy(true); setError(""); setNotice(""); setProgress("Checking folder access and name…"); setResolvedFolder(null);
    try {
      if (!driveConnected) throw new Error("Connect your Google account before reviewing folder access.");
      const result = await readJson(await fetch("/api/drive/resolve", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ folderId }) }));
      setResolvedFolder({ id: result.folderId, name: result.folderName });
      setNotice(`Folder verified: ${result.folderName} (${result.folderId}). Review it, then confirm the scan.`);
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Unable to verify the Drive folder."); }
    finally { setBusy(false); setProgress(""); }
  }

  async function saveAndScan() {
    if (!supabase || !userId || !resolvedFolder) { setError("Review and verify the Drive folder before scanning."); return; }
    let folderId: string;
    try { folderId = parseDriveFolderSelection(folderLink).id; }
    catch (reason) { setResolvedFolder(null); setError(reason instanceof Error ? reason.message : "Paste a supported Google Drive folder link."); return; }
    if (folderId !== resolvedFolder.id) { setResolvedFolder(null); setError("The folder link changed after review. Verify it again before scanning."); return; }
    setBusy(true); setError(""); setNotice(""); setProgress(`Saving and scanning ${resolvedFolder.name} (${resolvedFolder.id})…`);
    setTree(null); setRootName(""); setCounts({ folders: 0, classes: 0, subjects: 0, chapters: 0 }); setSelectedFileIds(new Set());
    try {
      const { error: saveError } = await supabase.from("drive_connections").upsert({ owner_id: userId, provider: "google_drive", source_folder_id: folderId, connection_status: "connected", updated_at: new Date().toISOString() }, { onConflict: "owner_id,provider" });
      if (saveError) throw new Error(`Could not save the Drive folder: ${saveError.message}`);
      setFolderLink(folderId); setSavedFolderId(folderId);
      const result = await readJson(await fetch("/api/drive/catalog", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ folderId }) }));
      setRootName(result.rootName); setTree(result.tree); setCounts(result.counts);
      setSelectedFileIds(new Set()); setMappings({});
      setNotice(`Scanned ${result.counts.classes} class folders, ${result.counts.subjects} subject folders and ${result.counts.chapters} chapter PDFs.`);
      if (!result.counts.chapters) setNotice("The folder is readable, but no PDFs were found. Put chapter PDFs inside class and subject folders, then scan again.");
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Google Drive scan failed."); }
    finally { setBusy(false); setProgress(""); }
  }

  async function importPdfs(fileIds: string[]) {
    const imported = new Map<string, ImportedFile>();
    // Keep each request short enough for serverless runtimes; imports are resumable.
    for (let start = 0; start < fileIds.length; start += 1) {
      const chunk = fileIds.slice(start, start + 1);
      const result = await readJson(await fetch("/api/drive/import", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ fileIds: chunk }) }));
      for (const item of result.results as ImportedFile[]) imported.set(item.driveFileId, item);
    }
    return imported;
  }

  async function extractPdf(file: DriveNode, storagePath: string) {
    if (!supabase) throw new Error("Supabase client is unavailable.");
    const { data: blob, error: downloadError } = await supabase.storage.from("source-pdfs").download(storagePath);
    if (downloadError || !blob) throw new Error(`Unable to open ${file.name}: ${downloadError?.message || "File not found"}`);
    const form = new FormData();
    form.append("file", new File([blob], file.name, { type: PDF_MIME }));
    const result = await readJson(await fetch("/api/documents/analyze", { method: "POST", body: form }));
    if (!result.extractedText?.trim()) throw new Error(`${file.name} did not contain readable text. Check scanned pages or run OCR manually.`);
    return { text: String(result.extractedText), pageCount: Number(result.pageCount || 0), size: blob.size };
  }

  async function findOrCreateChapter(mapping: Mapping) {
    if (!supabase || !userId) throw new Error("Sign in again before processing chapters.");
    const subject = subjects.find((item) => item.id === mapping.subjectId);
    const grade = classes.find((item) => item.id === mapping.classId);
    if (!grade || !subject || subject.class_id !== grade.id) throw new Error("Select a valid class and a subject that belongs to that class.");
    const query = await supabase.from("chapters").select("id,extracted_content")
      .eq("owner_id", userId).eq("class_id", grade.id).eq("subject_id", subject.id)
      .eq("lesson_name", mapping.chapter.trim()).eq("curriculum", mapping.curriculum).limit(1).maybeSingle();
    if (query.error) throw new Error(`Unable to check the chapter catalog: ${query.error.message}`);
    if (query.data) return { id: query.data.id as string, existingText: String(query.data.extracted_content || ""), grade: grade.name, subject: subject.subjects };
    const { data, error: insertError } = await supabase.from("chapters").insert({
      owner_id: userId, class_id: grade.id, subject_id: subject.id, lesson_number: "",
      lesson_name: mapping.chapter.trim(), curriculum: mapping.curriculum,
      source_type: "google_drive", processing_status: "pending",
    }).select("id,extracted_content").single();
    if (insertError || !data) throw new Error(insertError?.code === "42501"
      ? "Chapter write access is missing. Apply supabase/migrations/0010_chapter_owner_access.sql."
      : `Could not create the chapter: ${insertError?.message || "No chapter returned"}`);
    return { id: data.id as string, existingText: "", grade: grade.name, subject: subject.subjects };
  }

  async function generateChapterResources(chapterId: string, mapping: Mapping, grade: string, subject: string, extractedText: string, typesToGenerate: ResourceType[]) {
    if (!supabase || !userId) throw new Error("Sign in again before generating resources.");
    const failures: string[] = [];
    const { data: existingDrafts, error: existingDraftsError } = await supabase.from("chapter_resource_drafts")
      .select("resource_type").eq("owner_id", userId).eq("chapter_id", chapterId);
    if (existingDraftsError) throw new Error(`Unable to check existing chapter resources: ${existingDraftsError.message}`);
    const existingTypes = new Set((existingDrafts || []).map((item) => item.resource_type));
    let skipped = 0;
    let generated = 0;
    for (const type of typesToGenerate) {
      if (existingTypes.has(type)) { skipped++; continue; }
      const jobId = crypto.randomUUID();
      setProgress(`${mapping.chapter} · creating ${type}…`);
      const { data: job, error: jobError } = await supabase.from("generation_jobs").insert({
        id: jobId, owner_id: userId, chapter_id: chapterId, resource_type: type, status: "processing", attempts: 1,
        input_data: { source: "google_drive", curriculum: mapping.curriculum, grade, subject, chapter: mapping.chapter },
      }).select("id").single();
      if (jobError || !job) { failures.push(`${type}: ${jobError?.message || "generation job could not be saved"}`); continue; }
      try {
        const response = await fetch("/api/ai/generate", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({
          resourceType: type, curriculum: mapping.curriculum, grade, subject, chapter: mapping.chapter,
          extractedText: extractedText.slice(0, 120_000), language: "English", duration: "40 minutes",
          requirements: "Use this chapter's extracted source as the factual source. Do not invent textbook details. Prepare a complete teacher-review draft.",
        }) });
        const result = await response.json().catch(() => null);
        if (!response.ok || !result?.success || typeof result.content !== "string") throw new Error(result?.error || `AI returned HTTP ${response.status}`);
        const title = `${mapping.chapter} - ${type}`;
        const { data: saved, error: saveError } = await supabase.from("chapter_resource_drafts").insert({
          owner_id: userId, chapter_id: chapterId, curriculum: mapping.curriculum, grade, subject,
          chapter: mapping.chapter, title, resource_type: type,
          description: `AI-generated ${type} from the selected Google Drive chapter PDF`, content: result.content,
        }).select("id").single();
        if (saveError || !saved) throw new Error(saveError?.code === "42501" ? "Draft write access is missing. Apply migration 0011_teacher_resource_access.sql." : saveError?.message || "Draft was not saved.");
        const { error: jobUpdateError } = await supabase.from("generation_jobs").update({ status: "completed", output_data: { draft_id: saved.id, title }, completed_at: new Date().toISOString(), updated_at: new Date().toISOString() }).eq("id", job.id).eq("owner_id", userId);
        if (jobUpdateError) failures.push(`${type}: draft saved, but job status update failed: ${jobUpdateError.message}`);
        generated++;
        if (type === "Presentation") {
          try { await savePowerPointArtifact({ supabase, ownerId: userId, chapterId, draftId: saved.id, title, content: result.content, curriculum: mapping.curriculum, grade, subject, chapter: mapping.chapter }); }
          catch (artifactError) { failures.push(`${type}: draft saved, but PowerPoint attachment failed: ${artifactError instanceof Error ? artifactError.message : "unknown error"}`); }
        }
      } catch (reason) {
        const message = reason instanceof Error ? reason.message : "Generation failed.";
        await supabase.from("generation_jobs").update({ status: "failed", error_message: message, completed_at: new Date().toISOString(), updated_at: new Date().toISOString() }).eq("id", job.id).eq("owner_id", userId);
        failures.push(`${type}: ${message}`);
      }
    }
    return { failures, skipped, generated };
  }

  async function generateSelected() {
    if (!supabase || !userId) { setError("Sign in to process the selected Drive chapters."); return; }
    const chosen = groups.filter((group) => group.files.some((file) => selectedFileIds.has(file.id)));
    const work = chosen.map((group) => ({ group, mapping: groupMapping(group), files: group.files.filter((file) => selectedFileIds.has(file.id)) }));
    const typesToGenerate = [...resourceTypes];
    if (!chosen.length) { setError("Tick at least one chapter PDF."); return; }
    if (!resourceTypes.length) { setError("Select at least one resource type to generate."); return; }
    setBusy(true); setError(""); setNotice("");
    const imported = new Map<string, ImportedFile>();
    const failures: string[] = [];
    const notes: string[] = [];
    try {
      const chosenIds = work.flatMap((item) => item.files.map((file) => file.id));
      setProgress(`Importing ${chosenIds.length} selected PDFs from Drive…`);
      const importResults = await importPdfs(chosenIds);
      importResults.forEach((item, id) => imported.set(id, item));

      let completed = 0;
      for (const { group, mapping, files } of work) {
        if (!mapping.classId || !mapping.subjectId || !mapping.chapter.trim() || !mapping.curriculum) {
          failures.push(`${group.chapter}: choose its board, class and subject before generation.`); continue;
        }
        const linkedChapterIds = [...new Set(files.map((file) => file.chapterId).filter((id): id is string => Boolean(id)))];
        if (linkedChapterIds.length > 1) { failures.push(`${group.chapter}: selected PDFs are already linked to different chapters.`); continue; }
        let chapterId = linkedChapterIds[0] || "";
        let extractedText = "";
        if (chapterId) {
          const { data: existingChapter, error: chapterLoadError } = await supabase.from("chapters").select("extracted_content,class_id,subject_id,lesson_name,curriculum").eq("id", chapterId).eq("owner_id", userId).maybeSingle();
          if (chapterLoadError || !existingChapter) { failures.push(`${group.chapter}: linked chapter could not be loaded.`); continue; }
          if (existingChapter.class_id !== mapping.classId || existingChapter.subject_id !== mapping.subjectId || existingChapter.lesson_name !== mapping.chapter || existingChapter.curriculum !== mapping.curriculum) {
            chapterId = "";
          } else extractedText = String(existingChapter.extracted_content || "");
        }
        const newExtractions: Array<{ file: DriveNode; storagePath: string; text: string; pageCount: number; size: number }> = [];
        for (const file of files) {
          if (file.driveStatus === "processed" && file.chapterId === chapterId && chapterId) continue;
          const importedFile = imported.get(file.id);
          if (!importedFile?.storagePath) { failures.push(`${file.name}: ${importedFile?.error || "Drive import failed."}`); continue; }
          try {
            setProgress(`${group.chapter} · extracting ${file.name}…`);
            const text = await extractPdf(file, importedFile.storagePath);
            newExtractions.push({ file, storagePath: importedFile.storagePath, ...text });
          } catch (reason) { failures.push(`${file.name}: ${reason instanceof Error ? reason.message : "PDF extraction failed."}`); }
        }
        if (!chapterId && !newExtractions.length) continue;
        let grade = classes.find((item) => item.id === mapping.classId)?.name || "";
        let subject = subjects.find((item) => item.id === mapping.subjectId)?.subjects || "";
        if (!chapterId) {
          const created = await findOrCreateChapter(mapping);
          chapterId = created.id; extractedText = created.existingText; grade = created.grade; subject = created.subject;
        }
        for (const extraction of newExtractions) {
          const marker = `--- Drive source ${extraction.file.id}: ${extraction.file.name} ---`;
          if (!extractedText.includes(marker)) {
            const remaining = 300_000 - extractedText.length - marker.length - 2;
            if (remaining <= 0) { failures.push(`${extraction.file.name}: the chapter text reached the 300,000 character storage limit.`); continue; }
            extractedText = [extractedText, marker, extraction.text.slice(0, remaining)].filter(Boolean).join("\n\n");
          }
        }
        if (!extractedText.trim()) { failures.push(`${group.chapter}: no readable chapter text is available.`); continue; }
        const { error: chapterUpdateError } = await supabase.from("chapters").update({ extracted_content: extractedText.slice(0, 300_000), processing_status: "completed", updated_at: new Date().toISOString() }).eq("id", chapterId).eq("owner_id", userId);
        if (chapterUpdateError) { failures.push(`${group.chapter}: extracted text could not be saved: ${chapterUpdateError.message}`); continue; }
        for (const extraction of newExtractions) {
          const { data: existingFile, error: existingFileError } = await supabase.from("chapter_files").select("id").eq("owner_id", userId).eq("chapter_id", chapterId).eq("storage_path", extraction.storagePath).limit(1).maybeSingle();
          if (existingFileError) { failures.push(`${extraction.file.name}: could not check the chapter file record: ${existingFileError.message}`); continue; }
          if (!existingFile) {
            const { error: fileError } = await supabase.from("chapter_files").insert({
              owner_id: userId, chapter_id: chapterId, file_name: extraction.file.name,
              storage_path: extraction.storagePath, mime_type: PDF_MIME, file_size: extraction.size,
              extraction_status: "completed",
            });
            if (fileError) { failures.push(`${extraction.file.name}: chapter text was saved, but the PDF could not be attached: ${fileError.message}`); continue; }
          }
          const { error: driveUpdateError } = await supabase.from("drive_sync_files").update({ status: "processed", chapter_id: chapterId, storage_path: extraction.storagePath, imported_at: new Date().toISOString(), error_message: null }).eq("owner_id", userId).eq("drive_file_id", extraction.file.id);
          if (driveUpdateError) failures.push(`${extraction.file.name}: chapter saved but Drive tracking update failed: ${driveUpdateError.message}`);
        }
        const resourceResult = await generateChapterResources(chapterId, mapping, grade, subject, extractedText, typesToGenerate);
        failures.push(...resourceResult.failures.map((message) => `${group.chapter} - ${message}`));
        if (resourceResult.skipped) notes.push(`${group.chapter}: kept ${resourceResult.skipped} resource type(s) that were already saved; created ${resourceResult.generated} new type(s).`);
        completed++;
      }
      onResourcesSaved();
      setNotice(`${completed} selected chapter${completed === 1 ? "" : "s"} processed. ${failures.length ? `${failures.length} item(s) need attention.` : `Generated the requested resources for every chapter.`}${notes.length ? ` ${notes.join(" ")}` : ""}`);
      if (failures.length) setError(failures.join("\n"));
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Drive batch processing failed."); }
    finally { setBusy(false); setProgress(""); }
  }

  const allFileIds = groups.flatMap((group) => group.files.map((file) => file.id));
  return <div className="es-page-stack dc-workflow">
    <div className="es-feature-card es-drive-feature"><div className="es-feature-icon"><FolderTree size={28}/></div><div><AppBadge tone="purple">NCERT DRIVE WORKFLOW</AppBadge><h2>Scan a board folder, select chapters and generate chapter resources.</h2><p>EDUSPHERE reads nested class and subject folders, extracts each selected chapter PDF and saves generated drafts into that chapter.</p></div><div className="es-feature-status"><AppBadge tone={driveConnected ? "success" : "warning"}>{driveConnected ? "Google connected" : "Connect required"}</AppBadge></div></div>
    <section className="es-panel"><div className="es-eyebrow">1 · CONNECT YOUR BOARD FOLDER</div><h2>Paste the NCERT or board folder link</h2><p className="es-muted">The connected Google account must be able to open this folder and its chapter PDFs.</p><label className="es-field-label">Google Drive folder URL or ID<input value={folderLink} onChange={(event) => { setFolderLink(event.target.value); setResolvedFolder(null); }} placeholder="https://drive.google.com/drive/folders/..."/></label>{savedFolderId && <p className="dc-progress">Currently saved folder ID: <code>{savedFolderId}</code></p>}{resolvedFolder && <div className="es-alert es-alert-info" role="status"><CheckCircle2 size={17}/><span>Selected folder: <strong>{resolvedFolder.name}</strong><br/>Folder ID: <code>{resolvedFolder.id}</code>. Confirm below to replace the saved selection and scan this folder.</span></div>}<div className="dc-actions"><button className="es-primary-button" type="button" onClick={() => void resolveFolder()} disabled={busy || !userId}><FolderTree size={16}/> {busy ? "Checking folder…" : "Review selected folder"}</button>{resolvedFolder && <button className="es-primary-button" type="button" onClick={() => void saveAndScan()} disabled={busy}><RefreshCw size={15}/> Confirm and scan {resolvedFolder.name}</button>}<a className="es-secondary-button" href="/api/drive/connect"><ExternalLink size={15}/>{driveConnected ? "Reconnect Google" : "Connect Google account"}</a>{tree && resolvedFolder && <button className="es-secondary-button" type="button" onClick={() => void saveAndScan()} disabled={busy}><RefreshCw size={15}/> Rescan folder</button>}</div>
      {progress && <p className="dc-progress" role="status"><RefreshCw size={15} className="es-spin"/>{progress}</p>}{error && <pre className="es-alert es-alert-error"><AlertCircle size={17}/>{error}</pre>}{notice && <p className="es-alert es-alert-info"><CheckCircle2 size={17}/>{notice}</p>}
    </section>
    {tree && <>
      <section className="es-panel"><div className="es-panel-heading"><div><div className="es-eyebrow">2 · REVIEW FOLDER STRUCTURE</div><h2>{rootName} · catalog overview</h2><p>PDF filenames become chapter names. Confirm the board, class and subject for each chapter before importing.</p></div><button type="button" className="es-secondary-button" onClick={() => toggleFiles(allFileIds)}>{allFileIds.length && allFileIds.every((id) => selectedFileIds.has(id)) ? "Clear all chapters" : `Select all ${allFileIds.length} chapters`}</button></div>
        <div className="dc-counts"><div><strong>{counts.folders}</strong><span>Folders found</span></div><div><strong>{counts.classes}</strong><span>Class folders</span></div><div><strong>{counts.subjects}</strong><span>Subject folders</span></div><div><strong>{counts.chapters}</strong><span>Chapter PDFs</span></div></div>
        {!groups.length && <p className="es-muted">No chapter PDFs were found inside this folder.</p>}
        <div className="dc-class-list">{classFolders.map((classFolder) => {
          const classGroups = groups.filter((group) => (group.classFolder || "Unmapped class") === classFolder);
          const classFileIds = classGroups.flatMap((group) => group.files.map((file) => file.id));
          const subjectFolders = [...new Set(classGroups.map((group) => group.subjectFolder || "Unmapped subject"))];
          return <details className="dc-class" key={classFolder} open><summary><input type="checkbox" checked={classFileIds.length > 0 && classFileIds.every((id) => selectedFileIds.has(id))} onClick={(event) => event.stopPropagation()} onChange={() => toggleFiles(classFileIds)}/><strong>{classFolder}</strong><span>{classFileIds.length} chapter PDF(s)</span></summary>
            {subjectFolders.map((subjectFolder) => {
              const subjectGroups = classGroups.filter((group) => (group.subjectFolder || "Unmapped subject") === subjectFolder);
              const subjectIds = subjectGroups.flatMap((group) => group.files.map((file) => file.id));
              return <details className="dc-subject" key={subjectFolder} open><summary><input type="checkbox" checked={subjectIds.length > 0 && subjectIds.every((id) => selectedFileIds.has(id))} onClick={(event) => event.stopPropagation()} onChange={() => toggleFiles(subjectIds)}/><strong>{subjectFolder}</strong><span>{subjectGroups.length} chapter(s)</span></summary>
                {subjectGroups.map((group) => {
                  const mapping = groupMapping(group);
                  const groupIds = group.files.map((file) => file.id);
                  return <article className="dc-chapter" key={group.key}><div className="dc-chapter-select"><input aria-label={`Select ${group.chapter}`} type="checkbox" checked={groupIds.every((id) => selectedFileIds.has(id))} onChange={() => toggleFiles(groupIds)}/><div><strong>{group.chapter}</strong><small>{group.files.map((file) => `${file.name}${file.driveStatus === "processed" ? " · already processed" : ""}`).join(" · ")}</small></div></div>
                    <div className="dc-mapping"><label>Board<select value={mapping.curriculum} onChange={(event) => updateMapping(group, { curriculum: event.target.value })}>{[...new Set([...curricula, rootName])].filter(Boolean).map((board) => <option key={board} value={board}>{board}</option>)}</select></label><label>Class<select value={mapping.classId} onChange={(event) => updateMapping(group, { classId: event.target.value, subjectId: "" })}><option value="">Choose class</option>{classes.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label><label>Subject<select value={mapping.subjectId} onChange={(event) => updateMapping(group, { subjectId: event.target.value })}><option value="">Choose subject</option>{subjects.filter((item) => item.class_id === mapping.classId).map((item) => <option key={item.id} value={item.id}>{item.subjects}</option>)}</select></label><label>Lesson / chapter name<input value={mapping.chapter} maxLength={240} onChange={(event) => updateMapping(group, { chapter: event.target.value })}/></label></div>
                  </article>;
                })}
              </details>;
            })}
          </details>;
        })}</div>
      </section>
      <section className="es-panel"><div className="es-panel-heading"><div><div className="es-eyebrow">3 · GENERATE CHAPTER MATERIALS</div><h2>Select what to create for every checked chapter</h2><p>Each resource is saved under its chapter and tracked in Generation Activity. A failed resource will not stop the remaining chapters.</p></div><button type="button" className="es-text-button" onClick={() => setResourceTypes(resourceTypes.length === RESOURCE_TYPES.length ? [] : [...RESOURCE_TYPES])}>{resourceTypes.length === RESOURCE_TYPES.length ? "Clear all" : `Select all ${RESOURCE_TYPES.length}`}</button></div><div className="dc-resource-types">{RESOURCE_TYPES.map((type) => <label key={type}><input type="checkbox" checked={resourceTypes.includes(type)} onChange={() => toggleResource(type)}/>{type}</label>)}</div><div className="dc-actions"><button className="es-primary-button" type="button" onClick={() => void generateSelected()} disabled={busy || selectedFileIds.size === 0 || resourceTypes.length === 0}><Sparkles size={16}/>{busy ? "Processing selected chapters…" : `Import, extract and generate for ${selectedFileIds.size} selected PDFs`}</button></div></section>
    </>}
  </div>;
}
