import { createHash } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import type { PdfMode } from "@/lib/pdf/engine";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const allowedLanguages = new Set(["eng", "hin", "tel"]);
const allowedModes = new Set<PdfMode>(["fast", "balanced", "visual"]);
const PDF_MAX_FILE_BYTES = 20 * 1024 * 1024;
const PDF_MAX_PAGES = 100;

function safePageList(value: FormDataEntryValue | null) {
  if (typeof value !== "string" || !value.trim()) return [];
  const pages = value.split(",").map((part) => Number(part.trim()));
  if (pages.some((page) => !Number.isInteger(page) || page < 1 || page > PDF_MAX_PAGES)) throw new Error("Visual page numbers must be between 1 and 100.");
  return [...new Set(pages)].slice(0, 15);
}

function safeQueueFailure(stage: string, reason: unknown) {
  const error = reason && typeof reason === "object" ? reason as { code?: string; message?: string; details?: string; hint?: string } : {};
  const code = String(error.code || "");
  // Return actionable, non-secret diagnostics. Never return SQL, paths, tokens or raw provider errors.
  if (["42P01", "42703", "PGRST202", "PGRST204", "PGRST205"].includes(code)) {
    return { error: "The PDF analysis database schema is not up to date. Apply Supabase migrations 0013 and 0019, then retry.", code, stage, action: "apply_migrations" };
  }
  if (["42501", "PGRST301"].includes(code)) {
    return { error: "Supabase denied access while saving the PDF analysis job. Check the owner RLS policies and authenticated grants in migrations 0007, 0013 and 0019.", code, stage, action: "check_database_permissions" };
  }
  if (stage === "storage_upload") {
    return { error: "The private source-pdfs storage bucket or its owner upload policy is missing. Apply migration 0013 and verify the bucket policies.", code: code || undefined, stage, action: "check_source_pdf_storage" };
  }
  if (stage === "queue_insert") {
    return { error: "Supabase could not create the durable PDF analysis job. Verify migration 0019, table permissions and the unique owner/file/chapter index.", code: code || undefined, stage, action: "check_pdf_queue_schema" };
  }
  if (stage === "chapter_update") {
    return { error: "The PDF job was created, but the chapter status could not be updated. Check chapter owner permissions and retry the job from the analysis screen.", code: code || undefined, stage, action: "check_chapter_permissions" };
  }
  return { error: "PDF analysis could not be queued. Check the PDF and try again.", code: code || undefined, stage, action: "inspect_server_log" };
}

export async function POST(request: NextRequest) {
  let stage = "initialization";
  try {
    const supabase = await createSupabaseServerClient();
    stage = "authentication";
    const { data: { user }, error: authError } = await supabase.auth.getUser();
    if (authError || !user) return NextResponse.json({ error: "Authentication required." }, { status: 401 });
    const form = await request.formData();
    const file = form.get("file");
    const chapterId = form.get("chapterId");
    const driveFileId = form.get("driveFileId");
    if (!(file instanceof File)) return NextResponse.json({ error: "Choose a PDF file." }, { status: 400 });
    if (typeof chapterId !== "string" || !/^[0-9a-f-]{36}$/i.test(chapterId)) return NextResponse.json({ error: "Select a chapter before analyzing the PDF." }, { status: 400 });
    const isPdfExtension = file.name.toLocaleLowerCase().endsWith(".pdf");
    const isPdfMime = file.type === "application/pdf" || file.type === "" || file.type === "application/octet-stream";
    if (!isPdfExtension || !isPdfMime) return NextResponse.json({ error: "Choose a PDF file with a .pdf extension and a supported PDF MIME type." }, { status: 415 });
    if (!file.size || file.size > PDF_MAX_FILE_BYTES) return NextResponse.json({ error: "PDF must be between 1 byte and 20 MB." }, { status: 413 });

    stage = "chapter_lookup";
    const { data: chapter, error: chapterError } = await supabase.from("chapters").select("id")
      .eq("id", chapterId).eq("owner_id", user.id).maybeSingle();
    if (chapterError || !chapter) return NextResponse.json({ error: "The selected chapter was not found in your workspace." }, { status: 404 });
    let driveSyncFileId: string | null = null;
    if (typeof driveFileId === "string" && driveFileId.trim()) {
      const { data: driveFile, error: driveError } = await supabase.from("drive_sync_files").select("id")
        .eq("owner_id", user.id).eq("drive_file_id", driveFileId).eq("mime_type", "application/pdf").maybeSingle();
      if (driveError || !driveFile) return NextResponse.json({ error: "The selected Drive PDF is not in your indexed library." }, { status: 404 });
      driveSyncFileId = driveFile.id;
    }

    const bytes = new Uint8Array(await file.arrayBuffer());
    if (new TextDecoder().decode(bytes.slice(0, 5)) !== "%PDF-") return NextResponse.json({ error: "The selected file does not have a valid PDF signature." }, { status: 415 });
    const fileHash = createHash("sha256").update(bytes).digest("hex");
    const modeValue = form.get("mode");
    const mode: PdfMode = typeof modeValue === "string" && allowedModes.has(modeValue as PdfMode) ? modeValue as PdfMode : "fast";
    const languagesValue = form.get("ocrLanguages");
    const requestedLanguages = typeof languagesValue === "string" ? languagesValue.split(",").map((value) => value.trim()) : ["eng"];
    const ocrLanguages = [...new Set(requestedLanguages.filter((language) => allowedLanguages.has(language)))];
    if (!ocrLanguages.length) ocrLanguages.push("eng");
    const visualPages = safePageList(form.get("visualPages"));
    if (mode === "visual" && !visualPages.length) return NextResponse.json({ error: "Enter at least one page number for optional visual analysis." }, { status: 400 });

    stage = "existing_job_lookup";
    const { data: existing, error: existingError } = await supabase.from("pdf_analysis_records").select("id,status,page_count,processing_mode,ocr_languages,visual_pages")
      .eq("owner_id", user.id).eq("file_hash", fileHash).eq("chapter_id", chapterId).maybeSingle();
    if (existingError) throw Object.assign(new Error("Previous analysis lookup failed"), existingError);
    if (existing) {
      const requestedVisualPages = [...visualPages].sort((a, b) => a - b);
      const previousVisualPages = [...(existing.visual_pages || [])].sort((a, b) => a - b);
      const sameLanguages = JSON.stringify([...(existing.ocr_languages || [])].sort()) === JSON.stringify([...ocrLanguages].sort());
      const sameVisualPages = JSON.stringify(previousVisualPages) === JSON.stringify(requestedVisualPages);
      const processingOptionsChanged = existing.processing_mode !== mode || !sameLanguages || !sameVisualPages;
      if (existing.status === "completed" && processingOptionsChanged) {
        stage = "queue_update";
        const { error: queueError } = await supabase.from("pdf_analysis_records").update({
          processing_mode: mode,
          ocr_languages: ocrLanguages,
          visual_pages: visualPages,
          status: "queued",
          cancel_requested: false,
          error_message: null,
          started_at: null,
          completed_at: null,
          lease_expires_at: null,
          updated_at: new Date().toISOString(),
        }).eq("id", existing.id).eq("owner_id", user.id);
        if (queueError) throw Object.assign(new Error("Queue update failed"), queueError);
        stage = "chapter_update";
        const { error: chapterUpdateError } = await supabase.from("chapters").update({ processing_status: "pending", updated_at: new Date().toISOString() })
          .eq("id", chapterId).eq("owner_id", user.id);
        if (chapterUpdateError) throw Object.assign(new Error("Chapter status update failed"), chapterUpdateError);
        return NextResponse.json({ success: true, analysisId: existing.id, reused: true, status: "queued", pageCount: existing.page_count }, { status: 202 });
      }
      return NextResponse.json({ success: true, analysisId: existing.id, reused: true, status: existing.status, pageCount: existing.page_count }, { status: existing.status === "completed" ? 200 : 202 });
    }

    const storagePath = `${user.id}/${fileHash}.pdf`;
    stage = "storage_upload";
    const { error: storageError } = await supabase.storage.from("source-pdfs").upload(storagePath, bytes, { contentType: "application/pdf", upsert: true, cacheControl: "private, no-store" });
    if (storageError) throw Object.assign(new Error("Storage upload failed"), storageError);
    const values = {
      owner_id: user.id,
      chapter_id: chapterId,
      drive_sync_file_id: driveSyncFileId,
      source_storage_path: storagePath,
      source_file_name: file.name.slice(0, 240),
      file_hash: fileHash,
      file_size_bytes: file.size,
      processing_mode: mode,
      ocr_languages: ocrLanguages,
      visual_pages: visualPages,
      status: "queued",
      cancel_requested: false,
      error_message: null,
      started_at: null,
      completed_at: null,
      lease_expires_at: null,
      updated_at: new Date().toISOString(),
    };
    stage = "queue_insert";
    const { data: created, error: createError } = await supabase.from("pdf_analysis_records").insert(values).select("id,status").single();
    let analysisId = created?.id as string | undefined;
    let status = created?.status || "queued";
    if (createError) {
      const { data: raced } = await supabase.from("pdf_analysis_records").select("id,status")
        .eq("owner_id", user.id).eq("file_hash", fileHash).eq("chapter_id", chapterId).maybeSingle();
      if (!raced) throw Object.assign(new Error("PDF queue insert failed"), createError);
      analysisId = raced.id;
      status = raced.status;
    }
    stage = "chapter_update";
    const { error: chapterUpdateError } = await supabase.from("chapters").update({ processing_status: "pending", updated_at: new Date().toISOString() })
      .eq("id", chapterId).eq("owner_id", user.id);
    if (chapterUpdateError) throw Object.assign(new Error("Chapter status update failed"), chapterUpdateError);
    return NextResponse.json({ success: true, analysisId, reused: Boolean(createError), status }, { status: 202 });
  } catch (reason) {
    const safe = safeQueueFailure(stage, reason);
    const validationMessage = reason instanceof Error ? reason.message : "";
    if (validationMessage.startsWith("Visual page") || validationMessage === "The selected file does not have a valid PDF signature.") {
      return NextResponse.json({ error: validationMessage, stage: "validation" }, { status: 400 });
    }
    if (/between 1 byte and 20 MB/.test(validationMessage)) {
      return NextResponse.json({ error: validationMessage, stage: "validation" }, { status: 413 });
    }
    console.error("Unable to queue PDF analysis", { stage, code: safe.code || null, message: reason instanceof Error ? reason.message : "unknown error" });
    return NextResponse.json(safe, { status: safe.action === "apply_migrations" || safe.action === "check_source_pdf_storage" ? 503 : 500 });
  }
}
