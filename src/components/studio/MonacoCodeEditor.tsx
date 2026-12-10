'use client';

import { useEffect, useRef, useState } from 'react';

type EditorInstance = {
  getValue(): string;
  setValue(value: string): void;
  onDidChangeModelContent(callback: () => void): { dispose(): void };
  onDidChangeCursorSelection(callback: (event: { selection: unknown }) => void): { dispose(): void };
  getSelection(): unknown;
  getModel(): { getValueInRange(range: unknown): string } | null;
  getAction(id: string): { run(): Promise<void> } | null;
  dispose(): void;
};
type MonacoApi = { editor: { create(host: HTMLElement, options: Record<string, unknown>): EditorInstance; setTheme(theme: string): void } };
type MonacoRequire = ((modules: string[], callback: () => void) => void) & { config(options: { paths: { vs: string } }): void };
declare global { interface Window { monaco?: MonacoApi; require?: MonacoRequire } }

const MONACO_VERSION = '0.52.2';
const LOADER_URL = `https://cdnjs.cloudflare.com/ajax/libs/monaco-editor/${MONACO_VERSION}/min/vs/loader.min.js`;

export default function MonacoCodeEditor({ value, language, theme, formatTrigger = 0, onChange, onSelectionChange }: {
  value: string; language: string; theme: 'vs' | 'vs-dark'; formatTrigger?: number; onChange(value: string): void; onSelectionChange?(value: string): void;
}) {
  const hostRef = useRef<HTMLDivElement>(null);
  const editorRef = useRef<EditorInstance | null>(null);
  const callbackRef = useRef(onChange);
  const selectionCallbackRef = useRef<(value: string) => void>(() => undefined);
  const [available, setAvailable] = useState(false);
  const [failed, setFailed] = useState(false);
  callbackRef.current = onChange;
  selectionCallbackRef.current = onSelectionChange || (() => undefined);

  useEffect(() => {
    let disposed = false;
    const subscriptions: { dispose(): void }[] = [];
    const initialize = () => {
      if (!window.require || !hostRef.current) { setFailed(true); return; }
      const loader = window.require;
      loader.config({ paths: { vs: `https://cdnjs.cloudflare.com/ajax/libs/monaco-editor/${MONACO_VERSION}/min/vs` } });
      loader(['vs/editor/editor.main'], () => {
        if (disposed || !hostRef.current || !window.monaco) return;
        const editor = window.monaco.editor.create(hostRef.current, {
          value, language, theme, automaticLayout: true, minimap: { enabled: false },
          fontSize: 13, lineHeight: 21, tabSize: 2, wordWrap: 'off', scrollBeyondLastLine: false,
          roundedSelection: true, renderLineHighlight: 'all', padding: { top: 12, bottom: 12 },
          suggestOnTriggerCharacters: true, quickSuggestions: true, folding: true,
        });
        editorRef.current = editor;
        subscriptions.push(editor.onDidChangeModelContent(() => callbackRef.current(editor.getValue())));
        subscriptions.push(editor.onDidChangeCursorSelection((event) => { const model = editor.getModel(); if (model) selectionCallbackRef.current(model.getValueInRange(event.selection)); }));
        setAvailable(true);
      });
    };
    const existing = document.querySelector<HTMLScriptElement>('script[data-edusphere-monaco]');
    if (window.require) initialize();
    else if (existing) existing.addEventListener('load', initialize, { once: true });
    else {
      const script = document.createElement('script'); script.src = LOADER_URL; script.async = true; script.dataset.edusphereMonaco = 'true';
      script.onload = initialize; script.onerror = () => setFailed(true); document.head.appendChild(script);
    }
    return () => { disposed = true; subscriptions.forEach((subscription) => subscription.dispose()); editorRef.current?.dispose(); editorRef.current = null; };
    // The editor is mounted once per file tab. External value updates are synchronized below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const editor = editorRef.current;
    if (editor && editor.getValue() !== value) editor.setValue(value);
  }, [value]);

  useEffect(() => {
    window.monaco?.editor.setTheme(theme);
  }, [theme]);

  useEffect(() => {
    const action = editorRef.current?.getAction('editor.action.formatDocument');
    if (formatTrigger > 0 && action) void action.run();
  }, [formatTrigger]);

  useEffect(() => {
    const host = hostRef.current;
    if (host) host.dataset.language = language;
  }, [language]);

  return <div className="monaco-editor-shell">
    <div ref={hostRef} className="studio-monaco-host" style={{ display: available ? 'block' : 'none' }} />
    {!available && <div className="studio-fallback-editor"><div className="studio-line-numbers" aria-hidden="true">{value.split('\n').map((_, index) => <span key={index}>{index + 1}</span>)}</div><textarea spellCheck={false} autoCapitalize="off" autoCorrect="off" value={value} onChange={(event) => onChange(event.target.value)} onSelect={(event) => onSelectionChange?.(event.currentTarget.value.slice(event.currentTarget.selectionStart, event.currentTarget.selectionEnd))} aria-label="Source code editor" /></div>}
    {failed && <span className="studio-editor-offline">Monaco CDN unavailable · basic editor active</span>}
  </div>;
}
