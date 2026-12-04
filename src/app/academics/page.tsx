 "use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  ArrowLeft, BookOpen, ChevronRight, GraduationCap, Search, Plus,
  Layers, Sparkles, FileText, Puzzle, ClipboardCheck, FolderOpen,
  Loader2, RefreshCw, AlertCircle
} from "lucide-react";
import { useRouter } from "next/navigation";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import "./academics.css";

type AcademicClass = { id: string; name: string; sort_order: number };
type Subject = { id: string; class_id: string; name: string };
type Chapter = {
  id: string;
  owner_id: string;
  class_id: string;
  subject_id: string;
  lesson_number: string;
  lesson_name: string;
  curriculum: string | null;
  academic_year: string | null;
  source_type: string;
  processing_status: string;
  updated_at: string;
};

const DEFAULT_CURRICULUM = "NCERT";
const curriculumLabel = (value: string) => value === "NCERT" ? "NCERT / CBSE" : value;

export default function AcademicEngine() {
  const router = useRouter();
  const supabase = useMemo(() => createSupabaseBrowserClient(), []);
  const [classes, setClasses] = useState<AcademicClass[]>([]);
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [chapters, setChapters] = useState<Chapter[]>([]);
  const [curricula, setCurricula] = useState<string[]>([DEFAULT_CURRICULUM]);
  const [curriculum, setCurriculum] = useState(DEFAULT_CURRICULUM);
  const [gradeId, setGradeId] = useState("");
  const [subjectId, setSubjectId] = useState("");
  const [selectedChapter, setSelectedChapter] = useState<Chapter | null>(null);
  const [search, setSearch] = useState("");
  const [showAdd, setShowAdd] = useState(false);
  const [newChapter, setNewChapter] = useState("");
  const [newLessonNumber, setNewLessonNumber] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [userId, setUserId] = useState("");

  const selectedClass = classes.find((item) => item.id === gradeId);
  const selectedSubject = subjects.find((item) => item.id === subjectId);

  const loadClasses = useCallback(async () => {
    if (!supabase) {
      setError("Supabase is not configured. Check your public environment variables.");
      setLoading(false);
      return;
    }
    setLoading(true);
    setError("");
    const { data: authData, error: authError } = await supabase.auth.getUser();
    if (authError || !authData.user) {
      setError("Please sign in to access your academic workspace.");
      setLoading(false);
      return;
    }
    setUserId(authData.user.id);

    const { data: classRows, error: classError } = await supabase
      .from("academic_classes")
      .select("id,name,sort_order")
      .order("sort_order", { ascending: true });
    if (classError) {
      setError(`Unable to load classes: ${classError.message}`);
      setLoading(false);
      return;
    }
    const normalizedClasses = (classRows ?? []) as AcademicClass[];
    setClasses(normalizedClasses);
    setGradeId((current) =>
      current && normalizedClasses.some((row) => row.id === current)
        ? current
        : normalizedClasses[0]?.id ?? ""
    );

    const { data: curriculumRows, error: curriculumError } = await supabase
      .from("chapters")
      .select("curriculum")
      .eq("owner_id", authData.user.id)
      .not("curriculum", "is", null);
    if (!curriculumError) {
      const values = Array.from(new Set((curriculumRows ?? [])
        .map((row) => row.curriculum)
        .filter((value): value is string => Boolean(value))));
      setCurricula(Array.from(new Set([DEFAULT_CURRICULUM, ...values])).sort());
    }
    setLoading(false);
  }, [supabase]);

  const loadSubjects = useCallback(async () => {
    if (!supabase || !gradeId) {
      setSubjects([]);
      setSubjectId("");
      return;
    }
    const { data, error: queryError } = await supabase
      .from("subjects")
      .select("id,class_id,subjects")
      .eq("class_id", gradeId)
      .order("subjects");
    if (queryError) {
      setError(`Unable to load subjects: ${queryError.message}`);
      setSubjects([]);
      return;
    }
    const rows = (data ?? []).map((row) => ({
      id: row.id,
      class_id: row.class_id,
      name: row.subjects,
    })) as Subject[];
    setSubjects(rows);
    if (!rows.some((row) => row.id === subjectId)) setSubjectId(rows[0]?.id ?? "");
  }, [supabase, gradeId, subjectId]);

  const loadChapters = useCallback(async () => {
    if (!supabase || !gradeId || !subjectId || !userId) {
      setChapters([]);
      setSelectedChapter(null);
      return;
    }
    const { data, error: queryError } = await supabase
      .from("chapters")
      .select("id,owner_id,class_id,subject_id,lesson_number,lesson_name,curriculum,academic_year,source_type,processing_status,updated_at")
      .eq("owner_id", userId)
      .eq("class_id", gradeId)
      .eq("subject_id", subjectId)
      .eq("curriculum", curriculum)
      .order("lesson_number", { ascending: true });
    if (queryError) {
      setError(`Unable to load chapters: ${queryError.message}`);
      setChapters([]);
      return;
    }
    const rows = (data ?? []) as Chapter[];
    setChapters(rows);
    setSelectedChapter((current) => current ? rows.find((row) => row.id === current.id) ?? null : null);
  }, [supabase, gradeId, subjectId, curriculum, userId]);

  useEffect(() => { queueMicrotask(() => { void loadClasses(); }); }, [loadClasses]);
  useEffect(() => { queueMicrotask(() => { void loadSubjects(); }); }, [loadSubjects]);
  useEffect(() => { queueMicrotask(() => { void loadChapters(); }); }, [loadChapters]);

  const filteredChapters = useMemo(() => {
    const query = search.trim().toLowerCase();
    if (!query) return chapters;
    return chapters.filter((item) =>
      `${item.lesson_name} ${item.lesson_number}`.toLowerCase().includes(query)
    );
  }, [chapters, search]);

  function chooseClass(id: string) {
    setGradeId(id);
    setSubjectId("");
    setSelectedChapter(null);
    setSearch("");
  }

  async function addChapter() {
    const name = newChapter.trim();
    if (!name || !supabase || !userId || !gradeId || !subjectId) return;
    setSaving(true);
    setError("");
    const { data, error: insertError } = await supabase
      .from("chapters")
      .insert({
        owner_id: userId,
        class_id: gradeId,
        subject_id: subjectId,
        lesson_number: newLessonNumber.trim() || String(chapters.length + 1),
        lesson_name: name,
        curriculum,
        source_type: "manual",
        processing_status: "pending",
      })
      .select("id,owner_id,class_id,subject_id,lesson_number,lesson_name,curriculum,academic_year,source_type,processing_status,updated_at")
      .single();
    setSaving(false);
    if (insertError) {
      setError(`Unable to add chapter: ${insertError.message}`);
      return;
    }
    const created = data as Chapter;
    setChapters((previous) => [...previous, created].sort((a, b) =>
      a.lesson_number.localeCompare(b.lesson_number, undefined, { numeric: true })
    ));
    setSelectedChapter(created);
    setNewChapter("");
    setNewLessonNumber("");
    setShowAdd(false);
  }

  function openWorkspace(item: Chapter) {
    const query = new URLSearchParams({
      curriculum,
      grade: selectedClass?.name ?? "",
      subject: selectedSubject?.name ?? "",
    });
    router.push(`/chapters/${item.id}?${query.toString()}`);
  }

  return (
    <main className="academic-engine">
      <header className="ae-top">
        <Link href="/" className="ae-back"><ArrowLeft size={16}/> Dashboard</Link>
        <div className="ae-brand">
          <div className="ae-brand-icon"><GraduationCap size={22}/></div>
          <div><b>EDUSPHERE</b><small>ACADEMIC ENGINE</small></div>
        </div>
        <div className="ae-top-note"><span className="ae-dot"/> Live academic database</div>
      </header>

      <section className="ae-hero">
        <div>
          <div className="ae-eyebrow"><Layers size={14}/> CURRICULUM STRUCTURE ENGINE</div>
          <h1>Explore the <em>learning universe.</em></h1>
          <p>Navigate your academic structure using the classes, subjects and chapters stored in your EDUSPHERE database.</p>
        </div>
        <div className="ae-hero-art"><div className="ae-orbit"><div className="ae-orbit-dot d1"/><div className="ae-orbit-dot d2"/><div className="ae-orbit-dot d3"/></div><div className="ae-orb"><GraduationCap size={38}/></div></div>
      </section>

      <div className="ae-body">
        <aside className="ae-sidebar">
          <div className="ae-sidebar-head"><span>CURRICULUM</span><button title="Refresh academic data" onClick={() => void loadClasses()}><RefreshCw size={15}/></button></div>
          <div className="ae-curr-list">
            {curricula.map((item) => (
              <button key={item} className={`ae-curr ${curriculum === item ? "active" : ""}`} onClick={() => { setCurriculum(item); setSelectedChapter(null); }}>
                <div className="ae-curr-flag">🇮🇳</div>
                <span><b>{curriculumLabel(item)}</b><small>{item === DEFAULT_CURRICULUM ? "National curriculum" : "Your chapter collection"}</small></span>
                <ChevronRight size={15}/>
              </button>
            ))}
          </div>
          <div className="ae-stage-block">
            <div className="ae-sidebar-head"><span>YOUR CLASSES</span></div>
            {classes.map((item) => (
              <button key={item.id} className={`ae-stage ae-stage-button ${gradeId === item.id ? "active" : ""}`} onClick={() => chooseClass(item.id)}>
                <strong>{item.name}</strong>
              </button>
            ))}
            {!classes.length && !loading && <div className="ae-stage">No classes found in database.</div>}
          </div>
          <div className="ae-side-foot"><Sparkles size={14}/> Academic data is loaded from Supabase.</div>
        </aside>

        <section className="ae-main">
          <div className="ae-breadcrumb"><span>{curriculumLabel(curriculum)}</span><ChevronRight size={14}/><b>{selectedClass?.name ?? "Select a class"}</b><ChevronRight size={14}/><b>{selectedSubject?.name ?? "Select a subject"}</b></div>
          <div className="ae-section-head">
            <div><h2>Academic structure</h2><p>Select a class and subject to explore your chapter library.</p></div>
            <button className="ae-outline" onClick={() => setShowAdd(true)} disabled={!gradeId || !subjectId}><Plus size={15}/> Add chapter</button>
          </div>

          {error && <div className="ae-empty" role="alert"><AlertCircle size={20}/><b>Academic data issue</b><span>{error}</span></div>}

          <div className="ae-grade-row">
            {classes.map((item) => <button key={item.id} className={`ae-grade-pill ${gradeId === item.id ? "selected" : ""}`} onClick={() => chooseClass(item.id)}>{item.name}</button>)}
          </div>

          <div className="ae-subject-label">SUBJECTS <span>{subjects.length} available</span></div>
          <div className="ae-subjects">
            {subjects.map((item) => (
              <button key={item.id} onClick={() => { setSubjectId(item.id); setSelectedChapter(null); }} className={`ae-subject ${subjectId === item.id ? "selected" : ""}`}>
                <div className="ae-sub-icon">{item.name.slice(0, 2).toUpperCase()}</div>
                <div><b>{item.name}</b><small>Database subject</small></div>
                <ChevronRight size={15}/>
              </button>
            ))}
            {!subjects.length && !loading && <div className="ae-empty"><BookOpen size={22}/><b>No subjects for this class</b><span>Add subjects in the administration module when available.</span></div>}
          </div>

          <div className="ae-chapter-head">
            <div><h3>Chapter library</h3><p>{selectedSubject?.name ?? "Subject"} · {selectedClass?.name ?? "Class"}</p></div>
            <div className="ae-search"><Search size={15}/><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Find a chapter..."/></div>
          </div>

          {loading ? <div className="ae-empty"><Loader2 className="ai-spinner" size={24}/><b>Loading academic data…</b></div> :
            filteredChapters.length ? (
              <div className="ae-chapters">
                {filteredChapters.map((item, index) => (
                  <button key={item.id} className={`ae-chapter ${selectedChapter?.id === item.id ? "selected" : ""}`} onClick={() => setSelectedChapter(item)}>
                    <div className="ae-chapter-num">{String(index + 1).padStart(2, "0")}</div>
                    <div className="ae-chapter-copy"><b>{item.lesson_name}</b><small>Chapter {item.lesson_number} · {item.processing_status}</small></div>
                    <ChevronRight size={16}/>
                  </button>
                ))}
              </div>
            ) : <div className="ae-empty"><BookOpen size={25}/><b>No chapters found</b><span>Add a chapter to this class and subject, or choose another curriculum.</span></div>
          }

          {selectedChapter && (
            <div className="ae-workspace">
              <div className="ae-work-title"><div className="ae-chapter-badge"><BookOpen size={18}/></div><div><span>CHAPTER SELECTED</span><h3>{selectedChapter.lesson_name}</h3><p>{curriculumLabel(curriculum)} · {selectedClass?.name} · {selectedSubject?.name}</p></div></div>
              <div className="ae-work-tabs"><div><FileText size={16}/> Resources</div><div><ClipboardCheck size={16}/> Outcomes</div><div><Puzzle size={16}/> Activities</div><div><Sparkles size={16}/> Assessments</div></div>
              <div className="ae-work-cards">
                <div><FolderOpen size={17}/><b>Resource collection</b><small>Lesson plans, notes, worksheets and TLM</small></div>
                <div><ClipboardCheck size={17}/><b>Learning outcomes</b><small>Competencies and measurable outcomes</small></div>
                <div><Sparkles size={17}/><b>AI chapter studio</b><small>Generate teaching resources from this chapter</small></div>
              </div>
              <button className="ae-primary" onClick={() => openWorkspace(selectedChapter)}>Open chapter workspace <ChevronRight size={15}/></button>
            </div>
          )}
        </section>
      </div>

      {showAdd && <div className="ae-modal-back" onClick={() => setShowAdd(false)}><div className="ae-modal" onClick={(event) => event.stopPropagation()}>
        <h3>Add a chapter <button onClick={() => setShowAdd(false)}>×</button></h3>
        <p>This chapter will be saved to your Supabase account.</p>
        <label>Chapter name<input autoFocus value={newChapter} onChange={(event) => setNewChapter(event.target.value)} placeholder="e.g. Fractions and Decimals"/></label>
        <label>Lesson number<input value={newLessonNumber} onChange={(event) => setNewLessonNumber(event.target.value)} placeholder={`e.g. ${chapters.length + 1}`}/></label>
        <div className="ae-modal-actions"><button onClick={() => setShowAdd(false)}>Cancel</button><button className="ae-primary" onClick={() => void addChapter()} disabled={saving || !newChapter.trim()}>{saving ? <Loader2 size={14} className="ai-spinner"/> : <Plus size={14}/>} Save chapter</button></div>
        <small>Saved chapters are private to your account.</small>
      </div></div>}

      <footer className="ae-footer">EDUSPHERE · ACADEMIC EXPLORER <span>Live database · Supabase authenticated access</span></footer>
    </main>
  );
}
