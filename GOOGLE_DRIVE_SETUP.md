# EDUSPHERE Google Drive Library — Current Setup

Google Drive is the canonical store for source PDFs. Supabase stores extracted chapter text, chapter metadata, instructions, generation jobs and generated resources. New PDF uploads from the Create Manually tab and local-PDF Resource Studio flow are saved to Google Drive; the source PDF is not copied into Supabase Storage. If OpenAI visual analysis is enabled, the PDF bytes are transmitted to OpenAI for that request.

## 1. Apply Supabase migrations

Apply every migration that is not already present in your project's migration history, in numeric order, through `0020_universal_resource_studio.sql`. This includes the Drive, academic catalogue, resource, instruction and game migrations between 0013 and 0018. Do not skip a numbered migration just because the current feature only uses part of it.

Do not re-run migrations blindly on a live database. Back up the project and compare the migration history first. Migration 0018 creates owner-scoped board/class-band instruction profiles. Migration 0020 adds the Universal Resource Studio; see `RESOURCE_STUDIO_SETUP.md`.

## 2. Configure Google Cloud OAuth

1. Create or select a Google Cloud project.
2. Enable the Google Drive API.
3. Configure the OAuth consent screen and add your Google account as a test user while the app is in testing.
4. Create an OAuth Client ID for a Web application.
5. Add this local redirect URI: `http://localhost:3000/api/drive/callback`.
6. Add your production callback URI when deploying.

EDUSPHERE requests `https://www.googleapis.com/auth/drive` because it must read the folder link you paste, list its descendants, create missing folders and upload PDFs. This scope grants broad access to all Drive files and Google classifies it as restricted. Personal use and development/testing may qualify for verification exceptions; a public production app generally needs restricted-scope verification, and server-side storage or transmission of restricted Drive data requires a Google-approved security assessment unless an exception applies. A narrower `drive.file` scope is recommended for most apps but normally requires a Google Picker flow or explicit sharing with the app; this version uses pasted folder links and therefore requests the broader scope. Review whether the broader scope is acceptable before deploying this app for other users.

## 3. Configure environment variables

Copy `.env.example` to `.env.local` and preserve your existing Supabase and AI settings. Set:

- `GOOGLE_CLIENT_ID`
- `GOOGLE_CLIENT_SECRET`
- `GOOGLE_REDIRECT_URI`
- `GOOGLE_TOKEN_ENCRYPTION_KEY`
- `GOOGLE_OAUTH_STATE_SECRET`
- `OPENAI_API_KEY` (optional, for direct PDF visual analysis and OpenAI resource generation)
- `OPENAI_MODEL` (a text-generation model ID enabled in your API project)
- `OPENAI_VISION_MODEL` (optional; a separate model ID enabled for PDF/image inputs)
- `AI_PROVIDER_ORDER=openai,freellmapi` if OpenAI should be the primary text-generation provider

Generate a 32-byte encryption key in PowerShell:

```powershell
[Convert]::ToBase64String([Security.Cryptography.RandomNumberGenerator]::GetBytes(32))
```

Generate a separate state secret:

```powershell
-join ((1..64 | ForEach-Object { '{0:x2}' -f (Get-Random -Maximum 256) }))
```

Never commit `.env.local`, Google secrets, OAuth refresh tokens, Supabase service-role keys or AI API keys.

### Optional OpenAI / ChatGPT API integration

To use OpenAI for text resource generation, set `AI_PROVIDER_ORDER=openai,freellmapi` and configure `OPENAI_BASE_URL`, `OPENAI_API_KEY`, `OPENAI_MODEL` and `OPENAI_API_FORMAT=openai-compatible`. The existing provider router calls the OpenAI-compatible Chat Completions endpoint. To enable direct visual PDF analysis, also set `OPENAI_VISION_MODEL` explicitly to a model enabled for PDF/image inputs; it uses the OpenAI Responses API and `input_file` with high PDF detail. This is a separate opt-in from text generation and can use a different model.

A ChatGPT website subscription/login is not an API credential. API requests require an API key and are billed through the OpenAI API platform separately from normal ChatGPT usage. PDF page-image processing can increase token usage; keep the vision call enabled only when the benefit is worth the cost.

## 4. Connect the library root

1. Start the app with `npm.cmd run dev`.
2. Sign in to EDUSPHERE.
3. Open **Google Drive** in the workspace.
4. Select **Connect Google account** and approve the requested permissions.
5. Create one folder in Google Drive, such as `EDUSPHERE Library`.
6. Paste that folder's URL into the root-folder field, choose **Verify folder**, then **Save root and scan**.

If Google was previously connected with `drive.readonly`, reconnect and approve the new `drive` scope. The app will scan the saved root and show its actual folder tree.

## 5. Upload PDFs and create missing folders

In the **Create Manually** tab, enter or select:

`Board / Class / Subject / Chapter`

Choose a PDF and upload. EDUSPHERE creates any missing folders below the saved root and uploads the PDF into the chapter folder. The class and subject fields accept custom text, so a missing `Class VI`, subject or chapter can be entered without first creating it manually in Drive. The upload endpoint validates the PDF signature and enforces a 20 MB limit.

The Drive tab is a PDF library only. Resource generation is performed separately in **Create Resources**.

## 6. Analyse and generate resources

1. Open **Create Resources**.
2. Choose a PDF from the indexed Google Drive selector, or select a local PDF. A local PDF is first uploaded to the saved Drive folder selected by board, class, subject and chapter.
3. Confirm the board, class, subject and chapter.
4. Start extraction. PDF.js extracts selectable text; Tesseract OCR processes image-only pages and pages containing embedded images/diagrams. If `OPENAI_API_KEY` and a vision-capable `OPENAI_VISION_MODEL` are configured, EDUSPHERE also sends the PDF directly to the OpenAI Responses API as a PDF input so the model can inspect page images, diagrams, charts and tables. The visual analysis is appended to the extracted chapter context. When enabled, the PDF bytes are transmitted to OpenAI for that request; EDUSPHERE does not persist that source file in Supabase. OpenAI API data-handling and retention terms apply to the request.
5. Select one or more resources: Lesson Plan, Worksheet, Student Notes, Assessment, Mind Map, Presentation, Teaching Aid, Interactive Worksheet or MCQ.
6. Complete the resource-specific details, such as lesson dates, notes page count, worksheet question count and presentation slide count.
7. Add extra instructions and generate. Each draft is saved against its board, class, subject and chapter in Supabase.
8. Open the Resource Hub to preview, edit, update, and export saved drafts as Word or PDF. Presentations also support PowerPoint export.

**Vision configuration and cost:** Direct PDF visual analysis requires an OpenAI API key and a model that accepts image inputs. PDF page images increase token usage; the app caps local uploads at 20 MB and limits the visual-analysis timeout/output. If no OpenAI vision model is configured or the call fails, PDF.js and Tesseract OCR still run as a fallback. OpenAI API usage is billed through the API platform, separately from ordinary ChatGPT usage; see the current API credits and billing documentation.

## 7. Board and class-band instructions

Open **Instructions** and use the **Board + Class-Band Command Library** to save competencies, learning outcomes, assessment expectations, table formats and special generation commands for a board and class band, for example `CBSE · Classes 3-5` or `CBSE · Classes 6-8`. The matching profile is automatically added to the AI prompt when resources are generated for that board and class.

## 8. Data and security model

- Google OAuth refresh tokens are encrypted and stored server-side.
- Drive upload and download endpoints require an authenticated EDUSPHERE user.
- The upload endpoint always starts at the user's saved root folder and creates descendants from the four validated folder names; it does not accept an arbitrary Drive parent ID from the browser.
- The download endpoint checks that the requested PDF belongs to the signed-in user's Drive index.
- Supabase tables use owner-scoped Row Level Security policies.
- Source PDFs remain in Google Drive. Extracted text and generated content are stored in Supabase.

The older Drive-to-Supabase import/sync endpoints have been removed from the active application so new PDFs are not silently copied into the `source-pdfs` bucket. The bucket and legacy metadata columns are retained by earlier migrations for backward compatibility with existing records.
