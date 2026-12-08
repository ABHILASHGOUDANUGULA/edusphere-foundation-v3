# EDUSPHERE Resource Hub implementation status

> **Historical snapshot:** This document records an earlier project state and may describe workflows or gaps that have since changed. For the current implementation, use `FINAL_DELIVERY_AUDIT.md`, `START_HERE.md` and `GOOGLE_DRIVE_SETUP.md`.


## Added in this workspace update

- The signed-in teacher now lands in a Resource Hub with board, class, subject, chapter and activity filters.
- The Hub reads active board names from `curricula`, classes and subjects from the academic catalog, the teacher's chapters, and the teacher's saved chapter drafts. It previews saved resource text and exports it as Word or PDF.
- Resource creation now collects activity-specific inputs for lesson plans, worksheets, assessments, notes, presentations, mind maps, teaching aids and learning games. Those inputs are sent to the AI request and persisted with the generation job.
- Each selected activity displays its own form, uses independent settings, and validates count/date ranges before starting generation. Lesson plans are selected by default rather than every resource type.
- Generated resources are saved to Supabase immediately; the review editor now accurately says so and saves teacher edits back to the same draft.
- Learning Game generation requests a standalone playable HTML document. When it contains valid HTML, the Hub previews it in a sandboxed iframe with a restrictive content security policy and offers the HTML download.
- Generation guidance now asks for measurable objectives, success criteria, formative checks, differentiation, worked answers/rubrics, accessible alternatives and activity-specific teaching structure.

## Existing data and deployment boundaries

- Board options come from configured active `curricula` rows and curriculum values already present on teacher-owned chapters and drafts. The current seed contains a starter NCERT / CBSE curriculum; this code does not invent a complete national/state board catalog or populate missing class-subject-chapter mappings.
- The Resource Hub lists the signed-in teacher's saved drafts. The current RLS policy on `resource_publications` is owner-only, so this update does not expose one teacher's draft to other teachers or claim to provide a public marketplace.
- Google Drive still supports OAuth and manual PDF import. It does not yet classify the PDFs, split textbooks into chapters, run unattended polling, or automatically generate resources. Teachers must map imported files before generation to prevent incorrect chapter placement.
- Generated HTML game quality depends on the configured AI service following the output contract. Three.js scenes load the Three.js package from jsDelivr, so 3D preview needs network access and WebGL-capable hardware; a 2D/text fallback is requested from the model.
- The prompt library remains teacher-editable and chapter-specific. Replace its defaults with the teacher's supplied activity instructions when those are ready.

## Activity design cues used

- Lesson plans ask for explicit goals and success criteria, timed teacher/student actions, checks for understanding, differentiated support and closure.
- Worksheets ask for scaffolded practice, varied question formats, response space and answer reasoning.
- Assessments ask for objective alignment, marks, rubrics or keys and information that guides the next teaching step.
- Student notes, presentations, mind maps and teaching aids request concise accessible structure, retrieval, speaker notes, hierarchy, materials and adaptations.
- Games request a clear learning objective, feedback, scoring/progress, keyboard and touch support, accessibility and a non-3D fallback.

These cues follow the formative assessment cycle described by the [Institute of Education Sciences](https://ies.ed.gov/use-work/resource-library/report/descriptive-study/formative-assessment-and-elementary-school-student-academic-achievement-review-evidence), the planning/monitoring/reflection focus in the [Education Endowment Foundation's metacognition guidance](https://educationendowmentfoundation.org.uk/education-evidence/teaching-learning-toolkit/metacognition-and-self-regulation), and UNESCO's requirements for multilingual, accessible and low-cost-device-friendly digital learning platforms in its [Public Digital Learning Platforms Charter](https://www.unesco.org/en/digital-education/learning-platforms-gateway/charter). The 3D request follows the supported WebGL rendering path documented in the [Three.js WebGLRenderer reference](https://threejs.org/docs/pages/WebGLRenderer).

## Verification status

- `npx.cmd tsc --noEmit` passed.
- `npm.cmd run lint` passed with no warnings.
- `npm.cmd run build` passed on Next.js 16.4.6.
- `git diff --check` passed.
- `npm.cmd run lint` passed with no warnings.
- `npm.cmd run build` passed on Next.js 16.4.6.
- Live Supabase read/write, AI generation, Google OAuth, and interactive browser behavior still require the configured services and a signed-in session; those were not exercised here.
