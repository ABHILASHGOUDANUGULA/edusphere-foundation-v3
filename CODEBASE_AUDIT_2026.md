# EDUSPHERE codebase audit — 7 December 2026

> **Historical snapshot:** This document records an earlier project state and may describe workflows or gaps that have since changed. For the current implementation, use `FINAL_DELIVERY_AUDIT.md`, `START_HERE.md` and `GOOGLE_DRIVE_SETUP.md`.


## Scope

Inspected the project manifest and installed Next.js route-handler guidance, application/API file inventory, AI and game-factory implementation, Drive catalog/sync/OAuth paths, PDF extraction entry point, KVS DOCX generator, Supabase migrations, and Dashboard Resource Hub wiring. Searched tracked source (excluding dependencies/build output) for JSON parsing, provider/model identifiers, the reported old Drive folder ID, TODO/FIXME markers, game rendering, and resource generation. `.env.local` contents were not read.

## Verified findings and root causes

| Area | Finding | Root cause or remaining limitation |
| --- | --- | --- |
| AI routing | The original routes each called one OpenAI-compatible endpoint directly. They now share `src/lib/ai/provider-router.ts`, with an ordered list of configured endpoints and per-provider model IDs. No reported model IDs are hardcoded. | The model IDs in the error messages do not occur in project source, so the upstream service selected them. Only configured OpenAI-compatible endpoints and exact provider-supported model IDs are used. |
| AI error handling | Attempts now distinguish context limit, unknown model, authentication, rate limit, quota, upstream, timeout and malformed response. Transient errors retry at most twice with exponential delays; model-not-found pairs are skipped for the server process lifetime. Logs include provider/model/category/status, not prompt or key. | Provider/model availability is external and has not been tested with the user's credentials. The total fallback budget is configurable and defaults to 45 seconds. |
| JSON and schemas | `src/lib/ai/json.ts` handles fenced JSON, JSON surrounded by prose and truncation diagnostics. Game, interactive worksheet, printable worksheet, notes and MCQ outputs use Zod schemas and one guided repair attempt within the remaining budget. | Non-structured resource types still return text by design. AI output correctness still needs review against real curriculum PDFs. |
| Chapter context | `src/lib/ai/chapter-context.ts` selects task-relevant page/paragraph passages, retains page labels and character offsets, and bounds source text before resource/game requests. | This is request-time chunk selection, not a persisted chapter knowledge base. It does not independently store all concepts, diagrams, source metadata or embeddings. |
| Drive folder bug | No hardcoded occurrence of the reported ID exists. The actual bug was `DriveCatalog.tsx` initialization `useEffect` without dependencies: it reloaded the saved Supabase ID on every render and could replace the new text as the teacher typed. | The effect now runs once per Supabase client. The folder parser, access/name review, explicit confirm step and scan-request/saved-ID comparison now bind the scan to the reviewed selection. Legacy `/api/drive/sync` still scans direct children only; the recursive chapter workflow uses `/api/drive/catalog`. |
| KVS lesson plan | `src/app/api/artifacts/lesson-plan/route.ts` builds the two-section DOCX organizer in code. No `.docx`/`.dotx` template file exists in project/public. | The source-coded organizer remains unchanged and now validates bounded input with Zod. A separate saved template cannot be compared or visually tested until the user supplies it. |
| Notes and worksheets | Notes, printable worksheets, MCQ/question banks, and interactive worksheets now have separate output schemas/formatters. The interactive renderer supports choice, fill-in, matching and ordering, with feedback, hints, progress and restart. | Print pagination and age-appropriateness need teacher/browser review. Interactive worksheet progress is currently local to the preview session. |
| Game factory | Migration 0012 stores idea plans and game specs/versions. Migration 0014 now adds independent planned/generating/failed/draft status, attempt count, and game link for every generation attempt. `PlayableGame.tsx` has a lightweight Three.js scene. | This remains a procedural quiz/sequence game system, not the requested general physics/mission/GLTF engine. React Three Fiber, Drei and Rapier are not installed. Live migration-backed status needs migration 0014 applied. |
| Resource Hub | The Hub now presents a breadcrumb and board → class → subject → chapter card flow, with resource-type filtering, search, preview and exports. | It remains owner-only. `resource_publications` is not connected to a public student browse/approval/publish workflow. |
| Supabase | Migrations 0001–0014 are additive and the newer workflow uses owner RLS. | The project database was not accessed or changed. Apply unapplied migrations in order before using new Drive/artifact features. |

## Implementation checklist

- [x] Audit and record verified root causes.
- [x] Add ordered provider routing, bounded retries/timeouts, category logging and configurable fallback budget without inventing model IDs.
- [x] Add robust JSON parsing, strict schemas and a bounded repair path for structured outputs.
- [x] Fix repeated Drive settings reload; validate/review folder and bind scan to saved ID; verify two-ID behavior with mocks.
- [x] Preserve source-coded KVS organizer, validate inputs, and report missing external template asset.
- [x] Add bounded source-aware context selection and distinct note/worksheet/MCQ/interactivity schemas.
- [x] Persist game generation status/retry attempts independently while retaining the existing procedural 3D limits.
- [x] Improve Resource Hub browsing/navigation within owner-owned drafts.
- [ ] Complete public Resource Hub approval/publishing using publication data.
- [x] Run unit tests, TypeScript, ESLint, production build, and whitespace checks.
- [x] Identify external checks unavailable here.

## External verification limits

No Google account/OAuth, AI credentials, live Supabase DB, browser automation, or user-supplied KVS template asset is available in this workspace. Live Drive scan, live provider failover, DOCX visual fidelity, Supabase RLS/storage, and actual WebGL rendering cannot be claimed as tested.
