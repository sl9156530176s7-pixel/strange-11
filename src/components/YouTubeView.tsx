import React, { useMemo, useState } from 'react';
import {
  BookmarkPlus,
  ExternalLink,
  FolderHeart,
  GitCompare,
  GraduationCap,
  Play,
  Search,
  Sparkles,
  Trash2,
  Youtube,
} from 'lucide-react';
import type {
  NoteItem,
  SavedVideoCollection,
  YouTubeAnalysisResult,
  YouTubeVideoResult,
} from '../types/strange';
import { apiJson } from '../utils/api';
import { MarkdownRenderer } from './MarkdownRenderer';

interface YouTubeViewProps {
  onSaveNote: (note: NoteItem) => void;
  videoCollections?: SavedVideoCollection[];
  onVideoCollectionsChange?: (next: SavedVideoCollection[]) => void;
}

export const YouTubeView: React.FC<YouTubeViewProps> = ({
  onSaveNote,
  videoCollections = [],
  onVideoCollectionsChange,
}) => {
  const [collectionName, setCollectionName] = useState('');
  const [query, setQuery] = useState('');
  const [filterText, setFilterText] = useState('');
  const [searching, setSearching] = useState(false);
  const [videos, setVideos] = useState<YouTubeVideoResult[]>([]);
  const [providerNote, setProviderNote] = useState('');
  const [selectedVideo, setSelectedVideo] = useState<YouTubeVideoResult | null>(null);
  const [compareIds, setCompareIds] = useState<string[]>([]);
  const [comparisonMarkdown, setComparisonMarkdown] = useState('');
  const [question, setQuestion] = useState('');
  const [analyzing, setAnalyzing] = useState(false);
  const [analysis, setAnalysis] = useState<YouTubeAnalysisResult | null>(null);
  const [savedNotice, setSavedNotice] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const filteredVideos = useMemo(() => {
    const f = filterText.trim().toLowerCase();
    if (!f) return videos;
    return videos.filter(
      (v) =>
        v.title.toLowerCase().includes(f) || v.channel.toLowerCase().includes(f)
    );
  }, [videos, filterText]);

  const topicChips = useMemo(() => {
    const stop = new Set(['the', 'and', 'for', 'with', 'how', 'from', 'that', 'this', 'your', 'into', 'guide', 'tutorial']);
    const counts = new Map<string, number>();
    videos.forEach((v) => {
      v.title
        .toLowerCase()
        .replace(/[^a-z0-9\s]/g, ' ')
        .split(/\s+/)
        .filter((w) => w.length >= 4 && !stop.has(w))
        .forEach((w) => counts.set(w, (counts.get(w) || 0) + 1));
    });
    return Array.from(counts.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 6)
      .map(([word]) => word);
  }, [videos]);

  const handleSaveCollection = () => {
    if (!onVideoCollectionsChange || videos.length === 0) return;
    const selected =
      compareIds.length > 0 ? videos.filter((v) => compareIds.includes(v.id)) : videos.slice(0, 6);
    const title = collectionName.trim() || query.trim() || 'Saved Video Study Set';
    const next: SavedVideoCollection = {
      id: `vcol_${Date.now()}`,
      name: title,
      videos: selected,
      createdAt: new Date().toISOString(),
    };
    onVideoCollectionsChange([next, ...videoCollections]);
    setCollectionName('');
  };

  const handleSearch = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!query.trim()) return;
    setSearching(true);
    setError(null);
    setAnalysis(null);
    setComparisonMarkdown('');
    setCompareIds([]);

    try {
      const res = await apiJson<{ videos: YouTubeVideoResult[]; providerNote: string }>(
        '/api/research/youtube/search',
        {
          method: 'POST',
          body: JSON.stringify({ query: query.trim() }),
        }
      );
      setVideos(res.videos);
      setProviderNote(res.providerNote);
      if (res.videos.length > 0) {
        setSelectedVideo(res.videos[0]);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'YouTube search failed');
    } finally {
      setSearching(false);
    }
  };

  const handleAnalyze = async (customQuestion?: string) => {
    if (!selectedVideo) return;
    setAnalyzing(true);
    setError(null);
    setSavedNotice(false);
    setComparisonMarkdown('');
    try {
      const res = await apiJson<YouTubeAnalysisResult>('/api/research/youtube/analyze', {
        method: 'POST',
        body: JSON.stringify({
          videoId: selectedVideo.id,
          title: selectedVideo.title,
          channel: selectedVideo.channel,
          question: customQuestion,
        }),
      });
      setAnalysis(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Video analysis failed');
    } finally {
      setAnalyzing(false);
    }
  };

  const handleCompareSelected = async () => {
    const selected = videos.filter((v) => compareIds.includes(v.id));
    if (selected.length < 2) return;
    setAnalyzing(true);
    setError(null);
    setAnalysis(null);
    try {
      const res = await apiJson<{ comparisonMarkdown: string }>(
        '/api/research/youtube/compare',
        {
          method: 'POST',
          body: JSON.stringify({
            videos: selected.map((v) => ({ id: v.id, title: v.title, channel: v.channel })),
          }),
        }
      );
      setComparisonMarkdown(res.comparisonMarkdown);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Video comparison failed');
    } finally {
      setAnalyzing(false);
    }
  };

  const handleLearningPlaylist = () => {
    if (filteredVideos.length === 0) return;
    const checklist = filteredVideos
      .map(
        (v, i) =>
          `${i + 1}. **[${v.title}](${v.url})** — *${v.channel}*`
      )
      .join('\n');
    onSaveNote({
      id: `note_${Date.now()}`,
      title: `Learning Playlist: ${query || 'YouTube Study Path'}`,
      content: `# Structured Learning List\n\nTopic: **${query}**\n\n${checklist}`,
      tags: ['youtube', 'learning-list'],
      updatedAt: new Date().toISOString(),
    });
    setSavedNotice(true);
  };

  const handleSaveAsNote = () => {
    if (!analysis && !comparisonMarkdown) return;
    onSaveNote({
      id: `note_${Date.now()}`,
      title: analysis
        ? `YouTube Notes: ${analysis.title}`
        : `YouTube Video Comparison: ${query}`,
      content: analysis ? analysis.notesMarkdown : comparisonMarkdown,
      tags: ['youtube', 'research'],
      updatedAt: new Date().toISOString(),
    });
    setSavedNotice(true);
  };

  return (
    <div className="flex h-full flex-col gap-5 p-6 overflow-y-auto">
      <div className="border-b border-slate-200 dark:border-slate-800/80 pb-4">
        <h2 className="font-display text-2xl font-semibold text-slate-900 dark:text-white">
          YouTube Intelligence Center
        </h2>
        <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
          Search verified YouTube videos, watch inline, filter results, compare multiple videos, extract accessible transcripts, and save study lists.
        </p>
      </div>

      <form onSubmit={handleSearch} className="flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[240px]">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder='e.g. "Game development in Unreal Engine 5" or "Transformer architecture explained"'
            className="w-full rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0A0F1A] pl-10 pr-4 py-2.5 text-sm text-slate-900 dark:text-slate-100 focus:border-cyan-500 focus:outline-none"
          />
        </div>
        <button
          type="submit"
          disabled={searching || !query.trim()}
          className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-5 py-2.5 text-sm font-medium text-white hover:bg-blue-500 disabled:opacity-50 whitespace-nowrap"
        >
          <Youtube className="h-4 w-4" />
          <span>{searching ? 'Searching...' : 'Search YouTube'}</span>
        </button>
      </form>

      {error && (
        <div className="rounded-lg border border-red-500/40 bg-red-500/10 px-4 py-2.5 text-sm text-red-600 dark:text-red-300">
          {error}
        </div>
      )}

      {videos.length > 0 && (
        <div className="space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs text-slate-500 dark:text-slate-400">
                {providerNote} · {filteredVideos.length} shown
              </span>
              <input
                type="text"
                value={filterText}
                onChange={(e) => setFilterText(e.target.value)}
                placeholder="Filter title or channel..."
                className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0A0F1A] px-3 py-1.5 text-xs focus:border-cyan-500 focus:outline-none"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleLearningPlaylist}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap"
              >
                <GraduationCap className="h-3.5 w-3.5 text-cyan-500" />
                <span>Save Topic Learning List</span>
              </button>

              <button
                type="button"
                disabled={analyzing || compareIds.length < 2}
                onClick={handleCompareSelected}
                className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 dark:bg-slate-800 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-700 disabled:opacity-40 whitespace-nowrap"
              >
                <GitCompare className="h-3.5 w-3.5" />
                <span>Compare Selected ({compareIds.length})</span>
              </button>

              {onVideoCollectionsChange && (
                <div className="flex items-center gap-1.5">
                  <input
                    type="text"
                    value={collectionName}
                    onChange={(e) => setCollectionName(e.target.value)}
                    placeholder="Collection name..."
                    className="w-36 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0A0F1A] px-2.5 py-1.5 text-xs focus:border-cyan-500 focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={handleSaveCollection}
                    className="inline-flex items-center gap-1 rounded-lg border border-cyan-500/40 bg-cyan-500/10 px-2.5 py-1.5 text-xs font-medium text-cyan-400 hover:bg-cyan-500/20 whitespace-nowrap"
                  >
                    <FolderHeart className="h-3.5 w-3.5" />
                    <span>Save Set</span>
                  </button>
                </div>
              )}
            </div>
          </div>

          {topicChips.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5 text-xs">
              <span className="text-slate-500">Topics:</span>
              {topicChips.map((chip) => (
                <button
                  key={chip}
                  type="button"
                  onClick={() => setFilterText(filterText === chip ? '' : chip)}
                  className={`rounded-md border px-2 py-0.5 transition-colors ${
                    filterText === chip
                      ? 'border-cyan-500 bg-cyan-500/15 text-cyan-400'
                      : 'border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:border-cyan-500/50'
                  }`}
                >
                  {chip}
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {videoCollections.length > 0 && (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0A0F1A] p-3.5">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-semibold text-slate-700 dark:text-slate-200 flex items-center gap-1.5">
              <FolderHeart className="h-3.5 w-3.5 text-cyan-500" />
              <span>Saved Video Collections ({videoCollections.length})</span>
            </span>
          </div>
          <div className="flex flex-wrap gap-2">
            {videoCollections.map((col) => (
              <div
                key={col.id}
                className="inline-flex items-center gap-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#060911] px-3 py-1.5 text-xs"
              >
                <button
                  type="button"
                  onClick={() => {
                    setVideos(col.videos);
                    setProviderNote(`Saved Collection: ${col.name}`);
                    if (col.videos[0]) setSelectedVideo(col.videos[0]);
                  }}
                  className="font-medium text-cyan-600 dark:text-cyan-400 hover:underline"
                >
                  {col.name} ({col.videos.length})
                </button>
                {onVideoCollectionsChange && (
                  <button
                    type="button"
                    aria-label={`Remove ${col.name}`}
                    onClick={() =>
                      onVideoCollectionsChange(videoCollections.filter((c) => c.id !== col.id))
                    }
                    className="text-slate-400 hover:text-rose-500"
                  >
                    <Trash2 className="h-3 w-3" />
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 flex-1 min-h-0">
        {/* Video Results List */}
        <div className="lg:col-span-5 space-y-3 overflow-y-auto pr-1">
          {filteredVideos.length === 0 && !searching ? (
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0A0F1A] p-8 text-center">
              <Youtube className="h-9 w-9 text-slate-400 mx-auto mb-2" />
              <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
                Enter a topic above to research videos
              </p>
              <p className="mt-1 text-xs text-slate-500">
                Select checkboxes on 2+ videos to run transcript comparison.
              </p>
            </div>
          ) : (
            filteredVideos.map((v) => {
              const checked = compareIds.includes(v.id);
              return (
                <div
                  key={v.id}
                  onClick={() => {
                    setSelectedVideo(v);
                    setAnalysis(null);
                    setComparisonMarkdown('');
                    setSavedNotice(false);
                  }}
                  className={`flex gap-3 rounded-xl border p-3 cursor-pointer transition-colors ${
                    selectedVideo?.id === v.id
                      ? 'border-cyan-500/60 bg-blue-50/70 dark:bg-blue-950/30'
                      : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0A0F1A] hover:border-slate-300 dark:hover:border-slate-700'
                  }`}
                >
                  <div
                    className="pt-1 shrink-0"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <input
                      type="checkbox"
                      aria-label={`Select ${v.title} for comparison`}
                      checked={checked}
                      onChange={() =>
                        setCompareIds((prev) =>
                          checked ? prev.filter((x) => x !== v.id) : [...prev, v.id].slice(0, 4)
                        )
                      }
                      className="accent-cyan-500"
                    />
                  </div>
                  <div className="relative h-20 w-32 shrink-0 overflow-hidden rounded-lg bg-slate-900">
                    <img
                      src={v.thumbnail}
                      alt={v.title}
                      referrerPolicy="no-referrer"
                      className="h-full w-full object-cover"
                    />
                    <div className="absolute inset-0 flex items-center justify-center bg-black/30">
                      <Play className="h-5 w-5 text-white" />
                    </div>
                  </div>
                  <div className="min-w-0 flex-1">
                    <h4 className="line-clamp-2 text-sm font-medium text-slate-900 dark:text-slate-100">
                      {v.title}
                    </h4>
                    <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 truncate">
                      {v.channel}
                    </p>
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Selected Video Player & Transcript Intelligence */}
        <div className="lg:col-span-7 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0A0F1A] p-5 flex flex-col gap-4 overflow-y-auto">
          {!selectedVideo ? (
            <div className="flex flex-1 items-center justify-center text-sm text-slate-500">
              Select a video result to open player and analyze transcript.
            </div>
          ) : (
            <>
              <div className="aspect-video w-full overflow-hidden rounded-lg bg-black border border-slate-800">
                <iframe
                  src={`https://www.youtube.com/embed/${selectedVideo.id}`}
                  title={selectedVideo.title}
                  allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                  allowFullScreen
                  className="h-full w-full"
                />
              </div>

              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h3 className="font-display text-lg font-semibold text-slate-900 dark:text-white">
                    {selectedVideo.title}
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    {selectedVideo.channel}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <a
                    href={selectedVideo.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                    <span>Open on YouTube</span>
                  </a>
                  <button
                    type="button"
                    disabled={analyzing}
                    onClick={() => handleAnalyze()}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-blue-500 disabled:opacity-50 whitespace-nowrap"
                  >
                    <Sparkles className="h-3.5 w-3.5" />
                    <span>{analyzing ? 'Analyzing...' : 'Summarize & Study Notes'}</span>
                  </button>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <input
                  type="text"
                  value={question}
                  onChange={(e) => setQuestion(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && question.trim()) {
                      void handleAnalyze(question.trim());
                    }
                  }}
                  placeholder="Ask a question about this video's transcript..."
                  className="flex-1 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#060911] px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:border-cyan-500 focus:outline-none"
                />
                <button
                  type="button"
                  disabled={analyzing || !question.trim()}
                  onClick={() => handleAnalyze(question.trim())}
                  className="rounded-lg bg-slate-900 dark:bg-slate-800 px-4 py-2 text-xs font-medium text-white hover:bg-slate-700 disabled:opacity-50"
                >
                  Ask
                </button>
              </div>

              {analysis && (
                <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#060911] p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 dark:border-slate-800 pb-2">
                    <span
                      className={`text-xs font-medium ${
                        analysis.transcriptAvailable
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : 'text-amber-600 dark:text-amber-400'
                      }`}
                    >
                      {analysis.transcriptAvailable
                        ? `Transcript-Based Analysis · ${analysis.transcriptSource}`
                        : `Metadata-Only Notice · ${analysis.transcriptSource}`}
                    </span>
                    <button
                      type="button"
                      onClick={handleSaveAsNote}
                      className="inline-flex items-center gap-1.5 rounded-md bg-cyan-600 px-3 py-1 text-xs font-medium text-white hover:bg-cyan-500"
                    >
                      <BookmarkPlus className="h-3.5 w-3.5" />
                      <span>{savedNotice ? 'Saved to Notes' : 'Save Study Notes'}</span>
                    </button>
                  </div>
                  <MarkdownRenderer content={analysis.summary} />
                </div>
              )}

              {comparisonMarkdown && (
                <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#060911] p-4 space-y-3">
                  <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-2">
                    <span className="text-xs font-semibold text-cyan-500">
                      Multi-Video Comparison
                    </span>
                    <button
                      type="button"
                      onClick={handleSaveAsNote}
                      className="inline-flex items-center gap-1.5 rounded-md bg-cyan-600 px-3 py-1 text-xs font-medium text-white hover:bg-cyan-500"
                    >
                      <BookmarkPlus className="h-3.5 w-3.5" />
                      <span>{savedNotice ? 'Saved' : 'Save Comparison'}</span>
                    </button>
                  </div>
                  <MarkdownRenderer content={comparisonMarkdown} />
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
};
