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

export async function POST(request: NextRequest) {
  const supabase = await createSupabaseServerClient();
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) return NextResponse.json({ error: "Authentication required." }, { status: 401 });

  try {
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

    const { data: existing, error: existingError } = await supabase.from("pdf_analysis_records").select("id,status,page_count,processing_mode,ocr_languages,visual_pages")
      .eq("owner_id", user.id).eq("file_hash", fileHash).eq("chapter_id", chapterId).maybeSingle();
    if (existingError) throw new Error("Unable to check for a previous analysis.");
    if (existing) {
      const requestedVisualPages = [...visualPages].sort((a, b) => a - b);
      const previousVisualPages = [...(existing.visual_pages || [])].sort((a, b) => a - b);
      const sameLanguages = JSON.stringify([...(existing.ocr_languages || [])].sort()) === JSON.stringify([...ocrLanguages].sort());
      const sameVisualPages = JSON.stringify(previousVisualPages) === JSON.stringify(requestedVisualPages);
      const processingOptionsChanged = existing.processing_mode !== mode || !sameLanguages || !sameVisualPages;
      if (existing.status === "completed" && processingOptionsChanged) {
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
        if (queueError) throw new Error("The saved PDF could not be queued for the requested processing mode.");
        await supabase.from("chapters").update({ processing_status: "pending", updated_at: new Date().toISOString() })
          .eq("id", chapterId).eq("owner_id", user.id);
        return NextResponse.json({ success: true, analysisId: existing.id, reused: true, status: "queued", pageCount: existing.page_count }, { status: 202 });
      }
      return NextResponse.json({ success: true, analysisId: existing.id, reused: true, status: existing.status, pageCount: existing.page_count }, { status: existing.status === "completed" ? 200 : 202 });
    }

    const storagePath = `${user.id}/${fileHash}.pdf`;
    const { error: storageError } = await supabase.storage.from("source-pdfs").upload(storagePath, bytes, { contentType: "application/pdf", upsert: true, cacheControl: "private, no-store" });
    if (storageError) throw new Error("The PDF could not be stored in your private document library.");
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
    const { data: created, error: createError } = await supabase.from("pdf_analysis_records").insert(values).select("id,status").single();
    let analysisId = created?.id as string | undefined;
    let status = created?.status || "queued";
    if (createError) {
      const { data: raced } = await supabase.from("pdf_analysis_records").select("id,status")
        .eq("owner_id", user.id).eq("file_hash", fileHash).eq("chapter_id", chapterId).maybeSingle();
      if (!raced) throw new Error("The PDF analysis job could not be created.");
      analysisId = raced.id;
      status = raced.status;
    }
    await supabase.from("chapters").update({ processing_status: "pending", updated_at: new Date().toISOString() })
      .eq("id", chapterId).eq("owner_id", user.id);
    return NextResponse.json({ success: true, analysisId, reused: Boolean(createError), status }, { status: 202 });
  } catch (reason) {
    const message = reason instanceof Error && reason.message.startsWith("Visual page") ? reason.message
      : reason instanceof Error && reason.message === "The selected file does not have a valid PDF signature." ? reason.message
        : reason instanceof Error && reason.message === "Choose a PDF file." ? reason.message
          : reason instanceof Error && /between 1 byte and 20 MB/.test(reason.message) ? reason.message
            : "PDF analysis could not be queued. Check the PDF and try again.";
    const status = message.startsWith("Visual page") ? 400 : 500;
    console.error("Unable to queue PDF analysis", reason instanceof Error ? reason.message : "unknown error");
    return NextResponse.json({ error: message }, { status });
  }
}
