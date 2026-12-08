# EDUSPHERE — Current Delivery Audit

**Audit date:** 8 December 2026  
**Project:** `edusphere-foundation-v1`  
**Authoritative setup guide:** `START_HERE.md` and `GOOGLE_DRIVE_SETUP.md`

## Product flow delivered

1. **Resource Hub:** board cards for CBSE/NCERT, CISCE/ICSE, major Indian state boards, NIOS, Cambridge and IB.
2. **Academic drill-down:** board → class → subject → chapter → resource type. Class and subject options come from the Supabase academic catalogue; chapter names come from saved chapter records and indexed Drive chapter folders.
3. **Resource selection:** all supported resource types appear for a chapter. A saved draft opens in preview; a not-yet-created resource opens the chapter-specific Resource Studio.
4. **Drive PDF library:** paste and verify a Drive root folder link and browse the actual nested folder tree.
5. **Create Manually:** enter board/class/subject/chapter names and upload a PDF. Missing folder levels are created automatically below the saved root.
6. **PDF intake:** choose an indexed Drive PDF or a local PDF. A local PDF is first saved to the selected Google Drive chapter folder. The analysis workflow does not copy source PDFs into Supabase Storage.
7. **PDF extraction:** PDF.js extracts selectable text. Tesseract OCR processes pages with little selectable text and pages with embedded image operators; recognised text is combined with selectable text. When configured, a vision-capable OpenAI model also reads the original PDF pages, diagrams, charts and pictures through the Responses API.
8. **Curriculum instructions:** board/class-band profiles store competencies, outcomes, format requirements and custom generation rules. The matching profile is included in resource prompts.
9. **Resource-specific inputs:** lesson plan dates, student count, periods and section; worksheet headings and question count; notes page count; assessment question count; presentation slide count; mind-map branches; and additional teacher instructions.
10. **Persistence and editing:** generated drafts and generation jobs are saved in Supabase against the chapter. Saved drafts can be edited and updated, previewed, and exported as Word/PDF; presentations also export to PowerPoint.

## Main code changes

- `src/components/Dashboard.tsx` — board-first Resource Hub, separate Create Manually and Google Drive tabs, resource-type catalogue, Drive PDF selector, chapter-aware Resource Studio, board/class-band prompt integration and draft editing.
- `src/components/DriveCatalog.tsx` — replaced the previous Drive batch-import/generation UI with a PDF-only Drive library and folder explorer.
- `src/components/DriveManualUpload.tsx` — separate manual PDF upload tab with board/class/subject/chapter selection and automatic missing-folder creation.
- `src/lib/google-drive-api.ts` — added exact child-folder lookup/creation and resumable PDF upload helpers.
- `src/app/api/drive/upload/route.ts` — authenticated, owner-rooted PDF upload; validates path segments and PDF signature; creates missing folders; indexes the uploaded file.
- `src/app/api/drive/download/route.ts` — downloads only PDFs indexed to the signed-in owner.
- `src/app/api/drive/catalog/route.ts` — simplified recursive Drive folder scan; removed obsolete import-state lookups.
- `src/app/api/drive/connect/route.ts` — requests the Google Drive scope needed for folder creation and upload.
- `src/app/api/documents/analyze/route.ts` — processes every page up to the 100-page limit, OCRs image-containing pages in addition to image-only/low-text pages, and optionally sends the PDF itself to OpenAI Responses for visual analysis.
- `.env.example` and `src/lib/ai/provider-router.ts` — document/configure the optional OpenAI text-generation provider with FreeLLMAPI fallback; the PDF visual path uses the Responses API directly.
- `supabase/migrations/0018_curriculum_instruction_profiles.sql` — owner-scoped curriculum instruction profiles with RLS.
- `supabase/tests/curriculum_instruction_profiles_rls_test.sql` — pgTAP allow/deny coverage for anon, owner and other authenticated users.
- `src/app/globals.css` — board-card, Drive library and upload presentation styles.
- Removed obsolete `/api/drive/import` and `/api/drive/sync` endpoints that copied Drive PDFs into Supabase Storage.
- Updated setup and product-research documentation; added regression tests for the new migration and Drive-only upload model.

## Data ownership and storage

| Data | System |
|---|---|
| Original/source PDF files | User's Google Drive (transmitted to OpenAI API for visual analysis only when enabled) |
| Board/class/subject/chapter folder names | Google Drive folder hierarchy |
| Indexed Drive file metadata and chapter mapping | Supabase `drive_sync_files` |
| Extracted chapter text and chapter metadata | Supabase `chapters` |
| Board/class-band competencies and generation rules | Supabase `curriculum_instruction_profiles` |
| Resource drafts and generation status | Supabase `chapter_resource_drafts` and `generation_jobs` |
| Generated document artifacts | Existing private Supabase artifact storage |

The old `source-pdfs` storage bucket and nullable legacy `storage_path` column remain in earlier migrations for backward compatibility. The new active upload and analysis flow does not write source PDFs there.

## Security checks in the new workflow

- Google OAuth refresh tokens remain server-side and encrypted by the existing integration. The configured `drive` scope is broad/restricted; review Google verification and security-assessment requirements before public deployment.
- Upload and download routes require an authenticated Supabase user.
- Upload paths are four validated folder names below the user's saved root folder; the browser cannot choose an arbitrary parent folder ID.
- Download checks that the requested Drive file is indexed to the signed-in user.
- Uploads are limited to PDF signatures and 20 MB.
- Curriculum instruction profiles have RLS, an owner check and authenticated-only grants.
- No secrets or `.env.local` values are included in the delivery ZIP.

## Verification performed

- TypeScript/TSX syntax parsing: **58 files parsed; 0 syntax diagnostics** using the globally available TypeScript transpiler.
- Relative and `@/` import resolution: **0 unresolved imports** across the source tree.
- Migration RLS assertions: **PASS** (static assertions over the migration file); a pgTAP owner/other-user/anon test file is included but was not run here.
- Unused import scan: **0 possible unused imports** across the source tree.
- `git diff --check`: not available because the supplied folder is not a Git checkout.
- Full `npm test`, `tsc --noEmit`, ESLint and Next production build: **not completed**. Dependency installation timed out in this environment, so a complete dependency-backed test/build could not be run. This is an environment limitation, not a passing build claim.
- Live Google OAuth, Drive uploads, OpenAI Responses PDF analysis and the pgTAP database suite cannot be exercised without the user's Google Cloud credentials, OpenAI API key/model and Supabase project/CLI.

## Required before production use

1. Run `npm ci` on a machine with npm registry access.
2. Run `npm run lint`, `npm test`, `npx tsc --noEmit` and `npm run build`.
3. Back up Supabase and apply all unapplied migrations through `0018_curriculum_instruction_profiles.sql` in order (including the intervening numbered migrations).
4. Configure the Google Drive API and OAuth redirect URI. Reconnect existing users to grant the new `drive` scope.
5. Configure server-only Google and AI secrets in `.env.local` or the hosting environment.
6. Test root-folder verification, creation of a missing `Class VI` folder, PDF upload, PDF selection, OCR, resource generation, draft editing and Word/PDF exports with a small test PDF.

## Known boundary

Full visual interpretation requires `OPENAI_API_KEY` plus a model enabled for PDF/image inputs in `OPENAI_VISION_MODEL`. Without that configuration, Tesseract extracts text from images and scanned pages but cannot interpret a diagram or photograph that contains no readable text. The OpenAI visual call is optional, cost-bearing and falls back to PDF.js/Tesseract when unavailable or unsuccessful.
