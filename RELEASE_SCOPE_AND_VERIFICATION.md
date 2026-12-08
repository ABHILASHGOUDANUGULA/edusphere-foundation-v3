# EDUSPHERE release scope and verification

> **Historical snapshot:** This document records an earlier project state and may describe workflows or gaps that have since changed. For the current implementation, use `FINAL_DELIVERY_AUDIT.md`, `START_HERE.md` and `GOOGLE_DRIVE_SETUP.md`.


This release is an additive backend foundation, not a claim that every roadmap item is production-complete.

## Added in migration 0007
- Durable per-user PDF analysis records, including extraction metadata, classification candidates, chapter candidates, teacher-confirmed mapping, confidence and processing state.
- Durable resource publication records with review, approval, publish/archive states and version numbers.
- Per-user Drive monitoring preferences and polling cursor fields.
- Explicit authenticated SQL grants for the academic and workflow tables used by the application. Existing RLS policies remain enabled and continue to constrain row access.

## Still requires application implementation and live verification
- A scheduled worker/cron deployment to poll Google Drive changes. The database settings table alone does not schedule jobs.
- End-to-end Drive PDF processing worker that downloads each imported object, invokes PDF.js/Tesseract, persists extracted text and creates classification/chapter candidates.
- AI-assisted classification and chapter-boundary detection with teacher confirmation UI.
- Full 3D learning-game library. Individual playable games and curriculum coverage require separate game implementations and testing; no generic placeholder is represented as a completed library.
- Complete publishing UI, review permissions/roles, rollback UI and version diff/restore workflows.
- Production deployment validation, including OAuth redirect configuration, storage policies, scheduled worker, AI provider, OCR language packs, and load/security tests.

## Safety and security
- RLS remains enabled on new owner-scoped tables.
- Do not expose service-role keys, Google client secrets, refresh tokens, or encryption keys to the browser or commit them to source control.
- Review classification and generated resources before publication.

## Verification
The SQL is additive and uses `IF NOT EXISTS`/policy replacement for repeatable setup. Apply after migrations 0001–0006. Test in a backup/staging Supabase project first. A clean npm install, TypeScript check, lint, production build, and live OAuth/Drive/OCR/AI tests must be run in the user's configured environment before production use.
