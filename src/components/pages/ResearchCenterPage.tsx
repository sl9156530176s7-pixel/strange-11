import React, { useEffect, useState } from 'react';
import { Bookmark, Download, ExternalLink, Globe, Search, Trash2 } from 'lucide-react';
import { ResearchRun } from '../../types/platform.ts';
import { apiDownloadBlob, apiFetch } from '../../services/apiClient.ts';
import { MarkdownRenderer } from '../MarkdownRenderer.tsx';

export const ResearchCenterPage: React.FC = () => {
  const [runs, setRuns] = useState<ResearchRun[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [urlsText, setUrlsText] = useState('');
  const [mode, setMode] = useState<'standard' | 'compare' | 'deep'>('standard');
  const [savedOnly, setSavedOnly] = useState(false);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState('');

  const loadRuns = async () => {
    const res = await apiFetch<{ runs: ResearchRun[] }>('/api/research');
    setRuns(res.runs);
    if (!activeId && res.runs[0]) setActiveId(res.runs[0].id);
  };

  useEffect(() => {
    void loadRuns();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleRun = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!query.trim() || running) return;
    setRunning(true);
    setError('');
    try {
      const urls = urlsText
        .split('\n')
        .map((u) => u.trim())
        .filter(Boolean);
      const res = await apiFetch<{ run: ResearchRun }>('/api/research/run', {
        method: 'POST',
        body: JSON.stringify({ query: query.trim(), urls, mode }),
      });
      setRuns((prev) => [res.run, ...prev]);
      setActiveId(res.run.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Research run failed.');
    } finally {
      setRunning(false);
    }
  };

  const handleToggleSaved = async (run: ResearchRun) => {
    await apiFetch(`/api/research/${run.id}`, {
      method: 'PATCH',
      body: JSON.stringify({ savedReference: !run.savedReference }),
    });
    setRuns((prev) =>
      prev.map((r) => (r.id === run.id ? { ...r, savedReference: !r.savedReference } : r))
    );
  };

  const handleDelete = async (id: string) => {
    await apiFetch(`/api/research/${id}`, { method: 'DELETE' });
    setRuns((prev) => prev.filter((r) => r.id !== id));
    if (activeId === id) setActiveId(null);
  };

  const visibleRuns = savedOnly ? runs.filter((r) => r.savedReference) : runs;
  const activeRun = runs.find((r) => r.id === activeId) || null;

  const handleExportReport = async (format: 'md' | 'pdf') => {
    if (!activeRun) return;
    const sourcesBlock =
      activeRun.sources.length > 0
        ? `\n\n## Verified Sources\n${activeRun.sources
            .map((s, i) => `${i + 1}. ${s.title} (${s.uri})`)
            .join('\n')}`
        : '';
    const fullBody = `# ${activeRun.query}\n\nModel: ${activeRun.modelUsed}\nGrounded: ${
      activeRun.liveGrounded ? 'Live Web Search' : 'Model Context'
    }\n\n${activeRun.summary}${sourcesBlock}`;

    if (format === 'pdf') {
      await apiDownloadBlob(
        '/api/files/export-report',
        {
          method: 'POST',
          body: JSON.stringify({
            title: activeRun.query.slice(0, 100),
            body: fullBody,
            format: 'pdf',
          }),
        },
        'strange11-research.pdf'
      );
      return;
    }

    const blob = new Blob([fullBody], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'strange11-research.md';
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 py-8 space-y-6">
      <div>
        <h2 className="font-display text-2xl font-bold text-slate-900 dark:text-white">
          Research Center
        </h2>
        <p className="text-sm text-slate-600 dark:text-slate-400">
          Authorized live web search grounding and URL reading with explicit separation between live web findings and model knowledge.
        </p>
      </div>

      <form
        onSubmit={(e) => void handleRun(e)}
        className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B111E] p-5 space-y-4"
      >
        <div className="flex flex-wrap gap-1.5">
          {[
            { id: 'standard', label: 'Standard Research' },
            { id: 'compare', label: 'Compare Sources' },
            { id: 'deep', label: 'Structured Report' },
          ].map((m) => (
            <button
              key={m.id}
              type="button"
              onClick={() => setMode(m.id as typeof mode)}
              className={`rounded-lg px-3 py-1.5 text-xs font-medium cursor-pointer ${
                mode === m.id
                  ? 'bg-blue-600 text-white'
                  : 'bg-slate-100 dark:bg-[#05070B] border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300'
              }`}
            >
              {m.label}
            </button>
          ))}
        </div>

        <input
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Enter research topic or verification question..."
          className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#05070B] px-3.5 py-2.5 text-sm text-slate-900 dark:text-white"
        />

        <textarea
          value={urlsText}
          onChange={(e) => setUrlsText(e.target.value)}
          rows={2}
          placeholder="Optional public HTTPS URLs to inspect directly (one URL per line)..."
          className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#05070B] p-3 text-xs font-mono"
        />

        <button
          type="submit"
          disabled={running || !query.trim()}
          className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-5 py-2.5 text-xs font-semibold text-white hover:bg-blue-500 disabled:opacity-40 cursor-pointer"
        >
          <Search className="w-4 h-4" />
          <span>{running ? 'Searching & Synthesizing...' : 'Run Live Research'}</span>
        </button>

        {error && (
          <div className="rounded-lg border border-red-500/40 bg-red-950/50 p-3 text-xs text-red-200">
            {error}
          </div>
        )}
      </form>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* History Rail */}
        <div className="lg:col-span-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B111E] p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Research History</h3>
            <button
              type="button"
              onClick={() => setSavedOnly((v) => !v)}
              className={`text-xs font-medium cursor-pointer ${
                savedOnly ? 'text-sky-500' : 'text-slate-500'
              }`}
            >
              {savedOnly ? 'Showing Saved' : 'Saved Only'}
            </button>
          </div>

          {visibleRuns.length === 0 ? (
            <div className="text-xs text-slate-500 py-6 text-center">No research entries yet.</div>
          ) : (
            <div className="space-y-1.5 max-h-[500px] overflow-y-auto">
              {visibleRuns.map((r) => (
                <div
                  key={r.id}
                  className={`flex items-start justify-between gap-2 rounded-lg p-2.5 text-xs ${
                    activeId === r.id
                      ? 'bg-sky-500/12 text-sky-600 dark:text-sky-300'
                      : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#10182A]'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => setActiveId(r.id)}
                    className="flex-1 text-left cursor-pointer"
                  >
                    <div className="font-medium line-clamp-2">{r.query}</div>
                    <div className="text-[11px] text-slate-500 mt-1">
                      {r.liveGrounded ? 'Live Web Grounded' : 'Model Context'} · {r.sources.length} sources
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleToggleSaved(r)}
                    className={`p-1 cursor-pointer ${r.savedReference ? 'text-sky-400' : 'text-slate-400'}`}
                    title="Save reference"
                  >
                    <Bookmark className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleDelete(r.id)}
                    className="p-1 text-slate-400 hover:text-red-400 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Research Report View */}
        <div className="lg:col-span-8 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B111E] p-6 space-y-5">
          {activeRun ? (
            <>
              <div className="border-b border-slate-200 dark:border-slate-800 pb-4 flex flex-wrap items-start justify-between gap-3">
                <div className="space-y-1 min-w-0 flex-1">
                  <div className="flex items-center gap-2 text-xs text-slate-500">
                    <Globe className="w-3.5 h-3.5 text-sky-400" />
                    <span>
                      {activeRun.liveGrounded
                        ? 'Grounded with Live Web Search'
                        : 'Existing Model Knowledge (No live sources returned)'}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono">{activeRun.modelUsed}</span>
                  </div>
                  <h3 className="text-lg font-semibold text-slate-900 dark:text-white">
                    {activeRun.query}
                  </h3>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => void handleExportReport('md')}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:border-sky-500 cursor-pointer whitespace-nowrap"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Export .MD</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleExportReport('pdf')}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:border-sky-500 cursor-pointer whitespace-nowrap"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Export .PDF</span>
                  </button>
                </div>
              </div>

              <MarkdownRenderer content={activeRun.summary} />

              <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-2">
                <h4 className="text-xs font-semibold text-slate-900 dark:text-white">
                  Verified Source Links ({activeRun.sources.length})
                </h4>
                {activeRun.sources.length === 0 ? (
                  <p className="text-xs text-slate-500">
                    No external web citations were returned for this query.
                  </p>
                ) : (
                  <div className="space-y-1.5">
                    {activeRun.sources.map((src, i) => (
                      <a
                        key={i}
                        href={src.uri}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#05070B] px-3 py-2 text-xs text-sky-600 dark:text-sky-400 hover:border-sky-500"
                      >
                        <span className="truncate">
                          [{i + 1}] {src.title}
                        </span>
                        <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                      </a>
                    ))}
                  </div>
                )}
              </div>
            </>
          ) : (
            <div className="py-16 text-center text-sm text-slate-500">
              Run a query to inspect live research findings and verified links.
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
