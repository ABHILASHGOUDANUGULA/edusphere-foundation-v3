"use client";

import { useEffect, useMemo, useRef, useState, type ChangeEvent } from "react";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import GameStudio from "@/components/GameStudio";
import DriveCatalog from "@/components/DriveCatalog";
import { savePowerPointArtifact } from "@/lib/presentation-client";
import InteractiveWorksheet from "@/components/InteractiveWorksheet";
import FormattedResource from "@/components/FormattedResource";
import {
  Activity, ArrowDownToLine, ArrowRight, ArrowUpRight, BookOpen,
  Check, CheckCircle2, ChevronDown, CloudUpload,
  FileCheck2, FileText, GraduationCap, HardDrive, Layers3,
  Library, ListChecks, Menu, RefreshCw, Search, Settings2, ShieldCheck,
  Sparkles, UploadCloud, X, Zap, AlertCircle, Clock3,
  BookMarked, Plus, Trash2, Save, Gamepad2,
} from "lucide-react";

type Section = "hub" | "game-studio" | "upload" | "drive" | "ai-settings" | "instructions" | "resources" | "activity";
type ResourceType =
  | "Lesson Plan" | "Worksheet" | "Student Notes" | "Assessment"
  | "Learning Game" | "Mind Map" | "Presentation" | "Teaching Aid" | "Interactive Worksheet" | "MCQ";

type Analysis = {
  fileName: string;
  pageCount: number;
  characterCount: number;
  extractedText: string;
  message?: string;
};

type GeneratedDraft = {
  id: string;
  chapterId?: string;
  title: string;
  resourceType: ResourceType;
  grade: string;
  subject: string;
  chapter: string;
  content: string;
  createdAt: string;
  curriculum?: string;
};
type HubChapter = { id: string; class_id: string; subject_id: string; lesson_name: string; lesson_number: string | null; curriculum: string | null };

const RESOURCE_TYPES: ResourceType[] = [
  "Lesson Plan", "Worksheet", "Student Notes", "Assessment",
  "Learning Game", "Mind Map", "Presentation", "Teaching Aid", "Interactive Worksheet", "MCQ",
];

const NAV: { id: Section; label: string; description: string; icon: typeof UploadCloud }[] = [
  { id: "hub", label: "Resource Hub", description: "Browse resources by board and chapter", icon: Library },
  { id: "game-studio", label: "AI Game Studio", description: "Create playable games from chapters", icon: Gamepad2 },
  { id: "upload", label: "PDF Upload", description: "Add and process textbook PDFs", icon: UploadCloud },
  { id: "drive", label: "Google Drive", description: "Automate incoming documents", icon: HardDrive },
  { id: "ai-settings", label: "AI Provider Settings", description: "Check server-side AI configuration", icon: Settings2 },
  { id: "instructions", label: "Instruction Centre", description: "Reusable AI instructions", icon: BookMarked },
  { id: "resources", label: "Generated Resources", description: "Browse and review outputs", icon: Library },
  { id: "activity", label: "Generation Activity", description: "Track processing jobs", icon: Activity },
];

const SECTION_META: Record<Section, { title: string; subtitle: string; icon: typeof UploadCloud }> = {
  hub: { title: "Resource Hub", subtitle: "Browse your saved resources by board, class, subject, chapter and activity.", icon: Library },
  "game-studio": { title: "AI Game Studio", subtitle: "Analyze textbook chapters and create reviewed 2D or 3D learning games.", icon: Gamepad2 },
  upload: {
    title: "PDF Upload",
    subtitle: "Bring a textbook or chapter PDF into your resource-production workflow.",
    icon: UploadCloud,
  },
  drive: {
    title: "Google Drive Automation",
    subtitle: "Prepare a monitored Drive workflow for automatic chapter processing.",
    icon: HardDrive,
  },
  "ai-settings": { title: "AI Provider Settings", subtitle: "Review connection status and fallback configuration without exposing server credentials.", icon: Settings2 },
  instructions: {
    title: "Instruction Centre",
    subtitle: "Create consistent, reusable guidance for every resource type.",
    icon: BookMarked,
  },
  resources: {
    title: "Generated Resources",
    subtitle: "Review generated teaching materials and organise them by type or chapter.",
    icon: Library,
  },
  activity: {
    title: "Generation Activity",
    subtitle: "Follow document analysis and resource-generation progress.",
    icon: Activity,
  },
};

function formatBytes(bytes: number) {
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function boardLabel(value: string | null | undefined) {
  if (!value) return "Unspecified board";
  return value === "NCERT" ? "NCERT / CBSE" : value;
}

function gameHtmlDocument(content: string) {
  const source = content.trim().replace(/^```(?:html)?\s*/i, "").replace(/\s*```$/, "");
  if (!/<html[\s>]/i.test(source)) return "";
  const policy = `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline' https://cdn.jsdelivr.net; style-src 'unsafe-inline'; img-src data: blob:; font-src data:; connect-src 'none'; form-action 'none'; base-uri 'none'">`;
  if (/<head[^>]*>/i.test(source)) return source.replace(/<head[^>]*>/i, (head) => `${head}${policy}`);
  return source.replace(/<html[^>]*>/i, (html) => `${html}<head>${policy}</head>`);
}

function AppBadge({ children, tone = "neutral" }: { children: React.ReactNode; tone?: "neutral" | "success" | "warning" | "purple" | "blue" }) {
  return <span className={`es-badge es-badge-${tone}`}>{children}</span>;
}

export default function Dashboard() {
  const supabase = useMemo(() => createSupabaseBrowserClient(), []);
  const [userId, setUserId] = useState("");
  const [classes, setClasses] = useState<{id:string;name:string;sort_order:number}[]>([]);
  const [subjects, setSubjects] = useState<{id:string;class_id:string;name:string}[]>([]);
  const [chapterOptions, setChapterOptions] = useState<{id:string;lesson_name:string;lesson_number:string|null}[]>([]);
  const [chapterId, setChapterId] = useState("");
  const [newSubjectName, setNewSubjectName] = useState("");
  const [addingSubject, setAddingSubject] = useState(false);
  const [active, setActive] = useState<Section>("hub");
  const [mobileOpen, setMobileOpen] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [analysis, setAnalysis] = useState<Analysis | null>(null);
  const [analyzing, setAnalyzing] = useState(false);
  const [error, setError] = useState("");
  const [grade, setGrade] = useState("Class 5");
  const [subject, setSubject] = useState("Mathematics");
  const [curriculum, setCurriculum] = useState("NCERT / CBSE");
  const [chapter, setChapter] = useState("");
  const [language, setLanguage] = useState("English");
  const [duration, setDuration] = useState("40 minutes");
  const [requirements, setRequirements] = useState("");
  const [selectedTypes, setSelectedTypes] = useState<ResourceType[]>(["Lesson Plan"]);
  const [generating, setGenerating] = useState(false);
  const [draft, setDraft] = useState<GeneratedDraft | null>(null);
  const [draftTitle, setDraftTitle] = useState("");
  const [draftContent, setDraftContent] = useState("");
  const [search, setSearch] = useState("");
  const [viewMode, setViewMode] = useState<"type" | "chapter">("type");
  const [instructionType, setInstructionType] = useState<ResourceType>("Lesson Plan");
  const [instructionText, setInstructionText] = useState(
    "Use the uploaded textbook chapter as the primary source. Align the output with the relevant curriculum and grade. Keep language age-appropriate, practical and classroom-ready. Do not invent textbook facts or chapter details."
  );
  const [resourceReloadToken, setResourceReloadToken] = useState(0);
  const [drafts, setDrafts] = useState<GeneratedDraft[]>([]);
  const [jobs, setJobs] = useState<{ id: string; name: string; status: string; detail: string; time: string }[]>([]);
  const [hubDrafts, setHubDrafts] = useState<GeneratedDraft[]>([]);
  const [catalogBoards, setCatalogBoards] = useState<string[]>([]);
  const [hubChaptersCatalog, setHubChaptersCatalog] = useState<HubChapter[]>([]);
  const [hubBoard, setHubBoard] = useState("");
  const [hubGrade, setHubGrade] = useState("");
  const [hubSubject, setHubSubject] = useState("");
  const [hubChapter, setHubChapter] = useState("");
  const [hubType, setHubType] = useState("");
  const [hubSearch, setHubSearch] = useState("");
  const [hubSelected, setHubSelected] = useState<GeneratedDraft | null>(null);
  const [aiProviderStatus, setAIProviderStatus] = useState<{ configured: boolean; providers: { provider: string; models: string[]; timeoutMs: number; jsonMode: boolean }[]; fallbackBudgetMs: number } | null>(null);
  const [aiProviderLoading, setAIProviderLoading] = useState(false);
  const [aiProviderError, setAIProviderError] = useState("");
  const [lessonDetails, setLessonDetails] = useState({ commencement: "", completion: "", students: "", periods: "", section: "" });
  const [worksheetDetails, setWorksheetDetails] = useState({ headings: "Student name, Roll number, Class, Date", questionCount: "10", difficulty: "Mixed" });
  const [gameDetails, setGameDetails] = useState({ format: "Interactive classroom game", mechanics: "", duration: "15 minutes" });
  const [otherActivityDetails, setOtherActivityDetails] = useState({ assessmentCount: "8", assessment: "Mix of recall, application and reasoning", notesFormat: "Clear headings and examples", presentationSlides: "8", presentationStyle: "Clear headings and examples", mindMapBranches: "6", aid: "Low-cost classroom materials" });

  const fileInput = useRef<HTMLInputElement>(null);
  const meta = SECTION_META[active];
  const selectedClass = classes.find((item) => item.name === grade);
  const selectedSubject = subjects.find((item) => item.name === subject && item.class_id === selectedClass?.id);
  const selectedClassId = selectedClass?.id;
  const selectedSubjectId = selectedSubject?.id;

  async function refreshAIProviderStatus() {
    setAIProviderLoading(true); setAIProviderError("");
    try {
      const response = await fetch("/api/ai/status", { cache: "no-store" });
      const result = await response.json().catch(() => null);
      if (!response.ok) throw new Error(result?.error || "Unable to check AI settings.");
      setAIProviderStatus(result);
    } catch (reason) { setAIProviderError(reason instanceof Error ? reason.message : "Unable to check AI settings."); }
    finally { setAIProviderLoading(false); }
  }

  useEffect(() => {
    let alive = true;
    async function loadWorkspace() {
      if (!supabase) { setError("Supabase is not configured. Check NEXT_PUBLIC_SUPABASE_URL and the public key."); return; }
      const { data: auth, error: authError } = await supabase.auth.getUser();
      if (authError || !auth.user) { setError("Please sign in to use the resource workspace."); return; }
      if (!alive) return;
      setUserId(auth.user.id);
      const [{ data: classRows, error: classError }, { data: subjectRows, error: subjectError }] = await Promise.all([
        supabase.from("academic_classes").select("id,name,sort_order").order("sort_order"),
        supabase.from("subjects").select("id,class_id,subjects").order("subjects"),
      ]);
      if (!alive) return;
      if (classError || subjectError) { setError(classError?.message || subjectError?.message || "Unable to load academic data."); return; }
      const classList = classRows ?? [];
      const subjectList = (subjectRows ?? []).map((row) => ({
        id: row.id,
        class_id: row.class_id,
        name: row.subjects,
      }));
      setClasses(classList);
      setSubjects(subjectList);
      const { data: catalogRows } = await supabase.from("curricula").select("name,board_name").eq("is_active", true);
      if (alive) setCatalogBoards((catalogRows ?? []).map((row) => row.board_name || row.name).filter(Boolean));
      const initialClass = classList.find((row) => row.name === "Class 5") || classList[0];
      if (initialClass) setGrade((current) => classList.some((row) => row.name === current) ? current : initialClass.name);
      const firstSubject = subjectList.find((row) => row.class_id === initialClass?.id) || subjectList[0];
      if (firstSubject) setSubject(firstSubject.name);
    }
    void loadWorkspace();
    return () => { alive = false; };
  }, [supabase]);

  useEffect(() => {
    if (!supabase || !userId || !selectedClassId || !selectedSubjectId) return;
    let alive = true;
    void supabase.from("chapters").select("id,lesson_name,lesson_number").eq("owner_id", userId).eq("class_id", selectedClassId).eq("subject_id", selectedSubjectId).eq("curriculum", curriculum).order("lesson_number").then(({data, error: queryError}) => {
      if (!alive) return;
      if (queryError) {
        setError(`Unable to load chapters: ${queryError.message}`);
        return;
      }
      setChapterOptions(data ?? []);
      const first = data?.[0];
      if (first) { setChapterId(first.id); setChapter(first.lesson_name); }
      else { setChapterId(""); setChapter(""); }
    });
    return () => { alive = false; };
  }, [supabase, userId, selectedClassId, selectedSubjectId, curriculum]);

  useEffect(() => {
    if (!supabase || !userId) return;
    let alive = true;
    async function loadSelectedInstruction() {
      if (!supabase) return;
      const baseQuery = supabase.from("instruction_profiles").select("instructions")
        .eq("owner_id", userId).eq("resource_type", instructionType).eq("is_default", true);
      const [{ data: chapterProfile }, { data: defaultProfiles }] = await Promise.all([
        chapterId
          ? supabase.from("chapter_instructions").select("instructions").eq("owner_id", userId).eq("chapter_id", chapterId).eq("resource_type", instructionType).maybeSingle()
          : Promise.resolve({ data: null }),
        baseQuery,
      ]);
      if (!alive) return;
      const selected = chapterProfile?.instructions || defaultProfiles?.[0]?.instructions;
      setInstructionText(selected || "Use the uploaded textbook chapter as the primary source. Align the output with the relevant curriculum and grade. Keep language age-appropriate, practical and classroom-ready. Do not invent textbook facts or chapter details.");
    }
    void loadSelectedInstruction();
    return () => { alive = false; };
  }, [supabase, userId, instructionType, chapterId]);

  
useEffect(() => {
  if (!supabase || !userId || !chapterId) return;

  let alive = true;

  async function loadChapterWorkspace() {
    if (!supabase) return;

    const [{ data: draftRows }, { data: jobRows }] = await Promise.all([
      supabase
        .from("chapter_resource_drafts")
        .select("id,title,resource_type,grade,subject,chapter,content,created_at,chapter_id")
        .eq("owner_id", userId)
        .eq("chapter_id", chapterId)
        .order("created_at", { ascending: false }),

      supabase
        .from("generation_jobs")
        .select("id,resource_type,status,error_message,created_at")
        .eq("owner_id", userId)
        .eq("chapter_id", chapterId)
        .order("created_at", { ascending: false })
        .limit(50),
    ]);

    if (!alive) return;

    setDrafts(
      (draftRows ?? []).map((row) => ({
        id: row.id,
        chapterId: row.chapter_id,
        title: row.title,
        resourceType: row.resource_type as ResourceType,
        grade: row.grade,
        subject: row.subject,
        chapter: row.chapter,
        content: row.content,
        createdAt: row.created_at,
      }))
    );

    setJobs(
      (jobRows ?? []).map((row) => ({
        id: row.id,
        name: `${chapter} · ${row.resource_type}`,
        status:
          row.status === "completed"
            ? "Completed"
            : row.status === "failed"
              ? "Failed"
              : "Processing",
        detail: row.error_message || `Persisted ${row.status} job`,
        time: new Date(row.created_at).toLocaleString(),
      }))
    );
  }

  loadChapterWorkspace().catch((error) => {
    console.error("Failed to load chapter workspace:", error);
  });

  return () => {
    alive = false;
  };
}, [supabase, userId, chapterId, chapter]);

  useEffect(() => {
    if (!supabase || !userId) return;
    let alive = true;
    void Promise.all([
      supabase.from("chapter_resource_drafts")
        .select("id,title,resource_type,grade,subject,chapter,content,created_at,chapter_id,curriculum")
        .eq("owner_id", userId).order("updated_at", { ascending: false }).limit(1000),
      supabase.from("chapters")
        .select("id,class_id,subject_id,lesson_name,lesson_number,curriculum")
        .eq("owner_id", userId).order("lesson_number"),
    ]).then(([{ data, error: queryError }, { data: chapterRows }]) => {
        if (!alive) return;
        if (queryError) { setError(`Unable to load Resource Hub: ${queryError.message}`); return; }
        setHubChaptersCatalog((chapterRows ?? []) as HubChapter[]);
        setHubDrafts((data ?? []).map((row) => ({
          id: row.id, chapterId: row.chapter_id, title: row.title,
          resourceType: row.resource_type as ResourceType, grade: row.grade,
          subject: row.subject, chapter: row.chapter, content: row.content,
          createdAt: row.created_at, curriculum: row.curriculum,
        })));
      });
    return () => { alive = false; };
  }, [supabase, userId, resourceReloadToken]);


  const filteredDrafts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return drafts.filter((item) =>
      !q || [item.title, item.resourceType, item.grade, item.subject, item.chapter].some((v) => v.toLowerCase().includes(q))
    );
  }, [drafts, search]);

  const hubBoards = useMemo(() => [...new Set([...catalogBoards, ...hubChaptersCatalog.map((item) => boardLabel(item.curriculum)), ...hubDrafts.map((item) => boardLabel(item.curriculum))])].sort(), [catalogBoards, hubChaptersCatalog, hubDrafts]);
  const hubGrades = useMemo(() => [...new Set([
    ...hubChaptersCatalog.filter((item) => !hubBoard || boardLabel(item.curriculum) === hubBoard).map((item) => classes.find((row) => row.id === item.class_id)?.name || ""),
    ...hubDrafts.filter((item) => !hubBoard || boardLabel(item.curriculum) === hubBoard).map((item) => item.grade),
  ].filter(Boolean))].sort((a, b) => a.localeCompare(b, undefined, { numeric: true })), [hubChaptersCatalog, hubDrafts, hubBoard, classes]);
  const hubSubjects = useMemo(() => [...new Set([
    ...hubChaptersCatalog.filter((item) => (!hubBoard || boardLabel(item.curriculum) === hubBoard) && (!hubGrade || classes.find((row) => row.id === item.class_id)?.name === hubGrade)).map((item) => subjects.find((row) => row.id === item.subject_id)?.name || ""),
    ...hubDrafts.filter((item) => (!hubBoard || boardLabel(item.curriculum) === hubBoard) && (!hubGrade || item.grade === hubGrade)).map((item) => item.subject),
  ].filter(Boolean))].sort(), [hubChaptersCatalog, hubDrafts, hubBoard, hubGrade, classes, subjects]);
  const hubChapters = useMemo(() => [...new Set([
    ...hubChaptersCatalog.filter((item) => (!hubBoard || boardLabel(item.curriculum) === hubBoard) && (!hubGrade || classes.find((row) => row.id === item.class_id)?.name === hubGrade) && (!hubSubject || subjects.find((row) => row.id === item.subject_id)?.name === hubSubject)).map((item) => item.lesson_name),
    ...hubDrafts.filter((item) => (!hubBoard || boardLabel(item.curriculum) === hubBoard) && (!hubGrade || item.grade === hubGrade) && (!hubSubject || item.subject === hubSubject)).map((item) => item.chapter),
  ].filter(Boolean))].sort((a, b) => a.localeCompare(b, undefined, { numeric: true })), [hubChaptersCatalog, hubDrafts, hubBoard, hubGrade, hubSubject, classes, subjects]);
  const hubAvailableTypes = useMemo(() => [...new Set(hubDrafts.filter((item) => (!hubBoard || boardLabel(item.curriculum) === hubBoard) && (!hubGrade || item.grade === hubGrade) && (!hubSubject || item.subject === hubSubject) && (!hubChapter || item.chapter === hubChapter)).map((item) => item.resourceType))].sort(), [hubDrafts, hubBoard, hubGrade, hubSubject, hubChapter]);
  const hubActivities = useMemo(() => hubDrafts.filter((item) => (!hubBoard || boardLabel(item.curriculum) === hubBoard) && (!hubGrade || item.grade === hubGrade) && (!hubSubject || item.subject === hubSubject) && (!hubChapter || item.chapter === hubChapter) && (!hubType || item.resourceType === hubType) && (!hubSearch || `${item.title} ${item.resourceType} ${item.chapter}`.toLocaleLowerCase().includes(hubSearch.toLocaleLowerCase()))), [hubDrafts, hubBoard, hubGrade, hubSubject, hubChapter, hubType, hubSearch]);

  function navigate(section: Section) {
    setActive(section);
    setMobileOpen(false);
    setError("");
  }

  function selectFile(event: ChangeEvent<HTMLInputElement>) {
    const next = event.target.files?.[0] ?? null;
    setError("");
    setAnalysis(null);
    setFile(next);
    if (next && next.type !== "application/pdf" && !next.name.toLowerCase().endsWith(".pdf")) {
      setFile(null);
      setError("Please choose a PDF file.");
    } else if (next && next.size > 20 * 1024 * 1024) {
      setFile(null);
      setError("The selected PDF is larger than 20 MB. Please choose a smaller file.");
    }
  }

  async function analyzePdf() {
    if (!file) { setError("Choose a PDF before starting analysis."); return; }
    if (!supabase) { setError("Supabase is not configured. Add NEXT_PUBLIC_SUPABASE_URL and a publishable or anon key to .env.local, then restart the dev server."); return; }
    if (!userId) { setError("Your sign-in session is not ready. Sign in again, then retry the upload."); return; }
    if (!selectedClass) { setError(classes.length ? "Choose a class before uploading." : "No classes are available. Check that the academic_classes table is populated and readable in Supabase."); return; }
    if (!selectedSubject) { setError(subjects.some((item) => item.class_id === selectedClass.id) ? "Choose a subject before uploading." : `No subjects are available for ${selectedClass.name}. Add a subject to the academic catalog first.`); return; }
    if (!chapter.trim()) { setError("Enter a chapter name before analysing the PDF."); return; }
    setAnalyzing(true); setError(""); setAnalysis(null);
    const jobId = crypto.randomUUID();
    let uploadedStoragePath = "";
    let uploadedFileId = "";
    let chapterTextSaved = false;
    setJobs((old) => [{ id: jobId, name: file.name, status: "Processing", detail: "Uploading source PDF and extracting text", time: new Date().toLocaleString() }, ...old]);
    try {
      const storagePath = `${userId}/${crypto.randomUUID()}-${file.name.replace(/[^a-zA-Z0-9._-]/g, "_")}`;
      uploadedStoragePath = storagePath;
      const { error: uploadError } = await supabase.storage.from("source-pdfs").upload(storagePath, file, { contentType: "application/pdf", upsert: false });
      if (uploadError) throw new Error(`Source PDF upload failed: ${uploadError.message}`);
      let currentChapterId = chapterId;
      if (!currentChapterId) {
        const { data: existing } = await supabase.from("chapters").select("id").eq("owner_id", userId).eq("class_id", selectedClass.id).eq("subject_id", selectedSubject.id).eq("lesson_name", chapter.trim()).eq("curriculum", curriculum).maybeSingle();
        if (existing?.id) currentChapterId = existing.id;
        else {
          const { data: created, error: chapterError } = await supabase.from("chapters").insert({ owner_id: userId, class_id: selectedClass.id, subject_id: selectedSubject.id, lesson_number: "", lesson_name: chapter.trim(), curriculum, source_type: "manual", processing_status: "pending" }).select("id").single();
          if (chapterError || !created) throw new Error(chapterError?.code === "42501"
            ? "Chapter database permissions are missing. Apply supabase/migrations/0010_chapter_owner_access.sql in Supabase, then retry."
            : `Chapter record could not be created: ${chapterError?.message || "No record returned"}`);
          currentChapterId = created.id;
        }
        setChapterId(currentChapterId);
      }
      const { data: fileRow, error: fileError } = await supabase.from("chapter_files").insert({ owner_id: userId, chapter_id: currentChapterId, file_name: file.name, storage_path: storagePath, mime_type: "application/pdf", file_size: file.size, extraction_status: "processing" }).select("id").single();
      if (fileError) throw new Error(fileError.code === "42501"
        ? "PDF file database permissions are missing. Apply supabase/migrations/0010_chapter_owner_access.sql in Supabase, then retry."
        : `File record could not be saved: ${fileError.message}`);
      uploadedFileId = fileRow.id;
      const body = new FormData(); body.append("file", file);
      const response = await fetch("/api/documents/analyze", { method: "POST", body });
      const data = await response.json();
      if (!response.ok || !data.success) throw new Error(data.error || "PDF analysis failed.");
      const result: Analysis = { fileName: data.fileName || file.name, pageCount: Number(data.pageCount || 0), characterCount: Number(data.characterCount || 0), extractedText: String(data.extractedText || ""), message: data.message };
      const { error: updateError } = await supabase.from("chapters").update({ extracted_content: result.extractedText, processing_status: "completed", updated_at: new Date().toISOString() }).eq("id", currentChapterId).eq("owner_id", userId);
      if (updateError) throw new Error(`Text was extracted but chapter update failed: ${updateError.message}`);
      chapterTextSaved = true;
      const { error: fileUpdateError } = await supabase.from("chapter_files").update({ extraction_status: "completed" }).eq("id", fileRow.id).eq("owner_id", userId);
      if (fileUpdateError) throw new Error(`Text was saved, but the file status could not be updated: ${fileUpdateError.message}`);
      setAnalysis(result);
      setJobs((old) => old.map((job) => job.id === jobId ? { ...job, status: "Completed", detail: `${result.pageCount} pages · ${result.characterCount.toLocaleString()} characters saved to Supabase` } : job));
    } catch (err) {
      const message = err instanceof Error ? err.message : "Unable to analyse this PDF.";
      if (uploadedFileId) {
        await supabase.from("chapter_files").update({ extraction_status: "failed" }).eq("id", uploadedFileId).eq("owner_id", userId);
      }
      if (uploadedStoragePath && !chapterTextSaved) {
        const { error: cleanupError } = await supabase.storage.from("source-pdfs").remove([uploadedStoragePath]);
        if (cleanupError) console.error("Failed to remove incomplete PDF upload:", cleanupError.message);
      }
      setError(message); setJobs((old) => old.map((job) => job.id === jobId ? { ...job, status: "Failed", detail: message } : job));
    } finally { setAnalyzing(false); }
  }

  function toggleType(type: ResourceType) {
    setSelectedTypes((old) => old.includes(type) ? old.filter((x) => x !== type) : [...old, type]);
  }

  async function generateResource() {
    if (!chapter.trim() || !analysis?.extractedText) { setError("Upload and analyse the chapter PDF first."); return; }
    if (!supabase || !userId || !chapterId) { setError("The chapter is not linked to your Supabase workspace. Analyse the PDF again after selecting class and subject."); return; }
    if (!selectedTypes.length) { setError("Select at least one resource type."); return; }
    if (selectedTypes.includes("Lesson Plan") && lessonDetails.commencement && lessonDetails.completion && lessonDetails.completion < lessonDetails.commencement) { setError("Lesson plan completion date must be on or after the commencement date."); return; }
    if (selectedTypes.includes("Worksheet") && (!Number.isInteger(Number(worksheetDetails.questionCount)) || Number(worksheetDetails.questionCount) < 1 || Number(worksheetDetails.questionCount) > 100 || !worksheetDetails.headings.trim())) { setError("Enter worksheet headings and a question count from 1 to 100."); return; }
    if (selectedTypes.includes("Assessment") && (!Number.isInteger(Number(otherActivityDetails.assessmentCount)) || Number(otherActivityDetails.assessmentCount) < 1 || Number(otherActivityDetails.assessmentCount) > 100)) { setError("Assessment question count must be from 1 to 100."); return; }
    if (selectedTypes.includes("Presentation") && (!Number.isInteger(Number(otherActivityDetails.presentationSlides)) || Number(otherActivityDetails.presentationSlides) < 1 || Number(otherActivityDetails.presentationSlides) > 100)) { setError("Presentation slide count must be from 1 to 100."); return; }
    if (selectedTypes.includes("Mind Map") && (!Number.isInteger(Number(otherActivityDetails.mindMapBranches)) || Number(otherActivityDetails.mindMapBranches) < 2 || Number(otherActivityDetails.mindMapBranches) > 30)) { setError("Mind map branch count must be from 2 to 30."); return; }
    setGenerating(true); setError("");
    const typesToGenerate = [...selectedTypes];
    for (const type of typesToGenerate) {
      const jobId = crypto.randomUUID();
      setJobs((old) => [{ id: jobId, name: `${chapter} · ${type}`, status: "Processing", detail: "Creating persistent generation job", time: new Date().toLocaleString() }, ...old]);
      let persistedJobId = "";
      try {
        const activityRequirements = type === "Lesson Plan"
          ? `Lesson plan details: date of commencement ${lessonDetails.commencement || "not specified"}; date of completion ${lessonDetails.completion || "not specified"}; students ${lessonDetails.students || "not specified"}; periods ${lessonDetails.periods || duration}; section ${lessonDetails.section || "not specified"}.`
          : type === "Worksheet"
            ? `Worksheet details: include these learner information headings: ${worksheetDetails.headings}; create ${worksheetDetails.questionCount} questions; difficulty: ${worksheetDetails.difficulty}.`
            : type === "Learning Game"
              ? `Game design details: format ${gameDetails.format}; duration ${gameDetails.duration}; preferred mechanics: ${gameDetails.mechanics || "choose age-appropriate mechanics"}. Make rules, objectives, feedback and accessibility clear.`
              : type === "Assessment"
                ? `Assessment details: prepare ${otherActivityDetails.assessmentCount} questions; question mix: ${otherActivityDetails.assessment}; include marks and an answer key.`
                : type === "Student Notes"
                  ? `Student notes details: use ${otherActivityDetails.notesFormat}; keep explanations age-appropriate and include a short recap.`
                  : type === "Presentation"
                    ? `Presentation details: prepare approximately ${otherActivityDetails.presentationSlides} slides; ${otherActivityDetails.presentationStyle}; include speaker notes and image/diagram suggestions.`
                    : type === "Mind Map"
                      ? `Mind map details: organise the concepts in ${otherActivityDetails.mindMapBranches} main branches; show hierarchy and cross-links clearly.`
                      : type === "Teaching Aid"
                        ? `Teaching aid details: suggest ${otherActivityDetails.aid}; include materials, preparation, classroom steps and adaptations.`
                        : "";
        const completeRequirements = [requirements, activityRequirements].filter(Boolean).join("\n\n");
        const activityDetails = type === "Lesson Plan" ? lessonDetails : type === "Worksheet" ? worksheetDetails : type === "Learning Game" ? gameDetails : otherActivityDetails;
        const { data: job, error: jobError } = await supabase.from("generation_jobs").insert({ id: jobId, owner_id: userId, chapter_id: chapterId, resource_type: type, status: "processing", attempts: 1, input_data: { curriculum, grade, subject, chapter, language, duration, requirements: completeRequirements, activityDetails } }).select("id").single();
        if (jobError || !job) throw new Error(jobError?.code === "42501"
          ? "Generation job permissions are missing. Apply supabase/migrations/0011_teacher_resource_access.sql in Supabase, then retry."
          : `Could not create generation job: ${jobError?.message || "No job returned"}`);
        persistedJobId = job.id;
        const { data: chapterInstruction } = await supabase.from("chapter_instructions").select("instructions").eq("owner_id", userId).eq("chapter_id", chapterId).eq("resource_type", type).maybeSingle();
        const { data: defaultInstruction } = await supabase.from("instruction_profiles").select("instructions").eq("owner_id", userId).eq("resource_type", type).eq("is_default", true).maybeSingle();
        const response = await fetch("/api/ai/generate", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ resourceType: type, curriculum, grade, subject, chapter, extractedText: analysis.extractedText, requirements: [chapterInstruction?.instructions, defaultInstruction?.instructions, completeRequirements, "Use the extracted textbook content as the primary source. Do not invent textbook facts. Distinguish suggested activities from facts stated in the source."].filter(Boolean).join("\n\n"), duration, language }) });
        const data = await response.json();
        if (!response.ok || !data.success || typeof data.content !== "string" || !data.content.trim()) throw new Error(data.error || "The AI service did not return usable content.");
        const title = `${chapter} — ${type}`;
        const { data: saved, error: saveError } = await supabase.from("chapter_resource_drafts").insert({ owner_id: userId, chapter_id: chapterId, curriculum, grade, subject, chapter, title, resource_type: type, description: `AI-generated ${type} draft for teacher review`, content: data.content }).select("id").single();
        if (saveError || !saved) throw new Error(saveError?.code === "42501"
          ? "Draft permissions are missing. Apply supabase/migrations/0011_teacher_resource_access.sql in Supabase, then retry."
          : `Generated content could not be saved: ${saveError?.message || "No draft returned"}`);
        if (type === "Presentation") {
          try { await savePowerPointArtifact({ supabase, ownerId: userId, chapterId, draftId: saved.id, title, content: data.content, curriculum, grade, subject, chapter }); }
          catch (artifactError) { setError(artifactError instanceof Error ? artifactError.message : "Presentation draft was saved, but the PowerPoint file could not be attached."); }
        }
        await supabase.from("generation_jobs").update({ status: "completed", output_data: { draft_id: saved.id, title }, completed_at: new Date().toISOString(), updated_at: new Date().toISOString() }).eq("id", persistedJobId).eq("owner_id", userId);
        const next: GeneratedDraft = { id: saved.id, chapterId, title, resourceType: type, grade, subject, chapter, content: data.content, createdAt: new Date().toISOString(), curriculum };
        setDraft(next); setDraftTitle(next.title); setDraftContent(next.content);
        setDrafts((old) => [next, ...old.filter((item) => item.id !== next.id)]);
        setHubDrafts((old) => [next, ...old.filter((item) => item.id !== next.id)]);
        setJobs((old) => old.map((item) => item.id === jobId ? { ...item, status: "Completed", detail: "Draft saved in Supabase for teacher review" } : item));
      } catch (err) {
        const message = err instanceof Error ? err.message : "Unable to generate the resource.";
        if (persistedJobId) await supabase.from("generation_jobs").update({ status: "failed", error_message: message, completed_at: new Date().toISOString(), updated_at: new Date().toISOString() }).eq("id", persistedJobId).eq("owner_id", userId);
        setError(message); setJobs((old) => old.map((item) => item.id === jobId ? { ...item, status: "Failed", detail: message } : item));
      }
    }
    setGenerating(false);
  }

  async function addSubject() {
    if (!supabase || !userId || !selectedClass || !newSubjectName.trim()) { setError("Enter a subject name first."); return; }
    const name = newSubjectName.trim();
    const existing = subjects.find((item) => item.class_id === selectedClass.id && item.name.toLocaleLowerCase() === name.toLocaleLowerCase());
    if (existing) { setSubject(existing.name); setNewSubjectName(""); setError(""); return; }

    setAddingSubject(true);
    try {
      const { data, error: insertError } = await supabase.rpc("admin_add_subject", { p_class_id: selectedClass.id, p_name: name });
      if (insertError) {
        setError(insertError.code === "42501"
          ? "Only an academic administrator can add shared subjects. Ask your Supabase administrator to add this subject or grant your account the admin role."
          : `Unable to add subject: ${insertError.message}`);
        return;
      }
      const added = Array.isArray(data) ? data[0] : data;
      if (!added) { setError("The subject was not returned. Refresh the catalog and try again."); return; }
      setSubjects((old) => [...old.filter((item) => item.id !== added.id), added].sort((a, b) => a.name.localeCompare(b.name)));
      setSubject(added.name); setNewSubjectName(""); setError("");
    } catch (error) {
      setError(error instanceof Error ? `Unable to add subject: ${error.message}` : "Unable to add subject. Check your connection and try again.");
    } finally {
      setAddingSubject(false);
    }
  }

  
async function saveInstruction() {
    if (!supabase || !userId) { setError("Please sign in before saving instructions."); return; }
    if (!instructionText.trim()) { setError("Enter instruction text before saving."); return; }
    if (chapterId) {
      const { error: saveError } = await supabase.from("chapter_instructions").upsert({ owner_id: userId, chapter_id: chapterId, resource_type: instructionType, instructions: instructionText, settings: {} }, { onConflict: "chapter_id,resource_type" });
      if (saveError) { setError(`Unable to save chapter instruction: ${saveError.message}`); return; }
    } else {
      const { data: existing } = await supabase.from("instruction_profiles").select("id").eq("owner_id", userId).eq("resource_type", instructionType).eq("profile_name", "Default").maybeSingle();
      const result = existing?.id
        ? await supabase.from("instruction_profiles").update({ instructions: instructionText, is_default: true, updated_at: new Date().toISOString() }).eq("id", existing.id).eq("owner_id", userId)
        : await supabase.from("instruction_profiles").insert({ owner_id: userId, resource_type: instructionType, profile_name: "Default", instructions: instructionText, is_default: true });
      if (result.error) { setError(`Unable to save instruction profile: ${result.error.message}`); return; }
    }
    setError("");
  }

  async function addDraftToSession() {
    if (!draft || !draftTitle.trim() || !draftContent.trim()) {
      setError("Add a title and content before saving this draft.");
      return;
    }
    const saved = { ...draft, title: draftTitle.trim(), content: draftContent };
    if (supabase && userId) {
      const { error: updateError } = await supabase.from("chapter_resource_drafts").update({ title: saved.title, content: saved.content, updated_at: new Date().toISOString() }).eq("id", saved.id).eq("owner_id", userId);
      if (updateError) { setError(`Unable to save draft changes: ${updateError.message}`); return; }
    }
    setDrafts((old) => [saved, ...old.filter((item) => item.id !== saved.id)]);
    setHubDrafts((old) => [saved, ...old.filter((item) => item.id !== saved.id)]);
    setDraft(saved);
    setError("");
    setActive("resources");
  }

  function downloadDraft() {
    if (!draftContent.trim()) return;
    const blob = new Blob([draftContent], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `${(draftTitle || "edusphere-resource").replace(/[^\w-]+/g, "_")}.txt`;
    anchor.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  async function exportHubResource(item: GeneratedDraft, format: "docx" | "pdf") {
    try {
      const response = await fetch("/api/artifacts/document", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title: item.title, content: item.content, format, curriculum: item.curriculum || "", grade: item.grade, subject: item.subject, chapter: item.chapter, resourceType: item.resourceType }),
      });
      if (!response.ok) {
        const result = await response.json().catch(() => null);
        throw new Error(result?.error || `Could not create ${format.toUpperCase()} file.`);
      }
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = `${item.title.replace(/[^\w-]+/g, "_")}.${format}`;
      anchor.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (exportError) {
      setError(exportError instanceof Error ? exportError.message : "Resource export failed.");
    }
  }

  async function exportPowerPoint(item: GeneratedDraft) {
    try {
      const response = await fetch("/api/artifacts/presentation", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ title: item.title, content: item.content, curriculum: item.curriculum || "", grade: item.grade, subject: item.subject, chapter: item.chapter }) });
      if (!response.ok) { const result = await response.json().catch(() => null); throw new Error(result?.error || "PowerPoint export failed."); }
      const blob = await response.blob(); const url = URL.createObjectURL(blob); const anchor = document.createElement("a");
      anchor.href = url; anchor.download = `${item.title.replace(/[^\w-]+/g, "_")}.pptx`; anchor.click(); window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (error) { setError(error instanceof Error ? error.message : "PowerPoint export failed."); }
  }

  function downloadGameHtml(item: GeneratedDraft) {
    const html = gameHtmlDocument(item.content);
    if (!html) { setError("This draft does not contain a complete HTML game document yet. Regenerate it with Learning Game selected."); return; }
    const url = URL.createObjectURL(new Blob([html], { type: "text/html;charset=utf-8" }));
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `${item.title.replace(/[^\w-]+/g, "_")}.html`;
    anchor.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function renderActivityFields(type: ResourceType) {
    if (type === "Lesson Plan") return <div key={type} className="es-activity-fields es-wide-field"><strong>Lesson plan details</strong><label>Date of commencement<input type="date" value={lessonDetails.commencement} onChange={(e) => setLessonDetails((old) => ({ ...old, commencement: e.target.value }))}/></label><label>Date of completion<input type="date" value={lessonDetails.completion} onChange={(e) => setLessonDetails((old) => ({ ...old, completion: e.target.value }))}/></label><label>Number of students<input type="number" min="1" value={lessonDetails.students} onChange={(e) => setLessonDetails((old) => ({ ...old, students: e.target.value }))} placeholder="e.g. 32"/></label><label>Periods required<input type="number" min="1" value={lessonDetails.periods} onChange={(e) => setLessonDetails((old) => ({ ...old, periods: e.target.value }))} placeholder="e.g. 5"/></label><label>Section<input value={lessonDetails.section} onChange={(e) => setLessonDetails((old) => ({ ...old, section: e.target.value }))} placeholder="e.g. A"/></label></div>;
    if (type === "Worksheet") return <div key={type} className="es-activity-fields es-wide-field"><strong>Worksheet layout</strong><label>Headings / student details<textarea rows={2} value={worksheetDetails.headings} onChange={(e) => setWorksheetDetails((old) => ({ ...old, headings: e.target.value }))}/></label><label>Number of questions<input type="number" min="1" max="100" value={worksheetDetails.questionCount} onChange={(e) => setWorksheetDetails((old) => ({ ...old, questionCount: e.target.value }))}/></label><label>Difficulty<select value={worksheetDetails.difficulty} onChange={(e) => setWorksheetDetails((old) => ({ ...old, difficulty: e.target.value }))}><option>Mixed</option><option>Foundational</option><option>Moderate</option><option>Challenge</option></select></label></div>;
    if (type === "Learning Game") return <div key={type} className="es-activity-fields es-wide-field"><strong>Learning game design</strong><label>Game format<select value={gameDetails.format} onChange={(e) => setGameDetails((old) => ({ ...old, format: e.target.value }))}><option>Interactive classroom game</option><option>Printable group game</option><option>Digital 2D game concept</option><option>3D interactive learning scene</option></select></label><label>Game duration<input value={gameDetails.duration} onChange={(e) => setGameDetails((old) => ({ ...old, duration: e.target.value }))}/></label><label>Preferred game mechanics<textarea rows={2} value={gameDetails.mechanics} onChange={(e) => setGameDetails((old) => ({ ...old, mechanics: e.target.value }))} placeholder="For example: team challenge, matching, timed quiz, exploration"/></label></div>;
    if (type === "Assessment") return <div key={type} className="es-activity-fields es-wide-field"><strong>Assessment settings</strong><label>Number of questions<input type="number" min="1" max="100" value={otherActivityDetails.assessmentCount} onChange={(e) => setOtherActivityDetails((old) => ({ ...old, assessmentCount: e.target.value }))}/></label><label>Question mix<textarea rows={2} value={otherActivityDetails.assessment} onChange={(e) => setOtherActivityDetails((old) => ({ ...old, assessment: e.target.value }))}/></label></div>;
    if (type === "Student Notes") return <div key={type} className="es-activity-fields es-wide-field"><strong>Student notes settings</strong><label>Format<textarea rows={2} value={otherActivityDetails.notesFormat} onChange={(e) => setOtherActivityDetails((old) => ({ ...old, notesFormat: e.target.value }))}/></label></div>;
    if (type === "Presentation") return <div key={type} className="es-activity-fields es-wide-field"><strong>Presentation settings</strong><label>Approximate slide count<input type="number" min="1" max="100" value={otherActivityDetails.presentationSlides} onChange={(e) => setOtherActivityDetails((old) => ({ ...old, presentationSlides: e.target.value }))}/></label><label>Presentation style<input value={otherActivityDetails.presentationStyle} onChange={(e) => setOtherActivityDetails((old) => ({ ...old, presentationStyle: e.target.value }))}/></label></div>;
    if (type === "Mind Map") return <div key={type} className="es-activity-fields es-wide-field"><strong>Mind map settings</strong><label>Number of main branches<input type="number" min="2" max="30" value={otherActivityDetails.mindMapBranches} onChange={(e) => setOtherActivityDetails((old) => ({ ...old, mindMapBranches: e.target.value }))}/></label></div>;
    return <div key={type} className="es-activity-fields es-wide-field"><strong>Teaching aid settings</strong><label>Materials or constraints<textarea rows={2} value={otherActivityDetails.aid} onChange={(e) => setOtherActivityDetails((old) => ({ ...old, aid: e.target.value }))}/></label></div>;
  }

  return (
    <div className="es-shell">
      <aside className={`es-sidebar ${mobileOpen ? "es-sidebar-open" : ""}`}>
        <div className="es-brand">
          <div className="es-brand-mark"><Layers3 size={22} /></div>
          <div><strong>EDUSPHERE</strong><span>RESOURCE INTELLIGENCE</span></div>
          <button className="es-mobile-close" onClick={() => setMobileOpen(false)} aria-label="Close navigation"><X size={18} /></button>
        </div>

        <div className="es-workspace-chip">
          <div className="es-workspace-avatar">E</div>
          <div><strong>Educator Workspace</strong><span>Personal workspace</span></div>
          <ChevronDown size={15} />
        </div>

        <div className="es-nav-label">WORKSPACE</div>
        <nav className="es-nav">
          {NAV.map((item) => {
            const Icon = item.icon;
            return (
              <button key={item.id} className={`es-nav-item ${active === item.id ? "is-active" : ""}`} onClick={() => navigate(item.id)}>
                <Icon size={18} />
                <span><strong>{item.label}</strong><small>{item.description}</small></span>
                {active === item.id && <span className="es-nav-indicator" />}
              </button>
            );
          })}
        </nav>

        <div className="es-sidebar-bottom">
          <div className="es-security-note"><ShieldCheck size={17} /><span>Teacher review before publishing</span></div>
          <div className="es-profile">
            <div className="es-profile-avatar">ED</div>
            <div><strong>Educator</strong><span>EDUSPHERE account</span></div>
            <Settings2 size={17} />
          </div>
        </div>
      </aside>

      {mobileOpen && <button className="es-mobile-scrim" aria-label="Close navigation" onClick={() => setMobileOpen(false)} />}

      <main className="es-main">
        <header className="es-topbar">
          <div className="es-topbar-left">
            <button className="es-menu-button" onClick={() => setMobileOpen(true)} aria-label="Open navigation"><Menu size={20} /></button>
            <div className="es-breadcrumb"><span>Workspace</span><span>/</span><strong>{meta.title}</strong></div>
          </div>
          <div className="es-topbar-right">
            <div className="es-global-search"><Search size={16} /><input value={search} onChange={(e) => { setSearch(e.target.value); if (active !== "resources") setActive("resources"); }} placeholder="Search generated resources..." /></div>
            <div className="es-top-avatar">ED</div>
          </div>
        </header>

        <div className="es-content">
          <div className="es-page-heading">
            <div className="es-page-title">
              <div className="es-page-icon"><meta.icon size={21} /></div>
              <div><div className="es-eyebrow">EDUSPHERE WORKSPACE</div><h1>{meta.title}</h1><p>{meta.subtitle}</p></div>
            </div>
            <AppBadge tone="success"><span className="es-live-dot" /> Workspace ready</AppBadge>
          </div>

          {error && <div className="es-alert es-alert-error"><AlertCircle size={17} /><span>{error}</span><button onClick={() => setError("")} aria-label="Dismiss error"><X size={16} /></button></div>}

          {active === "hub" && (
            <section className="es-page-stack">
              <div className="es-welcome-banner"><div className="es-welcome-copy"><AppBadge tone="purple">YOUR RESOURCE LIBRARY</AppBadge><h2>Find a resource. <span>Open and take it to class.</span></h2><p>Browse saved resources through your board, class, subject, chapter and activity. Your drafts stay private to your account.</p></div><div className="es-banner-art" aria-hidden="true"><div className="es-art-orbit es-art-orbit-one"/><div className="es-art-orbit es-art-orbit-two"/><div className="es-art-core"><Library size={38}/></div><div className="es-art-float es-art-float-one"><BookOpen size={19}/></div><div className="es-art-float es-art-float-two"><FileText size={19}/></div><div className="es-art-float es-art-float-three"><GraduationCap size={20}/></div></div></div>
              <section className="es-panel"><div className="es-panel-heading"><div><div className="es-eyebrow">BROWSE FOLDERS</div><h2>Choose your curriculum path</h2><p>Folder choices are based on the saved resources available in your library.</p></div><AppBadge tone="blue">{hubDrafts.length} resources</AppBadge></div>
                <div className="hub-breadcrumbs" aria-label="Resource browsing path">
                  <button type="button" onClick={() => { setHubBoard(""); setHubGrade(""); setHubSubject(""); setHubChapter(""); setHubType(""); setHubSelected(null); }}>All boards</button>
                  {hubBoard && <><span>›</span><button type="button" onClick={() => { setHubGrade(""); setHubSubject(""); setHubChapter(""); setHubType(""); setHubSelected(null); }}>{hubBoard}</button></>}
                  {hubGrade && <><span>›</span><button type="button" onClick={() => { setHubSubject(""); setHubChapter(""); setHubType(""); setHubSelected(null); }}>{hubGrade}</button></>}
                  {hubSubject && <><span>›</span><button type="button" onClick={() => { setHubChapter(""); setHubType(""); setHubSelected(null); }}>{hubSubject}</button></>}
                  {hubChapter && <><span>›</span><button type="button" onClick={() => { setHubType(""); setHubSelected(null); }}>{hubChapter}</button></>}
                </div>
                {!hubBoard && <div className="hub-browse-grid">{hubBoards.map((board) => <button type="button" className="hub-browse-card" key={board} onClick={() => { setHubBoard(board); setHubGrade(""); setHubSubject(""); setHubChapter(""); setHubType(""); setHubSelected(null); }}><span className="hub-browse-icon"><GraduationCap size={21}/></span><strong>{board}</strong><small>{hubDrafts.filter((item) => boardLabel(item.curriculum) === board).length} saved resource(s)</small></button>)}</div>}
                {hubBoard && !hubGrade && <div className="hub-browse-grid">{hubGrades.map((value) => <button type="button" className="hub-browse-card" key={value} onClick={() => { setHubGrade(value); setHubSubject(""); setHubChapter(""); setHubType(""); setHubSelected(null); }}><span className="hub-browse-icon"><BookOpen size={20}/></span><strong>{value}</strong><small>{hubDrafts.filter((item) => boardLabel(item.curriculum) === hubBoard && item.grade === value).length} saved resource(s)</small></button>)}</div>}
                {hubBoard && hubGrade && !hubSubject && <div className="hub-browse-grid">{hubSubjects.map((value) => <button type="button" className="hub-browse-card" key={value} onClick={() => { setHubSubject(value); setHubChapter(""); setHubType(""); setHubSelected(null); }}><span className="hub-browse-icon"><Layers3 size={20}/></span><strong>{value}</strong><small>{hubDrafts.filter((item) => boardLabel(item.curriculum) === hubBoard && item.grade === hubGrade && item.subject === value).length} saved resource(s)</small></button>)}</div>}
                {hubBoard && hubGrade && hubSubject && !hubChapter && <div className="hub-browse-grid">{hubChapters.map((value) => <button type="button" className="hub-browse-card" key={value} onClick={() => { setHubChapter(value); setHubType(""); setHubSelected(null); }}><span className="hub-browse-icon"><BookMarked size={20}/></span><strong>{value}</strong><small>{hubDrafts.filter((item) => boardLabel(item.curriculum) === hubBoard && item.grade === hubGrade && item.subject === hubSubject && item.chapter === value).length} saved resource(s)</small></button>)}</div>}
                {hubBoard && hubGrade && hubSubject && hubChapter && <><div className="es-generation-controls hub-resource-controls"><label>Resource type<select value={hubType} onChange={(event) => { setHubType(event.target.value); setHubSelected(null); }}><option value="">All resource types</option>{hubAvailableTypes.map((value) => <option key={value}>{value}</option>)}</select></label><label>Search this chapter<input value={hubSearch} onChange={(event) => setHubSearch(event.target.value)} placeholder="Search saved resources"/></label></div><div className="es-resource-type-grid" style={{ marginTop: 20 }}>
                  {hubActivities.map((item) => <button key={item.id} className={`es-resource-type ${hubSelected?.id === item.id ? "is-selected" : ""}`} onClick={() => setHubSelected(item)}><span className="es-resource-type-icon"><FileText size={19}/></span><span><strong>{item.title}</strong><small>{item.resourceType} · {item.grade} · {item.subject} · {item.chapter}</small></span><span className="es-check"><ArrowRight size={14}/></span></button>)}
                  {!hubActivities.length && <p className="es-muted">No resources match this chapter and search. Create one in PDF Upload.</p>}
                </div></>}
                {!hubBoards.length && <p className="es-muted">Your library is empty. Upload and analyse a chapter PDF, then create your first activity.</p>}
              </section>
              {hubSelected && <section className="es-panel"><div className="es-panel-heading"><div><AppBadge tone="success">{hubSelected.resourceType}</AppBadge><h2>{hubSelected.title}</h2><p>{boardLabel(hubSelected.curriculum)} · {hubSelected.grade} · {hubSelected.subject} · {hubSelected.chapter}</p></div><div className="es-export-actions">{hubSelected.resourceType === "Presentation" && <button className="es-secondary-button" onClick={() => void exportPowerPoint(hubSelected)}><ArrowDownToLine size={15}/> PowerPoint</button>}{hubSelected.resourceType === "Learning Game" && <button className="es-secondary-button" onClick={() => downloadGameHtml(hubSelected)}><ArrowDownToLine size={15}/> Game HTML</button>}<button className="es-secondary-button" onClick={() => void exportHubResource(hubSelected, "docx")}><ArrowDownToLine size={15}/> Word</button><button className="es-secondary-button" onClick={() => void exportHubResource(hubSelected, "pdf")}><ArrowDownToLine size={15}/> PDF</button></div></div>{hubSelected.resourceType === "Interactive Worksheet" ? <InteractiveWorksheet content={hubSelected.content}/> : hubSelected.resourceType === "Learning Game" && gameHtmlDocument(hubSelected.content) ? <><iframe className="es-game-preview" title={`${hubSelected.title} playable preview`} sandbox="allow-scripts" srcDoc={gameHtmlDocument(hubSelected.content)}/><details className="es-game-source"><summary>View generated game code</summary><pre className="es-resource-preview">{hubSelected.content}</pre></details></> : <FormattedResource content={hubSelected.content}/>}</section>}
            </section>
          )}

          {active === "game-studio" && <GameStudio />}

          {active === "upload" && (
            <section className="es-page-stack">
              <div className="es-welcome-banner">
                <div className="es-welcome-copy">
                  <AppBadge tone="purple">SOURCE-LED RESOURCE CREATION</AppBadge>
                  <h2>One chapter. <span>Many meaningful resources.</span></h2>
                  <p>Upload a textbook PDF, extract its content, then create teaching materials grounded in the source.</p>
                  <div className="es-banner-points"><span><CheckCircle2 size={15} /> PDF text extraction</span><span><CheckCircle2 size={15} /> Teacher-selected outputs</span><span><CheckCircle2 size={15} /> Editable drafts</span></div>
                </div>
                <div className="es-banner-art" aria-hidden="true">
                  <div className="es-art-orbit es-art-orbit-one" /><div className="es-art-orbit es-art-orbit-two" />
                  <div className="es-art-core"><BookOpen size={38} /></div>
                  <div className="es-art-float es-art-float-one"><FileText size={19} /></div>
                  <div className="es-art-float es-art-float-two"><Sparkles size={19} /></div>
                  <div className="es-art-float es-art-float-three"><GraduationCap size={20} /></div>
                </div>
              </div>

              <div className="es-upload-grid">
                <section className="es-panel es-upload-panel">
                  <div className="es-panel-heading"><div><div className="es-eyebrow">STEP 01 · SOURCE DOCUMENT</div><h2>Upload textbook PDF</h2><p>Choose one chapter PDF to begin the manual workflow.</p></div><AppBadge tone="blue">PDF · up to 20 MB</AppBadge></div>
                  <input ref={fileInput} className="es-hidden-input" type="file" accept=".pdf,application/pdf" onChange={selectFile} />
                  <button className={`es-dropzone ${file ? "has-file" : ""}`} onClick={() => fileInput.current?.click()} onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); const dropped = e.dataTransfer.files?.[0]; if (dropped) selectFile({ target: { files: [dropped] } } as unknown as ChangeEvent<HTMLInputElement>); }}>
                    <span className="es-drop-icon"><CloudUpload size={27} /></span>
                    <strong>{file ? file.name : "Drag your PDF here or browse files"}</strong>
                    <span>{file ? `${formatBytes(file.size)} · Ready for extraction` : "PDF format only · Maximum file size 20 MB"}</span>
                    <span className="es-drop-browse">Choose PDF <ArrowUpRight size={14} /></span>
                  </button>
                  {file && <div className="es-file-row"><FileCheck2 size={18} /><div><strong>{file.name}</strong><span>{formatBytes(file.size)}</span></div><button onClick={() => { setFile(null); setAnalysis(null); if (fileInput.current) fileInput.current.value = ""; }} aria-label="Remove selected file"><Trash2 size={16} /></button></div>}
                  <button className="es-primary-button es-full-button" onClick={analyzePdf} disabled={!file || analyzing}>
                    {analyzing ? <><RefreshCw size={17} className="es-spin" /> Analysing PDF...</> : <><Zap size={17} /> Extract chapter content <ArrowRight size={16} /></>}
                  </button>
                  <p className="es-footnote"><ShieldCheck size={14} /> PDFs are stored in your private source-pdfs bucket; extracted chapter text is saved to Supabase.</p>
                </section>

                <section className="es-panel es-process-panel">
                  <div className="es-eyebrow">PROCESS OVERVIEW</div><h2>From PDF to classroom resource</h2>
                  <div className="es-process-list">
                    <div className={`es-process-step ${file ? "is-ready" : ""}`}><span className="es-step-number">01</span><div><strong>Document intake</strong><small>Select a textbook or chapter PDF</small></div><span className="es-step-state">{file ? "Ready" : "Waiting"}</span></div>
                    <div className={`es-process-step ${analysis ? "is-ready" : ""}`}><span className="es-step-number">02</span><div><strong>Text extraction</strong><small>PDF parsing and OCR analysis</small></div><span className="es-step-state">{analysis ? "Complete" : "Pending"}</span></div>
                    <div className="es-process-step"><span className="es-step-number">03</span><div><strong>Resource generation</strong><small>Create selected teaching materials</small></div><span className="es-step-state">Next</span></div>
                    <div className="es-process-step"><span className="es-step-number">04</span><div><strong>Teacher review</strong><small>Edit and approve each generated draft</small></div><span className="es-step-state">Review</span></div>
                  </div>
                </section>
              </div>

              {analysis && (
                <section className="es-panel es-analysis-panel">
                  <div className="es-analysis-heading"><div><AppBadge tone="success"><CheckCircle2 size={13} /> PDF analysed</AppBadge><h2>{analysis.fileName}</h2><p>{analysis.message || "Text extraction completed successfully."}</p></div><button className="es-secondary-button" onClick={() => setActive("activity")}>View activity <ArrowRight size={15} /></button></div>
                  <div className="es-metric-grid"><div className="es-metric"><span>Pages</span><strong>{analysis.pageCount}</strong></div><div className="es-metric"><span>Characters extracted</span><strong>{analysis.characterCount.toLocaleString()}</strong></div><div className="es-metric"><span>Resource types selected</span><strong>{selectedTypes.length} / {RESOURCE_TYPES.length}</strong></div></div>
                  <details className="es-extracted-details"><summary>Preview extracted text <ChevronDown size={15} /></summary><pre>{analysis.extractedText.slice(0, 12000)}{analysis.extractedText.length > 12000 ? "\n\n… Preview shortened. The full extracted text is retained for this generation session." : ""}</pre></details>
                </section>
              )}

              <section className="es-panel">
                <div className="es-panel-heading"><div><div className="es-eyebrow">STEP 02 · RESOURCE PLAN</div><h2>Choose what to generate</h2><p>Select the resource types you need from this chapter.</p></div><button className="es-text-button" onClick={() => setSelectedTypes(selectedTypes.length === RESOURCE_TYPES.length ? [] : [...RESOURCE_TYPES])}>{selectedTypes.length === RESOURCE_TYPES.length ? "Clear selection" : "Select all"}</button></div>
                <div className="es-resource-type-grid">
                  {RESOURCE_TYPES.map((type, index) => {
                    const icons = [BookOpen, FileText, BookMarked, ListChecks, Zap, Layers3, FileCheck2, GraduationCap, ListChecks, CheckCircle2];
                    const descriptions = ["Structured teaching sequence","Printable practice and answer key","Learner-friendly chapter summary","Competency-focused checks","Playful learning concept","Visual concept organisation","Presentation-ready slides","Classroom teaching support","Self-checking interactive activities","Validated chapter question bank"];
                    const TypeIcon = icons[index];
                    const checked = selectedTypes.includes(type);
                    return <button key={type} className={`es-resource-type ${checked ? "is-selected" : ""}`} onClick={() => toggleType(type)} aria-pressed={checked}><span className="es-resource-type-icon"><TypeIcon size={19} /></span><span><strong>{type}</strong><small>{descriptions[index]}</small></span><span className="es-check">{checked && <Check size={14} />}</span></button>;
                  })}
                </div>
                <div className="es-generation-controls">
                  <label>Class<select value={grade} onChange={(e) => { setGrade(e.target.value); const cls = classes.find((x) => x.name === e.target.value); const first = subjects.find((x) => x.class_id === cls?.id); setSubject(first?.name || ""); setChapterId(""); setChapter(""); setAnalysis(null); }}>{classes.map((item) => <option key={item.id} value={item.name}>{item.name}</option>)}</select></label>
                  <label>Subject<select value={subject} onChange={(e) => { setSubject(e.target.value); setChapterId(""); setChapter(""); setAnalysis(null); }}><option value="">Select subject</option>{subjects.filter((item) => item.class_id === selectedClass?.id).map((item) => <option key={item.id} value={item.name}>{item.name}</option>)}</select></label>
                  {!subjects.some((item) => item.class_id === selectedClass?.id) && <div className="es-wide-field"><label> No subjects found for this class — add one<input value={newSubjectName} onChange={(e) => setNewSubjectName(e.target.value)} placeholder="e.g. Mathematics" maxLength={120} /></label><button className="es-secondary-button" onClick={() => void addSubject()} disabled={addingSubject || !newSubjectName.trim()}>{addingSubject ? <><RefreshCw size={15} className="es-spin"/> Adding...</> : <><Plus size={15}/> Add subject (admin)</>}</button></div>}
                  <label>Curriculum<select value={curriculum} onChange={(e) => setCurriculum(e.target.value)}><option>NCERT / CBSE</option><option>Telangana State Board</option><option>ICSE</option><option>Custom curriculum</option></select></label>
                  <label>Existing chapter<select value={chapterId} onChange={(e) => { const id = e.target.value; const selected = chapterOptions.find((item) => item.id === id); setChapterId(id); setChapter(selected?.lesson_name || ""); setAnalysis(null); }}><option value="">Create a new chapter below</option>{chapterOptions.map((item) => <option key={item.id} value={item.id}>{item.lesson_number ? `${item.lesson_number}. ` : ""}{item.lesson_name}</option>)}</select></label>
                  <label>Chapter / topic<input value={chapter} onChange={(e) => { setChapter(e.target.value); if (e.target.value !== chapterOptions.find((item) => item.id === chapterId)?.lesson_name) setChapterId(""); setAnalysis(null); }} placeholder="Enter chapter name" /></label>
                  <label>Duration<input value={duration} onChange={(e) => setDuration(e.target.value)} placeholder="40 minutes" /></label>
                  <label>Output language<select value={language} onChange={(e) => setLanguage(e.target.value)}><option>English</option><option>Hindi</option><option>Telugu</option></select></label>
                  {selectedTypes.map((type) => renderActivityFields(type))}
                  <label className="es-wide-field">Additional instructions<textarea rows={3} value={requirements} onChange={(e) => setRequirements(e.target.value)} placeholder="Mention competencies, learning outcomes, NCF/NEP alignment, number of questions, activities or format requirements..." /></label>
                </div>
                <div className="es-generate-row"><p><ShieldCheck size={15} /> Generated content is a draft and must be reviewed by a teacher.</p><button className="es-primary-button" onClick={generateResource} disabled={!analysis || selectedTypes.length === 0 || generating}>{generating ? <><RefreshCw size={16} className="es-spin" /> Generating...</> : <><Sparkles size={16} /> Generate {selectedTypes.length} selected resources <ArrowRight size={16} /></>}</button></div>
              </section>

              {draft && (
                <section className="es-panel es-draft-panel">
                  <div className="es-panel-heading"><div><AppBadge tone="purple">AI GENERATED DRAFT</AppBadge><h2>Review your saved draft</h2><p>This draft is already saved to its chapter in Supabase. Edit and save changes when ready.</p></div><button className="es-secondary-button" onClick={downloadDraft}><ArrowDownToLine size={15} /> Download TXT</button></div>
                  <label className="es-field-label">Resource title<input value={draftTitle} onChange={(e) => setDraftTitle(e.target.value)} /></label>
                  <label className="es-field-label">Editable content<textarea className="es-draft-editor" value={draftContent} onChange={(e) => setDraftContent(e.target.value)} rows={18} /></label>
                  <div className="es-generate-row"><span className="es-footnote">Drafts remain unpublished and private to your account until you review them.</span><button className="es-primary-button" onClick={addDraftToSession}><Save size={16} /> Save draft changes</button></div>
                </section>
              )}
            </section>
          )}

          {active === "drive" && <DriveCatalog onResourcesSaved={() => setResourceReloadToken((value) => value + 1)} />}

          {active === "ai-settings" && <section className="es-page-stack"><div className="es-feature-card"><div className="es-feature-icon"><Settings2 size={26}/></div><div><AppBadge tone="purple">SERVER-SIDE AI</AppBadge><h2>Provider keys stay on the server.</h2><p>Check configured endpoints, model candidates, timeouts and the total fallback budget. Credentials are never shown in this page.</p></div></div><section className="es-panel"><div className="es-panel-heading"><div><div className="es-eyebrow">AI CONNECTION STATUS</div><h2>Configured providers</h2><p>To change credentials or models, update the server environment variables and restart the app.</p></div><button className="es-secondary-button" onClick={() => void refreshAIProviderStatus()} disabled={aiProviderLoading}><RefreshCw size={15} className={aiProviderLoading ? "es-spin" : ""}/>{aiProviderLoading ? "Checking…" : "Refresh status"}</button></div>{aiProviderError && <p className="es-alert es-alert-error">{aiProviderError}</p>}{aiProviderStatus && <div className="dc-counts"><div><strong>{aiProviderStatus.configured ? "Ready" : "Missing"}</strong><span>Server configuration</span></div><div><strong>{aiProviderStatus.providers.length}</strong><span>Compatible endpoints</span></div><div><strong>{Math.round(aiProviderStatus.fallbackBudgetMs / 1000)}s</strong><span>Total fallback budget</span></div><div><strong>{aiProviderStatus.providers.reduce((count, provider) => count + provider.models.length, 0)}</strong><span>Model candidates</span></div></div>}{aiProviderStatus?.providers.map((provider) => <article className="iw-card" key={provider.provider}><h3>{provider.provider}</h3><p>Per-attempt timeout: {Math.round(provider.timeoutMs / 1000)}s · JSON mode: {provider.jsonMode ? "enabled" : "disabled"}</p><div className="dc-resource-types">{provider.models.map((model) => <AppBadge key={model} tone="blue">{model}</AppBadge>)}</div></article>)}{!aiProviderStatus && <p className="es-muted">Check the status to see whether server configuration is present. No secret values are returned.</p>}<div className="es-alert es-alert-info"><span>Configure AI_PROVIDER_ORDER with comma-separated provider prefixes, then set each prefix’s _BASE_URL, _API_KEY, _MODEL, optional _FALLBACK_MODELS and _TIMEOUT_MS. Endpoints must support the OpenAI-compatible chat completions format; use only model IDs documented by that provider.</span></div></section></section>}

          {active === "instructions" && (
            <section className="es-page-stack">
              <div className="es-feature-card"><div className="es-feature-icon"><BookMarked size={27} /></div><div><AppBadge tone="purple">PROMPT LIBRARY</AppBadge><h2>Teach the AI how each resource should be made.</h2><p>Maintain reusable instructions and reference material for every resource type. Default and chapter-specific instructions are stored in your Supabase workspace.</p></div></div>
              <section className="es-panel"><div className="es-instruction-layout"><div className="es-instruction-list"><div className="es-eyebrow">RESOURCE TYPES</div>{RESOURCE_TYPES.map((type) => <button key={type} className={`es-instruction-choice ${instructionType === type ? "is-active" : ""}`} onClick={() => setInstructionType(type)}><FileText size={16} /><span>{type}</span><ArrowRight size={14} /></button>)}</div><div className="es-instruction-editor"><div className="es-panel-heading"><div><div className="es-eyebrow">DEFAULT INSTRUCTION</div><h2>{instructionType}</h2><p>Reusable guidance for generating this resource type.</p></div><AppBadge tone="blue">Supabase instruction profile</AppBadge></div><textarea rows={12} value={instructionText} onChange={(e) => setInstructionText(e.target.value)} /><div className="es-reference-box"><div><BookOpen size={18} /><span><strong>Reference materials</strong><small>Reference-file upload is not included in this milestone.</small></span></div><button className="es-secondary-button" onClick={() => setError("Reference-file storage is not connected yet.")}><Plus size={15} /> Add reference</button></div><div className="es-generate-row"><span className="es-footnote">Save reusable guidance to your account or selected chapter.</span><button className="es-primary-button" onClick={() => void saveInstruction()}><Check size={16} /> Save instruction</button></div></div></div></section>
            </section>
          )}

          {active === "resources" && (
            <section className="es-page-stack">
              <div className="es-library-toolbar"><div className="es-library-search"><Search size={16} /><input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search title, chapter, class or subject..." /></div><div className="es-view-toggle"><button className={viewMode === "type" ? "is-active" : ""} onClick={() => setViewMode("type")}><Layers3 size={15} /> By type</button><button className={viewMode === "chapter" ? "is-active" : ""} onClick={() => setViewMode("chapter")}><BookOpen size={15} /> By chapter</button></div></div>
              <div className="es-library-summary"><div><strong>{filteredDrafts.length}</strong><span>Session resources</span></div><div><strong>{new Set(filteredDrafts.map((x) => x.chapter)).size}</strong><span>Chapters represented</span></div><div><strong>{new Set(filteredDrafts.map((x) => x.resourceType)).size}</strong><span>Resource types</span></div></div>
              {filteredDrafts.length === 0 ? <div className="es-empty-state"><div className="es-empty-icon"><Library size={27} /></div><h2>No resources in this session yet</h2><p>Analyse a PDF and generate a resource. Generated drafts are loaded from your Supabase account after selecting a chapter.</p><button className="es-primary-button" onClick={() => navigate("upload")}><UploadCloud size={16} /> Start with a PDF</button></div> : (
                viewMode === "type" ? <div className="es-resource-library-grid">{filteredDrafts.map((item) => <article className="es-library-card" key={item.id}><div className="es-library-card-top"><span className="es-resource-type-icon"><FileText size={20} /></span><AppBadge tone="success">Draft</AppBadge></div><h3>{item.title}</h3><p>{item.grade} · {item.subject}</p><div className="es-library-card-meta"><span>{item.resourceType}</span><span>{new Date(item.createdAt).toLocaleDateString()}</span></div><button className="es-text-button" onClick={() => { setDraft(item); setDraftTitle(item.title); setDraftContent(item.content); navigate("upload"); }}>Open draft <ArrowUpRight size={14} /></button></article>)}</div> : (
                  <div className="es-chapter-groups">{Object.entries(filteredDrafts.reduce<Record<string, GeneratedDraft[]>>((groups, item) => { const key = `${item.grade} / ${item.subject} / ${item.chapter}`; (groups[key] ||= []).push(item); return groups; }, {})).map(([key, items]) => <div className="es-chapter-group" key={key}><div><BookOpen size={18} /><strong>{key}</strong><AppBadge>{items.length} resources</AppBadge></div>{items.map((item) => <button key={item.id} onClick={() => { setDraft(item); setDraftTitle(item.title); setDraftContent(item.content); navigate("upload"); }}><FileText size={16} /><span>{item.title}</span><small>{item.resourceType}</small><ArrowUpRight size={14} /></button>)}</div>)}</div>
                )
              )}
            </section>
          )}

          {active === "activity" && (
            <section className="es-page-stack">
              <div className="es-activity-summary"><div><span>Processing events</span><strong>{jobs.length}</strong></div><div><span>Completed</span><strong>{jobs.filter((x) => x.status === "Completed").length}</strong></div><div><span>Failed</span><strong>{jobs.filter((x) => x.status === "Failed").length}</strong></div><div><span>In progress</span><strong>{jobs.filter((x) => x.status === "Processing").length}</strong></div></div>
              <section className="es-panel"><div className="es-panel-heading"><div><div className="es-eyebrow">RECENT JOBS</div><h2>Processing activity</h2><p>Generation events recorded during this browser session; durable job rows are stored in Supabase.</p></div><AppBadge tone="blue">Job records in Supabase</AppBadge></div>
                {jobs.length ? <div className="es-job-list">{jobs.map((job) => <div className="es-job-row" key={job.id}><div className={`es-job-icon ${job.status.toLowerCase()}`}>{job.status === "Completed" ? <CheckCircle2 size={18} /> : job.status === "Failed" ? <AlertCircle size={18} /> : <RefreshCw size={18} className="es-spin" />}</div><div className="es-job-main"><strong>{job.name}</strong><span>{job.detail}</span><small>{job.time}</small></div><AppBadge tone={job.status === "Completed" ? "success" : job.status === "Failed" ? "warning" : "blue"}>{job.status}</AppBadge></div>)}</div> : <div className="es-empty-state es-empty-compact"><div className="es-empty-icon"><Activity size={25} /></div><h2>No processing activity yet</h2><p>PDF analysis and resource generation events will appear here.</p><button className="es-primary-button" onClick={() => navigate("upload")}><UploadCloud size={16} /> Upload a PDF</button></div>}
              </section>
              <div className="es-alert es-alert-info"><Clock3 size={17} /><span>Generation jobs are persisted in Supabase. Automatic background retries and scheduled processing require a separate worker service.</span></div>
            </section>
          )}
        </div>
      </main>
    </div>
  );
}
