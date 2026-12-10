# EDUSPHERE source review — 9 December 2026

## Source reviewed
- Baseline archive: `zip zi.zip` (4,596,008 bytes), extracted and inspected.
- 119 files in the archive, including the Next.js 16 / React 19 / TypeScript application, Supabase migrations through `0019_durable_pdf_analysis.sql`, Google Drive integration, PDF.js/Tesseract engine, PDF worker, resource generation, KVS lesson-plan DOCX route, worksheet and game components, and existing audit/setup documentation.
- No `.env.local` or credential values were read or included.

## Confirmed PDF queue design
1. `Dashboard.tsx` uploads local PDFs to the configured Google Drive chapter folder, creates/locates a chapter, and posts the PDF plus `chapterId` to `/api/documents/analyze`.
2. `route.ts` validates the PDF, writes it to private Supabase Storage bucket `source-pdfs`, and inserts a `pdf_analysis_records` row with `status = queued`.
3. `scripts/pdf-analysis-worker.ts` is a separate process. It claims queued rows through `claim_pdf_analysis_record`, downloads the source from Storage, calls PDF.js/Tesseract, persists per-page results, and marks the job complete/failed.
4. The Next.js server does not run the worker automatically. If the worker is not started, the row remains queued. This is explicitly documented in `PDF_ANALYSIS_SETUP.md`.

## Most likely causes of the reported queue error
- Migration `0019_durable_pdf_analysis.sql` is not applied: the route uses columns such as `chapter_id`, `file_hash`, `processing_mode`, `ocr_languages`, `visual_pages`, and lease fields added by this migration.
- Migration `0013_drive_chapter_catalog.sql` is not applied or its Storage policies are missing: it creates the private `source-pdfs` bucket and owner upload policies.
- Authenticated owner RLS / SQL grants for `pdf_analysis_records` are missing or out of sync. Migration `0007` creates the table and owner policy; `0019` adds page rows and service-role worker grants.
- Separately, even when queue insertion succeeds, the PDF worker must be running or jobs will remain queued.

The live Supabase database was not accessible in this review, so none of these environment-specific conditions can be confirmed from source alone.

## Changes made in this review package
- `src/app/api/documents/analyze/route.ts`: replaced the opaque queue failure with safe, stage-aware diagnostics. Missing schema, permissions, Storage configuration, queue insertion, and chapter status update now produce actionable messages and safe error codes; secrets and raw SQL details are not returned. Chapter status update failures are no longer silently ignored.
- `src/components/Dashboard.tsx`: the Resource Hub board list now contains only boards represented by saved generated resources. Its class, subject and chapter drill-downs are likewise based on saved resources rather than empty catalogue entries or source-only Drive folders. The navigation hides Create Manually, AI Provider Settings, Generated Resources and Generation Activity; Resource Studio remains reachable from resource creation actions. A 15-minute polling ceiling preserves the queued job and explains how to start the worker instead of waiting forever.
- `PDF_ANALYSIS_SETUP.md`: clarified the required migrations and worker dependency.

## Important product gaps still present (not claimed as implemented)
- Drive folder explorer scans and indexes the tree but does not yet provide the requested scope selector (entire board / class / subject / chapter) and durable, resumable batch automation that generates all configured resources.
- Resource Hub currently reads saved drafts; it is not yet a student-facing publication catalogue with admin approval and published visibility rules.
- Resource generation is still initiated through the Resource Studio workflow, not a full Drive-scope automation orchestrator.
- The current resource editor is not yet a general HTML source editor with Code View / Normal View, teacher-owned custom HTML replacement, iframe sandboxing, and admin-only source access.
- The current game factory is not a universal Three.js source-code library supporting arbitrary pasted Three.js projects with isolated execution, asset management, versioning and admin-only source access.
- The current game renderer has known limitations recorded in the existing audit: it is not a full mission/physics/GLTF authoring engine.
- Curriculum profiles are stored as editable text. The user's supplied competency lists must be reconciled against the actual NCERT source documents before being seeded as authoritative data.
- The exact uploaded KVS lesson-plan DOCX layout remains implemented in the existing route, but the current archive does not contain the separately uploaded Word template file for a visual comparison.

## Curriculum architecture guardrail
Use the NCERT learning-standards hierarchy: Aims of Education → Curricular Goals → Competencies → Grade-specific Learning Outcomes. Match Curricular Goals and Competencies by school stage and curricular area/subject, then select grade-specific Learning Outcomes from the applicable official syllabus/textbook. Do not invent grade-specific CGs or stage competencies. NCERT's school advisory explicitly describes this hierarchy and says LOs are grade-specific, while competencies are expected by the end of a school stage.

## Verification status
- ZIP integrity: passed before extraction.
- Source inventory: 119 files.
- Existing automated test suite: attempted; could not execute because dependencies are not installed (`pptxgenjs` and `pdfkit` missing).
- `npm ci --ignore-scripts --no-audit --no-fund`: timed out in this environment.
- TypeScript full type-check, ESLint and production build: not certified.
- Live Supabase schema/RLS/Storage, Google OAuth/Drive, worker runtime and AI provider behavior: not testable without the user's connected services and secrets.

## Required local verification
1. Apply all unapplied migrations through `0019_durable_pdf_analysis.sql` in order (after backing up Supabase).
2. Confirm `.env.local` contains `NEXT_PUBLIC_SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` for the worker; keep the service-role key server-only.
3. In one PowerShell terminal run `npm.cmd run dev`; in a second run `npm.cmd run pdf:worker`.
4. Upload a small valid text PDF in Fast mode, then a scanned PDF in Balanced mode with the required Tesseract language data available.
5. Run `npm.cmd test`, `npx.cmd tsc --noEmit`, `npm.cmd run lint`, and `npm.cmd run build`.

This package is an audited, partially repaired source baseline. It is not represented as the complete requested product redesign because the Drive automation orchestrator and HTML/game source editors still require implementation and end-to-end verification.
