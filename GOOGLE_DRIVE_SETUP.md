# Google Drive setup for EDUSPHERE

## 1. Apply database migration
Apply `supabase/migrations/0005_google_drive_integration.sql` after the existing migrations 0001-0004.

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

## 4. Connect and import
- Start `npm.cmd run dev`.
- Sign in to EDUSPHERE.
- Open Google Drive Automation.
- Save the source folder ID or URL.
- Click Connect Google account and consent.
- Return to EDUSPHERE and click Sync folder now.

The connector imports up to 20 PDF files per manual sync into the private `source-pdfs` bucket. It records duplicates and failures in `drive_sync_files`.

## 5. Current scope
This is source-folder read/import functionality. It does not yet perform scheduled polling, webhook notifications, automatic chapter splitting, automatic AI generation, or writing resources to a Drive output folder. The OAuth scope is read-only by design.

## Final workflow database migration

After applying migrations `0001` through `0006`, apply `supabase/migrations/0007_pdf_pipeline_and_publication.sql` in the Supabase SQL Editor. Open the SQL file in VS Code, copy its contents (not its file path), paste into SQL Editor, and run. This adds durable tables for PDF analysis/review, resource publication/version state, and Drive monitoring preferences. It does not itself run a scheduled worker or implement the complete UI; see `RELEASE_SCOPE_AND_VERIFICATION.md`.
