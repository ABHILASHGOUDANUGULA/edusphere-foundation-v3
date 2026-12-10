'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import JSZip from 'jszip';
import { createSupabaseBrowserClient } from '@/lib/supabase/client';
import {
  ArrowLeft, Save, Play, RefreshCw, Monitor, Tablet, Smartphone, Maximize2,
  FilePlus2, FolderPlus, Trash2, Pencil, Download, Upload, History, RotateCcw,
  Sparkles, Code2, FileCode2, ChevronRight, ChevronDown, Circle, Check, Loader2,
  X, Eye, Globe, Terminal, ExternalLink,
} from 'lucide-react';
import './resource-studio.css';
import MonacoCodeEditor from './MonacoCodeEditor';

type StudioFile = { id?: string; path: string; content: string; language: string; is_entry?: boolean };
type Project = { id: string; title: string; resource_type: string; status: string; current_version: number; updated_at: string; source_draft_id?: string | null };
type StudioAsset = { asset_path: string; storage_path: string; mime_type?: string | null; size_bytes?: number };
type Version = { id: string; version: number; label: string; files_snapshot: StudioFile[]; assets_snapshot?: StudioAsset[]; created_at: string };

const starterFiles: StudioFile[] = [
  { path: 'index.html', language: 'html', is_entry: true, content: '<!doctype html>\n<html lang="en">\n<head>\n  <meta charset="UTF-8" />\n  <meta name="viewport" content="width=device-width, initial-scale=1.0" />\n  <title>My Learning Resource</title>\n  <link rel="stylesheet" href="style.css" />\n</head>\n<body>\n  <main class="app">\n    <p class="eyebrow">EDUSPHERE LEARNING LAB</p>\n    <h1>My learning resource</h1>\n    <p>Edit the HTML, CSS and JavaScript files to build your activity.</p>\n    <button id="startButton">Try the activity</button>\n    <p id="feedback" aria-live="polite"></p>\n  </main>\n  <script src="main.js"></script>\n</body>\n</html>' },
  { path: 'style.css', language: 'css', content: ':root { font-family: Inter, system-ui, sans-serif; color: #182238; background: #f4f6fb; }\n* { box-sizing: border-box; }\nbody { margin: 0; min-height: 100vh; display: grid; place-items: center; }\n.app { width: min(680px, 92vw); padding: 40px; border-radius: 24px; background: white; box-shadow: 0 18px 60px #19284a18; }\n.eyebrow { color: #6858d7; font-size: 11px; font-weight: 800; letter-spacing: .16em; }\nh1 { font-size: clamp(30px, 6vw, 48px); margin: 12px 0; }\nbutton { border: 0; border-radius: 10px; padding: 12px 18px; color: white; background: #6557d7; cursor: pointer; font-weight: 700; }' },
  { path: 'main.js', language: 'javascript', content: 'const button = document.querySelector("#startButton");\nconst feedback = document.querySelector("#feedback");\n\nbutton?.addEventListener("click", () => {\n  feedback.textContent = "Great work! Your activity is running.";\n});' },
  { path: 'README.md', language: 'markdown', content: '# Edusphere Resource\n\nEdit `index.html`, `style.css` and `main.js`. Use Run to refresh the preview.\n\nAssets can be placed in `assets/`, `models/`, `textures/` and `audio/`.' },
];

function languageFor(path: string) {
  const ext = path.split('.').pop()?.toLowerCase();
  return ({ html: 'html', htm: 'html', css: 'css', js: 'javascript', mjs: 'javascript', ts: 'typescript', tsx: 'typescript', json: 'json', md: 'markdown', glsl: 'glsl', vert: 'glsl', frag: 'glsl', svg: 'xml' } as Record<string, string>)[ext || ''] || 'plaintext';
}
function makePreview(files: StudioFile[], assetUrls: Record<string, string> = {}) {
  const entry = files.find((file) => file.path === 'index.html' || file.is_entry) || files.find((file) => file.path.endsWith('.html'));
  if (!entry) return '<!doctype html><html><body style="font:16px system-ui;padding:24px">Create an index.html file to preview this project.</body></html>';
  const rewriteAssets = (source: string) => Object.entries(assetUrls).reduce((value, [path, url]) => value.split(path).join(url), source);
  let html = rewriteAssets(entry.content);
  const css = files.filter((file) => file.path.endsWith('.css')).map((file) => `/* ${file.path} */\n${rewriteAssets(file.content)}`).join('\n');
  html = html.replace(/<link\b[^>]*href=["'](?!https?:|\/\/|data:)[^"']+\.css(?:\?[^"']*)?["'][^>]*>/gi, '');
  html = html.replace(/<script\b[^>]*src=["'](?!https?:|\/\/|data:)[^"']+\.(?:js|mjs)(?:\?[^"']*)?["'][^>]*>\s*<\/script>/gi, '');
  const scriptFiles = files.filter((file) => /\.(js|mjs)$/.test(file.path));
  const modules = scriptFiles.filter((file) => /(^|\n)\s*(import|export)\s/m.test(file.content));
  const classic = scriptFiles.filter((file) => !modules.includes(file));
  const importMap = modules.length ? `<script type=\"importmap\">{\"imports\":{\"three\":\"https://cdn.jsdelivr.net/npm/three@0.183.0/build/three.module.js\",\"three/addons/\":\"https://cdn.jsdelivr.net/npm/three@0.183.0/examples/jsm/\"}}</script>` : '';
  const moduleScripts = modules.map((file) => `<script type=\"module\">\n${rewriteAssets(file.content).replace(/<\/script/gi, '<\\/script')}\n</script>`).join('\n');
  const classicScripts = classic.map((file) => `<script>\n${rewriteAssets(file.content).replace(/<\/script/gi, '<\\/script')}\n</script>`).join('\n');
  const bridge = `<script>for(const level of ['log','info','warn','error']){const original=console[level].bind(console);console[level]=(...args)=>{original(...args);parent.postMessage({type:'edusphere-preview-console',level,message:args.map(x=>{try{return typeof x==='string'?x:JSON.stringify(x)}catch{return String(x)}}).join(' ')},'*')}}window.addEventListener('error',e=>parent.postMessage({type:'edusphere-preview-console',level:'error',message:e.message},'*'));window.addEventListener('unhandledrejection',e=>parent.postMessage({type:'edusphere-preview-console',level:'error',message:String(e.reason)},'*'));</script>`;
  const previewCsp = `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline' https:; style-src 'unsafe-inline' https:; img-src data: blob: https:; font-src data: https:; connect-src https:; media-src data: blob: https:">`;
  const headInjected = `${previewCsp}\n${css ? `<style>${css.replace(/<\/style/gi, '<\\/style')}</style>` : ''}\n${importMap}\n${bridge}`;
  if (/<\/head>/i.test(html)) html = html.replace(/<\/head>/i, `${headInjected}</head>`);
  else html = `${headInjected}${html}`;
  const bodyScripts = `${classicScripts}\n${moduleScripts}`;
  if (/<\/body>/i.test(html)) html = html.replace(/<\/body>/i, `${bodyScripts}</body>`);
  else html = `${html}${bodyScripts}`;
  return html;
}

export default function ResourceStudio({ chapterId, initialProjectId, initialResourceId }: { chapterId: string; initialProjectId: string | null; initialResourceId: string | null }) {
  const router = useRouter();
  const supabase = useMemo(() => createSupabaseBrowserClient(), []);
  const [userId, setUserId] = useState('');
  const [role, setRole] = useState('teacher');
  const [chapter, setChapter] = useState<{ title: string; grade: string; subject: string; curriculum: string } | null>(null);
  const [projects, setProjects] = useState<Project[]>([]);
  const [project, setProject] = useState<Project | null>(null);
  const [files, setFiles] = useState<StudioFile[]>([]);
  const [assetUrls, setAssetUrls] = useState<Record<string, string>>({});
  const [assetPaths, setAssetPaths] = useState<string[]>([]);
  const [explorerWidth, setExplorerWidth] = useState(235);
  const [editorWidth, setEditorWidth] = useState(520);
  const [resizeDrag, setResizeDrag] = useState<{ panel: 'explorer' | 'editor'; startX: number; startWidth: number } | null>(null);
  const editRevision = useRef(0);
  const [activePath, setActivePath] = useState('index.html');
  const [openTabs, setOpenTabs] = useState<string[]>(['index.html']);
  const [formatTrigger, setFormatTrigger] = useState(0);
  const [versions, setVersions] = useState<Version[]>([]);
  const [saving, setSaving] = useState(false);
  const [saveState, setSaveState] = useState<'saved' | 'dirty' | 'saving' | 'error'>('saved');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [previewKey, setPreviewKey] = useState(0);
  const [device, setDevice] = useState<'desktop' | 'tablet' | 'mobile'>('desktop');
  const [consoleOpen, setConsoleOpen] = useState(false);
  const [consoleMessages, setConsoleMessages] = useState<string[]>(['Preview runs in a sandboxed iframe. Console errors and logs are forwarded here.']);
  const [showHistory, setShowHistory] = useState(false);
  const [aiOpen, setAiOpen] = useState(false);
  const [aiTask, setAiTask] = useState('Improve the selected code while preserving its existing behavior.');
  const [aiLoading, setAiLoading] = useState(false);
  const [aiProposal, setAiProposal] = useState('');
  const [selectedCode, setSelectedCode] = useState('');
  const [newName, setNewName] = useState('');
  const [showNewFile, setShowNewFile] = useState(false);
  const [fullPreview, setFullPreview] = useState(false);
  const [publishedId, setPublishedId] = useState('');
  const [versionCurrent, setVersionCurrent] = useState(true);
  const [dark, setDark] = useState(true);
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const activeFile = files.find((file) => file.path === activePath) || files[0];
  const previewHtml = useMemo(() => makePreview(files, assetUrls), [files, assetUrls, previewKey]);
  const canPublish = role === 'admin' || role === 'content_manager';

  useEffect(() => {
    const receive = (event: MessageEvent) => {
      if (!event.data || event.data.type !== 'edusphere-preview-console') return;
      const message = `[${String(event.data.level || 'log').toUpperCase()}] ${String(event.data.message || '')}`;
      setConsoleMessages((old) => [message, ...old].slice(0, 60));
    };
    window.addEventListener('message', receive);
    return () => window.removeEventListener('message', receive);
  }, []);

  useEffect(() => {
    const guard = (event: BeforeUnloadEvent) => { if (saveState === 'dirty' || saveState === 'saving') { event.preventDefault(); event.returnValue = ''; } };
    window.addEventListener('beforeunload', guard);
    return () => window.removeEventListener('beforeunload', guard);
  }, [saveState]);

  useEffect(() => {
    if (!resizeDrag) return;
    const move = (event: PointerEvent) => {
      const width = resizeDrag.startWidth + event.clientX - resizeDrag.startX;
      if (resizeDrag.panel === 'explorer') setExplorerWidth(Math.min(420, Math.max(165, width)));
      else setEditorWidth(Math.min(1000, Math.max(320, width)));
    };
    const stop = () => setResizeDrag(null);
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', stop, { once: true });
    return () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', stop); };
  }, [resizeDrag]);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      if (!supabase) { setError('Supabase is not configured.'); setLoading(false); return; }
      const { data: auth } = await supabase.auth.getUser();
      if (!auth.user) { setError('Please sign in to use Resource Studio.'); setLoading(false); return; }
      setUserId(auth.user.id);
      const { data: profile } = await supabase.from('profiles').select('role').eq('id', auth.user.id).maybeSingle();
      if (profile?.role) setRole(profile.role);
      const { data: chapterRow, error: chapterError } = await supabase.from('chapters').select('id,lesson_name,curriculum,class_id,subject_id').eq('id', chapterId).eq('owner_id', auth.user.id).single();
      if (chapterError || !chapterRow) { setError('Chapter not found or you do not have access.'); setLoading(false); return; }
      let grade = 'Class'; let subject = 'Subject';
      if (chapterRow.class_id) { const { data } = await supabase.from('academic_classes').select('name').eq('id', chapterRow.class_id).maybeSingle(); if (data?.name) grade = data.name; }
      if (chapterRow.subject_id) { const { data } = await supabase.from('subjects').select('subjects').eq('id', chapterRow.subject_id).maybeSingle(); if (data?.subjects) subject = data.subjects; }
      if (cancelled) return;
      setChapter({ title: chapterRow.lesson_name, grade, subject, curriculum: chapterRow.curriculum || 'NCERT' });
      const { data: projectRows, error: projectError } = await supabase.from('resource_studio_projects').select('id,title,resource_type,status,current_version,updated_at,source_draft_id').eq('chapter_id', chapterId).eq('owner_id', auth.user.id).order('updated_at', { ascending: false });
      if (projectError) { setError(`Studio database is not ready. Apply migration 0020: ${projectError.message}`); setLoading(false); return; }
      setProjects(projectRows || []);
      let target = projectRows?.find((item) => item.id === initialProjectId) || projectRows?.find((item) => initialResourceId && item.source_draft_id === initialResourceId) || projectRows?.[0];
      if (!target && initialResourceId) target = await createFromDraft(initialResourceId, auth.user.id);
      if (target) await openProject(target, auth.user.id);
      setLoading(false);
    }
    async function loadAssets(projectId: string, owner: string) {
      const { data: assets } = await supabase!.from('resource_studio_assets').select('asset_path,storage_path').eq('project_id', projectId).eq('owner_id', owner);
      const urls: Record<string, string> = {};
      for (const asset of assets || []) { const { data } = await supabase!.storage.from('resource-studio-assets').createSignedUrl(asset.storage_path, 3600); if (data?.signedUrl) urls[asset.asset_path] = data.signedUrl; }
      setAssetUrls(urls); setAssetPaths((assets || []).map((asset) => asset.asset_path));
    }
    async function createFromDraft(draftId: string, owner: string): Promise<Project | null> {
      if (!supabase) return null;
      const { data: draft, error: draftError } = await supabase.from('chapter_resource_drafts').select('id,chapter_id,title,resource_type,description,content').eq('id', draftId).eq('owner_id', owner).eq('chapter_id', chapterId).maybeSingle();
      if (draftError || !draft) { setError('The selected chapter resource could not be imported into Studio.'); return null; }
      const rawContent = String(draft.content || '');
      const isHtml = /^\s*(?:<!doctype html|<html[\s>])/i.test(rawContent);
      const escapeHtml = (value: string) => value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/\"/g, '&quot;').replace(/'/g, '&#39;');
      const initialHtml = isHtml ? rawContent : `<!doctype html><html lang="en"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapeHtml(draft.title || 'Learning Resource')}</title><link rel="stylesheet" href="style.css"></head><body><main class="resource-content"><h1>${escapeHtml(draft.title || 'Learning Resource')}</h1><pre>${escapeHtml(rawContent)}</pre></main><script src="main.js"></script></body></html>`;
      const { data: created, error: createError } = await supabase.from('resource_studio_projects').insert({ owner_id: owner, chapter_id: chapterId, source_draft_id: draft.id, title: draft.title || 'Imported chapter resource', resource_type: draft.resource_type || 'Educational Resource', description: draft.description || '' }).select('id,title,resource_type,status,current_version,updated_at,source_draft_id').single();
      if (createError || !created) { setError(createError?.message || 'Could not create the resource project.'); return null; }
      const importedFiles: StudioFile[] = [
        { path: 'index.html', language: 'html', is_entry: true, content: initialHtml },
        { path: 'style.css', language: 'css', content: '.resource-content{max-width:900px;margin:40px auto;padding:32px;font:16px/1.7 system-ui;color:#182238;background:#fff;border-radius:18px;box-shadow:0 10px 40px #15204418}pre{white-space:pre-wrap;font:inherit}' },
        { path: 'main.js', language: 'javascript', content: '// Add interactivity for this resource here.\n' },
      ];
      const { error: filesError } = await supabase.from('resource_studio_files').insert(importedFiles.map((file) => ({ project_id: created.id, owner_id: owner, path: file.path, content: file.content, language: file.language, is_entry: file.is_entry || false })));
      if (filesError) { await supabase.from('resource_studio_projects').delete().eq('id', created.id); setError(filesError.message); return null; }
      await supabase.from('resource_studio_versions').insert({ project_id: created.id, owner_id: owner, version: 1, label: 'Imported chapter resource', files_snapshot: importedFiles, assets_snapshot: [] });
      const item = created as Project; setProjects((old) => [item, ...old]); router.replace(`/chapters/${chapterId}/studio?project=${item.id}`); return item;
    }
    async function openProject(target: Project, owner: string) {
      if (!supabase) return;
      const { data, error: fileError } = await supabase.from('resource_studio_files').select('id,path,content,language,is_entry').eq('project_id', target.id).eq('owner_id', owner).order('path');
      if (fileError) { setError(fileError.message); return; }
      setProject(target); setFiles((data || []) as StudioFile[]); setActivePath((data || []).find((file) => file.path === 'index.html')?.path || data?.[0]?.path || 'index.html'); setOpenTabs([(data || []).find((file) => file.path === 'index.html')?.path || data?.[0]?.path || 'index.html']);
      await loadAssets(target.id, owner);
      const { data: history } = await supabase.from('resource_studio_versions').select('id,version,label,files_snapshot,assets_snapshot,created_at').eq('project_id', target.id).eq('owner_id', owner).order('version', { ascending: false }).limit(30);
      setVersions((history || []) as Version[]);
      const normalizedCurrent = (data || []).map((file) => ({ path: file.path, content: file.content, language: file.language, is_entry: file.is_entry })).sort((a,b) => a.path.localeCompare(b.path));
      const normalizedVersion = ((history?.[0]?.files_snapshot || []) as StudioFile[]).map((file) => ({ path: file.path, content: file.content, language: file.language, is_entry: Boolean(file.is_entry) || file.path === 'index.html' })).sort((a,b) => a.path.localeCompare(b.path));
      setVersionCurrent(JSON.stringify(normalizedCurrent) === JSON.stringify(normalizedVersion));
      const { data: publication } = await supabase.from('resource_studio_publications').select('id').eq('project_id', target.id).eq('is_current', true).maybeSingle();
      setPublishedId(publication?.id || ''); setSaveState('saved');
    }
    void load();
    return () => { cancelled = true; };
  }, [supabase, chapterId, initialProjectId, initialResourceId]);

  const persistFiles = useCallback(async (snapshot: StudioFile[], makeVersion = false) => {
    if (!supabase || !project || !userId) return;
    const revisionAtStart = editRevision.current;
    setSaving(true); setSaveState('saving');
    try {
      const rows = snapshot.map((file) => ({ project_id: project.id, owner_id: userId, path: file.path, content: file.content, language: file.language || languageFor(file.path), is_entry: file.path === 'index.html' || Boolean(file.is_entry) }));
      if (rows.length) { const { error: upsertError } = await supabase.from('resource_studio_files').upsert(rows, { onConflict: 'project_id,path' }); if (upsertError) throw upsertError; }
      const { data: existingFiles, error: existingError } = await supabase.from('resource_studio_files').select('path').eq('project_id', project.id).eq('owner_id', userId);
      if (existingError) throw existingError;
      const retained = new Set(snapshot.map((file) => file.path));
      const removed = (existingFiles || []).filter((file) => !retained.has(file.path)).map((file) => file.path);
      if (removed.length) { const { error: removeError } = await supabase.from('resource_studio_files').delete().eq('project_id', project.id).eq('owner_id', userId).in('path', removed); if (removeError) throw removeError; }
      await supabase.from('resource_studio_projects').update({ updated_at: new Date().toISOString() }).eq('id', project.id).eq('owner_id', userId);
      let updatedProject = project;
      if (makeVersion) {
        const nextVersion = project.current_version + 1;
        const { data: assetSnapshot, error: assetSnapshotError } = await supabase.from('resource_studio_assets').select('asset_path,storage_path,mime_type,size_bytes').eq('project_id', project.id).eq('owner_id', userId);
        if (assetSnapshotError) throw assetSnapshotError;
        const { error: versionError } = await supabase.from('resource_studio_versions').insert({ project_id: project.id, owner_id: userId, version: nextVersion, label: `Version ${nextVersion}`, files_snapshot: snapshot, assets_snapshot: assetSnapshot || [] });
        if (versionError) throw versionError;
        const { data: updated, error: updateError } = await supabase.from('resource_studio_projects').update({ current_version: nextVersion }).eq('id', project.id).eq('owner_id', userId).select('id,title,resource_type,status,current_version,updated_at,source_draft_id').single();
        if (updateError) throw updateError;
        updatedProject = updated as Project; setProject(updatedProject);
        if (editRevision.current === revisionAtStart) setVersionCurrent(true);
        const { data: history } = await supabase.from('resource_studio_versions').select('id,version,label,files_snapshot,assets_snapshot,created_at').eq('project_id', project.id).eq('owner_id', userId).order('version', { ascending: false }).limit(30);
        setVersions((history || []) as Version[]);
      }
      setProjects((old) => old.map((item) => item.id === updatedProject.id ? updatedProject : item));
      setSaveState(editRevision.current === revisionAtStart ? 'saved' : 'dirty');
      if (editRevision.current !== revisionAtStart) setVersionCurrent(false);
    } catch (err) { setSaveState('error'); setError(err instanceof Error ? err.message : 'Unable to save project files.'); }
    finally { setSaving(false); }
  }, [supabase, project, userId]);

  useEffect(() => {
    if (!project || saveState !== 'dirty') return;
    if (saveTimer.current) clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(() => { void persistFiles(files, false); }, 900);
    return () => { if (saveTimer.current) clearTimeout(saveTimer.current); };
  }, [files, project, saveState, persistFiles]);

  async function createProject() {
    if (!supabase || !userId || !chapter) return;
    const title = window.prompt('Name this resource project', `${chapter.title} — Interactive Activity`);
    if (!title?.trim()) return;
    const resourceType = window.prompt('Resource type (Lesson Plan, Notes, Worksheet, TLM, Quiz, Activity, 2D Game, 3D Game, Simulation)', 'Interactive Activity') || 'Interactive Activity';
    if (project && saveState !== 'saved') { if (saveTimer.current) clearTimeout(saveTimer.current); await persistFiles(files, false); }
    setLoading(true); setError('');
    const { data, error: createError } = await supabase.from('resource_studio_projects').insert({ owner_id: userId, chapter_id: chapterId, source_draft_id: null, title: title.trim(), resource_type: resourceType.trim().slice(0, 100), description: '' }).select('id,title,resource_type,status,current_version,updated_at,source_draft_id').single();
    if (createError || !data) { setError(createError?.message || 'Project could not be created.'); setLoading(false); return; }
    const { error: fileError } = await supabase.from('resource_studio_files').insert(starterFiles.map((file) => ({ project_id: data.id, owner_id: userId, path: file.path, content: file.content, language: file.language, is_entry: file.path === 'index.html' })));
    if (fileError) { await supabase.from('resource_studio_projects').delete().eq('id', data.id); setError(fileError.message); setLoading(false); return; }
    const { data: initialVersion, error: initialVersionError } = await supabase.from('resource_studio_versions').insert({ project_id: data.id, owner_id: userId, version: 1, label: 'Initial project', files_snapshot: starterFiles, assets_snapshot: [] }).select('id,version,label,files_snapshot,assets_snapshot,created_at').single();
    if (initialVersionError) { setError(`Project created, but its initial version could not be recorded: ${initialVersionError.message}`); }
    const next = data as Project; setProjects((old) => [next, ...old]); setProject(next); setFiles(starterFiles); setActivePath('index.html'); setOpenTabs(['index.html']); setVersions(initialVersion ? [initialVersion as Version] : []); setVersionCurrent(true); setLoading(false); router.replace(`/chapters/${chapterId}/studio?project=${data.id}`);
  }

  function changeCode(value: string) {
    if (!activeFile) return;
    if (value.length > 2_000_000) { setError('A source file cannot exceed 2 MB.'); return; }
    editRevision.current++; setVersionCurrent(false);
    setFiles((old) => old.map((file) => file.path === activeFile.path ? { ...file, content: value } : file));
    setSaveState('dirty');
  }
  async function manualSave() { if (saveTimer.current) clearTimeout(saveTimer.current); await persistFiles(files, true); }
  function runPreview() { setPreviewKey((value) => value + 1); setConsoleMessages((old) => [`Preview refreshed at ${new Date().toLocaleTimeString()}`, ...old].slice(0, 30)); }
  function addFile() {
    const path = newName.trim().replace(/^\/+/, '').replace(/\\/g, '/');
    if (!path || path.length > 500 || files.length >= 250 || path.split('/').some((part) => part === '..' || part === '.') || files.some((file) => file.path === path)) { setError('Enter a unique, safe file path.'); return; }
    editRevision.current++; setVersionCurrent(false);
    const next = [...files, { path, language: languageFor(path), content: '', is_entry: path === 'index.html' }]; setFiles(next); setActivePath(path); setOpenTabs((old) => [...new Set([...old, path])]); setSaveState('dirty'); setNewName(''); setShowNewFile(false);
  }
  function renameFile(path: string) {
    const name = window.prompt('Rename file', path); if (!name?.trim() || name === path) return;
    const safe = name.trim().replace(/^\/+/, '').replace(/\\/g, '/');
    if (safe.length > 500 || safe.split('/').some((part) => part === '..' || part === '.') || files.some((file) => file.path === safe)) { setError('That file path is invalid or already exists.'); return; }
    editRevision.current++; setVersionCurrent(false);
    setFiles((old) => old.map((file) => file.path === path ? { ...file, path: safe, language: languageFor(safe) } : file)); setOpenTabs((old) => old.map((tab) => tab === path ? safe : tab)); setActivePath(safe); setSaveState('dirty');
  }
  function deleteFile(path: string) {
    if (files.length < 2) { setError('A project must contain at least one file.'); return; }
    if (!window.confirm(`Delete ${path}?`)) return;
    editRevision.current++; setVersionCurrent(false);
    const next = files.filter((file) => file.path !== path); setFiles(next); setOpenTabs((old) => old.filter((tab) => tab !== path)); if (activePath === path) setActivePath(next[0].path); setSaveState('dirty');
  }
  async function importZip(file: File) {
    if (!supabase || !project || !userId) return;
    try {
      if (file.size > 20 * 1024 * 1024) throw new Error('ZIP archive must be 20 MB or smaller.');
      const zip = await JSZip.loadAsync(file);
      if (Object.keys(zip.files).length > 250) throw new Error('ZIP archive contains more than 250 entries.');
      const imported: StudioFile[] = []; const importedUrls: Record<string, string> = {};
      for (const [path, entry] of Object.entries(zip.files)) {
        if (entry.dir || path.startsWith('__MACOSX/')) continue;
        if (path.startsWith('/') || /^[A-Za-z]:/.test(path) || path.length > 500 || path.split('/').some((part) => part === '..' || part === '.')) throw new Error(`Unsafe ZIP entry path: ${path}`);
        const declaredSize = Number((entry as unknown as { _data?: { uncompressedSize?: number } })._data?.uncompressedSize || 0);
        if (declaredSize > 2_000_000) throw new Error(`File ${path} exceeds the 2 MB per-file limit.`);
        const raw = await entry.async('uint8array');
        if (raw.byteLength > 2_000_000) throw new Error(`File ${path} exceeds the 2 MB per-file limit.`);
        if (/\.(html?|css|js|mjs|ts|tsx|json|md|txt|svg|xml|glsl|vert|frag)$/i.test(path)) imported.push({ path, language: languageFor(path), content: new TextDecoder().decode(raw), is_entry: path === 'index.html' });
        else {
          const storagePath = `${userId}/${project.id}/${Date.now()}-${path}`;
          const mime = ({ png:'image/png',jpg:'image/jpeg',jpeg:'image/jpeg',webp:'image/webp',gif:'image/gif',mp3:'audio/mpeg',wav:'audio/wav',ogg:'audio/ogg',glb:'model/gltf-binary',gltf:'model/gltf+json',bin:'application/octet-stream',obj:'model/obj',mtl:'model/mtl',fbx:'application/octet-stream',hdr:'image/vnd.radiance',exr:'image/aces',ktx2:'image/ktx2',mp4:'video/mp4',webm:'video/webm',m4a:'audio/mp4',avif:'image/avif',bmp:'image/bmp',woff:'font/woff',woff2:'font/woff2' } as Record<string,string>)[path.split('.').pop()?.toLowerCase() || ''] || 'application/octet-stream';
          const { error: uploadError } = await supabase.storage.from('resource-studio-assets').upload(storagePath, new Blob([raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength) as ArrayBuffer], { type: mime }), { upsert: true, contentType: mime });
          if (uploadError) throw new Error(`Could not upload ${path}: ${uploadError.message}. Apply migration 0020 and check the resource-studio-assets bucket.`);
          const { error: assetError } = await supabase.from('resource_studio_assets').upsert({ project_id: project.id, owner_id: userId, asset_path: path, storage_path: storagePath, mime_type: mime, size_bytes: raw.byteLength }, { onConflict: 'project_id,asset_path' });
          if (assetError) throw assetError;
          const { data: signed } = await supabase.storage.from('resource-studio-assets').createSignedUrl(storagePath, 3600);
          if (signed?.signedUrl) importedUrls[path] = signed.signedUrl;
        }
      }
      if (!imported.length && !Object.keys(importedUrls).length) throw new Error('ZIP contains no files.');
      if (imported.length || Object.keys(importedUrls).length) { editRevision.current++; setVersionCurrent(false); }
      if (imported.length) { setFiles(imported); setActivePath(imported.find((item) => item.path === 'index.html')?.path || imported[0].path); setOpenTabs([imported.find((item) => item.path === 'index.html')?.path || imported[0].path]); setSaveState('dirty'); }
      setAssetUrls((old) => ({ ...old, ...importedUrls })); setAssetPaths((old) => [...new Set([...old, ...Object.keys(importedUrls)])]); setError('ZIP imported. Text sources are editable; binary assets are stored privately in Supabase Storage.');
    } catch (err) { setError(err instanceof Error ? err.message : 'Could not import ZIP.'); }
  }
  async function deleteAsset(path: string) {
    if (!supabase || !project || !userId || !window.confirm(`Delete asset ${path}?`)) return;
    // Keep the underlying object so previously published/versioned snapshots remain reproducible.
    const { error: deleteError } = await supabase.from('resource_studio_assets').delete().eq('project_id', project.id).eq('owner_id', userId).eq('asset_path', path);
    if (deleteError) { setError(deleteError.message); return; }
    setAssetPaths((old) => old.filter((item) => item !== path)); setAssetUrls((old) => { const next = { ...old }; delete next[path]; return next; }); setVersionCurrent(false);
  }
  async function exportZip() {
    const zip = new JSZip(); files.forEach((file) => zip.file(file.path, file.content));
    if (supabase && project) { const { data: assets } = await supabase.from('resource_studio_assets').select('asset_path,storage_path').eq('project_id', project.id).eq('owner_id', userId); for (const asset of assets || []) { const { data } = await supabase.storage.from('resource-studio-assets').download(asset.storage_path); if (data) zip.file(asset.asset_path, data); } }
    zip.file('EDUSPHERE_PROJECT.json', JSON.stringify({ title: project?.title, resourceType: project?.resource_type, chapter: chapter?.title, exportedAt: new Date().toISOString() }, null, 2));
    const blob = await zip.generateAsync({ type: 'blob' }); const url = URL.createObjectURL(blob); const a = document.createElement('a'); a.href = url; a.download = `${(project?.title || 'edusphere-project').replace(/[^a-z0-9-_]+/gi, '-')}.zip`; a.click(); URL.revokeObjectURL(url);
  }
  async function restoreVersion(version: Version) {
    if (!window.confirm(`Restore version ${version.version}? Current unsaved work will be replaced.`)) return;
    const snapshot = Array.isArray(version.files_snapshot) ? version.files_snapshot : [];
    if (!snapshot.length) { setError('This version contains no files.'); return; }
    if (supabase && project && userId) {
      const assets = version.assets_snapshot || [];
      const { error: clearAssetsError } = await supabase.from('resource_studio_assets').delete().eq('project_id', project.id).eq('owner_id', userId);
      if (clearAssetsError) { setError(clearAssetsError.message); return; }
      if (assets.length) {
        const { error: restoreAssetsError } = await supabase.from('resource_studio_assets').insert(assets.map((asset) => ({ ...asset, project_id: project.id, owner_id: userId })));
        if (restoreAssetsError) { setError(restoreAssetsError.message); return; }
      }
      const urls: Record<string,string> = {};
      for (const asset of assets) { const { data } = await supabase.storage.from('resource-studio-assets').createSignedUrl(asset.storage_path, 3600); if (data?.signedUrl) urls[asset.asset_path] = data.signedUrl; }
      setAssetUrls(urls); setAssetPaths(assets.map((asset) => asset.asset_path));
    }
    editRevision.current++; setVersionCurrent(false); setFiles(snapshot); setActivePath(snapshot[0].path); setOpenTabs([snapshot[0].path]); setSaveState('dirty'); setShowHistory(false);
  }
  async function publish() {
    if (!supabase || !project || !userId || !canPublish || saving) return;
    if (saveTimer.current) clearTimeout(saveTimer.current);
    await persistFiles(files, true);
    const { data: latestProject } = await supabase.from('resource_studio_projects').select('current_version').eq('id', project.id).single();
    const { data: publicationId, error: publicationError } = await supabase.rpc('publish_resource_studio_version', {
      p_project_id: project.id,
      p_version: latestProject?.current_version || project.current_version,
      p_files_snapshot: files,
      p_assets_snapshot: assetsSnapshot || [],
    });
    if (publicationError || !publicationId) { setError(publicationError?.message || 'Could not publish this version.'); return; }
    setPublishedId(publicationId as string);
    setProject({ ...project, status: 'published' }); setProjects((old) => old.map((item) => item.id === project.id ? { ...item, status: 'published' } : item)); setConsoleMessages((old) => ['A published snapshot has been created.', ...old]);
  }
  async function askAI() {
    if (!project || !activeFile) return;
    setAiLoading(true); setAiProposal(''); setError('');
    try {
      const response = await fetch('/api/studio/ai', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ task: aiTask, filePath: activeFile.path, code: activeFile.content, selectedCode, projectTitle: project.title, chapter: chapter?.title, resourceType: project.resource_type }) });
      const result = await response.json(); if (!response.ok) throw new Error(result.error || 'AI request failed.');
      setAiProposal(result.code || '');
    } catch (err) { setError(err instanceof Error ? err.message : 'AI assistance failed.'); }
    finally { setAiLoading(false); }
  }
  function applyAI() { if (!aiProposal || !activeFile) return; changeCode(aiProposal); setAiProposal(''); setAiOpen(false); }

  if (loading) return <div className="studio-loading"><Loader2 className="spin"/> Loading Resource Studio…</div>;
  if (error && !chapter) return <div className="studio-error"><p>{error}</p><Link href={`/chapters/${chapterId}`}>Return to chapter</Link></div>;

  return <main className={`resource-studio ${dark ? 'studio-dark' : 'studio-light'} ${fullPreview ? 'preview-full' : ''}`}>
    <header className="studio-topbar">
      <div className="studio-brand"><Link href={`/chapters/${chapterId}`} aria-label="Back to chapter"><ArrowLeft size={17}/></Link><div className="studio-brand-icon"><Code2 size={18}/></div><div><strong>EDUSPHERE</strong><small>UNIVERSAL RESOURCE STUDIO</small></div></div>
      <div className="studio-project-heading"><strong>{project?.title || 'Resource Studio'}</strong><span>{chapter?.grade} / {chapter?.subject} / {chapter?.title} · {versionCurrent ? (project?.status === 'published' ? 'Published version' : 'Version saved') : 'Draft changes not versioned'}</span></div>
      <div className="studio-actions">
        <span className={`studio-save-state ${saveState}`}><Circle size={8} fill="currentColor"/> {saveState === 'saving' ? 'Saving…' : saveState === 'dirty' ? 'Unsaved changes' : saveState === 'error' ? 'Save error' : 'All changes saved'}</span>
        <button className="studio-icon-button" title="Toggle theme" onClick={() => setDark((value) => !value)}>{dark ? '☼' : '◐'}</button>
        <button className="studio-button secondary" onClick={() => void manualSave()} disabled={!project || saving}><Save size={15}/> Save</button>
        {canPublish && project && <button className="studio-button publish" disabled={saving} onClick={() => void publish()}><Globe size={15}/> Publish</button>}
        {publishedId && <a className="studio-button secondary" href={`/published/${publishedId}`} target="_blank" rel="noreferrer"><ExternalLink size={14}/> Published view</a>}
      </div>
    </header>
    {error && <div className="studio-alert"><span>{error}</span><button onClick={() => setError('')}><X size={15}/></button></div>}
    {!project ? <section className="studio-project-picker"><div className="studio-picker-head"><span>CHAPTER RESOURCE WORKSPACE</span><h1>Build, edit and run learning resources.</h1><p>Each project keeps its complete source files, saved versions and published snapshot.</p><button className="studio-button primary" onClick={() => void createProject()}><FilePlus2 size={16}/> Create resource project</button></div><div className="studio-project-grid">{projects.map((item) => <button key={item.id} className="studio-project-tile" onClick={async () => { if (!supabase) return; if (project && saveState !== 'saved') { if (saveTimer.current) clearTimeout(saveTimer.current); await persistFiles(files, false); } const { data } = await supabase.from('resource_studio_files').select('id,path,content,language,is_entry').eq('project_id', item.id).eq('owner_id', userId).order('path'); setProject(item); setFiles((data || []) as StudioFile[]); setActivePath((data || []).find((f) => f.path === 'index.html')?.path || data?.[0]?.path || 'index.html'); setOpenTabs([(data || []).find((f) => f.path === 'index.html')?.path || data?.[0]?.path || 'index.html']); const { data: assets } = await supabase.from('resource_studio_assets').select('asset_path,storage_path').eq('project_id', item.id).eq('owner_id', userId); const urls: Record<string,string> = {}; for (const asset of assets || []) { const signed = await supabase.storage.from('resource-studio-assets').createSignedUrl(asset.storage_path, 3600); if (signed.data?.signedUrl) urls[asset.asset_path] = signed.data.signedUrl; } setAssetUrls(urls); setAssetPaths((assets || []).map((asset) => asset.asset_path)); const { data: history } = await supabase.from('resource_studio_versions').select('id,version,label,files_snapshot,assets_snapshot,created_at').eq('project_id', item.id).order('version', { ascending: false }); setVersions((history || []) as Version[]); const normalizedCurrent = (data || []).map((file) => ({ path: file.path, content: file.content, language: file.language, is_entry: file.is_entry })).sort((a,b) => a.path.localeCompare(b.path)); const normalizedVersion = ((history?.[0]?.files_snapshot || []) as StudioFile[]).map((file) => ({ path: file.path, content: file.content, language: file.language, is_entry: Boolean(file.is_entry) || file.path === 'index.html' })).sort((a,b) => a.path.localeCompare(b.path)); setVersionCurrent(JSON.stringify(normalizedCurrent) === JSON.stringify(normalizedVersion)); const { data: publication } = await supabase.from('resource_studio_publications').select('id').eq('project_id', item.id).eq('is_current', true).maybeSingle(); setPublishedId(publication?.id || ''); router.replace(`/chapters/${chapterId}/studio?project=${item.id}`); }}><span>{item.resource_type}</span><strong>{item.title}</strong><small>v{item.current_version} · {item.status}</small></button>)}</div></section> : <>
      <div className="studio-toolbar"><div className="studio-project-switch"><select value={project.id} onChange={async (event) => { if (saveState !== 'saved') { if (saveTimer.current) clearTimeout(saveTimer.current); await persistFiles(files, false); } const target = projects.find((item) => item.id === event.target.value); if (!target || !supabase) return; const { data } = await supabase.from('resource_studio_files').select('id,path,content,language,is_entry').eq('project_id', target.id).eq('owner_id', userId).order('path'); setProject(target); setFiles((data || []) as StudioFile[]); setActivePath((data || []).find((f) => f.path === 'index.html')?.path || data?.[0]?.path || 'index.html'); setOpenTabs([(data || []).find((f) => f.path === 'index.html')?.path || data?.[0]?.path || 'index.html']); const { data: assets } = await supabase.from('resource_studio_assets').select('asset_path,storage_path').eq('project_id', target.id).eq('owner_id', userId); const urls: Record<string,string> = {}; for (const asset of assets || []) { const signed = await supabase.storage.from('resource-studio-assets').createSignedUrl(asset.storage_path, 3600); if (signed.data?.signedUrl) urls[asset.asset_path] = signed.data.signedUrl; } setAssetUrls(urls); setAssetPaths((assets || []).map((asset) => asset.asset_path)); const { data: history } = await supabase.from('resource_studio_versions').select('id,version,label,files_snapshot,assets_snapshot,created_at').eq('project_id', target.id).eq('owner_id', userId).order('version', { ascending: false }).limit(30); setVersions((history || []) as Version[]); const normalizedCurrent = (data || []).map((file) => ({ path: file.path, content: file.content, language: file.language, is_entry: file.is_entry })).sort((a,b) => a.path.localeCompare(b.path)); const normalizedVersion = ((history?.[0]?.files_snapshot || []) as StudioFile[]).map((file) => ({ path: file.path, content: file.content, language: file.language, is_entry: Boolean(file.is_entry) || file.path === 'index.html' })).sort((a,b) => a.path.localeCompare(b.path)); setVersionCurrent(JSON.stringify(normalizedCurrent) === JSON.stringify(normalizedVersion)); const { data: publication } = await supabase.from('resource_studio_publications').select('id').eq('project_id', target.id).eq('is_current', true).maybeSingle(); setPublishedId(publication?.id || ''); router.replace(`/chapters/${chapterId}/studio?project=${target.id}`); }}>{projects.map((item) => <option key={item.id} value={item.id}>{item.title}</option>)}</select><button title="Create another project" onClick={() => void createProject()}><FilePlus2 size={15}/></button></div><div className="studio-tool-actions"><button onClick={() => setShowHistory(true)}><History size={15}/> History</button><label className="studio-tool-upload"><Upload size={15}/> Import ZIP<input type="file" accept=".zip,application/zip" onChange={(event) => { const file = event.target.files?.[0]; if (file) void importZip(file); event.currentTarget.value = ''; }}/></label><button onClick={() => void exportZip()}><Download size={15}/> Export ZIP</button><button onClick={() => setAiOpen(true)}><Sparkles size={15}/> AI Assist</button></div></div>
      <section className="studio-workspace" style={{ gridTemplateColumns: `${explorerWidth}px 6px ${editorWidth}px 6px minmax(320px, 1fr)` }}>
        <aside className="studio-explorer"><div className="studio-panel-title"><span>EXPLORER</span><div><button title="New file" onClick={() => setShowNewFile(true)}><FilePlus2 size={15}/></button><button title="New folder" onClick={() => { setNewName('assets/.keep'); setShowNewFile(true); }}><FolderPlus size={15}/></button></div></div><div className="studio-folder-label"><ChevronDown size={14}/><span>{project.title.toUpperCase()}</span></div><div className="studio-file-list">{files.slice().sort((a,b) => a.path.localeCompare(b.path)).map((file) => <div key={file.path} className={`studio-file-row ${activePath === file.path ? 'active' : ''}`}><button className="studio-file-open" onClick={() => { setActivePath(file.path); setOpenTabs((old) => old.includes(file.path) ? old : [...old, file.path]); setSelectedCode(''); }}><FileCode2 size={15}/><span>{file.path}</span></button><button className="studio-file-action" title="Rename" onClick={() => renameFile(file.path)}><Pencil size={12}/></button><button className="studio-file-action" title="Delete" onClick={() => deleteFile(file.path)}><Trash2 size={12}/></button></div>)}</div>{assetPaths.length > 0 && <><div className="studio-folder-label"><ChevronDown size={14}/><span>ASSETS</span></div>{assetPaths.map((path) => <div className="studio-file-row asset-row" key={path}><div className="studio-file-open"><FileCode2 size={14}/><span>{path}</span></div><button className="studio-file-action" title="Delete asset" onClick={() => void deleteAsset(path)}><Trash2 size={12}/></button></div>)}</>}<div className="studio-explorer-footer"><span>{files.length + assetPaths.length} files</span><span>{(files.reduce((sum, file) => sum + file.content.length, 0) / 1024).toFixed(1)} KB</span></div></aside><div className="studio-resize-handle" role="separator" aria-label="Resize file explorer" onPointerDown={(event) => setResizeDrag({ panel: 'explorer', startX: event.clientX, startWidth: explorerWidth })}/>
        <section className="studio-editor-panel"><div className="studio-tabs">{openTabs.filter((path) => files.some((file) => file.path === path)).map((path) => <div className={`studio-tab ${activePath === path ? 'active' : ''}`} key={path}><button className="studio-tab-select" onClick={() => setActivePath(path)}><FileCode2 size={14}/>{path}</button><button className="studio-tab-close" title={`Close ${path}`} onClick={() => { const next = openTabs.filter((item) => item !== path); setOpenTabs(next); if (activePath === path && next.length) setActivePath(next[next.length - 1]); }}>×</button></div>)}<div className="studio-editor-tab-spacer"/><button title="Format code" onClick={() => { setFormatTrigger((value) => value + 1); if (activeFile) changeCode(activeFile.content.replace(/[ \t]+$/gm, '').replace(/\n{3,}/g, '\n\n')); }}>Format</button></div><div className="studio-editor-meta"><span>{activeFile?.language || 'plaintext'}</span><span>UTF-8 · LF</span></div><div className="studio-code-editor"><MonacoCodeEditor key={activePath} value={activeFile?.content || ''} language={activeFile?.language || 'plaintext'} theme={dark ? 'vs-dark' : 'vs'} formatTrigger={formatTrigger} onChange={changeCode} onSelectionChange={setSelectedCode}/></div><footer className="studio-editor-footer"><span>{activePath}</span><span>Ln 1 · {activeFile?.content.length || 0} chars</span></footer></section><div className="studio-resize-handle" role="separator" aria-label="Resize code editor" onPointerDown={(event) => setResizeDrag({ panel: 'editor', startX: event.clientX, startWidth: editorWidth })}/>
        <section className="studio-preview-panel"><div className="studio-preview-toolbar"><div className="studio-preview-label"><Eye size={15}/><strong>LIVE PREVIEW</strong><span className="studio-live-dot"/></div><div className="studio-preview-controls"><button title="Desktop" className={device === 'desktop' ? 'active' : ''} onClick={() => setDevice('desktop')}><Monitor size={15}/></button><button title="Tablet" className={device === 'tablet' ? 'active' : ''} onClick={() => setDevice('tablet')}><Tablet size={15}/></button><button title="Mobile" className={device === 'mobile' ? 'active' : ''} onClick={() => setDevice('mobile')}><Smartphone size={15}/></button><button title="Refresh preview" onClick={runPreview}><RefreshCw size={15}/></button><button title="Full screen" onClick={() => setFullPreview((value) => !value)}><Maximize2 size={15}/></button></div></div><div className="studio-preview-stage"><div className={`studio-device-frame ${device}`}><iframe key={previewKey} title="Resource live preview" sandbox="allow-scripts allow-forms allow-modals allow-pointer-lock" referrerPolicy="no-referrer" srcDoc={previewHtml}/></div></div><div className="studio-preview-bottom"><button onClick={() => setConsoleOpen((value) => !value)}><Terminal size={14}/> Console</button><span>Isolated iframe · opaque origin</span><button className="studio-run-button" onClick={runPreview}><Play size={14} fill="currentColor"/> Run</button></div>{consoleOpen && <div className="studio-console">{consoleMessages.map((message, index) => <p key={`${message}-${index}`}>{message}</p>)}</div>}</section>
      </section>
    </>}
    {showNewFile && <div className="studio-modal-backdrop"><section className="studio-modal"><button className="studio-modal-close" onClick={() => setShowNewFile(false)}><X size={17}/></button><h2>Create a file</h2><p>Use a path such as <code>game.js</code>, <code>assets/instructions.json</code> or <code>models/scene.js</code>.</p><input autoFocus value={newName} onChange={(event) => setNewName(event.target.value)} onKeyDown={(event) => { if (event.key === 'Enter') addFile(); }} placeholder="folder/file.ext"/><button className="studio-button primary" onClick={addFile}>Create file</button></section></div>}
    {showHistory && <div className="studio-modal-backdrop"><section className="studio-modal studio-history-modal"><button className="studio-modal-close" onClick={() => setShowHistory(false)}><X size={17}/></button><h2>Version history</h2><p>Restore a snapshot to continue editing from that point. The published version remains unchanged until a new publication is approved.</p>{versions.length ? versions.map((version) => <div className="studio-version-row" key={version.id}><div><strong>Version {version.version}</strong><span>{new Date(version.created_at).toLocaleString()}</span></div><button onClick={() => void restoreVersion(version)}><RotateCcw size={14}/> Restore</button></div>) : <p>No saved versions yet. Use Save to create a version snapshot.</p>}</section></div>}
    {aiOpen && <div className="studio-modal-backdrop"><section className="studio-modal studio-ai-modal"><button className="studio-modal-close" onClick={() => { setAiOpen(false); setAiProposal(''); }}><X size={17}/></button><span className="studio-ai-kicker"><Sparkles size={14}/> EDUSPHERE AI</span><h2>AI code assistant</h2><p>Ask for a change to the open file. The result is a proposal; it will not be saved until you review and save it.</p><textarea className="studio-ai-task" value={aiTask} onChange={(event) => setAiTask(event.target.value)} rows={3}/>{selectedCode && <div className="studio-selected-code">Selected code: {selectedCode.slice(0, 240)}{selectedCode.length > 240 ? '…' : ''}</div>}<button className="studio-button primary" disabled={aiLoading} onClick={() => void askAI()}>{aiLoading ? <Loader2 className="spin" size={15}/> : <Sparkles size={15}/>} Generate suggestion</button>{aiProposal && <><label>Review proposed replacement for {activePath}</label><textarea className="studio-ai-proposal" spellCheck={false} value={aiProposal} onChange={(event) => setAiProposal(event.target.value)} rows={12}/><div className="studio-modal-actions"><button className="studio-button secondary" onClick={() => setAiProposal('')}>Discard</button><button className="studio-button primary" onClick={applyAI}><Check size={15}/> Apply to editor</button></div></>}</section></div>}
    {fullPreview && <button className="studio-exit-full" onClick={() => setFullPreview(false)}><X size={16}/> Exit preview</button>}
  </main>;
}
