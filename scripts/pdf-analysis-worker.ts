import os from "node:os";
import { createClient } from "@supabase/supabase-js";
import { analyzePdfBytes, type PdfPageResult } from "../src/lib/pdf/engine.ts";

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!supabaseUrl || !serviceRoleKey) throw new Error("Set NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY before starting the PDF worker.");
const db = createClient(supabaseUrl, serviceRoleKey, { auth: { autoRefreshToken: false, persistSession: false } });
const workerId = process.env.PDF_ANALYSIS_WORKER_ID || `${os.hostname()}:${process.pid}`;
const pollIntervalMs = Math.min(10_000, Math.max(500, Number(process.env.PDF_WORKER_POLL_MS) || 2_000));
const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

type Job = {
  id: string;
  owner_id: string;
  chapter_id: string | null;
  drive_sync_file_id: string | null;
  source_storage_path: string;
  source_file_name: string;
  file_hash: string | null;
  processing_mode: "fast" | "balanced" | "visual";
  ocr_languages: string[];
  visual_pages: number[];
  page_count: number | null;
  cancel_requested: boolean;
};
type PageRow = {
  page_number: number;
  classification: PdfPageResult["classification"];
  extracted_text: string;
  ocr_status: PdfPageResult["ocrStatus"];
  visual_status: PdfPageResult["visualStatus"];
  visual_text: string;
  error_message: string | null;
};

async function runJob(job: Job) {
  const { data: source, error: sourceError } = await db.storage.from("source-pdfs").download(job.source_storage_path);
  if (sourceError || !source) throw new Error("The stored PDF could not be loaded by the analysis worker.");
  const { data: storedPages, error: pagesError } = await db.from("pdf_analysis_pages")
    .select("page_number,classification,extracted_text,ocr_status,visual_status,visual_text,error_message")
    .eq("analysis_id", job.id).eq("owner_id", job.owner_id).order("page_number");
  if (pagesError) throw new Error("Saved page results could not be loaded.");
  const cached = new Map<number, PdfPageResult>((storedPages || []).map((page: PageRow) => [page.page_number, {
    pageNumber: page.page_number,
    classification: page.classification,
    text: page.extracted_text || "",
    ocrStatus: page.ocr_status,
    visualStatus: page.visual_status,
    visualText: page.visual_text || "",
    ...(page.error_message ? { error: page.error_message } : {}),
  }]));

  let latestStage = "extracting";
  const result = await analyzePdfBytes(new Uint8Array(await source.arrayBuffer()), {
    mode: job.processing_mode,
    languages: job.ocr_languages || ["eng"],
    visualPages: job.visual_pages || [],
    cachedPages: cached,
    shouldCancel: async () => {
      const { data } = await db.from("pdf_analysis_records").select("cancel_requested,status")
        .eq("id", job.id).eq("owner_id", job.owner_id).maybeSingle();
      return !data || data.status === "cancelled" || data.cancel_requested;
    },
    onPage: async (page) => {
      const row = {
        analysis_id: job.id,
        owner_id: job.owner_id,
        page_number: page.pageNumber,
        classification: page.classification,
        extracted_text: page.text,
        ocr_status: page.ocrStatus,
        visual_status: page.visualStatus,
        visual_text: page.visualText,
        error_message: page.error || null,
        updated_at: new Date().toISOString(),
      };
      const { error } = await db.from("pdf_analysis_pages").upsert(row, { onConflict: "analysis_id,page_number" });
      if (error) throw new Error("A page result could not be saved.");
    },
    onProgress: async (progress) => {
      latestStage = progress.stage;
      const { error } = await db.from("pdf_analysis_records").update({
        status: progress.stage,
        page_count: progress.pageCount,
        processed_pages: progress.processedPages,
        scanned_pages: progress.ocrPages,
        failed_pages: progress.failedPages,
        lease_expires_at: new Date(Date.now() + 600_000).toISOString(),
        extraction_metadata: { progress: progress.detail || "", worker: workerId },
        updated_at: new Date().toISOString(),
      }).eq("id", job.id).eq("owner_id", job.owner_id);
      if (error) throw new Error("Analysis progress could not be saved.");
    },
  });

  const { data: latest } = await db.from("pdf_analysis_records").select("cancel_requested")
    .eq("id", job.id).eq("owner_id", job.owner_id).maybeSingle();
  if (latest?.cancel_requested) throw new Error("PDF_ANALYSIS_CANCELLED");
  await db.from("pdf_analysis_records").update({
    status: "saving",
    processed_pages: result.pages.length,
    scanned_pages: result.ocrPages,
    failed_pages: result.failedPages,
    lease_expires_at: new Date(Date.now() + 600_000).toISOString(),
    updated_at: new Date().toISOString(),
  }).eq("id", job.id).eq("owner_id", job.owner_id);

  const finalText = result.extractedText;
  if (job.chapter_id) {
    const { error } = await db.from("chapters").update({
      extracted_content: finalText,
      source_type: "google_drive",
      processing_status: "completed",
      updated_at: new Date().toISOString(),
    }).eq("id", job.chapter_id).eq("owner_id", job.owner_id);
    if (error) throw new Error("The extracted chapter content could not be saved.");
  }
  const { error } = await db.from("pdf_analysis_records").update({
    status: "completed",
    page_count: result.pageCount,
    processed_pages: result.pages.length,
    scanned_pages: result.ocrPages,
    failed_pages: result.failedPages,
    extracted_text: finalText,
    processing_duration_ms: result.durationMs,
    visual_analysis_metadata: {
      requested_pages: job.visual_pages || [],
      completed_pages: result.pages.filter((page) => page.visualStatus === "completed").map((page) => page.pageNumber),
      failed_pages: result.pages.filter((page) => page.visualStatus === "failed").map((page) => page.pageNumber),
    },
    completed_at: new Date().toISOString(),
    lease_expires_at: null,
    worker_id: workerId,
    error_message: result.failedPages ? `${result.failedPages} page(s) failed extraction or OCR and can be retried.` : null,
    updated_at: new Date().toISOString(),
  }).eq("id", job.id).eq("owner_id", job.owner_id);
  if (error) throw new Error("The completed analysis could not be saved.");
  if (job.drive_sync_file_id) {
    await db.from("drive_sync_files").update({ status: "processed", chapter_id: job.chapter_id, error_message: null })
      .eq("id", job.drive_sync_file_id).eq("owner_id", job.owner_id);
  }
  console.info("PDF analysis completed", { analysisId: job.id, pageCount: result.pageCount, mode: job.processing_mode, durationMs: result.durationMs, stage: latestStage });
}

async function main() {
  console.info(`EDUSPHERE PDF worker ${workerId} started.`);
  const stopping = { value: false };
  const stop = () => { stopping.value = true; };
  process.on("SIGINT", stop);
  process.on("SIGTERM", stop);
  while (!stopping.value) {
    const { data, error } = await db.rpc("claim_pdf_analysis_record", { p_worker_id: workerId });
    if (error) {
      console.error("Unable to claim PDF analysis work", error.message);
      await pause(5_000);
      continue;
    }
    const job = Array.isArray(data) ? data[0] as Job | undefined : data as Job | null;
    if (!job) { await pause(pollIntervalMs); continue; }
    const heartbeat = setInterval(() => {
      void db.from('pdf_analysis_records').update({ lease_expires_at: new Date(Date.now() + 600_000).toISOString(), updated_at: new Date().toISOString() })
        .eq('id', job.id).eq('owner_id', job.owner_id)
        .then(({ error }) => { if (error) console.error('PDF worker heartbeat failed', { analysisId: job.id, message: error.message }); });
    }, 30_000);
    try {
      await runJob(job);
    } catch (reason) {
      const message = reason instanceof Error ? reason.message : "PDF analysis failed.";
      const cancelled = message === "PDF_ANALYSIS_CANCELLED";
      console.error("PDF analysis job ended", { analysisId: job.id, error: message });
      await db.from("pdf_analysis_records").update({
        status: cancelled ? "cancelled" : "failed",
        cancel_requested: cancelled,
        lease_expires_at: null,
        error_message: cancelled ? null : message.slice(0, 700),
        updated_at: new Date().toISOString(),
      }).eq("id", job.id).eq("owner_id", job.owner_id);
    } finally {
      clearInterval(heartbeat);
    }
  }
  console.info("EDUSPHERE PDF worker stopped.");
}

void main();
