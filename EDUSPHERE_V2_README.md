> **Current implementation note (8 December 2026):** This file contains historical milestone notes. Some earlier sections describe the previous read-only Drive import and local PDF-storage workflow. The authoritative current behavior and setup are in `FINAL_DELIVERY_AUDIT.md` and `GOOGLE_DRIVE_SETUP.md`: source PDFs are stored in Google Drive, missing folder levels are created during upload, and Drive PDFs can be selected for OCR/resource generation. Apply migration 0018 for board/class-band instructions.

# EDUSPHERE V2 – audited foundation

This package is an additive upgrade of the supplied EDUSPHERE project. It preserves the existing
Next.js application, KVS lesson-plan generator, PDF/OCR implementation, Supabase tables and
storage buckets. It does not contain secrets or a live Google OAuth connection.

## What was changed in this package

- Added `supabase/migrations/0002_edusphere_v2_additive.sql` for profiles, curriculum metadata,
  academic nodes, competencies, learning outcomes, resource version history, Drive connection
  metadata and automation run records.
- Added owner/status indexes and timestamp triggers.
- Enabled RLS and added policies for the newly created tables.
- Replaced `src/types/index.ts` with models matching the live nine-table schema plus V2 catalog.
- Added `src/lib/supabase/data.ts` server-side data access helpers.
- Added `auth.getUser()` checks to AI generation, PDF analysis, document artifact generation,
  lesson-plan artifact generation and Supabase diagnostic API routes.
- AI generation accepts `extractedText` and includes it as primary source context, capped at
  120,000 characters.

## Before applying

1. Back up the Supabase project.
2. Confirm you are using the intended Supabase project.
3. Review the SQL migration in the SQL Editor.
4. Apply the migration.
5. Run the verification SQL below.
6. Run `npm ci`, `npm run lint` and `npm run build` in a local environment with your own
   `.env.local` file.

## Verification SQL

```sql
select table_name
from information_schema.tables
where table_schema = 'public'
order by table_name;

select schemaname, tablename, policyname, cmd
from pg_policies
where schemaname = 'public'
order by tablename, policyname;

select
  n.nspname as schema_name,
  c.relname as table_name,
  c.relrowsecurity as rls_enabled
from pg_class c
join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public' and c.relkind in ('r','p')
order by c.relname;
```

## Important limitations that still require external setup or additional implementation

- Google Drive OAuth, watch channels/webhooks, folder polling and file export are not activated by
  this migration. `drive_connections` stores connection metadata only; OAuth tokens must be
  stored in a secure server-side secret store.
- Background jobs need a deployed worker/queue. The existing `generation_jobs` table is retained,
  but this package does not pretend a synchronous API request is a durable worker.
- The local FreeLLMAPI gateway at `127.0.0.1` is not reachable from Vercel. Configure a cloud
  reachable OpenAI-compatible endpoint and secret environment variables on the hosting platform.
- Existing child-table RLS policies should be tightened with a dedicated policy migration after
  confirming your exact current policies and testing ownership behavior. Existing permissive
  policies are OR-combined by PostgreSQL; simply adding another restrictive-looking permissive
  policy does not narrow access.
- The current Academic Explorer still contains sample curriculum data. It requires a UI migration
  to query `academic_classes`, `subjects`, `chapters` and the new catalog.
- The Chapter Workspace still has local-state/localStorage workflows. Full persistence and real
  resource editing/versioning are a subsequent implementation milestone.
- Actual 3D learning modules, playable game library, Drive automation UI, admin console and
  competency assessment workflows require their own modules; they are not falsely represented as
  completed in this package.

## Environment variables

Keep secrets only in `.env.local` locally and in your hosting provider's secret settings:

- `NEXT_PUBLIC_SUPABASE_URL`
- `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` (or legacy `NEXT_PUBLIC_SUPABASE_ANON_KEY`)
- `FREELLMAPI_API_KEY`
- `FREELLMAPI_BASE_URL`
- `FREELLMAPI_MODEL`

Never commit `.env.local`, service-role keys, Google client secrets or OAuth refresh tokens.

## Milestone 2 – database-backed Academic Explorer and Chapter Workspace

This update changes the Academic Explorer to query the live `academic_classes`,
`subjects`, and `chapters` tables. Adding a chapter writes to Supabase and opens the
workspace by the actual chapter UUID, not by a chapter title.

The Chapter Workspace now:
- Resolves the chapter UUID against the signed-in user's owned chapter record.
- Loads saved chapter drafts from `chapter_resource_drafts`.
- Saves new drafts to Supabase rather than localStorage.
- Deletes only the signed-in user's draft associated with the current chapter.
- Sends extracted PDF text to the AI generation endpoint when available.

Before using draft persistence, apply `0003_chapter_resource_drafts_link.sql`.
It adds a nullable `chapter_id` foreign key so older draft records remain intact.
Legacy drafts without a chapter UUID are preserved but are not automatically assigned
to a chapter because the old schema cannot prove an unambiguous match.

The migration also adds restrictive parent-owner RLS guards for chapter files,
chapter instructions, generated resources, generation jobs and linked drafts.
These guards supplement the existing permissive owner policies.

Verification limitation: this environment could not complete `npm ci`; the subsequent
build command reported that the Next.js executable was unavailable. Therefore this
milestone is source-updated but not yet TypeScript/build-verified. Run `npm ci`,
`npm run lint`, and `npm run build` on your development machine before deployment.

If migration `0002_edusphere_v2_additive.sql` was already applied from the earlier
package, apply `0004_profile_role_guard.sql` as well. It removes any self-update policy
on profiles and limits self-created profiles to the `teacher` role.

## Milestone 3 — AI Studio and PDF-to-resource workflow

This milestone extends the existing Dashboard while preserving the five workspace sections and the existing KVS lesson-plan DOCX generator.

### Implemented in the Dashboard
- Loads the signed-in user's class/subject context from `academic_classes` and `subjects`.
- Allows a teacher to add a subject to a selected class if the `subjects` table has no entry for it.
- Uploads selected PDFs to the private `source-pdfs` bucket using a user-scoped storage path.
- Creates or reuses the chapter row, creates a `chapter_files` row, runs the authenticated PDF analysis endpoint, and saves extracted text to `chapters.extracted_content`.
- Creates a `generation_jobs` row for each selected resource type, invokes the existing authenticated AI endpoint with extracted chapter text and saved instructions, persists drafts in `chapter_resource_drafts`, and updates job success/failure status.
- Loads chapter-linked drafts and recent jobs when a chapter is active.
- Saves chapter-specific instructions to `chapter_instructions` and default instructions to `instruction_profiles`.
- Saves Google Drive folder metadata to `drive_connections` only.

### Important boundaries
- Google Drive OAuth, webhook/polling, token vault, background worker, automatic PDF discovery, and automatic Drive generation are NOT implemented. The Drive section only saves folder metadata and explicitly leaves the connection status as `not_connected`.
- Reference-file upload is not implemented in this milestone.
- Generated resources are saved as editable text drafts in Supabase. This milestone does not publish them or create downloadable DOCX/PDF/HTML packages.
- Multi-resource generation runs sequentially in the browser. Keep the browser tab open until the selected outputs finish.
- The existing `source-pdfs` bucket must be private and its owner-prefix Storage policies must be in place. The existing RLS policies and migration 0003 parent-owner guards must be applied.

### Project configuration
- Added `tsconfig.json` because the prior milestone package did not contain it. This is required for the Next.js TypeScript project and the `@/*` alias.
- No `.env.local`, API key, service-role key, or other secrets are included.

### Verification
Build/type-check was not run successfully in the packaging environment because its `node_modules` directory did not contain installed package files/binaries. On the Windows development machine, run `npm.cmd ci`, then `npx.cmd tsc --noEmit` and `npm.cmd run build`. Resolve any reported issues before deployment.


## One-shot integration update: Google Drive OAuth + PDF inbox (migration 0005)

This update adds a real, user-authorized Google Drive connection and a manual, idempotent PDF folder scan/import workflow.

### New capabilities
- `/api/drive/connect` starts OAuth for the signed-in EDUSPHERE user.
- `/api/drive/callback` validates signed, expiring state bound to the current Supabase user, exchanges the authorization code and stores the refresh token encrypted with AES-256-GCM.
- `/api/drive/catalog` recursively inspects the configured Drive folder and saves class/subject/chapter PDF paths; `/api/drive/import` imports selected PDFs after validating ownership, PDF signature and the 20 MB limit.
- `drive_sync_files` tracks discovered/imported/processed/failed files, folder paths, chapter links and duplicate imports by `(owner_id, drive_file_id)`.
- The Dashboard presents nested class/subject/chapter selection, per-chapter mapping confirmation and chapter-wide resource generation.
- Generated presentations are exported as `.pptx` files and saved as private artifacts attached to their chapter.

### Required setup
1. Apply `supabase/migrations/0005_google_drive_integration.sql` after 0001-0004.
2. In Google Cloud Console, configure an OAuth consent screen and create a Web application OAuth client.
3. Add `http://localhost:3000/api/drive/callback` as an authorized redirect URI for local development. Add the production callback URI when deployed.
4. Copy `.env.example` to `.env.local` and fill the Supabase, AI and Google server-side variables. Generate `GOOGLE_TOKEN_ENCRYPTION_KEY` as a base64-encoded 32-byte key and `GOOGLE_OAUTH_STATE_SECRET` as a separate long random secret.
5. Restart the Next.js server after changing environment variables.
6. Save the source folder ID/URL, click Connect Google account, complete consent, then click Sync folder now.

### Google scope and current boundaries
The connector requests `drive.readonly` and `openid email`. It can read and import PDFs from the selected source folder. It does not write generated files back to the output folder because the granted scope is read-only. The UI must not describe this as full bidirectional synchronization.
The Drive catalog and generation batch are teacher-triggered. Scanned folder names suggest the class, subject and chapter, but each mapping is displayed for confirmation before processing. Selected files are extracted, saved to their chapter and used to generate the checked resource types. The batch does not run as a scheduled worker and does not write outputs back to Google Drive; the OAuth permission remains read-only.
Google may require OAuth consent-screen verification for production use of Drive scopes. Use a Google Cloud project you control and review Google's current requirements before publishing.

### Security
- Google refresh tokens are encrypted at rest using AES-256-GCM; the encryption key is server-only.
- OAuth state is HMAC-signed, short-lived, HttpOnly-cookie bound and checked against the authenticated Supabase user.
- Never commit `.env.local`, Google client secrets, encryption keys or Supabase service-role keys.
- Drive files are imported into the authenticated user's private `source-pdfs` storage path; database rows remain owner-scoped by RLS.

### Verification commands
```powershell
npm.cmd ci
npx.cmd tsc --noEmit
npm.cmd run build
npm.cmd run dev
```
A successful build does not verify Google OAuth. OAuth requires valid Google Cloud credentials, an exact redirect URI and a live signed-in Supabase session.


## Resource library additions (December 2026)

- Resource Hub includes major Indian and international board cards, followed by class, subject, chapter and resource-type cards. Empty resource types open the chapter-specific generation studio; saved resources can be previewed and exported as Word/PDF.
- Google Drive is the canonical source-PDF store. The Google Drive tab supports a saved root folder and recursive folder browsing; the separate Create Manually tab uploads PDFs and automatically creates missing board/class/subject/chapter folders.
- Drive PDFs can be selected in the Resource Studio and analysed without copying the source PDF into Supabase.
- The Instruction Centre supports board + class-band profiles for competencies, learning outcomes and custom generation commands.
- PDF analysis now OCRs image-containing pages as well as image-only pages and combines OCR text with selectable PDF text.

Apply the new additive migration `supabase/migrations/0018_curriculum_instruction_profiles.sql` after the existing migrations. Reconnect Google Drive to grant the expanded upload/folder-management scope.
