# EDUSPHERE Product Research Notes

Research reviewed on 8 December 2026. These notes capture workflow patterns, not copied interface or proprietary implementation details.

## Reference products and patterns

- **MagicSchool** — Its product catalogue spans lesson planning, worksheets, quizzes and presentations. Its plans also describe editable outputs, export to Google/Microsoft tools, and district alignment using school-specific documents. EDUSPHERE adopts a broad resource catalogue, editable drafts and reusable school/board instructions. Sources: https://www.magicschool.ai/pricing and https://www.magicschool.ai/magic-tools
- **Diffit** — Its teacher workflow accepts articles, PDFs and images, adapts instructional materials to learner reading levels, supports standards alignment, creates activities and exports resources to common classroom tools. EDUSPHERE adopts source-first PDF intake, class-band guidance, resource-specific generation and editable exports. Source: https://support.diffit.me/hc/en-us/articles/21792858262157-How-to-get-started-on-Diffit
- **Brisk Teaching** — Its instructional-material workflow starts from PDFs, images, documents and online resources; it creates presentations, guided notes, quizzes and lesson materials. Its curriculum-intelligence materials emphasise district-specific standards, instructional priorities and uploaded curriculum. EDUSPHERE adopts chapter-first resource creation and saved board/class-band competencies and formats. Sources: https://www.briskteaching.com/create-instructional-materials and https://www.briskteaching.com/curriculum-intelligence

## Product decisions applied

1. **Browse before generating:** Board → Class → Subject → Chapter → Resource Type is the primary navigation. Major Indian boards and common international curricula are shown as cards; actual chapters come from saved chapter records and the Google Drive PDF folder hierarchy.
2. **Source-grounded generation:** PDFs are stored in Google Drive, extracted with PDF.js and OCR, and linked to a chapter before generation. Generated content is stored separately from the source document.
3. **Reusable standards and formats:** Teachers can store competencies, learning outcomes, tables, formats and generation rules per board and class band.
4. **Resource-specific inputs:** Lesson plans collect dates and periods; notes collect page count; worksheets and assessments collect question count; presentations collect slide count.
5. **Teacher remains in control:** Generated content is a draft, editable and updateable before use. Word, PDF and PowerPoint exports are available where relevant.
6. **Clear separation of concerns:** Google Drive stores source PDFs; Supabase stores structured metadata, extracted text, instructions, generation jobs and generated resources.

## PDF visual understanding

The app always extracts selectable PDF text and OCRs image-containing pages. When configured with `OPENAI_API_KEY` and a vision-capable `OPENAI_VISION_MODEL`, it also sends the original PDF bytes to the OpenAI Responses API using the documented PDF `input_file` format at high visual detail. This enables model inspection of page images and diagrams, not merely OCR. The request is opt-in and falls back to PDF.js/Tesseract if unavailable or unsuccessful. PDF file inputs include both extracted text and page images, can increase token usage, and require a model that accepts image inputs; each file must be under 50 MB (the app imposes a stricter 20 MB limit). Source: https://developers.openai.com/api/docs/guides/file-inputs

OpenAI API usage is billed through the API platform. A ChatGPT app subscription does not itself provide a general API key or make API calls free. Source: https://developers.openai.com/api/docs/guides/chatgpt-api-credits

## Google Drive permission decision

The pasted-root-folder workflow uses the full `drive` scope to list existing folder descendants and create/upload files beneath the selected root. Google classifies this as restricted. The narrower `drive.file` scope is recommended for most apps but generally requires a Picker or explicit per-file sharing. Public deployments should review verification and security-assessment requirements before enabling this integration. Source: https://developers.google.com/workspace/drive/api/guides/api-specific-auth
