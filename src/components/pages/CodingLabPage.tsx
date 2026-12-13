import React, { useState } from 'react';
import { BookOpen, Play, Sparkles, Terminal } from 'lucide-react';
import { PageId } from '../../types/platform.ts';
import { apiFetch } from '../../services/apiClient.ts';
import { sharedSandboxKernel } from '../../services/sandboxRunner.ts';
import { MarkdownRenderer } from '../MarkdownRenderer.tsx';

interface CodingLabPageProps {
  onNavigate: (page: PageId) => void;
}

const LANGUAGES = ['python', 'typescript', 'javascript', 'java', 'cpp', 'sql', 'go', 'rust'];

export const CodingLabPage: React.FC<CodingLabPageProps> = ({ onNavigate }) => {
  const [language, setLanguage] = useState('python');
  const [targetLanguage, setTargetLanguage] = useState('typescript');
  const [code, setCode] = useState('def fibonacci(n):\n    a, b = 0, 1\n    for _ in range(n):\n        yield a\n        a, b = b, a + b\n\nprint(list(fibonacci(10)))');
  const [instruction, setInstruction] = useState('');
  const [aiResult, setAiResult] = useState('');
  const [runOutputs, setRunOutputs] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const handleAssist = async (action: 'explain' | 'fix' | 'generate' | 'convert' | 'review') => {
    setBusy(true);
    setError('');
    try {
      const res = await apiFetch<{ text: string }>('/api/coding/assist', {
        method: 'POST',
        body: JSON.stringify({
          action,
          language,
          targetLanguage,
          code,
          instruction,
        }),
      });
      setAiResult(res.text);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Coding assistant failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleRunIsolated = async () => {
    setError('');
    setRunOutputs([]);
    if (language !== 'python' && language !== 'javascript' && language !== 'typescript') {
      setError(`Direct browser sandbox execution is available for Python, JavaScript, and TypeScript. Selected "${language}" uses AI review & conversion only.`);
      return;
    }
    setBusy(true);
    try {
      const res = await sharedSandboxKernel.runCell({
        language,
        code,
        files: [],
      });
      setRunOutputs(res.outputs.map((o) => o.text || JSON.stringify(o)));
      if (res.error) setError(res.error);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Sandbox run failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleSendToNotebook = async () => {
    const nbLang =
      language === 'typescript' || language === 'javascript' ? language : 'python';
    await apiFetch('/api/notebooks', {
      method: 'POST',
      body: JSON.stringify({
        title: `CodingLab_${nbLang}.ipynb`,
        language: nbLang,
        cells: [
          {
            id: `cell_${Date.now()}`,
            type: 'code',
            source: code,
            outputs: [],
            executionCount: null,
            status: 'idle',
          },
        ],
      }),
    });
    onNavigate('notebooks');
  };

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 py-8 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl font-bold text-slate-900 dark:text-white">
            Coding Lab
          </h2>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            Generate, debug, convert, review, and run isolated code snippets or promote them into a multi-cell Notebook.
          </p>
        </div>

        <button
          type="button"
          onClick={() => void handleSendToNotebook()}
          className="inline-flex items-center gap-2 rounded-lg border border-slate-300 dark:border-slate-700 px-3.5 py-2 text-xs font-medium hover:border-sky-500 cursor-pointer"
        >
          <BookOpen className="w-4 h-4 text-sky-400" />
          <span>Open as Notebook</span>
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-6 space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={language}
              onChange={(e) => setLanguage(e.target.value)}
              className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B111E] px-3 py-1.5 text-xs"
            >
              {LANGUAGES.map((l) => (
                <option key={l} value={l}>
                  Language: {l}
                </option>
              ))}
            </select>

            <select
              value={targetLanguage}
              onChange={(e) => setTargetLanguage(e.target.value)}
              className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B111E] px-3 py-1.5 text-xs"
            >
              {LANGUAGES.map((l) => (
                <option key={l} value={l}>
                  Convert to: {l}
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={() => void handleRunIsolated()}
              disabled={busy}
              className="ml-auto inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-blue-500 cursor-pointer"
            >
              <Play className="w-3.5 h-3.5" />
              <span>Run Isolated</span>
            </button>
          </div>

          <textarea
            value={code}
            onChange={(e) => setCode(e.target.value)}
            rows={14}
            spellCheck={false}
            className="w-full rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-950 p-4 font-mono text-xs text-slate-100 focus:outline-none focus:border-sky-500"
          />

          <div className="flex flex-col sm:flex-row gap-2">
            <input
              type="text"
              value={instruction}
              onChange={(e) => setInstruction(e.target.value)}
              placeholder="Describe code to generate (e.g. REST API pagination helper)..."
              className="flex-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B111E] px-3 py-2 text-xs"
            />
            <button
              type="button"
              onClick={() => void handleAssist('generate')}
              disabled={busy || !instruction.trim()}
              className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-sky-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-sky-500 disabled:opacity-40 cursor-pointer"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>Generate</span>
            </button>
          </div>

          <div className="flex flex-wrap gap-2">
            {(['explain', 'fix', 'review', 'convert'] as const).map((act) => (
              <button
                key={act}
                type="button"
                onClick={() => void handleAssist(act)}
                disabled={busy}
                className="rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-1.5 text-xs font-medium capitalize hover:border-sky-500 cursor-pointer"
              >
                {act}
              </button>
            ))}
          </div>
        </div>

        <div className="lg:col-span-6 space-y-4">
          {error && (
            <div className="rounded-xl border border-red-500/40 bg-red-950/50 p-4 text-xs text-red-200">
              {error}
            </div>
          )}

          {runOutputs.length > 0 && (
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-950 p-4 space-y-2">
              <div className="flex items-center gap-2 text-xs font-medium text-sky-400">
                <Terminal className="w-3.5 h-3.5" />
                <span>Sandbox Output</span>
              </div>
              <pre className="font-mono text-xs text-slate-200 whitespace-pre-wrap">
                {runOutputs.join('\n')}
              </pre>
            </div>
          )}

          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B111E] p-5 min-h-[260px]">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white mb-3">
              AI Analysis & Code Output
            </h3>
            {busy && !aiResult ? (
              <div className="text-xs text-slate-500">Running request...</div>
            ) : aiResult ? (
              <MarkdownRenderer content={aiResult} />
            ) : (
              <div className="text-xs text-slate-500">
                Run an Explain, Fix, Review, Convert, or Generate action to inspect AI output here.
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
