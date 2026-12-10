# EDUSPHERE — Start Here

## First setup on Windows

1. Extract this ZIP into a new project folder.
2. Open that folder in VS Code.
3. Copy `.env.example` to `.env.local` and fill in your Supabase, Google OAuth and AI values. For OpenAI-backed generation, configure `OPENAI_API_KEY` and `OPENAI_MODEL`, then set `AI_PROVIDER_ORDER=openai,freellmapi`. For direct PDF image/diagram understanding, also configure `OPENAI_VISION_MODEL`. API usage is billed separately from ChatGPT app usage. Do not share `.env.local`.
4. Open the VS Code terminal and run:

```powershell
npm.cmd ci
```

5. Apply all unapplied SQL files in `supabase/migrations` in numeric order. The board/class-band instruction feature is in `0018_curriculum_instruction_profiles.sql`; the Universal Resource Studio extension is in `0020_universal_resource_studio.sql`. Back up your database first.
6. Configure Google Drive API and OAuth. Use `http://localhost:3000/api/drive/callback` as the local redirect URI. The app needs the `drive` scope to create folders and upload PDFs. Existing Google connections must reconnect to approve this scope.
7. Start EDUSPHERE:

```powershell
npm.cmd run dev
```

8. Open `http://localhost:3000`, sign in and open the **Google Drive** tab. Connect Google, paste your library root folder link, verify it and save it.
9. Use **Create Manually** to upload PDFs into board/class/subject/chapter folders. Missing folders are created automatically.
10. Open **Create Resources**, select a Drive PDF, analyse it, choose a resource type, fill in its specific settings and generate.
11. Use **Resource Hub** to browse boards/classes/subjects/chapters, preview saved resources, edit them and export Word/PDF/PowerPoint.

## Validation commands

If the Supabase CLI is installed and connected to the local database, also run `supabase test db` to execute the pgTAP owner-access tests under `supabase/tests/`.

```powershell
npm.cmd run lint
npm.cmd test
npx.cmd tsc --noEmit
npm.cmd run build
```

## Important files

- `FINAL_DELIVERY_AUDIT.md` — implementation and verification record.
- `GOOGLE_DRIVE_SETUP.md` — full Google Drive and Supabase setup.
- `PRODUCT_RESEARCH_NOTES.md` — product patterns reviewed and design decisions.
- `.env.example` — environment variable template.
- `supabase/migrations/` — database migrations.

Do not replace your `.env.local` with the example file. Keep your credentials in `.env.local` and keep the ZIP free of secrets.


## Universal Resource Studio

See [RESOURCE_STUDIO_SETUP.md](./RESOURCE_STUDIO_SETUP.md) for the chapter-linked multi-file editor, Monaco CDN/fallback, Supabase autosave, asset storage, versions, AI code assistance and immutable publishing workflow. Apply the new migration `0020_universal_resource_studio.sql` after all earlier migrations.
