import React, { useMemo, useState } from 'react';
import {
  Code2,
  Download,
  FilePlus2,
  FolderCode,
  Play,
  ShieldAlert,
  Sparkles,
  Trash2,
} from 'lucide-react';
import type { CodeProjectFile } from '../types/strange';
import { apiJson, downloadBlob } from '../utils/api';
import { ConfirmDialog } from './ConfirmDialog';
import { MarkdownRenderer } from './MarkdownRenderer';

interface CodingStudioViewProps {
  codeFiles: CodeProjectFile[];
  onCodeFilesChange: (next: CodeProjectFile[]) => void;
}

const LANGUAGE_TEMPLATES: Record<CodeProjectFile['language'], string> = {
  html: `<!doctype html>
<html>
  <head>
    <style>
      body { font-family: system-ui, sans-serif; background: #070B14; color: #E2E8F0; padding: 24px; }
      h1 { color: #22D3EE; margin-bottom: 8px; }
      button { background: #2563EB; color: white; border: 0; padding: 8px 14px; border-radius: 6px; cursor: pointer; }
    </style>
  </head>
  <body>
    <h1>STRANGE 11 Sandbox</h1>
    <p id="status">Interactive browser preview ready.</p>
    <button onclick="document.getElementById('status').textContent='Executed safely inside sandbox!'">Run Action</button>
  </body>
</html>`,
  css: `body {\n  font-family: system-ui, sans-serif;\n  background: #060911;\n  color: #e2e8f0;\n}`,
  javascript: `function greet(target) {\n  return \`STRANGE 11 Studio connected: \${target}\`;\n}\nconsole.log(greet('Operator'));`,
  typescript: `export interface TelemetryPoint {\n  label: string;\n  value: number;\n}\n\nexport function summarize(points: TelemetryPoint[]): number {\n  return points.reduce((sum, p) => sum + p.value, 0);\n}`,
  python: `def analyze_sequence(values: list[float]) -> dict[str, float]:\n    if not values:\n        return {"count": 0, "mean": 0.0}\n    return {"count": len(values), "mean": sum(values) / len(values)}\n`,
  java: `public class Main {\n    public static void main(String[] args) {\n        System.out.println("STRANGE 11 Developer Studio");\n    }\n}`,
  cpp: `#include <iostream>\n\nint main() {\n    std::cout << "STRANGE 11 C++ Module" << std::endl;\n    return 0;\n}`,
};

export const CodingStudioView: React.FC<CodingStudioViewProps> = ({
  codeFiles,
  onCodeFilesChange,
}) => {
  const [selectedId, setSelectedId] = useState<string | null>(codeFiles[0]?.id || null);
  const [newPath, setNewPath] = useState('');
  const [newLang, setNewLang] = useState<CodeProjectFile['language']>('typescript');
  const [aiPrompt, setAiPrompt] = useState('');
  const [errorInput, setErrorInput] = useState('');
  const [aiOutput, setAiOutput] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sandboxDoc, setSandboxDoc] = useState<string>('');
  const [sandboxVisible, setSandboxVisible] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<CodeProjectFile | null>(null);

  const activeFile = useMemo(
    () => codeFiles.find((f) => f.id === selectedId) || codeFiles[0] || null,
    [codeFiles, selectedId]
  );

  const lineNumbers = useMemo(() => {
    const count = (activeFile?.content || '').split('\n').length;
    return Array.from({ length: Math.max(12, count) }, (_, i) => i + 1);
  }, [activeFile?.content]);

  const handleCreateFile = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanPath = newPath.trim();
    if (!cleanPath) return;
    const file: CodeProjectFile = {
      id: `code_${Date.now()}`,
      path: cleanPath,
      language: newLang,
      content: LANGUAGE_TEMPLATES[newLang],
      updatedAt: new Date().toISOString(),
    };
    onCodeFilesChange([file, ...codeFiles]);
    setSelectedId(file.id);
    setNewPath('');
  };

  const handleUpdateContent = (content: string) => {
    if (!activeFile) return;
    onCodeFilesChange(
      codeFiles.map((f) =>
        f.id === activeFile.id ? { ...f, content, updatedAt: new Date().toISOString() } : f
      )
    );
  };

  const handleAiAssist = async (
    action: 'generate' | 'debug' | 'explain_error' | 'review' | 'explain' | 'docs'
  ) => {
    if (!activeFile) return;
    setBusy(true);
    setError(null);
    try {
      const res = await apiJson<{ output: string }>('/api/coding/assist', {
        method: 'POST',
        body: JSON.stringify({
          action,
          language: activeFile.language,
          code: activeFile.content,
          prompt: aiPrompt.trim() || undefined,
          errorText: errorInput.trim() || undefined,
          filePath: activeFile.path,
        }),
      });
      setAiOutput(res.output);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Coding assistant failed');
    } finally {
      setBusy(false);
    }
  };

  const handleApplyCodeFromAi = () => {
    if (!activeFile || !aiOutput) return;
    const match = aiOutput.match(/```[a-zA-Z0-9_-]*\n([\s\S]*?)```/);
    if (match && match[1]) {
      handleUpdateContent(match[1].trimEnd());
    }
  };

  const handleRunBrowserSandbox = () => {
    if (!activeFile) return;
    const cssFiles = codeFiles.filter((f) => f.language === 'css').map((f) => f.content).join('\n');
    const jsFiles = codeFiles
      .filter((f) => f.language === 'javascript')
      .map((f) => f.content)
      .join('\n');

    if (activeFile.language === 'html') {
      setSandboxDoc(activeFile.content);
      setSandboxVisible(true);
      return;
    }

    if (activeFile.language === 'css' || activeFile.language === 'javascript') {
      const htmlFile = codeFiles.find((f) => f.language === 'html');
      const wrapped = htmlFile
        ? `${htmlFile.content}<style>${cssFiles}</style><script>${jsFiles}</script>`
        : `<!doctype html><html><head><style>body{font-family:system-ui;background:#070B14;color:#E2E8F0;padding:18px;}${cssFiles}</style></head><body><h3>Sandbox Console Output</h3><pre id="out" style="color:#22D3EE;"></pre><script>const _log=console.log;console.log=(...a)=>{document.getElementById('out').textContent+=a.join(' ')+'\\n';_log(...a);};try{${
            activeFile.language === 'javascript' ? activeFile.content : jsFiles
          }}catch(e){document.getElementById('out').textContent+='Error: '+e.message;}</script></body></html>`;
      setSandboxDoc(wrapped);
      setSandboxVisible(true);
    }
  };

  const isWebPreviewable =
    activeFile?.language === 'html' ||
    activeFile?.language === 'css' ||
    activeFile?.language === 'javascript';

  return (
    <div className="flex h-full flex-col gap-4 p-5 overflow-hidden">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 dark:border-slate-800/80 pb-3">
        <div>
          <h2 className="font-display text-xl font-semibold text-slate-900 dark:text-white">
            STRANGE Developer Studio
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Multi-file editor (Python, Java, JS, TS, C++, HTML, CSS), AI engineering tools, and isolated browser sandbox.
          </p>
        </div>

        <div className="flex items-center gap-2">
          {codeFiles.length > 0 && (
            <button
              type="button"
              onClick={() =>
                downloadBlob(
                  `strange11-project-${Date.now()}.json`,
                  JSON.stringify(codeFiles, null, 2),
                  'application/json'
                )
              }
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <Download className="h-3.5 w-3.5" />
              <span>Export Project</span>
            </button>
          )}
        </div>
      </div>

      {error && (
        <div className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-4 py-2 text-xs text-rose-400">
          {error}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 flex-1 min-h-0">
        {/* File Explorer Rail */}
        <aside className="lg:col-span-3 flex flex-col rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#080D18] overflow-hidden">
          <form
            onSubmit={handleCreateFile}
            className="p-3 border-b border-slate-200 dark:border-slate-800 space-y-2"
          >
            <input
              type="text"
              value={newPath}
              onChange={(e) => setNewPath(e.target.value)}
              placeholder="src/utils.ts or main.py"
              className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#050912] px-2.5 py-1.5 text-xs focus:border-cyan-500 focus:outline-none"
            />
            <div className="flex items-center gap-1.5">
              <select
                aria-label="New file language"
                value={newLang}
                onChange={(e) => setNewLang(e.target.value as CodeProjectFile['language'])}
                className="flex-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#050912] px-2 py-1.5 text-xs"
              >
                <option value="typescript">TypeScript</option>
                <option value="javascript">JavaScript</option>
                <option value="python">Python</option>
                <option value="java">Java</option>
                <option value="cpp">C++</option>
                <option value="html">HTML</option>
                <option value="css">CSS</option>
              </select>
              <button
                type="submit"
                disabled={!newPath.trim()}
                className="inline-flex items-center gap-1 rounded-lg bg-blue-600 px-2.5 py-1.5 text-xs font-medium text-white hover:bg-blue-500 disabled:opacity-40"
              >
                <FilePlus2 className="h-3.5 w-3.5" />
                <span>Add</span>
              </button>
            </div>
          </form>

          <div className="flex-1 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800/60">
            {codeFiles.map((file) => (
              <div
                key={file.id}
                onClick={() => setSelectedId(file.id)}
                className={`group flex items-center justify-between gap-2 px-3 py-2.5 cursor-pointer text-xs ${
                  activeFile?.id === file.id
                    ? 'bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-cyan-300'
                    : 'text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-900/60'
                }`}
              >
                <div className="flex items-center gap-2 min-w-0">
                  <FolderCode className="h-3.5 w-3.5 shrink-0 text-cyan-500" />
                  <span className="truncate font-mono">{file.path}</span>
                </div>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setDeleteTarget(file);
                  }}
                  aria-label={`Delete ${file.path}`}
                  className="opacity-0 group-hover:opacity-100 text-slate-400 hover:text-rose-500"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
          </div>
        </aside>

        {/* Center Code Editor & Sandbox */}
        <div className="lg:col-span-5 flex flex-col rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#080D18] overflow-hidden min-h-0">
          {!activeFile ? (
            <div className="flex flex-1 items-center justify-center text-xs text-slate-500 p-6">
              Create or select a file on the left to start coding.
            </div>
          ) : (
            <>
              <div className="flex items-center justify-between gap-2 border-b border-slate-200 dark:border-slate-800 px-3 py-2 text-xs">
                <div className="flex items-center gap-2 min-w-0">
                  <Code2 className="h-3.5 w-3.5 text-cyan-500 shrink-0" />
                  <span className="font-mono font-semibold truncate">{activeFile.path}</span>
                  <span className="text-slate-500 uppercase">{activeFile.language}</span>
                </div>
                <div className="flex items-center gap-2">
                  {isWebPreviewable ? (
                    <button
                      type="button"
                      onClick={handleRunBrowserSandbox}
                      className="inline-flex items-center gap-1 rounded-md bg-emerald-600 px-2.5 py-1 text-xs font-medium text-white hover:bg-emerald-500"
                    >
                      <Play className="h-3 w-3" />
                      <span>Run Sandbox</span>
                    </button>
                  ) : (
                    <span
                      title="Only browser HTML/CSS/JS runs in the sandbox; Python/Java/C++ are never executed on the server for safety."
                      className="inline-flex items-center gap-1 text-[11px] text-amber-500"
                    >
                      <ShieldAlert className="h-3 w-3" />
                      <span>Static / AI Inspect Only</span>
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={() =>
                      downloadBlob(
                        activeFile.path.split('/').pop() || 'code.txt',
                        activeFile.content,
                        'text/plain; charset=utf-8'
                      )
                    }
                    aria-label="Download file"
                    className="text-slate-400 hover:text-cyan-400"
                  >
                    <Download className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>

              {/* Editor with line numbers */}
              <div className="flex flex-1 min-h-0 overflow-auto bg-[#050912] text-slate-100 font-mono text-xs">
                <div className="select-none border-r border-slate-800/80 bg-[#04070E] px-2.5 py-3 text-right text-slate-600 tabular-nums leading-5">
                  {lineNumbers.map((n) => (
                    <div key={n}>{n}</div>
                  ))}
                </div>
                <textarea
                  value={activeFile.content}
                  onChange={(e) => handleUpdateContent(e.target.value)}
                  spellCheck={false}
                  aria-label={`Code editor for ${activeFile.path}`}
                  className="flex-1 resize-none bg-transparent p-3 leading-5 text-slate-100 focus:outline-none min-h-[320px]"
                />
              </div>

              {/* Isolated Sandbox Iframe */}
              {sandboxVisible && (
                <div className="border-t border-slate-800 bg-[#04070E]">
                  <div className="flex items-center justify-between px-3 py-1.5 text-[11px] text-slate-400">
                    <span>Isolated Browser Sandbox Preview (allow-scripts only)</span>
                    <button
                      type="button"
                      onClick={() => setSandboxVisible(false)}
                      className="text-cyan-400 hover:underline"
                    >
                      Hide Preview
                    </button>
                  </div>
                  <iframe
                    title="Isolated Code Sandbox"
                    sandbox="allow-scripts"
                    srcDoc={sandboxDoc}
                    className="h-44 w-full border-t border-slate-800 bg-white"
                  />
                </div>
              )}
            </>
          )}
        </div>

        {/* Right AI Engineering Copilot */}
        <div className="lg:col-span-4 flex flex-col rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#080D18] overflow-hidden min-h-0">
          <div className="border-b border-slate-200 dark:border-slate-800 p-3 space-y-2.5">
            <input
              type="text"
              value={aiPrompt}
              onChange={(e) => setAiPrompt(e.target.value)}
              placeholder="Generation task / instructions (optional)..."
              className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#050912] px-3 py-1.5 text-xs focus:border-cyan-500 focus:outline-none"
            />
            <input
              type="text"
              value={errorInput}
              onChange={(e) => setErrorInput(e.target.value)}
              placeholder="Paste stack trace or error message to explain/debug..."
              className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#050912] px-3 py-1.5 text-xs focus:border-cyan-500 focus:outline-none"
            />
            <div className="flex flex-wrap gap-1.5">
              {(
                [
                  { id: 'generate', label: 'Generate' },
                  { id: 'debug', label: 'Debug' },
                  { id: 'explain_error', label: 'Explain Error' },
                  { id: 'review', label: 'Code Review' },
                  { id: 'explain', label: 'Explain' },
                  { id: 'docs', label: 'Docs' },
                ] as const
              ).map((act) => (
                <button
                  key={act.id}
                  type="button"
                  disabled={busy || !activeFile}
                  onClick={() => handleAiAssist(act.id)}
                  className="inline-flex items-center gap-1 rounded-md border border-slate-200 dark:border-slate-700 px-2.5 py-1 text-xs font-medium text-slate-700 dark:text-slate-200 hover:border-cyan-500/60 hover:text-cyan-400 disabled:opacity-40"
                >
                  <Sparkles className="h-3 w-3 text-cyan-500" />
                  <span>{act.label}</span>
                </button>
              ))}
            </div>
          </div>

          <div className="flex-1 overflow-y-auto p-4 space-y-3">
            {busy && <p className="text-xs text-cyan-500">Running engineering analysis...</p>}
            {!aiOutput && !busy && (
              <p className="text-xs text-slate-500 text-center py-10">
                Use Generate, Debug, Explain Error, Review, Explain, or Docs to assist with the active file.
              </p>
            )}
            {aiOutput && !busy && (
              <>
                {aiOutput.includes('```') && (
                  <button
                    type="button"
                    onClick={handleApplyCodeFromAi}
                    className="w-full rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-500"
                  >
                    Apply Code Block to {activeFile?.path}
                  </button>
                )}
                <MarkdownRenderer content={aiOutput} />
              </>
            )}
          </div>
        </div>
      </div>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete Code File"
        description={`Remove "${deleteTarget?.path}" from your Developer Studio workspace?`}
        confirmLabel="Delete File"
        onConfirm={() => {
          if (deleteTarget) {
            const next = codeFiles.filter((f) => f.id !== deleteTarget.id);
            onCodeFilesChange(next);
            if (selectedId === deleteTarget.id) {
              setSelectedId(next[0]?.id || null);
            }
          }
          setDeleteTarget(null);
        }}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
};
