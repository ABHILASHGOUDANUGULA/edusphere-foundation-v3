# Google Drive setup for EDUSPHERE

## 1. Apply database migrations
Apply all migrations in numeric order, including `supabase/migrations/0013_drive_chapter_catalog.sql`. The Drive workflow depends on the earlier chapter, resource-draft, generation-job, and Google Drive migrations as well as migration 0013.

## 2. Configure Google Cloud
- Create/select a Google Cloud project.
- Enable Google Drive API.
- Configure OAuth consent screen and add your test account if the app is in testing.
- Create OAuth Client ID → Web application.
- Authorized redirect URI for local development: `http://localhost:3000/api/drive/callback`.

## 3. Configure local environment
Copy `.env.example` to `.env.local`. Preserve your existing Supabase and AI values. Add:
- `GOOGLE_CLIENT_ID`
- `GOOGLE_CLIENT_SECRET`
- `GOOGLE_REDIRECT_URI`
- `GOOGLE_TOKEN_ENCRYPTION_KEY`
- `GOOGLE_OAUTH_STATE_SECRET`

Generate encryption key in PowerShell:
```powershell
[Convert]::ToBase64String([Security.Cryptography.RandomNumberGenerator]::GetBytes(32))
```
Generate a separate state secret:
```powershell
-join ((1..64 | ForEach-Object { '{0:x2}' -f (Get-Random -Maximum 256 }))
```
Never expose these variables to browser code or commit `.env.local`.

## 4. Scan and generate chapter resources
- Start `npm.cmd run dev`.
- Sign in to EDUSPHERE.
- Apply `supabase/migrations/0013_drive_chapter_catalog.sql` after the existing migrations.
- Open Google Drive Automation and paste the board folder link (for example, the NCERT root folder).
- Click Connect Google account and consent, then return to the Drive page and scan the folder.
- Review the discovered class, subject and chapter PDF counts. Tick the entire board, classes, subjects or individual chapters.
- Confirm each chapter's board/class/subject/lesson mapping, choose resource types, then start generation.

The scan walks nested Drive folders (up to 10 levels and 5,000 items) and records PDF paths in `drive_sync_files`. Selected PDFs are imported one at a time to the private `source-pdfs` bucket, extracted with the existing text/OCR pipeline, linked to their chapter and used to generate saved chapter drafts. Presentations also produce a private PowerPoint file linked to that chapter.

Generation runs in the open browser session so teachers can see per-chapter progress and partial failures. Each resource has its own persisted generation job; retry failed chapters or resources by rescanning and selecting them again. The connector does not write generated files back to Google Drive because the OAuth scope is read-only.

## 5. Local PDF uploads
The PDF Upload page asks for board, class, subject and lesson/chapter before extraction. The extracted text and source PDF are saved under that chapter. Select the resource types to generate; Presentation drafts receive an additional PowerPoint download and chapter attachment.

For an existing database, compare its migration history with the numbered files in `supabase/migrations` and apply every unapplied migration in order. The application cannot create or apply these schema changes automatically.
