import React, { useState } from 'react';
import {
  Bookmark,
  BookmarkCheck,
  BookmarkPlus,
  Clock,
  Download,
  ExternalLink,
  Globe,
  Search,
  Trash2,
} from 'lucide-react';
import type {
  GroundingSource,
  LanguageCode,
  NoteItem,
  ResearchHistoryItem,
  ResearchLevel,
  SavedSourceItem,
} from '../types/strange';
import { apiJson, downloadBlob } from '../utils/api';
import { MarkdownRenderer } from './MarkdownRenderer';

interface ResearchViewProps {
  language: LanguageCode;
  researchHistory: ResearchHistoryItem[];
  savedSources: SavedSourceItem[];
  onAddResearchHistory: (item: ResearchHistoryItem) => void;
  onSaveSource: (source: SavedSourceItem) => void;
  onRemoveSavedSource: (id: string) => void;
  onSaveNote: (note: NoteItem) => void;
}

export const ResearchView: React.FC<ResearchViewProps> = ({
  language,
  researchHistory,
  savedSources,
  onAddResearchHistory,
  onSaveSource,
  onRemoveSavedSource,
  onSaveNote,
}) => {
  const [query, setQuery] = useState('');
  const [urlsInput, setUrlsInput] = useState('');
  const [level, setLevel] = useState<ResearchLevel>('standard');
  const [loading, setLoading] = useState(false);
  const [report, setReport] = useState(researchHistory[0]?.reportMarkdown || '');
  const [sources, setSources] = useState<GroundingSource[]>(researchHistory[0]?.sources || []);
  const [subtopics, setSubtopics] = useState<string[]>(researchHistory[0]?.subtopics || []);
  const [activeQueryLabel, setActiveQueryLabel] = useState(researchHistory[0]?.query || '');
  const [sideTab, setSideTab] = useState<'sources' | 'history' | 'saved'>('sources');
  const [savedNotice, setSavedNotice] = useState(false);
  const [exportingFmt, setExportingFmt] = useState<'pdf' | 'docx' | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleResearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!query.trim()) return;
    setLoading(true);
    setError(null);
    setSavedNotice(false);

    const urls = urlsInput
      .split(/[\n,]+/)
      .map((u) => u.trim())
      .filter((u) => u.startsWith('http://') || u.startsWith('https://'));

    try {
      const res = await apiJson<{
        reportMarkdown: string;
        sources: GroundingSource[];
        subtopics?: string[];
      }>('/api/research/web', {
        method: 'POST',
        body: JSON.stringify({
          query: query.trim(),
          urls,
          language,
          level,
        }),
      });
      setReport(res.reportMarkdown);
      setSources(res.sources);
      setSubtopics(res.subtopics || []);
      setActiveQueryLabel(query.trim());
      setSideTab('sources');

      onAddResearchHistory({
        id: `res_${Date.now()}`,
        query: query.trim(),
        level,
        reportMarkdown: res.reportMarkdown,
        sources: res.sources,
        subtopics: res.subtopics,
        createdAt: new Date().toISOString(),
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Internet research failed');
    } finally {
      setLoading(false);
    }
  };

  const handleExportMd = () => {
    const sourceSection =
      sources.length > 0
        ? `\n\n## Verified Sources\n${sources.map((s) => `- [${s.title}](${s.uri})`).join('\n')}`
        : '';
    downloadBlob(
      `strange11-research-${Date.now()}.md`,
      `# Research Report: ${activeQueryLabel || query}\n\n${report}${sourceSection}`,
      'text/markdown; charset=utf-8'
    );
  };

  const handleExportBinary = async (fmt: 'pdf' | 'docx') => {
    if (!report) return;
    setExportingFmt(fmt);
    try {
      const sourceSection =
        sources.length > 0
          ? `\n\n## Verified Sources\n${sources.map((s) => `- ${s.title} (${s.uri})`).join('\n')}`
          : '';
      const resp = await fetch('/api/files/generate-report', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: `Research: ${activeQueryLabel || query || 'Report'}`,
          format: fmt,
          content: `${report}${sourceSection}`,
        }),
      });
      if (!resp.ok) throw new Error('Export failed');
      const blob = await resp.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `strange11-research-${Date.now()}.${fmt}`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Document export failed');
    } finally {
      setExportingFmt(null);
    }
  };

  const handleSaveNote = () => {
    if (!report) return;
    onSaveNote({
      id: `note_${Date.now()}`,
      title: `Web Research: ${(activeQueryLabel || query).slice(0, 60)}`,
      content: `${report}\n\n### Sources\n${sources.map((s) => `- [${s.title}](${s.uri})`).join('\n')}`,
      tags: ['research', 'web'],
      updatedAt: new Date().toISOString(),
    });
    setSavedNotice(true);
  };

  const reliabilityLabel = (tier?: GroundingSource['reliabilityTier']) => {
    if (tier === 'official_or_academic') return 'Official / Academic Domain';
    if (tier === 'reputable_news_or_docs') return 'Established Reference / Docs';
    return 'General Web Source';
  };

  return (
    <div className="flex h-full flex-col gap-5 p-6 overflow-y-auto">
      <div className="border-b border-slate-200 dark:border-slate-800/80 pb-4">
        <h2 className="font-display text-2xl font-semibold text-slate-900 dark:text-white">
          AI Web Research Engine
        </h2>
        <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
          Quick, Standard, or Deep live search with subtopic synthesis, domain-tier tagging, and PDF/DOCX/MD exports.
        </p>
      </div>

      <form onSubmit={handleResearch} className="space-y-3">
        <div className="flex flex-wrap items-center gap-3">
          <div className="relative flex-1 min-w-[240px]">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Enter research topic, fact comparison, or deep analysis query..."
              className="w-full rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0A0F1A] pl-10 pr-4 py-2.5 text-sm text-slate-900 dark:text-slate-100 focus:border-cyan-500 focus:outline-none"
            />
          </div>

          <select
            aria-label="Research Depth Level"
            value={level}
            onChange={(e) => setLevel(e.target.value as ResearchLevel)}
            className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0A0F1A] px-3 py-2.5 text-xs font-medium text-slate-700 dark:text-slate-200"
          >
            <option value="quick">Level: Quick Research</option>
            <option value="standard">Level: Standard Research</option>
            <option value="deep">Level: Deep Research</option>
          </select>

          <button
            type="submit"
            disabled={loading || !query.trim()}
            className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-5 py-2.5 text-sm font-medium text-white hover:bg-blue-500 disabled:opacity-50 whitespace-nowrap"
          >
            <Globe className="h-4 w-4" />
            <span>{loading ? 'Researching...' : 'Run Research'}</span>
          </button>
        </div>

        <input
          type="text"
          value={urlsInput}
          onChange={(e) => setUrlsInput(e.target.value)}
          placeholder="Optional specific public URLs to inspect & compare (comma-separated, e.g. https://example.com)"
          className="w-full rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0A0F1A] px-3.5 py-2 text-xs text-slate-700 dark:text-slate-300 focus:border-cyan-500 focus:outline-none"
        />
      </form>

      {error && (
        <div className="rounded-lg border border-red-500/40 bg-red-500/10 px-4 py-2.5 text-sm text-red-600 dark:text-red-300">
          {error}
        </div>
      )}

      {loading && (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0A0F1A] p-5 space-y-2">
          <p className="text-sm font-medium text-cyan-600 dark:text-cyan-300">
            Running {level} web research pipeline...
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            1. Expanding subtopics · 2. Live Search &amp; URL Context retrieval · 3. Cross-checking conflicting claims &amp; domain tiers
          </p>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 flex-1 min-h-0">
        <div className="lg:col-span-8 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0A0F1A] p-5 space-y-4 overflow-y-auto">
          {!report && !loading ? (
            <div className="py-16 text-center text-sm text-slate-500">
              Submit a research topic or select a past report from History on the right.
            </div>
          ) : (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 dark:border-slate-800 pb-3">
                <h3 className="font-display text-base font-semibold text-slate-900 dark:text-white truncate">
                  {activeQueryLabel || 'Research Synthesis'}
                </h3>
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={handleSaveNote}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap"
                  >
                    <BookmarkPlus className="h-3.5 w-3.5" />
                    <span>{savedNotice ? 'Saved' : 'Save Note'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleExportMd}
                    className="inline-flex items-center gap-1 rounded-lg bg-slate-900 dark:bg-slate-800 px-2.5 py-1.5 text-xs font-medium text-white hover:bg-slate-700 whitespace-nowrap"
                  >
                    <Download className="h-3.5 w-3.5" />
                    <span>.MD</span>
                  </button>
                  <button
                    type="button"
                    disabled={exportingFmt === 'pdf'}
                    onClick={() => void handleExportBinary('pdf')}
                    className="inline-flex items-center gap-1 rounded-lg bg-slate-900 dark:bg-slate-800 px-2.5 py-1.5 text-xs font-medium text-white hover:bg-slate-700 disabled:opacity-50 whitespace-nowrap"
                  >
                    <Download className="h-3.5 w-3.5" />
                    <span>{exportingFmt === 'pdf' ? '...' : '.PDF'}</span>
                  </button>
                  <button
                    type="button"
                    disabled={exportingFmt === 'docx'}
                    onClick={() => void handleExportBinary('docx')}
                    className="inline-flex items-center gap-1 rounded-lg bg-slate-900 dark:bg-slate-800 px-2.5 py-1.5 text-xs font-medium text-white hover:bg-slate-700 disabled:opacity-50 whitespace-nowrap"
                  >
                    <Download className="h-3.5 w-3.5" />
                    <span>{exportingFmt === 'docx' ? '...' : '.DOCX'}</span>
                  </button>
                </div>
              </div>

              {subtopics.length > 0 && (
                <div className="border-b border-slate-200 dark:border-slate-800/70 pb-3 text-xs text-slate-500">
                  <span className="font-medium text-slate-700 dark:text-slate-300">Sections: </span>
                  {subtopics.join(' · ')}
                </div>
              )}

              <MarkdownRenderer content={report} />
            </>
          )}
        </div>

        {/* Right Rail: Sources, History, Saved Sources */}
        <div className="lg:col-span-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0A0F1A] flex flex-col overflow-hidden">
          <div className="flex border-b border-slate-200 dark:border-slate-800 text-xs font-medium">
            <button
              type="button"
              onClick={() => setSideTab('sources')}
              className={`flex-1 py-2.5 ${
                sideTab === 'sources'
                  ? 'border-b-2 border-cyan-500 text-cyan-500'
                  : 'text-slate-500'
              }`}
            >
              Sources ({sources.length})
            </button>
            <button
              type="button"
              onClick={() => setSideTab('history')}
              className={`flex-1 py-2.5 ${
                sideTab === 'history'
                  ? 'border-b-2 border-cyan-500 text-cyan-500'
                  : 'text-slate-500'
              }`}
            >
              History ({researchHistory.length})
            </button>
            <button
              type="button"
              onClick={() => setSideTab('saved')}
              className={`flex-1 py-2.5 ${
                sideTab === 'saved'
                  ? 'border-b-2 border-cyan-500 text-cyan-500'
                  : 'text-slate-500'
              }`}
            >
              Saved ({savedSources.length})
            </button>
          </div>

          <div className="flex-1 overflow-y-auto p-4">
            {sideTab === 'sources' && (
              sources.length === 0 ? (
                <p className="text-xs text-slate-500">No external URLs returned yet.</p>
              ) : (
                <ul className="space-y-2.5">
                  {sources.map((src, i) => {
                    const isSaved = savedSources.some((s) => s.uri === src.uri);
                    return (
                      <li
                        key={src.uri + i}
                        className="rounded-lg border border-slate-100 dark:border-slate-800/80 p-2.5"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <a
                            href={src.uri}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="flex items-start gap-1.5 text-xs font-medium text-blue-600 dark:text-cyan-400 hover:underline min-w-0"
                          >
                            <span className="line-clamp-2">{src.title}</span>
                            <ExternalLink className="h-3.5 w-3.5 shrink-0 mt-0.5" />
                          </a>
                          <button
                            type="button"
                            disabled={isSaved}
                            onClick={() =>
                              onSaveSource({
                                id: `src_${Date.now()}_${i}`,
                                title: src.title,
                                uri: src.uri,
                                topic: activeQueryLabel || 'Web Research',
                                savedAt: new Date().toISOString(),
                              })
                            }
                            aria-label="Bookmark source"
                            className="shrink-0 text-slate-400 hover:text-cyan-400 disabled:text-cyan-500"
                          >
                            {isSaved ? (
                              <BookmarkCheck className="h-3.5 w-3.5" />
                            ) : (
                              <Bookmark className="h-3.5 w-3.5" />
                            )}
                          </button>
                        </div>
                        <p className="mt-1 truncate text-[11px] text-slate-500 font-mono">
                          {src.uri}
                        </p>
                        <p className="mt-0.5 text-[10px] text-slate-400">
                          {reliabilityLabel(src.reliabilityTier)}
                        </p>
                      </li>
                    );
                  })}
                </ul>
              )
            )}

            {sideTab === 'history' && (
              researchHistory.length === 0 ? (
                <p className="text-xs text-slate-500">No saved research runs yet.</p>
              ) : (
                <div className="space-y-2">
                  {researchHistory.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        setReport(item.reportMarkdown);
                        setSources(item.sources);
                        setActiveQueryLabel(item.query);
                      }}
                      className="w-full rounded-lg border border-slate-100 dark:border-slate-800/80 p-3 text-left hover:border-cyan-500/40 transition-colors"
                    >
                      <p className="truncate text-xs font-medium text-slate-900 dark:text-slate-100">
                        {item.query}
                      </p>
                      <div className="mt-1 flex items-center gap-2 text-[11px] text-slate-500">
                        <Clock className="h-3 w-3" />
                        <span className="capitalize">{item.level}</span>
                        <span>·</span>
                        <span>{item.sources.length} sources</span>
                      </div>
                    </button>
                  ))}
                </div>
              )
            )}

            {sideTab === 'saved' && (
              savedSources.length === 0 ? (
                <p className="text-xs text-slate-500">No bookmarked sources yet.</p>
              ) : (
                <div className="space-y-2.5">
                  {savedSources.map((src) => (
                    <div
                      key={src.id}
                      className="flex items-start justify-between gap-2 rounded-lg border border-slate-100 dark:border-slate-800/80 p-2.5"
                    >
                      <div className="min-w-0 flex-1">
                        <a
                          href={src.uri}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-xs font-medium text-blue-600 dark:text-cyan-400 hover:underline line-clamp-2"
                        >
                          {src.title}
                        </a>
                        <p className="mt-0.5 truncate text-[11px] text-slate-500">
                          {src.topic}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => onRemoveSavedSource(src.id)}
                        aria-label="Remove saved source"
                        className="text-slate-400 hover:text-rose-500 shrink-0"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
