import React, { useMemo, useState } from 'react';
import {
  BookmarkPlus,
  Download,
  FileText,
  GitCompare,
  Search,
  Send,
  Sparkles,
} from 'lucide-react';
import type { NoteItem, WorkspaceFile } from '../types/strange';
import { apiFetch, apiJson, downloadBlob, formatBytes } from '../utils/api';
import { MarkdownRenderer } from './MarkdownRenderer';

interface DocumentIntelligenceViewProps {
  files: WorkspaceFile[];
  selectedFileId: string | null;
  onSelectFile: (id: string) => void;
  onSaveNote: (note: NoteItem) => void;
}

interface DocQaEntry {
  id: string;
  question: string;
  answer: string;
}

export const DocumentIntelligenceView: React.FC<DocumentIntelligenceViewProps> = ({
  files,
  selectedFileId,
  onSelectFile,
  onSaveNote,
}) => {
  const activeFile = useMemo(
    () => files.find((f) => f.id === selectedFileId) || files[0] || null,
    [files, selectedFileId]
  );

  const [inDocSearch, setInDocSearch] = useState('');
  const [compareFileId, setCompareFileId] = useState('');
  const [question, setQuestion] = useState('');
  const [qaHistory, setQaHistory] = useState<DocQaEntry[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savedToast, setSavedToast] = useState('');

  const matchCount = useMemo(() => {
    const q = inDocSearch.trim().toLowerCase();
    const text = activeFile?.extractedText || '';
    if (!q || !text) return 0;
    return text.toLowerCase().split(q).length - 1;
  }, [activeFile?.extractedText, inDocSearch]);

  const highlightedLines = useMemo(() => {
    const text = activeFile?.extractedText || '';
    if (!text) return [];
    const q = inDocSearch.trim().toLowerCase();
    const lines = text.split(/\r?\n/);
    if (!q) return lines.slice(0, 400);
    return lines.filter((line) => line.toLowerCase().includes(q)).slice(0, 200);
  }, [activeFile?.extractedText, inDocSearch]);

  const runAction = async (
    action: 'summarize' | 'explain' | 'extract' | 'notes' | 'report' | 'qa',
    label: string,
    customQ?: string
  ) => {
    if (!activeFile) return;
    if (action === 'qa' && !customQ?.trim()) return;
    setBusy(true);
    setError(null);
    setSavedToast('');
    try {
      const res = await apiJson<{ analysis: string }>('/api/files/analyze', {
        method: 'POST',
        body: JSON.stringify({
          fileId: activeFile.id,
          action,
          question: customQ?.trim(),
        }),
      });
      setQaHistory((prev) => [
        ...prev,
        { id: `dqa_${Date.now()}`, question: label, answer: res.analysis },
      ]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Document intelligence request failed');
    } finally {
      setBusy(false);
    }
  };

  const runCompare = async () => {
    if (!activeFile || !compareFileId || activeFile.id === compareFileId) return;
    const other = files.find((f) => f.id === compareFileId);
    setBusy(true);
    setError(null);
    try {
      const res = await apiJson<{ comparison: string }>('/api/files/compare', {
        method: 'POST',
        body: JSON.stringify({ fileIdA: activeFile.id, fileIdB: compareFileId }),
      });
      setQaHistory((prev) => [
        ...prev,
        {
          id: `dcmp_${Date.now()}`,
          question: `Compare "${activeFile.name}" vs "${other?.name || 'Selected File'}"`,
          answer: res.comparison,
        },
      ]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Comparison failed');
    } finally {
      setBusy(false);
    }
  };

  const handleExportReport = async (format: 'md' | 'pdf' | 'docx' | 'html' | 'xlsx') => {
    if (!activeFile || qaHistory.length === 0) return;
    const combined = qaHistory.map((q) => `## ${q.question}\n\n${q.answer}`).join('\n\n---\n\n');
    try {
      const resp = await apiFetch('/api/files/generate-report', {
        method: 'POST',
        body: JSON.stringify({
          title: `${activeFile.name}_intel`,
          format,
          content: `# Document Intelligence: ${activeFile.name}\n\n${combined}`,
          rows: qaHistory.map((q) => [q.question, q.answer]),
        }),
      });
      if (!resp.ok) throw new Error('Export failed');
      const blob = await resp.blob();
      downloadBlob(
        `${activeFile.name.replace(/\.[^.]+$/, '')}-intel.${format}`,
        blob,
        resp.headers.get('Content-Type') || 'application/octet-stream'
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Report export failed');
    }
  };

  return (
    <div className="flex h-full flex-col gap-4 p-5 overflow-hidden">
      {/* Header Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 dark:border-slate-800/80 pb-3">
        <div>
          <h2 className="font-display text-xl font-semibold text-slate-900 dark:text-white">
            Document Intelligence
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Side-by-side document reader, in-text search, comparative analysis, and interactive Q&amp;A.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Select document"
            value={activeFile?.id || ''}
            onChange={(e) => {
              onSelectFile(e.target.value);
              setQaHistory([]);
            }}
            className="max-w-[230px] rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0A0F1A] px-3 py-1.5 text-xs text-slate-800 dark:text-slate-100"
          >
            {files.length === 0 ? (
              <option value="">No uploaded files</option>
            ) : (
              files.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.name} ({formatBytes(f.size)})
                </option>
              ))
            )}
          </select>

          {files.length > 1 && activeFile && (
            <div className="flex items-center gap-1.5">
              <select
                aria-label="Compare with document"
                value={compareFileId}
                onChange={(e) => setCompareFileId(e.target.value)}
                className="max-w-[160px] rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0A0F1A] px-2.5 py-1.5 text-xs"
              >
                <option value="">Compare with...</option>
                {files
                  .filter((f) => f.id !== activeFile.id)
                  .map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.name}
                    </option>
                  ))}
              </select>
              <button
                type="button"
                disabled={busy || !compareFileId}
                onClick={runCompare}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 px-2.5 py-1.5 text-xs hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40"
              >
                <GitCompare className="h-3.5 w-3.5" />
                <span>Compare</span>
              </button>
            </div>
          )}
        </div>
      </div>

      {!activeFile ? (
        <div className="flex flex-1 flex-col items-center justify-center rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#080D18] p-8 text-center">
          <FileText className="h-10 w-10 text-slate-400 mb-3" />
          <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
            No documents uploaded yet
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Upload PDF, DOCX, PPTX, TXT, CSV, or XLSX files in File Manager to inspect and chat with them here.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 flex-1 min-h-0">
          {/* Left Pane: Document Viewer & In-Document Search */}
          <div className="lg:col-span-6 flex flex-col rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#080D18] overflow-hidden min-h-0">
            <div className="flex items-center justify-between gap-2 border-b border-slate-200 dark:border-slate-800 px-4 py-2.5">
              <span className="truncate text-xs font-semibold text-slate-800 dark:text-slate-200">
                {activeFile.name}
              </span>
              {activeFile.extractedText && (
                <div className="relative flex items-center">
                  <Search className="pointer-events-none absolute left-2.5 h-3.5 w-3.5 text-slate-400" />
                  <input
                    type="text"
                    value={inDocSearch}
                    onChange={(e) => setInDocSearch(e.target.value)}
                    placeholder="Search inside doc..."
                    className="w-44 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#050912] pl-7 pr-2 py-1 text-xs focus:border-cyan-500 focus:outline-none"
                  />
                  {inDocSearch.trim() && (
                    <span className="ml-2 font-mono text-[11px] text-cyan-500 tabular-nums">
                      {matchCount} hits
                    </span>
                  )}
                </div>
              )}
            </div>

            <div className="flex-1 overflow-auto p-4 bg-slate-50/70 dark:bg-[#050912]">
              {activeFile.previewType === 'pdf' ? (
                <iframe
                  src={`/api/files/${activeFile.id}/raw`}
                  title={activeFile.name}
                  className="h-full min-h-[420px] w-full rounded bg-white"
                />
              ) : activeFile.previewType === 'image' ? (
                <img
                  src={`/api/files/${activeFile.id}/raw`}
                  alt={activeFile.name}
                  referrerPolicy="no-referrer"
                  className="max-h-full mx-auto rounded object-contain"
                />
              ) : activeFile.previewType === 'table' && activeFile.tablePreview && !inDocSearch.trim() ? (
                <table className="w-full border-collapse text-xs font-mono">
                  <tbody>
                    {activeFile.tablePreview.map((row, ri) => (
                      <tr
                        key={ri}
                        className={
                          ri === 0
                            ? 'bg-slate-200/80 dark:bg-slate-800 font-semibold'
                            : 'border-t border-slate-200 dark:border-slate-800/60'
                        }
                      >
                        {row.map((cell, ci) => (
                          <td key={ci} className="px-2.5 py-1.5 whitespace-nowrap">
                            {cell}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              ) : activeFile.extractedText ? (
                <div className="space-y-1 font-mono text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
                  {highlightedLines.length === 0 ? (
                    <p className="text-slate-500">No lines matched &ldquo;{inDocSearch}&rdquo;.</p>
                  ) : (
                    highlightedLines.map((line, i) => (
                      <div key={i} className="whitespace-pre-wrap break-words">
                        {line || '\u00A0'}
                      </div>
                    ))
                  )}
                </div>
              ) : (
                <p className="text-xs text-slate-500">
                  Direct multimodal inspection enabled via AI tools on the right.
                </p>
              )}
            </div>
          </div>

          {/* Right Pane: AI Assistant Alongside Document */}
          <div className="lg:col-span-6 flex flex-col rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#080D18] overflow-hidden min-h-0">
            <div className="flex flex-wrap items-center gap-1.5 border-b border-slate-200 dark:border-slate-800 px-4 py-2.5">
              {(
                [
                  { action: 'summarize', label: 'Summarize' },
                  { action: 'explain', label: 'Explain' },
                  { action: 'extract', label: 'Extract Facts' },
                  { action: 'notes', label: 'Generate Notes' },
                  { action: 'report', label: 'Create Report' },
                ] as const
              ).map((btn) => (
                <button
                  key={btn.action}
                  type="button"
                  disabled={busy}
                  onClick={() => runAction(btn.action, btn.label)}
                  className="inline-flex items-center gap-1 rounded-md border border-slate-200 dark:border-slate-700 px-2.5 py-1 text-xs font-medium text-slate-700 dark:text-slate-200 hover:border-cyan-500/60 hover:text-cyan-400 disabled:opacity-50"
                >
                  <Sparkles className="h-3 w-3 text-cyan-500" />
                  <span>{btn.label}</span>
                </button>
              ))}

              {qaHistory.length > 0 && (
                <div className="ml-auto flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      const latest = qaHistory[qaHistory.length - 1];
                      onSaveNote({
                        id: `note_${Date.now()}`,
                        title: `Doc Notes: ${activeFile.name}`,
                        content: latest.answer,
                        tags: ['document', 'intelligence'],
                        updatedAt: new Date().toISOString(),
                      });
                      setSavedToast('Saved to Notes');
                    }}
                    className="inline-flex items-center gap-1 text-xs text-cyan-500 hover:underline whitespace-nowrap"
                  >
                    <BookmarkPlus className="h-3.5 w-3.5" />
                    <span>{savedToast || 'Save Note'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleExportReport('md')}
                    className="inline-flex items-center gap-1 text-xs text-blue-500 hover:underline whitespace-nowrap"
                  >
                    <Download className="h-3.5 w-3.5" />
                    <span>.MD</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleExportReport('pdf')}
                    className="inline-flex items-center gap-1 text-xs text-cyan-500 hover:underline whitespace-nowrap"
                  >
                    <Download className="h-3.5 w-3.5" />
                    <span>.PDF</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleExportReport('docx')}
                    className="inline-flex items-center gap-1 text-xs text-cyan-500 hover:underline whitespace-nowrap"
                  >
                    <Download className="h-3.5 w-3.5" />
                    <span>.DOCX</span>
                  </button>
                </div>
              )}
            </div>

            {error && (
              <div className="mx-4 mt-3 rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-400">
                {error}
              </div>
            )}

            {/* Document Chat Stream */}
            <div className="flex-1 overflow-y-auto p-4 space-y-4">
              {qaHistory.length === 0 && !busy && (
                <div className="py-12 text-center text-xs text-slate-500">
                  Select an AI action above or ask any question about{' '}
                  <span className="font-medium text-slate-700 dark:text-slate-300">
                    {activeFile.name}
                  </span>
                  .
                </div>
              )}

              {qaHistory.map((item) => (
                <div key={item.id} className="space-y-2">
                  <div className="inline-block rounded-lg bg-blue-600/15 border border-blue-500/30 px-3 py-1.5 text-xs font-medium text-blue-700 dark:text-cyan-300">
                    {item.question}
                  </div>
                  <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#050912] p-4">
                    <MarkdownRenderer content={item.answer} />
                  </div>
                </div>
              ))}

              {busy && (
                <p className="text-xs text-cyan-500">Analyzing document contents...</p>
              )}
            </div>

            {/* Q&A Prompt Bar */}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!question.trim() || busy) return;
                const q = question.trim();
                setQuestion('');
                void runAction('qa', q, q);
              }}
              className="flex items-center gap-2 border-t border-slate-200 dark:border-slate-800 p-3"
            >
              <input
                type="text"
                value={question}
                onChange={(e) => setQuestion(e.target.value)}
                placeholder={`Ask anything about ${activeFile.name}...`}
                className="flex-1 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#050912] px-3 py-2 text-xs text-slate-900 dark:text-slate-100 focus:border-cyan-500 focus:outline-none"
              />
              <button
                type="submit"
                disabled={busy || !question.trim()}
                className="inline-flex items-center gap-1 rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-medium text-white hover:bg-blue-500 disabled:opacity-40"
              >
                <Send className="h-3.5 w-3.5" />
                <span>Ask</span>
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
