import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  BookOpen,
  Code2,
  Download,
  FileCode2,
  FolderOpen,
  Play,
  Plus,
  RotateCcw,
  Save,
  Sparkles,
  Square,
  Trash2,
  Upload,
} from 'lucide-react';
import { NotebookCell, NotebookRecord, WorkspaceFile } from '../../types/platform.ts';
import { apiFetch } from '../../services/apiClient.ts';
import { sharedSandboxKernel } from '../../services/sandboxRunner.ts';
import { MarkdownRenderer } from '../MarkdownRenderer.tsx';

export const NotebookWorkspacePage: React.FC = () => {
  const [notebooks, setNotebooks] = useState<NotebookRecord[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [language, setLanguage] = useState<'python' | 'javascript' | 'typescript'>('python');
  const [cells, setCells] = useState<NotebookCell[]>([]);
  const [files, setFiles] = useState<WorkspaceFile[]>([]);
  const [runningCellId, setRunningCellId] = useState<string | null>(null);
  const [runningAll, setRunningAll] = useState(false);
  const [saving, setSaving] = useState(false);
  const [execCounter, setExecCounter] = useState(1);
  const [aiPanel, setAiPanel] = useState<{ cellId: string; loading: boolean; text: string; error: string } | null>(null);
  const [statusMessage, setStatusMessage] = useState('');
  const [showFilesDrawer, setShowFilesDrawer] = useState(true);

  const importRef = useRef<HTMLInputElement | null>(null);
  const cancelAllRef = useRef(false);

  const loadWorkspace = async (selectId?: string) => {
    const [nRes, fRes] = await Promise.all([
      apiFetch<{ notebooks: NotebookRecord[] }>('/api/notebooks'),
      apiFetch<{ files: WorkspaceFile[] }>('/api/files'),
    ]);
    setNotebooks(nRes.notebooks);
    setFiles(fRes.files);
    const target = selectId
      ? nRes.notebooks.find((n) => n.id === selectId)
      : nRes.notebooks[0];
    if (target) {
      setActiveId(target.id);
      setTitle(target.title);
      setLanguage(target.language);
      setCells(target.cells);
    }
  };

  useEffect(() => {
    void loadWorkspace();
    return () => {
      sharedSandboxKernel.stopAll();
    };
  }, []);

  const persistNotebook = async (
    nextCells = cells,
    nextTitle = title,
    nextLang = language
  ) => {
    if (!activeId) return;
    setSaving(true);
    try {
      const res = await apiFetch<{ notebook: NotebookRecord }>(`/api/notebooks/${activeId}`, {
        method: 'PATCH',
        body: JSON.stringify({
          title: nextTitle,
          language: nextLang,
          cells: nextCells,
        }),
      });
      setNotebooks((prev) => prev.map((n) => (n.id === res.notebook.id ? res.notebook : n)));
      setStatusMessage('Saved');
      setTimeout(() => setStatusMessage(''), 1800);
    } finally {
      setSaving(false);
    }
  };

  const handleCreateNotebook = async (lang: 'python' | 'javascript' | 'typescript') => {
    const res = await apiFetch<{ notebook: NotebookRecord }>('/api/notebooks', {
      method: 'POST',
      body: JSON.stringify({
        title: `STRANGE11_${lang === 'python' ? 'Python' : lang === 'typescript' ? 'TypeScript' : 'JavaScript'}.ipynb`,
        language: lang,
      }),
    });
    await loadWorkspace(res.notebook.id);
  };

  const handleDeleteNotebook = async (id: string) => {
    await apiFetch(`/api/notebooks/${id}`, { method: 'DELETE' });
    const remaining = notebooks.filter((n) => n.id !== id);
    if (remaining.length > 0) {
      await loadWorkspace(remaining[0].id);
    } else {
      await handleCreateNotebook('python');
    }
  };

  const addCell = (type: 'code' | 'markdown', afterIdx?: number) => {
    const newCell: NotebookCell = {
      id: `cell_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      type,
      source: type === 'markdown' ? '## Section Notes' : '',
      outputs: [],
      executionCount: null,
      status: 'idle',
    };
    const copy = [...cells];
    if (afterIdx !== undefined) copy.splice(afterIdx + 1, 0, newCell);
    else copy.push(newCell);
    setCells(copy);
  };

  const updateCellSource = (id: string, source: string) => {
    setCells((prev) => prev.map((c) => (c.id === id ? { ...c, source } : c)));
  };

  const deleteCell = (id: string) => {
    setCells((prev) => prev.filter((c) => c.id !== id));
  };

  const moveCell = (idx: number, delta: -1 | 1) => {
    const target = idx + delta;
    if (target < 0 || target >= cells.length) return;
    const copy = [...cells];
    const [item] = copy.splice(idx, 1);
    copy.splice(target, 0, item);
    setCells(copy);
  };

  const runCell = async (cellId: string, currentCells = cells): Promise<NotebookCell[]> => {
    const cell = currentCells.find((c) => c.id === cellId);
    if (!cell || cell.type !== 'code') return currentCells;

    setRunningCellId(cellId);
    const markRunning = currentCells.map((c) =>
      c.id === cellId ? { ...c, status: 'running' as const, outputs: [] } : c
    );
    setCells(markRunning);

    const mountFiles = files
      .filter((f) => f.extractedText)
      .slice(0, 10)
      .map((f) => ({ name: f.originalName, content: f.extractedText }));

    try {
      const res = await sharedSandboxKernel.runCell({
        language,
        code: cell.source,
        files: mountFiles,
      });
      const count = execCounter;
      setExecCounter((n) => n + 1);

      const next = markRunning.map((c) =>
        c.id === cellId
          ? {
              ...c,
              status: res.error ? ('error' as const) : ('completed' as const),
              outputs: res.outputs,
              executionCount: count,
              durationMs: res.durationMs,
            }
          : c
      );
      setCells(next);
      return next;
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Execution interrupted';
      const next = markRunning.map((c) =>
        c.id === cellId
          ? {
              ...c,
              status: 'error' as const,
              outputs: [{ type: 'stderr' as const, text: msg }],
            }
          : c
      );
      setCells(next);
      return next;
    } finally {
      setRunningCellId(null);
    }
  };

  const handleRunAll = async () => {
    cancelAllRef.current = false;
    setRunningAll(true);
    let workingCells = [...cells];
    for (const c of cells) {
      if (cancelAllRef.current) break;
      if (c.type === 'code') {
        workingCells = await runCell(c.id, workingCells);
        if (workingCells.find((w) => w.id === c.id)?.status === 'error') {
          break;
        }
      }
    }
    setRunningAll(false);
    await persistNotebook(workingCells);
  };

  const handleStopExecution = () => {
    cancelAllRef.current = true;
    setRunningAll(false);
    sharedSandboxKernel.stopAll('Execution cancelled by user.');
  };

  const handleRestartKernel = () => {
    sharedSandboxKernel.stopAll('Kernel restarted.');
    setStatusMessage('Sandbox kernel restarted');
    setTimeout(() => setStatusMessage(''), 2000);
  };

  const handleExportIpynb = () => {
    const nbformat = {
      nbformat: 4,
      nbformat_minor: 5,
      metadata: {
        kernelspec: {
          display_name: language === 'python' ? 'Python 3 (STRANGE 11 Sandbox)' : `${language} (STRANGE 11 Sandbox)`,
          language,
          name: language,
        },
      },
      cells: cells.map((c) => ({
        cell_type: c.type,
        execution_count: c.type === 'code' ? c.executionCount : undefined,
        metadata: {},
        source: c.source.split('\n').map((line, i, arr) => (i < arr.length - 1 ? line + '\n' : line)),
        outputs:
          c.type === 'code'
            ? c.outputs.map((o) =>
                o.type === 'stderr'
                  ? { output_type: 'stream', name: 'stderr', text: (o.text || '').split('\n') }
                  : { output_type: 'stream', name: 'stdout', text: (o.text || '').split('\n') }
              )
            : undefined,
      })),
    };

    const blob = new Blob([JSON.stringify(nbformat, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = title.endsWith('.ipynb') ? title : `${title}.ipynb`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleExportScript = () => {
    const ext = language === 'python' ? 'py' : language === 'typescript' ? 'ts' : 'js';
    const comment = language === 'python' ? '#' : '//';
    const code = cells
      .map((c) => (c.type === 'markdown' ? `${comment} ${c.source.replace(/\n/g, `\n${comment} `)}` : c.source))
      .join('\n\n');
    const blob = new Blob([code], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${title.replace(/\.ipynb$/i, '')}.${ext}`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImportNotebook = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      let importedCells: NotebookCell[] = [];
      let importedLang: 'python' | 'javascript' | 'typescript' = 'python';

      if (file.name.endsWith('.ipynb')) {
        const parsed = JSON.parse(text) as {
          metadata?: { kernelspec?: { language?: string } };
          cells?: Array<{ cell_type?: string; source?: string | string[] }>;
        };
        const langRaw = parsed.metadata?.kernelspec?.language || 'python';
        if (langRaw === 'typescript' || langRaw === 'javascript') importedLang = langRaw;
        importedCells = (parsed.cells || []).map((c, idx) => ({
          id: `imp_${Date.now()}_${idx}`,
          type: c.cell_type === 'markdown' ? 'markdown' : 'code',
          source: Array.isArray(c.source) ? c.source.join('') : String(c.source || ''),
          outputs: [],
          executionCount: null,
          status: 'idle',
        }));
      } else {
        if (file.name.endsWith('.ts')) importedLang = 'typescript';
        else if (file.name.endsWith('.js')) importedLang = 'javascript';
        importedCells = [
          {
            id: `imp_${Date.now()}`,
            type: 'code',
            source: text,
            outputs: [],
            executionCount: null,
            status: 'idle',
          },
        ];
      }

      const res = await apiFetch<{ notebook: NotebookRecord }>('/api/notebooks', {
        method: 'POST',
        body: JSON.stringify({
          title: file.name,
          language: importedLang,
          cells: importedCells,
        }),
      });
      await loadWorkspace(res.notebook.id);
    } catch (err) {
      setStatusMessage(err instanceof Error ? err.message : 'Invalid notebook format.');
    } finally {
      e.target.value = '';
    }
  };

  const handleCellAI = async (
    cell: NotebookCell,
    action: 'explain' | 'fix' | 'generate' | 'convert'
  ) => {
    setAiPanel({ cellId: cell.id, loading: true, text: '', error: '' });
    const stderrText = cell.outputs
      .filter((o) => o.type === 'stderr')
      .map((o) => o.text || '')
      .join('\n');
    try {
      const res = await apiFetch<{ text: string }>('/api/coding/assist', {
        method: 'POST',
        body: JSON.stringify({
          action,
          language,
          targetLanguage: language === 'python' ? 'TypeScript' : 'Python',
          code: cell.source,
          errorText: stderrText,
          instruction: cell.source || 'Write a clean data analysis example.',
        }),
      });
      setAiPanel({ cellId: cell.id, loading: false, text: res.text, error: '' });
    } catch (err) {
      setAiPanel({
        cellId: cell.id,
        loading: false,
        text: '',
        error: err instanceof Error ? err.message : 'AI assistant failed.',
      });
    }
  };

  return (
    <div className="flex h-full min-h-0 overflow-hidden">
      {/* Notebook Explorer & Project Files Rail */}
      {showFilesDrawer && (
        <aside className="hidden lg:flex w-64 shrink-0 flex-col border-r border-slate-200 dark:border-slate-800 bg-white dark:bg-[#080C16]">
          <div className="p-3 border-b border-slate-200 dark:border-slate-800 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-900 dark:text-white">Notebooks</span>
              <button
                type="button"
                onClick={() => void handleCreateNotebook(language)}
                className="inline-flex items-center gap-1 rounded-md bg-blue-600 px-2 py-1 text-[11px] font-medium text-white hover:bg-blue-500 cursor-pointer"
              >
                <Plus className="w-3 h-3" />
                <span>New</span>
              </button>
            </div>
            <div className="space-y-1 max-h-56 overflow-y-auto">
              {notebooks.map((nb) => (
                <div
                  key={nb.id}
                  className={`group flex items-center justify-between gap-1 rounded-lg px-2.5 py-1.5 text-xs ${
                    activeId === nb.id
                      ? 'bg-sky-500/12 text-sky-600 dark:text-sky-300 font-medium'
                      : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-[#10182A]'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => void loadWorkspace(nb.id)}
                    className="flex-1 text-left truncate cursor-pointer"
                  >
                    {nb.title}
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleDeleteNotebook(nb.id)}
                    className="opacity-0 group-hover:opacity-100 p-1 hover:text-red-400 cursor-pointer"
                    title="Delete notebook"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                </div>
              ))}
            </div>
          </div>

          <div className="p-3 flex-1 overflow-y-auto space-y-2">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-900 dark:text-white">
              <FolderOpen className="w-3.5 h-3.5 text-sky-400" />
              <span>Sandbox /workspace Files</span>
            </div>
            <p className="text-[11px] text-slate-500">
              Uploaded files are mounted automatically in Python (<code className="font-mono">/workspace/name</code>) & JS (<code className="font-mono">workspace.files</code>).
            </p>
            {files.length === 0 ? (
              <div className="text-xs text-slate-500 pt-2">No uploaded files yet.</div>
            ) : (
              <div className="space-y-1">
                {files.map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => {
                      const snippet =
                        language === 'python'
                          ? `with open('/workspace/${f.originalName}', 'r') as f:\n    print(f.read()[:500])`
                          : `console.log(workspace.files['${f.originalName}']?.slice(0, 500));`;
                      const targetId = cells[cells.length - 1]?.id;
                      if (targetId) {
                        updateCellSource(targetId, (cells[cells.length - 1].source ? cells[cells.length - 1].source + '\n' : '') + snippet);
                      }
                    }}
                    className="w-full text-left rounded-md border border-slate-200 dark:border-slate-800 px-2.5 py-1.5 text-[11px] text-slate-700 dark:text-slate-300 hover:border-sky-500 truncate cursor-pointer"
                    title="Insert file reader into last cell"
                  >
                    {f.originalName}
                  </button>
                ))}
              </div>
            )}
          </div>
        </aside>
      )}

      {/* Notebook Canvas */}
      <div className="flex-1 flex flex-col min-w-0 h-full bg-slate-50 dark:bg-[#05070B]">
        {/* Colab-Style Top Action Bar */}
        <div className="border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-[#080C16] px-4 py-2.5 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2 min-w-0">
            <button
              type="button"
              onClick={() => setShowFilesDrawer((v) => !v)}
              className="hidden lg:inline-flex p-1.5 rounded-lg border border-slate-200 dark:border-slate-800 text-slate-500 hover:text-white cursor-pointer"
              title="Toggle explorer"
            >
              <BookOpen className="w-4 h-4" />
            </button>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              onBlur={() => void persistNotebook()}
              className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#05070B] px-2.5 py-1 text-xs font-semibold text-slate-900 dark:text-white w-48 sm:w-64"
            />
            <select
              value={language}
              onChange={(e) => {
                const next = e.target.value as 'python' | 'javascript' | 'typescript';
                setLanguage(next);
                void persistNotebook(cells, title, next);
              }}
              className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#05070B] px-2.5 py-1 text-xs text-slate-800 dark:text-slate-200"
            >
              <option value="python">Python (Browser WASM Sandbox)</option>
              <option value="javascript">JavaScript (Worker Sandbox)</option>
              <option value="typescript">TypeScript (Worker Sandbox)</option>
            </select>
            {statusMessage && (
              <span className="text-xs text-sky-500">{statusMessage}</span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <input
              ref={importRef}
              type="file"
              accept=".ipynb,.py,.ts,.js"
              onChange={(e) => void handleImportNotebook(e)}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => void persistNotebook()}
              disabled={saving}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 px-2.5 py-1.5 text-xs font-medium hover:border-sky-500 cursor-pointer"
            >
              <Save className="w-3.5 h-3.5" />
              <span>{saving ? 'Saving' : 'Save'}</span>
            </button>
            {runningAll || runningCellId ? (
              <button
                type="button"
                onClick={handleStopExecution}
                className="inline-flex items-center gap-1.5 rounded-lg bg-red-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-red-500 cursor-pointer"
              >
                <Square className="w-3.5 h-3.5" />
                <span>Stop</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => void handleRunAll()}
                className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-500 cursor-pointer"
              >
                <Play className="w-3.5 h-3.5" />
                <span>Run All</span>
              </button>
            )}
            <button
              type="button"
              onClick={handleRestartKernel}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 px-2.5 py-1.5 text-xs hover:border-sky-500 cursor-pointer"
              title="Restart isolated sandbox kernel"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Restart</span>
            </button>
            <button
              type="button"
              onClick={() => importRef.current?.click()}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-300 dark:border-slate-700 px-2.5 py-1.5 text-xs hover:border-sky-500 cursor-pointer"
              title="Import .ipynb, .py, .ts, or .js"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>Import</span>
            </button>
            <button
              type="button"
              onClick={handleExportIpynb}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-300 dark:border-slate-700 px-2.5 py-1.5 text-xs hover:border-sky-500 cursor-pointer"
              title="Download Jupyter .ipynb"
            >
              <Download className="w-3.5 h-3.5" />
              <span>.ipynb</span>
            </button>
            <button
              type="button"
              onClick={handleExportScript}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-300 dark:border-slate-700 px-2.5 py-1.5 text-xs hover:border-sky-500 cursor-pointer"
            >
              <FileCode2 className="w-3.5 h-3.5" />
              <span>.{language === 'python' ? 'py' : language === 'typescript' ? 'ts' : 'js'}</span>
            </button>
          </div>
        </div>

        {/* Cells Stream */}
        <div className="flex-1 overflow-y-auto px-4 py-6">
          <div className="max-w-4xl mx-auto space-y-4">
            <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B111E] px-4 py-2.5 text-xs text-slate-600 dark:text-slate-400 flex flex-wrap items-center justify-between gap-2">
              <span>
                Isolated Sandbox Kernel: user code runs inside a browser-only Web Worker with network access blocked and strict timeouts (never on the main server).
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => addCell('code')}
                  className="inline-flex items-center gap-1 text-sky-500 hover:underline cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add Code Cell</span>
                </button>
                <span aria-hidden="true">·</span>
                <button
                  type="button"
                  onClick={() => addCell('markdown')}
                  className="inline-flex items-center gap-1 text-sky-500 hover:underline cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add Text Cell</span>
                </button>
              </div>
            </div>

            {cells.map((cell, idx) => (
              <div
                key={cell.id}
                className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B111E] overflow-hidden"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#080C16] px-3 py-2 text-xs">
                  <div className="flex items-center gap-2">
                    {cell.type === 'code' ? (
                      <button
                        type="button"
                        onClick={() => void runCell(cell.id)}
                        disabled={runningCellId === cell.id}
                        className="inline-flex items-center gap-1.5 rounded-md bg-blue-600 px-2.5 py-1 text-xs font-medium text-white hover:bg-blue-500 disabled:opacity-50 cursor-pointer"
                      >
                        <Play className="w-3 h-3" />
                        <span>
                          {runningCellId === cell.id
                            ? 'Running'
                            : `[${cell.executionCount ?? ' '}] Run`}
                        </span>
                      </button>
                    ) : (
                      <span className="font-medium text-slate-500">Markdown Cell</span>
                    )}
                    {cell.durationMs !== undefined && cell.type === 'code' && (
                      <span className="text-[11px] font-mono tabular-nums text-slate-500">
                        {cell.status} · {cell.durationMs} ms
                      </span>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-1">
                    <button
                      type="button"
                      onClick={() => void handleCellAI(cell, 'explain')}
                      className="inline-flex items-center gap-1 rounded px-2 py-1 text-[11px] text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-800 cursor-pointer"
                    >
                      <Sparkles className="w-3 h-3 text-sky-400" />
                      <span>Explain</span>
                    </button>
                    {cell.status === 'error' && (
                      <button
                        type="button"
                        onClick={() => void handleCellAI(cell, 'fix')}
                        className="inline-flex items-center gap-1 rounded px-2 py-1 text-[11px] text-amber-500 hover:bg-amber-500/10 cursor-pointer"
                      >
                        <Code2 className="w-3 h-3" />
                        <span>Fix Error</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => void handleCellAI(cell, 'convert')}
                      className="rounded px-2 py-1 text-[11px] text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-800 cursor-pointer"
                    >
                      Convert
                    </button>
                    <button
                      type="button"
                      onClick={() => moveCell(idx, -1)}
                      disabled={idx === 0}
                      className="p-1 text-slate-500 hover:text-white disabled:opacity-30 cursor-pointer"
                      title="Move up"
                    >
                      <ArrowUp className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => moveCell(idx, 1)}
                      disabled={idx === cells.length - 1}
                      className="p-1 text-slate-500 hover:text-white disabled:opacity-30 cursor-pointer"
                      title="Move down"
                    >
                      <ArrowDown className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => addCell('code', idx)}
                      className="p-1 text-slate-500 hover:text-sky-400 cursor-pointer"
                      title="Insert cell below"
                    >
                      <Plus className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => deleteCell(cell.id)}
                      className="p-1 text-slate-500 hover:text-red-400 cursor-pointer"
                      title="Delete cell"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                <div className="p-3">
                  <textarea
                    value={cell.source}
                    onChange={(e) => updateCellSource(cell.id, e.target.value)}
                    rows={Math.max(3, Math.min(18, cell.source.split('\n').length + 1))}
                    spellCheck={false}
                    placeholder={cell.type === 'markdown' ? 'Write Markdown notes...' : `Enter ${language} code...`}
                    className={`w-full rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#05070B] p-3 text-xs leading-relaxed text-slate-900 dark:text-slate-100 focus:outline-none focus:border-sky-500 ${
                      cell.type === 'code' ? 'font-mono' : ''
                    }`}
                  />

                  {cell.type === 'markdown' && cell.source.trim() && (
                    <div className="mt-3 pt-3 border-t border-slate-200 dark:border-slate-800">
                      <MarkdownRenderer content={cell.source} />
                    </div>
                  )}

                  {cell.outputs.length > 0 && (
                    <div className="mt-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-950 p-3 space-y-2 text-xs font-mono">
                      {cell.outputs.map((out, oIdx) => {
                        if (out.type === 'table' && out.headers && out.rows) {
                          return (
                            <div key={oIdx} className="overflow-x-auto">
                              <table className="w-full text-left border-collapse text-slate-200 tabular-nums">
                                <thead>
                                  <tr>
                                    {out.headers.map((h) => (
                                      <th key={h} className="border-b border-slate-700 px-2 py-1 text-sky-300">
                                        {h}
                                      </th>
                                    ))}
                                  </tr>
                                </thead>
                                <tbody>
                                  {out.rows.map((r, rIdx) => (
                                    <tr key={rIdx}>
                                      {r.map((val, cIdx) => (
                                        <td key={cIdx} className="border-b border-slate-800/80 px-2 py-1">
                                          {val}
                                        </td>
                                      ))}
                                    </tr>
                                  ))}
                                </tbody>
                              </table>
                            </div>
                          );
                        }
                        if (out.type === 'image' && out.imageDataUrl) {
                          return (
                            <img
                              key={oIdx}
                              src={out.imageDataUrl}
                              alt="Cell output plot"
                              className="max-w-full rounded-lg"
                              referrerPolicy="no-referrer"
                            />
                          );
                        }
                        return (
                          <pre
                            key={oIdx}
                            className={`whitespace-pre-wrap break-words ${
                              out.type === 'stderr'
                                ? 'text-red-300'
                                : out.type === 'result'
                                  ? 'text-sky-300'
                                  : 'text-slate-200'
                            }`}
                          >
                            {out.text}
                          </pre>
                        );
                      })}
                    </div>
                  )}

                  {aiPanel?.cellId === cell.id && (
                    <div className="mt-3 rounded-lg border border-sky-500/30 bg-sky-500/5 p-3.5 space-y-2">
                      <div className="flex items-center justify-between text-xs font-semibold text-sky-400">
                        <span>AI Code Assistant</span>
                        <button
                          type="button"
                          onClick={() => setAiPanel(null)}
                          className="text-slate-400 hover:text-white cursor-pointer"
                        >
                          Close
                        </button>
                      </div>
                      {aiPanel.loading ? (
                        <div className="text-xs text-slate-400">Analyzing cell...</div>
                      ) : aiPanel.error ? (
                        <div className="text-xs text-red-400">{aiPanel.error}</div>
                      ) : (
                        <MarkdownRenderer content={aiPanel.text} />
                      )}
                    </div>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
