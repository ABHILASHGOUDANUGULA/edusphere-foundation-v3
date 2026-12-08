# EDUSPHERE — Deep Codebase Audit & Repair Notes

> **Historical snapshot:** This document records an earlier project state and may describe workflows or gaps that have since changed. For the current implementation, use `FINAL_DELIVERY_AUDIT.md`, `START_HERE.md` and `GOOGLE_DRIVE_SETUP.md`.


Audit source: uploaded `zip zi.zip` (62 ZIP entries; 37 text/config/source files; 13,238 total text lines including generated TypeScript build metadata and package lock).

## 1. What is in this package

- Next.js 16.4.6 / React 19 / TypeScript application.
- Main Dashboard with five work areas: PDF Upload, Google Drive Automation, Instruction Centre, Generated Resources, Generation Activity.
- Academic Explorer backed by `academic_classes`, `subjects`, and owner-scoped `chapters`.
- Chapter Workspace backed by `chapter_resource_drafts`.
- API routes for AI generation, PDF text/OCR analysis, DOCX/PDF export, KVS lesson-plan DOCX, Supabase connectivity.
- Supabase browser/server clients and Next.js 16 `proxy.ts`.
- Four migrations and a separate `schema-foundation.sql` reference schema.

## 2. Critical functional findings

### A. KVS Lesson Plan DOCX route was not connected to the KVS form
The Chapter Workspace displayed a KVS-specific form but its button called `/api/ai/generate`, which returns text. The dedicated `/api/artifacts/lesson-plan` route, which builds the two-page portrait/landscape DOCX organizer, was not called by that form. As a result, the school, section, enrolled students, periods and dates did not populate the existing DOCX template.

**Repair in this package:** the KVS button now calls the existing DOCX route with the matching fields, validates required values and date order, and downloads the returned DOCX. The generator implementation itself was not rewritten. The form copy now accurately describes the DOCX template output.

### B. Dashboard chapter linking is fragile
The Dashboard's chapter-loading effect can populate the chapter name without setting the corresponding chapter UUID. Upload later resolves or creates the chapter by name and then sets the UUID, but the user cannot explicitly select an existing chapter from a chapter selector. Duplicate chapter names in the same class/subject/curriculum can therefore be ambiguous.

**Plan:** add a real chapter selector keyed by UUID, with chapter name/number shown separately; preserve create-new-chapter flow; do not infer a chapter solely by its display name.

### C. PDF intake is not fully represented in durable job history
The Dashboard uploads to `source-pdfs`, inserts a `chapter_files` row, calls the analysis API and saves extracted text on `chapters`. The upload/analysis progress item is created only in React state; it is not a durable `generation_jobs` record. The `chapter_files` extraction-status update result is not checked, and failed uploads/analysis can leave a storage object or a `processing` file row behind.

**Plan:** use a dedicated processing/automation record for PDF intake (or a clearly typed job if the existing schema is extended), check every Supabase result, mark failed rows, and clean up newly uploaded storage objects when later steps fail. Keep `generation_jobs` semantically for resource generation unless schema changes are deliberately approved.

### D. Resource-type labels are inconsistent
Dashboard resource types (`Lesson Plan`, `Worksheet`, `Student Notes`, `Assessment`, `Learning Game`, etc.) do not exactly match Chapter Workspace labels (`Lesson Plans`, `Worksheets`, `Teaching Learning Materials`, etc.). Since `resource_type` is stored as text, the same logical type can be split into separate filter groups.

**Plan:** introduce one canonical resource-type registry and stable machine keys, with display labels at the UI boundary. Add a data migration only after reviewing existing values; do not silently rewrite user data.

### E. Instruction Centre does not reload the correct instructions on every selection
Default instruction profiles are fetched during initial Dashboard load for the initial selected type. Changing the selected resource type does not reliably load that type's profile. Chapter-specific instructions are used during generation but are not consistently loaded into the editor when a chapter is selected.

**Plan:** load the selected chapter instruction first, then the matching default profile, whenever resource type/chapter changes; preserve the distinction between account default and chapter override.

### F. Google Drive is configuration metadata only
The Drive screen saves `drive_connections` folder metadata. It explicitly says OAuth, webhook/polling and worker are not implemented. No Google authorization, token encryption, file scan, deduplication, chapter splitting or scheduled generation worker exists in this package.

**Plan:** implement OAuth callback and encrypted server-side token storage first; then a scheduled/polling worker with idempotent file IDs and run records. Never store OAuth refresh tokens in browser-readable rows.

### G. Several Chapter Workspace tabs are placeholders
Learning Outcomes, Activities and Assessments are placeholder panels. The foundation catalog tables exist, but the UI does not yet create or manage those records.

**Plan:** bind them to the academic catalog and chapter-linked records with clear ownership and RLS. Avoid presenting placeholder panels as completed functionality.

## 3. Security and data-integrity observations

- API routes are excluded from the proxy matcher and the AI, PDF analysis, document export and KVS DOCX routes call `auth.getUser()` themselves. This is correct in principle.
- Supabase browser/server clients use the public publishable/anon key; no service-role key is present in the uploaded source. Keep it that way in browser code.
- Migration `0003` adds restrictive parent-owner guards to child records. This is important because PostgreSQL permissive policies OR together.
- Migration `0004` prevents users from self-assigning privileged profile roles by removing self-update and constraining self-insert to `teacher`.
- The uploaded `schema-foundation.sql` is a separate earlier reference schema containing a different `resources`/`ai_jobs` model. It is not the same as the live nine-table schema described for this project. Do not run it as an additional migration without a deliberate reconciliation.
- `0001_foundation.sql` creates public academic catalog tables/policies; `0002` is additive. Existing catalog read policies from `0001` are not removed by `0002`; that appears intentional for public catalog reads but should be consciously retained.
- The AI route authenticates users and caps extracted text and teacher requirements, but it has no explicit per-user rate limit or server-side quota. It also accepts a broad `resourceType` string rather than validating against a canonical allow-list.
- The PDF route checks extension/MIME, size, and `%PDF-` signature, and caps pages and extracted characters. It still needs deployment-level request-body limits and workload controls for OCR.
- `chapter_resource_drafts` can contain legacy rows with a null `chapter_id`; migration `0003` intentionally preserves them. Current chapter views query only linked rows.

## 4. Database / app integration risks

- `subjects` and `academic_classes` are shared catalog tables. The Dashboard offers an "Add subject" operation, but the described live RLS setup grants authenticated SELECT only. Unless a separate INSERT policy/RPC exists in the live project, that UI operation will fail. Do not solve this by casually opening global writes to every teacher; use a trusted catalog-admin workflow or a controlled RPC.
- `generated_resources` is a separate file/resource table. The current AI generation flow stores editable text in `chapter_resource_drafts`; it does not create a `generated_resources` row or upload a final artifact to `generated-resources`. The current state is a draft workflow, not a published-resource pipeline.
- The Dashboard's resource library is populated from drafts associated with the currently active `chapterId`, not a global all-chapters library. Its copy should not imply a complete global resource catalogue.
- The `driveEnabled` toggle is UI state only; it is not persisted as an active automation switch. The UI's explicit "configuration draft only" warning is appropriate.
- `src/lib/data.ts` contains demo resources and static counts. They should not be used as live metrics or production catalogue data.
- `supabase/schema-foundation.sql` defines an alternate early model and should be treated as reference-only.

## 5. KVS DOCX repair details

The existing route `/api/artifacts/lesson-plan` remains unchanged. The Chapter Workspace now posts:
- `schoolName`
- `classSection` (class + section)
- `subject`
- `lesson`
- `periodsRequired`
- `commencementDate`
- `estimatedFrom` / `estimatedTo`
- `enrolledStudents`
- `developer`

The existing route supplies its own default concept rows when no concepts are supplied. The current UI does not collect the detailed seven-column concept planning content, so the DOCX organizer's detailed cells remain blank/default until a future concept-editor workflow is implemented. No claim is made that the AI has populated those planning cells.

## 6. Verification

- Uploaded ZIP integrity: verified (`testzip()` returned no error).
- Source package has a `package-lock.json` and dependency declarations for Next.js, React, Supabase SSR, PDF.js, Tesseract.js, canvas, DOCX/PDF export.
- The user previously ran `npx.cmd tsc --noEmit` and `npm.cmd run build` successfully against their local Milestone 3 project before this upload.
- The KVS form-to-DOCX integration repair in this package has been source-reviewed, but this packaging environment does not contain the project's installed `node_modules`; therefore a fresh post-repair TypeScript/build run is **not claimed**. Run the verification commands in the installation instructions after replacing files.

## 7. Recommended development order

1. Stabilize chapter selection and PDF intake durability.
2. Normalize resource type keys and repair instruction-profile loading.
3. Connect KVS DOCX form to the existing generator (done in this repair package); later add an explicit concept editor without rewriting the generator.
4. Build the resource preview/editor and file export pipeline, including generated_resources/version records and teacher review/publish states.
5. Implement actual interactive HTML games and Three.js modules as separately versioned, sandboxed resources.
6. Build learning outcomes, activities and assessment management on top of the catalog schema.
7. Implement Google Drive OAuth, encrypted credentials, polling/worker, idempotency and monitoring only after the manual PDF workflow is reliable.

## 8. Files deliberately preserved

- `src/app/api/artifacts/lesson-plan/route.ts` — existing KVS DOCX generator unchanged.
- Existing authentication and Supabase client foundations.
- Existing migrations and database schema files.
- Existing dashboard/academic/chapter styling, except for the functional copy/handler change in Chapter Workspace.
