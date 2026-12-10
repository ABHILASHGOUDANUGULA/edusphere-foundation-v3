
'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useParams, useSearchParams } from 'next/navigation';
import {
  ArrowLeft,
  BookOpen,
  FileText,
  Target,
  Puzzle,
  ClipboardCheck,
  Sparkles,
  Plus,
  BookMarked,
  Presentation,
  Lightbulb,
  Loader2,
  FolderOpen,
  ChevronRight,
  GraduationCap,
  Search,
  Trash2,
  X,
  Save,
  FilePlus2,
  Eye,
  Code2,
} from 'lucide-react';
import './chapter-workspace.css';
import { createSupabaseBrowserClient } from '@/lib/supabase/client';
import FormattedResource from '@/components/FormattedResource';

const tabs = [
  { id: 'resources', label: 'Resources', icon: FolderOpen },
  { id: 'outcomes', label: 'Learning Outcomes', icon: Target },
  { id: 'activities', label: 'Activities', icon: Puzzle },
  { id: 'assessments', label: 'Assessments', icon: ClipboardCheck },
];

const resourceTypes = [
  {
    title: 'Lesson Plans',
    description: 'Structured teaching plans and classroom procedures.',
    icon: BookOpen,
  },
  {
    title: 'Student Notes',
    description: 'Simple explanations and chapter summaries.',
    icon: FileText,
  },
  {
    title: 'Worksheets',
    description: 'Practice exercises and printable learning sheets.',
    icon: BookMarked,
  },
  {
    title: 'Teaching Learning Materials',
    description: 'Visual aids, flashcards, models and TLM.',
    icon: Lightbulb,
  },
  {
    title: 'Presentations',
    description: 'Chapter-based classroom presentations.',
    icon: Presentation,
  },
  {
    title: 'Mind Maps',
    description: 'Visual concept maps and revision material.',
    icon: Sparkles,
  },
  { title: 'Interactive Activities', description: 'Drag-and-drop tasks, quizzes and animations.', icon: Puzzle },
  { title: '2D / 3D Games', description: 'Playable HTML5 and Three.js learning games.', icon: Code2 },
  { title: 'Simulations & Models', description: 'Virtual experiments and interactive models.', icon: Eye },
];

type Resource = {
  id: string;
  title: string;
  type: string;
  description: string;
  content: string;
  curriculum: string;
  grade: string;
  subject: string;
  chapter: string;
  createdAt: string;
};

export default function ChapterWorkspace() {
  const params = useParams<{ chapterId: string }>();
  const searchParams = useSearchParams();

  const chapterId = params.chapterId || '';
  const curriculum = searchParams.get('curriculum') || 'NCERT';
  const grade = searchParams.get('grade') || 'Grade';
  const subject = searchParams.get('subject') || 'Subject';
  const supabase = useMemo(() => createSupabaseBrowserClient(), []);
  const [chapter, setChapter] = useState('');
  const [chapterLoadError, setChapterLoadError] = useState('');

  const [activeTab, setActiveTab] = useState('resources');
  const [resources, setResources] = useState<Resource[]>([]);
  const [storageReady, setStorageReady] = useState(false);
  const [viewingResource, setViewingResource] = useState<Resource | null>(null);
  const [showResourceCode, setShowResourceCode] = useState(false);
  const [resourceCode, setResourceCode] = useState('');
  const [resourceSaving, setResourceSaving] = useState(false);
  const [resourceSaveError, setResourceSaveError] = useState('');
  const [resourceSaveMessage, setResourceSaveMessage] = useState('');

  const [showEditor, setShowEditor] = useState(false);
  const [selectedType, setSelectedType] = useState('Lesson Plans');
  const [editingTitle, setEditingTitle] = useState('');
  const [editingDescription, setEditingDescription] = useState('');
  const [editingContent, setEditingContent] = useState('');
  const [search, setSearch] = useState('');
  const [activeFilter, setActiveFilter] = useState('All');
const [kvsGenerating, setKvsGenerating] = useState(false);
const [kvsError, setKvsError] = useState('');
const [kvsSuccess, setKvsSuccess] = useState('');

const [pdfFile, setPdfFile] = useState<File | null>(null);
const [pdfAnalyzing, setPdfAnalyzing] = useState(false);
const [pdfError, setPdfError] = useState('');
const [pdfMode, setPdfMode] = useState<'fast' | 'balanced' | 'visual'>('fast');
const [ocrLanguages, setOcrLanguages] = useState<string[]>(['eng']);
const [visualPages, setVisualPages] = useState('');
const [pdfJob, setPdfJob] = useState<{id:string;status:string;processed:number;total:number;ocr:number;failed:number} | null>(null);
const [pdfAnalysis, setPdfAnalysis] = useState<{
  fileName: string;
  pageCount: number;
  pagesExtracted: number;
  characterCount: number;
  needsOCR: boolean;
  message: string;
  extractedText: string;
} | null>(null);

// KVS Lesson Plan — teacher-provided details
const [teacherSection, setTeacherSection] = useState('A');
const [enrolledStudents, setEnrolledStudents] = useState('');
const [periodsRequired, setPeriodsRequired] = useState('10');
const [commencementDate, setCommencementDate] = useState('');
const [estimatedFrom, setEstimatedFrom] = useState('');
const [estimatedTo, setEstimatedTo] = useState('');
const [teacherName, setTeacherName] = useState('');
const [schoolName, setSchoolName] = useState('Kendriya Vidyalaya');

  // Load the chapter and its saved drafts from Supabase.
  useEffect(() => {
    let cancelled = false;

    async function loadWorkspace() {
      if (!supabase) {
        setChapterLoadError('Supabase is not configured.');
        setStorageReady(true);
        return;
      }

      const { data: authData, error: authError } = await supabase.auth.getUser();
      if (authError || !authData.user) {
        setChapterLoadError('Please sign in to access this chapter.');
        setStorageReady(true);
        return;
      }

      const { data: chapterRow, error: chapterError } = await supabase
        .from('chapters')
        .select('id, lesson_name, curriculum, class_id, subject_id')
        .eq('id', chapterId)
        .eq('owner_id', authData.user.id)
        .single();

      if (chapterError || !chapterRow) {
        setChapterLoadError('This chapter could not be found or you do not have access to it.');
        setStorageReady(true);
        return;
      }

      if (cancelled) return;
      setChapter(chapterRow.lesson_name);

      const { data: draftRows, error: draftsError } = await supabase
        .from('chapter_resource_drafts')
        .select('id, owner_id, curriculum, grade, subject, chapter, title, resource_type, description, content, created_at')
        .eq('owner_id', authData.user.id)
        .eq('chapter_id', chapterId)
        .order('updated_at', { ascending: false });

      if (draftsError) {
        setChapterLoadError(`Chapter opened, but saved resources could not be loaded. Apply migration 0003: ${draftsError.message}`);
        setStorageReady(true);
        return;
      }

      if (!cancelled) {
        setResources((draftRows ?? []).map((row) => ({
          id: row.id,
          title: row.title,
          type: row.resource_type,
          description: row.description || '',
          content: row.content,
          curriculum: row.curriculum,
          grade: row.grade,
          subject: row.subject,
          chapter: row.chapter,
          createdAt: row.created_at,
        })));
        setStorageReady(true);
      }
    }

    void loadWorkspace();
    return () => { cancelled = true; };
  }, [chapterId, supabase]);

  function openEditor(type = 'Lesson Plans') {
  setSelectedType(type);
  setEditingTitle('');
  setEditingDescription('');
  setEditingContent('');

  setTeacherSection('');
setEnrolledStudents('');
setPeriodsRequired('');
setCommencementDate('');
setEstimatedFrom('');
setEstimatedTo('');
setTeacherName('');

  setShowEditor(true);
}

async function downloadKvsLessonPlan() {
  if (kvsGenerating) return;

  if (!teacherSection.trim() || !enrolledStudents.trim() ||
      Number(enrolledStudents) < 1 || !periodsRequired.trim() ||
      Number(periodsRequired) < 1 || !commencementDate) {
    setKvsError('Please enter the section, enrolled student count, number of periods and commencement date.');
    setKvsSuccess('');
    return;
  }

  if (estimatedFrom && estimatedTo && estimatedTo < estimatedFrom) {
    setKvsError('Estimated Period — To cannot be earlier than Estimated Period — From.');
    setKvsSuccess('');
    return;
  }

  setKvsGenerating(true);
  setKvsError('');
  setKvsSuccess('');

  try {
    const response = await fetch('/api/artifacts/lesson-plan', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        schoolName,
        date: new Date().toISOString().slice(0, 10),
        classSection: `${grade} - ${teacherSection.trim()}`,
        subject,
        lesson: chapter,
        periodsRequired,
        commencementDate,
        estimatedFrom,
        estimatedTo,
        enrolledStudents,
        developer: teacherName,
      }),
    });

    if (!response.ok) {
      const data = await response.json().catch(() => null);
      throw new Error(data?.error || 'KVS lesson plan document generation failed.');
    }

    const blob = await response.blob();
    if (!blob.size) throw new Error('The KVS lesson plan generator returned an empty document.');

    const objectUrl = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = objectUrl;
    anchor.download = `EDUSPHERE-KVS-Lesson-Plan-${chapter.replace(/[^a-zA-Z0-9-_]+/g, '-') || 'Chapter'}.docx`;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    URL.revokeObjectURL(objectUrl);

    setKvsSuccess('KVS Lesson Plan DOCX generated and downloaded. The original two-page organizer template has been retained.');
  } catch (error) {
    setKvsError(error instanceof Error ? error.message : 'Unable to generate the KVS lesson plan.');
  } finally {
    setKvsGenerating(false);
  }
}

async function analyzeNCERTPdf() {
  if (!pdfFile || pdfAnalyzing) return;

  setPdfAnalyzing(true);
  setPdfError('');
  setPdfAnalysis(null);

  try {
    const formData = new FormData();
    formData.append('file', pdfFile);
    formData.append('chapterId', chapterId);
    formData.append('mode', pdfMode);
    formData.append('ocrLanguages', ocrLanguages.join(','));
    formData.append('visualPages', visualPages);

    const response = await fetch('/api/documents/analyze', {
      method: 'POST',
      body: formData,
    });

    const queued = await response.json();
    if (!response.ok || !queued.success || !queued.analysisId) throw new Error(queued.error || 'PDF analysis could not be queued.');
    setPdfJob({ id: queued.analysisId, status: queued.reused ? 'completed' : 'queued', processed: 0, total: Number(queued.pageCount || 0), ocr: 0, failed: 0 });
    let data: { record?: Record<string, unknown>; pages?: unknown[] };
    while (true) {
      const statusResponse = await fetch(`/api/documents/analyze/${queued.analysisId}`, { cache: 'no-store' });
      const status = await statusResponse.json();
      if (!statusResponse.ok || !status.success) throw new Error(status.error || 'Unable to read PDF analysis progress.');
      setPdfJob({ id: queued.analysisId, status: status.record.status, processed: Number(status.record.processed_pages || 0), total: Number(status.record.page_count || 0), ocr: Number(status.record.scanned_pages || 0), failed: Number(status.record.failed_pages || 0) });
      if (status.record.status === 'completed') { data = status; break; }
      if (status.record.status === 'failed' || status.record.status === 'cancelled') throw new Error(status.record.error_message || 'PDF analysis failed.');
      await new Promise((resolve) => setTimeout(resolve, 900));
    }
    const record = data.record || {};
    const pageRows = (data.pages || []) as { page_number: number; classification: string; extracted_text: string; ocr_status: string; visual_text: string }[];
    const extractedText = pageRows.map((page) => `--- Page ${page.page_number} (${page.classification}${page.ocr_status === 'completed' ? ', OCR' : ''}) ---\n${page.extracted_text || ''}\n${page.visual_text || ''}`).join('\n\n');

    setPdfAnalysis({
      fileName: String(record.source_file_name || pdfFile.name),
      pageCount: Number(record.page_count || 0),
      pagesExtracted: Number(record.processed_pages || 0),
      characterCount: extractedText.length,
      needsOCR: Number(record.scanned_pages || 0) > 0,
      message: `Processed using ${String(record.processing_mode || 'fast')} mode; OCR used on ${Number(record.scanned_pages || 0)} page(s).`,
      extractedText,
    });
  } catch (error) {
    setPdfError(
      error instanceof Error
        ? error.message
        : 'Unable to analyse the PDF.'
    );
  } finally {
    setPdfAnalyzing(false);
  }
}



  async function saveResource() {
    if (!editingTitle.trim()) {
      alert('Please enter a resource title.');
      return;
    }
    if (!editingContent.trim()) {
      alert('Please enter the resource content.');
      return;
    }
    if (!supabase || !chapterId) {
      alert('Supabase is not available for saving.');
      return;
    }

    const { data: authData, error: authError } = await supabase.auth.getUser();
    if (authError || !authData.user) {
      alert('Your session has expired. Please sign in again.');
      return;
    }

    const { data, error } = await supabase
      .from('chapter_resource_drafts')
      .insert({
        owner_id: authData.user.id,
        chapter_id: chapterId,
        curriculum,
        grade,
        subject,
        chapter,
        title: editingTitle.trim(),
        resource_type: selectedType,
        description: editingDescription.trim(),
        content: editingContent.trim(),
      })
      .select('id,created_at')
      .single();

    if (error || !data) {
      alert(`Unable to save resource: ${error?.message || 'Unknown database error'}`);
      return;
    }

    const newResource: Resource = {
      id: data.id,
      title: editingTitle.trim(),
      type: selectedType,
      description: editingDescription.trim(),
      content: editingContent.trim(),
      curriculum,
      grade,
      subject,
      chapter,
      createdAt: data.created_at,
    };
    setResources((previous) => [newResource, ...previous]);
    setShowEditor(false);
  }

  async function deleteResource(id: string) {
    const confirmed = window.confirm('Are you sure you want to delete this resource?');
    if (!confirmed || !supabase) return;

    const { data: authData } = await supabase.auth.getUser();
    if (!authData.user) {
      alert('Please sign in again.');
      return;
    }

    const { error } = await supabase
      .from('chapter_resource_drafts')
      .delete()
      .eq('id', id)
      .eq('owner_id', authData.user.id)
      .eq('chapter_id', chapterId);

    if (error) {
      alert(`Unable to delete resource: ${error.message}`);
      return;
    }
    setResources((previous) => previous.filter((item) => item.id !== id));
  }

  const visibleResources = resources.filter((resource) => {
    const matchesFilter =
      activeFilter === 'All' || resourceCategory(resource.type) === activeFilter;

    const searchText =
      `${resource.title} ${resource.description} ${resource.content}`.toLowerCase();

    return matchesFilter && searchText.includes(search.toLowerCase());
  });

  function resourceCategory(type: string) {
    const normalized = type.toLowerCase().replace(/[_-]+/g, ' ').trim();
    if (normalized.includes('lesson plan')) return 'Lesson Plans';
    if (normalized.includes('note')) return 'Student Notes';
    if (normalized.includes('worksheet') || normalized.includes('assessment') || normalized.includes('question')) return 'Worksheets';
    if (normalized.includes('presentation')) return 'Presentations';
    if (normalized.includes('mind map')) return 'Mind Maps';
    if (normalized.includes('tlm') || normalized.includes('teaching') || normalized.includes('activity') || normalized.includes('project')) return 'Teaching Learning Materials';
    return type;
  }

  async function saveResourceCode() {
    if (!viewingResource || !supabase || resourceSaving) return;
    setResourceSaving(true);
    setResourceSaveError('');
    setResourceSaveMessage('');
    const { error } = await supabase.from('chapter_resource_drafts')
      .update({ content: resourceCode, updated_at: new Date().toISOString() })
      .eq('id', viewingResource.id).eq('chapter_id', chapterId);
    setResourceSaving(false);
    if (error) { setResourceSaveError(`Could not save this resource: ${error.message}`); return; }
    const updated = { ...viewingResource, content: resourceCode };
    setViewingResource(updated);
    setResources((current) => current.map((item) => item.id === updated.id ? updated : item));
    setShowResourceCode(false);
    setResourceSaveMessage('Saved to your chapter resources.');
  }

  return (
    <main className="chapter-page">
      <header className="chapter-topbar">
        <Link href="/academics" className="chapter-back">
          <ArrowLeft size={17} />
          Academic Explorer
        </Link>

        <div className="chapter-brand">
          <div className="chapter-brand-icon">
            <GraduationCap size={21} />
          </div>
          <div>
            <strong>EDUSPHERE</strong>
            <small>CHAPTER WORKSPACE</small>
          </div>
        </div>
      </header>

      <section className="chapter-hero">
        <div className="chapter-eyebrow">
          <BookOpen size={14} />
          CHAPTER LEARNING SPACE
        </div>

        <h1>{chapter || 'Loading chapter…'}</h1>
        {chapterLoadError && <p role="alert" className="ai-error-message">{chapterLoadError}</p>}

        <p>
          Explore teaching resources, learning outcomes, classroom
          activities and assessments for this chapter.
        </p>

        <div className="chapter-breadcrumb">
          <span>{curriculum}</span>
          <ChevronRight size={13} />
          <span>{grade}</span>
          <ChevronRight size={13} />
          <span>{subject}</span>
        </div>
      </section>

      <section className="chapter-content">
        <div className="chapter-section-heading">
          <div>
            <span className="chapter-section-eyebrow">
              TEACHER WORKSPACE
            </span>
            <h2>Chapter resources and learning tools</h2>
            <p>
              Create and organize teaching materials for this chapter.
            </p>
          </div>

          <div style={{display:'flex',gap:9,flexWrap:'wrap'}}>
            <Link href={`/chapters/${chapterId}/studio`} className="chapter-add-button" style={{textDecoration:'none',background:'#292b55'}}>
              <Code2 size={16} /> Universal Resource Studio
            </Link>
            <button className="chapter-add-button" onClick={() => openEditor()}>
              <Plus size={16} /> Add resource
            </button>
          </div>
        </div>

        <nav className="chapter-tabs">
          {tabs.map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              className={activeTab === id ? 'active' : ''}
              onClick={() => setActiveTab(id)}
            >
              <Icon size={16} />
              {label}
            </button>
          ))}
        </nav>

        {activeTab === 'resources' && (
          <div className="chapter-resource-section">
            <div className="chapter-subheading">
              <div>
                <h3>Teaching resources</h3>
                <p>
                  {resources.length} saved resource
                  {resources.length === 1 ? '' : 's'} in this chapter.
                </p>
              </div>
              <span>{resourceTypes.length} categories</span>
            </div>

            <div className="chapter-resource-grid">
              {resourceTypes.map(({ title, description, icon: Icon }) => {
                const count = resources.filter((resource) => resourceCategory(resource.type) === title).length;

                return (
                  <article className="chapter-resource-card" key={title}>
                    <div className="chapter-resource-icon">
                      <Icon size={21} />
                    </div>
                    <h3>{title}</h3>
                    <p>{description}</p>
                    <span className="resource-count">
                      {count} saved
                    </span>
                    <button onClick={() => {
                      setActiveFilter(title);
                      document.querySelector('.saved-resources')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                    }}>
                      View {count} resource{count === 1 ? '' : 's'} <ChevronRight size={14} />
                    </button>
                    <button className="resource-create-link" onClick={() => openEditor(title)}><Plus size={14}/> Create resource</button>
                    <Link className="resource-create-link" href={`/chapters/${chapterId}/studio`} style={{display:'flex',alignItems:'center',gap:5,marginTop:8,color:'#6557d7',fontSize:11,fontWeight:700,textDecoration:'none'}}><Code2 size={14}/> Open Editor</Link>
                  </article>
                );
              })}
            </div>

            <div className="saved-resources">
              <div className="saved-resources-heading">
                <div>
                  <h3>Saved chapter resources</h3>
                  <p>View and manage materials created for this chapter.</p>
                </div>
                <span>{resources.length} total</span>
              </div>

              <div className="resource-toolbar">
                <div className="resource-search">
                  <Search size={17} />
                  <input
                    value={search}
                    onChange={(event) => setSearch(event.target.value)}
                    placeholder="Search resources..."
                  />
                </div>

                <select
                  value={activeFilter}
                  onChange={(event) => setActiveFilter(event.target.value)}
                  aria-label="Filter resources by category"
                >
                  <option value="All">All categories</option>
                  {resourceTypes.map((type) => (
                    <option key={type.title} value={type.title}>
                      {type.title}
                    </option>
                  ))}
                </select>
              </div>

              {!storageReady ? (
                <div className="resource-empty">
                  Loading saved resources...
                </div>
              ) : visibleResources.length === 0 ? (
                <div className="resource-empty">
                  <FilePlus2 size={28} />
                  <h4>No resources found</h4>
                  <p>
                    Create your first chapter resource or change the search
                    and category filter.
                  </p>
                  <button onClick={() => openEditor()}>
                    <Plus size={15} /> Create first resource
                  </button>
                </div>
              ) : (
                <div className="saved-resource-list">
                  {visibleResources.map((resource) => (
                    <article className="saved-resource-card" key={resource.id}>
                      <div className="saved-resource-icon">
                        <FileText size={20} />
                      </div>

                      <div className="saved-resource-details">
                        <span>{resourceCategory(resource.type)}</span>
                        <h4>{resource.title}</h4>
                        <p>
                          {resource.description ||
                            resource.content.slice(0, 140)}
                        </p>
                        <small>
                          Saved {new Date(resource.createdAt).toLocaleString()}
                        </small>
                      </div>

                      <button
                        className="resource-delete"
                        onClick={() => deleteResource(resource.id)}
                        title="Delete resource"
                        aria-label={`Delete ${resource.title}`}
                      >
                        <Trash2 size={17} />
                      </button>

                      <Link className="resource-open" href={`/chapters/${chapterId}/studio?resource=${resource.id}`} style={{textDecoration:'none'}}><Code2 size={15}/> Open Editor</Link>
                      <button className="resource-open" onClick={() => {
                        setViewingResource(resource);
                        setResourceCode(resource.content);
                        setShowResourceCode(false);
                        setResourceSaveError('');
                        setResourceSaveMessage('');
                      }}><Eye size={15}/> Open resource</button>
                    </article>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {activeTab === 'outcomes' && (
          <div className="chapter-placeholder">
            <Target size={30} />
            <h3>Learning Outcomes</h3>
            <p>
              Define competencies, curricular goals and measurable
              learning outcomes for this chapter.
            </p>
            <span>Outcome management will be implemented in a later step.</span>
          </div>
        )}

        {activeTab === 'activities' && (
          <div className="chapter-placeholder">
            <Puzzle size={30} />
            <h3>Chapter Activities</h3>
            <p>
              Organize classroom activities, projects, experiments,
              interactive games and hands-on experiences.
            </p>
            <span>Activity management will be implemented in a later step.</span>
          </div>
        )}

        {activeTab === 'assessments' && (
          <div className="chapter-placeholder">
            <ClipboardCheck size={30} />
            <h3>Chapter Assessments</h3>
            <p>
              Build question banks, worksheets, quizzes and
              competency-based assessments.
            </p>
            <span>Assessment management will be implemented in a later step.</span>
          </div>
        )}

        <div className="chapter-info-banner">
          <FolderOpen size={17} />
          <span>
            Chapter resources are saved in your authenticated Supabase account. AI drafts use extracted PDF text when supplied and remain editable before saving.
          </span>
        </div>
      </section>

      <footer className="chapter-footer">
        EDUSPHERE · UNIVERSAL EDUCATIONAL RESOURCE HUB
      </footer>

      {viewingResource && (
        <div className="resource-modal-backdrop resource-reader-backdrop" onMouseDown={(event) => {
          if (event.target === event.currentTarget) setViewingResource(null);
        }}>
          <section className="resource-modal resource-reader" role="dialog" aria-modal="true" aria-labelledby="resource-reader-title">
            <div className="resource-modal-header">
              <div><span>{resourceCategory(viewingResource.type)} · {chapter}</span><h2 id="resource-reader-title">{viewingResource.title}</h2></div>
              <button onClick={() => setViewingResource(null)} aria-label="Close resource"><X size={20}/></button>
            </div>
            <div className="resource-reader-actions">
              <button type="button" onClick={() => { setShowResourceCode((value) => !value); setResourceSaveError(''); }}><Code2 size={16}/>{showResourceCode ? 'Hide code' : 'See code'}</button>
              {showResourceCode && <button type="button" onClick={() => void saveResourceCode()} disabled={resourceSaving}><Save size={15}/>{resourceSaving ? 'Saving…' : 'Save changes'}</button>}
            </div>
            {resourceSaveError && <p className="ai-error-message" role="alert">{resourceSaveError}</p>}
            {resourceSaveMessage && <p className="ai-success-message" role="status">{resourceSaveMessage}</p>}
            {showResourceCode ? (
              <label className="resource-code-editor">HTML / resource source<textarea spellCheck={false} value={resourceCode} onChange={(event) => setResourceCode(event.target.value)} /></label>
            ) : /^\s*<!doctype html|^\s*<html[\s>]/i.test(viewingResource.content) ? (
              <iframe className="resource-html-preview" title={`${viewingResource.title} preview`} sandbox="" srcDoc={viewingResource.content}/>
            ) : (
              <div className="resource-reader-content"><FormattedResource content={viewingResource.content}/></div>
            )}
          </section>
        </div>
      )}

      {showEditor && (
        <div
          className="resource-modal-backdrop"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) {
              setShowEditor(false);
            }
          }}
        >
          <section
            className="resource-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="resource-modal-title"
          >
            <div className="resource-modal-header">
              <div>
                <span>CHAPTER RESOURCE EDITOR</span>
                <h2 id="resource-modal-title">Create a resource</h2>
              </div>
              <button
                onClick={() => setShowEditor(false)}
                aria-label="Close editor"
              >
                <X size={20} />
              </button>
            </div>

            <div className="resource-context">
              <strong>{chapter}</strong>
              <span>{grade} · {subject} · {curriculum}</span>
            </div>

<div className="ai-generator-panel">
  <div className="ai-generator-heading">
    <div>
      <span className="ai-generator-label">
        NCERT DOCUMENT ANALYSER
      </span>
      <h3>
        <FileText size={18} />
        Upload textbook PDF
      </h3>
      <p>
        Upload the chapter PDF to extract its text and prepare
        the content for AI-powered educational resources.
      </p>
    </div>
  </div>

  <label htmlFor="ncert-pdf">Select NCERT PDF</label>
  <input
    id="ncert-pdf"
    type="file"
    accept=".pdf,application/pdf"
    onChange={(event) => {
      const file = event.target.files?.[0] || null;
      setPdfFile(file);
      setPdfAnalysis(null);
      setPdfError('');
    }}
  />

  <label htmlFor="pdf-processing-mode">Processing mode</label>
  <select id="pdf-processing-mode" value={pdfMode} onChange={(event) => setPdfMode(event.target.value as 'fast' | 'balanced' | 'visual')}>
    <option value="fast">Fast · selectable text only</option>
    <option value="balanced">Balanced · OCR scanned and text-poor pages</option>
    <option value="visual">Visual understanding · selected pages</option>
  </select>
  {pdfMode === 'balanced' && <fieldset><legend>OCR languages</legend>{[['eng','English'],['hin','Hindi'],['tel','Telugu']].map(([code,label]) => <label key={code}><input type="checkbox" checked={ocrLanguages.includes(code)} onChange={(event) => setOcrLanguages((old) => event.target.checked ? [...new Set([...old, code])] : old.filter((item) => item !== code))}/>{label}</label>)}</fieldset>}
  {pdfMode === 'visual' && <label>Visual pages (comma separated, up to 15)<input value={visualPages} onChange={(event) => setVisualPages(event.target.value)} placeholder="e.g. 2, 5, 8" /></label>}

  {pdfFile && (
    <p>
      Selected file: <strong>{pdfFile.name}</strong>
    </p>
  )}

  <button
    type="button"
    className="ai-generate-button"
    onClick={analyzeNCERTPdf}
    disabled={!pdfFile || pdfAnalyzing}
  >
    {pdfAnalyzing ? (
      <>
        <Loader2 size={17} className="ai-spinner" />
        Analysing PDF...
      </>
    ) : (
      <>
        <FileText size={17} />
        Analyse NCERT PDF
      </>
    )}
  </button>

  {pdfError && (
    <div className="ai-error-message">
      {pdfError}
    </div>
  )}

  {pdfJob && <div role="status" aria-live="polite"><strong>{pdfJob.status.replaceAll('_', ' ')}</strong>{pdfJob.total > 0 && <><p>Extracted {pdfJob.processed} / {pdfJob.total} pages · OCR {pdfJob.ocr} · Failed {pdfJob.failed}</p><progress value={pdfJob.processed} max={pdfJob.total}/></>}{pdfAnalyzing && pdfJob.id && <button type="button" onClick={() => void fetch(`/api/documents/analyze/${pdfJob.id}`, { method: 'DELETE' })}>Cancel analysis</button>}</div>}

  {pdfAnalysis && (
    <div className="ai-success-message">
      <h4>PDF analysis completed</h4>

      <p>
        <strong>File:</strong> {pdfAnalysis.fileName}
      </p>
      <p>
        <strong>Total pages:</strong> {pdfAnalysis.pageCount}
      </p>
      <p>
        <strong>Pages extracted:</strong> {pdfAnalysis.pagesExtracted}
      </p>
      <p>
        <strong>Extracted characters:</strong>{" "}
        {pdfAnalysis.characterCount.toLocaleString()}
      </p>

      <p>{pdfAnalysis.message}</p>

      {pdfAnalysis.needsOCR && (
        <p>
          Scanned pages may require an OCR processing stage.
        </p>
      )}

      <details>
        <summary>Preview extracted textbook content</summary>
        <textarea
          readOnly
          value={pdfAnalysis.extractedText}
          rows={12}
          style={{
            width: '100%',
            marginTop: '12px',
            whiteSpace: 'pre-wrap',
          }}
        />
      </details>
    </div>
  )}
</div>



<div className="ai-generator-panel">
  <div className="ai-generator-heading">
    <div>
      <span className="ai-generator-label">EDUSPHERE AI STUDIO</span>
      <h3>
        <Sparkles size={18} />
        KVS Lesson Plan Creator
      </h3>
      <p>
        Enter the school and lesson details to generate the existing
        two-page KVS Lesson Plan Organizer as an editable DOCX file.
      </p>
    </div>
  </div>

  <div className="kvs-form-grid">
    <div>
      <label htmlFor="kvs-school">School Name</label>
      <input
        id="kvs-school"
        value={schoolName}
        onChange={(e) => setSchoolName(e.target.value)}
      />
    </div>

    <div>
      <label htmlFor="kvs-class">Class</label>
      <input id="kvs-class" value={grade} readOnly />
    </div>

    <div>
      <label htmlFor="kvs-section">Section *</label>
      <input
        id="kvs-section"
        value={teacherSection}
        onChange={(e) => setTeacherSection(e.target.value)}
        placeholder="A"
        required
      />
    </div>

    <div>
      <label htmlFor="kvs-subject">Subject</label>
      <input id="kvs-subject" value={subject} readOnly />
    </div>

    <div className="kvs-full">
      <label htmlFor="kvs-chapter">Lesson / Chapter / Unit</label>
      <input id="kvs-chapter" value={chapter} readOnly />
    </div>

    <div>
      <label htmlFor="kvs-students">Number of Enrolled Students *</label>
      <input
        id="kvs-students"
        type="number"
        min="1"
        value={enrolledStudents}
        onChange={(e) => setEnrolledStudents(e.target.value)}
        placeholder="e.g. 41"
        required
      />
    </div>

    <div>
      <label htmlFor="kvs-periods">Number of Periods Required *</label>
      <input
        id="kvs-periods"
        type="number"
        min="1"
        max="100"
        value={periodsRequired}
        onChange={(e) => setPeriodsRequired(e.target.value)}
        required
      />
    </div>

    <div>
      <label htmlFor="kvs-start">Date of Commencement *</label>
      <input
        id="kvs-start"
        type="date"
        value={commencementDate}
        onChange={(e) => setCommencementDate(e.target.value)}
        required
      />
    </div>

    <div>
      <label htmlFor="kvs-from">Estimated Period — From</label>
      <input
        id="kvs-from"
        type="date"
        value={estimatedFrom}
        onChange={(e) => setEstimatedFrom(e.target.value)}
      />
    </div>

    <div>
      <label htmlFor="kvs-to">Estimated Period — To</label>
      <input
        id="kvs-to"
        type="date"
        value={estimatedTo}
        onChange={(e) => setEstimatedTo(e.target.value)}
      />
    </div>

    <div className="kvs-full">
      <label htmlFor="kvs-teacher">Lesson Plan Developer</label>
      <input
        id="kvs-teacher"
        value={teacherName}
        onChange={(e) => setTeacherName(e.target.value)}
        placeholder="Enter teacher's name"
      />
    </div>
  </div>

  <div className="resource-editor-note">
    <Lightbulb size={16} />
    This downloads the KVS lesson-plan organizer. Use Create Content to generate an AI lesson plan from chapter text.
  </div>

  <button
    type="button"
    className="ai-generate-button"
    onClick={downloadKvsLessonPlan}
    disabled={kvsGenerating}
  >
    {kvsGenerating ? (
      <>
        <Loader2 size={17} className="ai-spinner" />
        Preparing KVS DOCX...
      </>
    ) : (
      <>
        <FileText size={17} />
        Download KVS Lesson Plan DOCX
      </>
    )}
  </button>

  {kvsError && (
    <div className="ai-error-message" role="alert">{kvsError}</div>
  )}

  {kvsSuccess && (
    <div className="ai-success-message" role="status">
      <Sparkles size={14} />
      {kvsSuccess}
    </div>
  )}
</div>



            <label htmlFor="resource-type">Resource category</label>
            <select
              id="resource-type"
              value={selectedType}
              onChange={(event) => setSelectedType(event.target.value)}
            >
              {resourceTypes.map((type) => (
                <option key={type.title} value={type.title}>
                  {type.title}
                </option>
              ))}
            </select>

            <label htmlFor="resource-title">Resource title *</label>
            <input
              id="resource-title"
              value={editingTitle}
              onChange={(event) => setEditingTitle(event.target.value)}
              placeholder="e.g. Chapter lesson plan"
              maxLength={120}
            />

            <label htmlFor="resource-description">Short description</label>
            <input
              id="resource-description"
              value={editingDescription}
              onChange={(event) =>
                setEditingDescription(event.target.value)
              }
              placeholder="Briefly describe this resource"
              maxLength={250}
            />

            <label htmlFor="resource-content">Resource content *</label>
            <textarea
              id="resource-content"
              value={editingContent}
              onChange={(event) => setEditingContent(event.target.value)}
              placeholder="Write or paste the complete resource content here..."
              rows={9}
            />

            <div className="resource-editor-note">
              <FileText size={15} />
              AI-generated content can be edited before saving.
Resources are stored in your authenticated Supabase chapter workspace.
            </div>

            <div className="resource-modal-actions">
              <button
                className="resource-cancel"
                onClick={() => setShowEditor(false)}
              >
                Cancel
              </button>
              <button className="resource-save" onClick={saveResource}>
                <Save size={16} />
                Save resource
              </button>
            </div>
          </section>
        </div>
      )}
    </main>
  );
}
