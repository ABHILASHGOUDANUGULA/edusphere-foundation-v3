# EDUSPHERE consolidated codebase audit and delivery notes

> **Historical snapshot:** This document records an earlier project state and may describe workflows or gaps that have since changed. For the current implementation, use `FINAL_DELIVERY_AUDIT.md`, `START_HERE.md` and `GOOGLE_DRIVE_SETUP.md`.


## Source inspected
The supplied archive `zip zi (2).zip` was unpacked and inspected. It contains the Next.js 16 / React 19 / TypeScript application, Dashboard, Academic Explorer, Chapter Workspace, API routes, Supabase clients, four SQL migrations, package manifest and lockfile. The supplied ZIP passed archive integrity testing.

## Existing foundation retained
- Existing KVS lesson-plan DOCX generator at `src/app/api/artifacts/lesson-plan/route.ts` was preserved.
- Existing authentication, Supabase SSR client setup, PDF.js/Tesseract extraction, AI generation, document export, Academic Explorer and Chapter Workspace were retained.
- Existing migrations 0001-0004 were retained and not rewritten.
- The previous KVS form integration repair in the uploaded project was retained.

## New implementation in this delivery
1. Migration 0005 adds `drive_oauth_credentials` and `drive_sync_files`, with authenticated owner-only RLS and table grants.
2. Google OAuth start route (`/api/drive/connect`) binds signed short-lived state to the authenticated Supabase user.
3. Google OAuth callback (`/api/drive/callback`) verifies the state cookie and current Supabase user, exchanges the authorization code and encrypts the refresh token with AES-256-GCM before saving it.
4. Google token encryption and HMAC state helpers are in `src/lib/google-drive.ts`.
5. Drive sync route (`/api/drive/sync`) refreshes access tokens, lists PDFs in the saved folder, downloads up to 20 per page, checks the PDF signature and 20 MB limit, imports files into the private `source-pdfs` bucket, and records idempotent per-user inbox rows.
6. Dashboard now loads saved Drive connection/inbox metadata and provides Connect, Save Folder, Sync and next-page actions.
7. The Drive UI wording now distinguishes manual scan/import from not-yet-implemented scheduled automation.
8. `.env.example` and `GOOGLE_DRIVE_SETUP.md` document setup without including secrets.

## Functional boundaries (not claimed as complete)
- Drive scope is `drive.readonly`: this implementation reads/imports source PDFs but does not upload generated resources to the configured output folder.
- Sync is manually triggered from the signed-in user's dashboard. There is no webhook or unattended scheduled worker in this package.
- Imported PDFs appear in the Drive inbox and private storage. The connector does not guess class/subject/chapter, split one PDF into chapter records, or launch AI generation automatically. Teacher mapping/review is required before those actions.
- The UI's future-automation toggle is only a preference placeholder; it does not schedule work.
- Three.js learning modules, a general playable game catalogue, full global resource publishing/versioning and full learning-outcome/assessment authoring are not completed by this delivery. The existing app still provides the foundation for those future modules.
- Google OAuth cannot be verified without the user's Google Cloud OAuth client, consent-screen configuration, redirect URI and environment secrets.
- Supabase migration 0005 must be applied by the project owner. Existing migrations 0001-0004 should not be rerun if already applied.

## Required environment
Copy `.env.example` to `.env.local` while preserving existing values. Add:
- `GOOGLE_CLIENT_ID`
- `GOOGLE_CLIENT_SECRET`
- `GOOGLE_REDIRECT_URI`
- `GOOGLE_TOKEN_ENCRYPTION_KEY` (base64 encoding of exactly 32 random bytes)
- `GOOGLE_OAUTH_STATE_SECRET` (separate random secret)

Google redirect URI for local development: `http://localhost:3000/api/drive/callback`.

## Verification performed for this delivery
- Original uploaded ZIP integrity: passed.
- Modified TypeScript/TSX files were parsed/transpiled using the globally available TypeScript compiler API: syntax checks passed.
- ZIP packaging integrity: checked after packaging.
- A fresh full `npm ci`, `npx tsc --noEmit`, and `next build` could not be completed in this packaging environment because dependency installation timed out. Therefore a full semantic TypeScript check and production build are not claimed for this delivery.
- Live OAuth, Drive API access, Supabase migration, Storage policies and end-to-end sync must be tested in the user's configured environment.

## Recommended deployment order
1. Apply migration 0005 in Supabase SQL Editor.
2. Configure Google Cloud Drive API and OAuth client.
3. Configure `.env.local` exactly as in `GOOGLE_DRIVE_SETUP.md`.
4. Run `npm.cmd ci`, `npx.cmd tsc --noEmit`, `npm.cmd run build`.
5. Start the app, save a source folder, connect Google, and run a manual sync.
6. Verify imported file rows and storage objects before enabling any scheduled worker.
