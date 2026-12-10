# EDUSPHERE PDF analysis setup

## Database

Run the project migrations with the Supabase CLI:

```sh
supabase db push
```

For a manual SQL Editor setup, apply every migration that is not yet applied, in numeric order. In particular, migration 0013 creates the private `source-pdfs` Storage bucket and owner policies, while migration 0019 adds the durable queue columns, page-results table, and atomic worker-claim function. If the API reports a missing schema or permission, do not disable RLS: apply the missing migration and verify the owner policies and grants. The new migration is additive and does not remove existing analysis or chapter data.

## Worker

PDF work is persisted in `pdf_analysis_records` and claimed atomically from Supabase. Run the worker as a separate, continuously available Node process:

```sh
npm run pdf:worker
```

Set these server-only environment variables for the worker:

- `NEXT_PUBLIC_SUPABASE_URL`
- `SUPABASE_SERVICE_ROLE_KEY` — never expose this value to browser code.

The worker downloads each source from the private `source-pdfs` bucket, persists page results as they complete, and updates the chapter content. A Next.js request process does not run background promises. If no worker is running, newly submitted jobs remain queued until one starts. The dashboard now stops waiting after 15 minutes but preserves the queued job and displays the worker-start command. Production deployments need a long-running worker service with network access to Supabase and the Tesseract language-data source.

Optional worker and OCR settings:

- `PDF_WORKER_POLL_MS`: idle queue polling delay, default 2000 ms, bounded to 500–10000 ms.
- `PDF_ANALYSIS_WORKER_ID`: explicit worker label; by default the host and process ID are used.
- `TESSERACT_LANG_PATH`: location of locally hosted Tesseract language data. If unset, Tesseract.js downloads language data as needed.
- `TESSERACT_CACHE_PATH`: persistent cache directory for Tesseract.js language data.

## Processing modes

- **Fast** (default): PDF.js text extraction and page classification. It does not render pages, run OCR, or call a visual AI model.
- **Balanced**: also OCRs pages with fewer than 160 extracted characters. Text-rich pages that contain an image are classified as mixed and are not OCR'd. At most two local Tesseract workers run at once.
- **Visual understanding**: renders only page numbers explicitly selected in the UI (up to 15) and sends those page images through the configured multimodal chat provider. It requires an entry in the existing `AI_PROVIDER_ORDER` chain whose model accepts image inputs. Provider API keys remain server-side.

Balanced mode lets the teacher choose English (`eng`), Hindi (`hin`) and/or Telugu (`tel`). The engine defaults to English if no supported language is supplied. The first use of each language downloads trained data unless `TESSERACT_LANG_PATH` points to a local copy.

## Storage, limits, and reuse

Uploads require a `.pdf` filename, a supported PDF MIME type, a valid `%PDF-` signature and a size from 1 byte through 20 MB. The worker accepts up to 100 pages and stores up to 2,000,000 extracted characters; exceeding the character limit fails with an explicit message rather than silently truncating the saved chapter. Page results are unique per analysis and successful pages are reused after retry. The owner, SHA-256 content hash and chapter identify an analysis that can be reused without reprocessing.

The original source is stored privately in Supabase Storage and remains in Google Drive when it was uploaded there. Page results are protected by owner-level RLS. The Resource Studio sends a chapter ID instead of a large text payload; the generation API reads saved pages and selects a bounded, page-labelled context of up to 28,000 characters. The complete extracted content remains stored with the chapter.

PDF exports embed the included SIL Open Font License Noto Sans, Noto Sans Devanagari and Noto Sans Telugu fonts. DOCX text remains Unicode and declares those Noto font families for Word font fallback; the current `docx` package does not provide a supported API for embedding font binaries in the DOCX package.


## Performance and worker reliability

Fast text-only mode extracts pages using a bounded four-page concurrent pool. The durable worker renews its lease every 30 seconds while a job is active, so a long OCR/visual-analysis page is not reclaimed as a duplicate job. Balanced/OCR/visual modes remain slower because they render pages and run Tesseract or optional remote vision analysis. Keep `npm run pdf:worker` running as a separate persistent process in production.
