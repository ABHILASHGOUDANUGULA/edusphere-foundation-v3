# Edusphere Universal Resource Studio

This is an additive module integrated into the existing Next.js / React / Supabase application.

## Database setup

1. Back up the Supabase project.
2. Apply every unapplied migration in numeric order. The new Studio schema is `supabase/migrations/0020_universal_resource_studio.sql`.
3. The migration creates chapter-linked projects, source files, version snapshots, asset metadata, immutable publication snapshots, a private `resource-studio-assets` bucket and owner-scoped RLS policies. It also extends the existing profile role check to allow `student`; student profiles must be provisioned by a trusted admin process because self-registration remains teacher-only.
4. Existing `chapters`, `profiles`, academic catalog and `chapter_resource_drafts` records are not replaced.

## Environment

Copy `.env.example` to `.env.local` only if needed, and merge values into your existing file. Do not overwrite existing credentials. `SUPABASE_SERVICE_ROLE_KEY` is server-only and is required by the published-resource delivery endpoint. Keep all AI provider keys server-side.

## Open the Studio

Open a chapter in Academic Explorer / Chapter Workspace and choose **Universal Resource Studio**. Create a project for each lesson plan, worksheet, activity, quiz, game, simulation or model. The default project includes `index.html`, `style.css`, `main.js` and `README.md`.

- Code editor: Monaco Editor is loaded from the pinned CDN release when available; a local textarea editor remains available offline.
- Preview: the source files are assembled into a sandboxed iframe with an opaque origin. Three.js ES modules can import `three` and `three/addons/` through the built-in import map; preview requires internet access for the CDN.
- Saving: edits auto-save after a short debounce. Manual Save creates a version snapshot. Reopening a project reloads its latest saved files from Supabase.
- Assets: ZIP-imported binary assets are uploaded to the private Supabase Storage bucket. Signed URLs are used for previews and re-created on published delivery.
- ZIP: import and export operate on the whole project. Source file import is capped at 2 MB per file; the Storage bucket allows up to 10 MB per asset.
- AI: the editor calls `/api/studio/ai`, which authenticates the user and reuses the configured server-side AI provider router. Suggestions are reviewed before applying.
- Publishing: `admin` and `content_manager` roles are the existing trusted publishing roles. A publication stores an immutable snapshot; the published route only serves a current publication when the project status is `published`.

## PDF analysis performance

Fast text-only PDF extraction now uses a bounded four-page worker pool. The durable PDF worker renews its job lease while OCR or visual analysis is running, preventing long pages from being claimed as duplicate jobs. Balanced OCR and visual analysis remain more expensive by design. Start the worker in a separate terminal or persistent worker service:

```powershell
npm.cmd run pdf:worker
```

The worker requires `NEXT_PUBLIC_SUPABASE_URL` and server-only `SUPABASE_SERVICE_ROLE_KEY`. In serverless hosting, deploy it as a separate long-running process; a Next.js request alone does not keep a background worker alive.

## Important limitations

- The supplied ZIP does not contain the NIM Jungle 3D project source files, so it could not be imported or preconfigured as a sample. Import its complete ZIP from the Studio when available.
- Browser-executed HTML/JavaScript cannot be made completely secret from a determined student inspecting browser developer tools. RLS prevents students from reading draft project/file tables and publication snapshots directly; the published delivery endpoint serves the approved rendered resource only. Client-side code required to run an interactive game is inherently inspectable.
- The editor's Monaco UI depends on the pinned CDN being reachable. If it is unavailable, the built-in text editor remains functional.
- Live Supabase writes, Storage policies, AI provider calls, publication access and browser interaction require testing in the configured Supabase/hosting environment.
