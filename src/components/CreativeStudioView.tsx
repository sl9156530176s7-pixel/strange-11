import React, { useRef, useState } from 'react';
import {
  BookmarkPlus,
  Download,
  Image as ImageIcon,
  Layers,
  PenTool,
  Presentation,
  Sparkles,
  Upload,
} from 'lucide-react';
import type {
  CreativeProjectItem,
  NoteItem,
  ServiceCapabilities,
} from '../types/strange';
import { apiJson, downloadBlob } from '../utils/api';
import { MarkdownRenderer } from './MarkdownRenderer';

interface CreativeStudioViewProps {
  capabilities: ServiceCapabilities | null;
  creativeProjects: CreativeProjectItem[];
  onAddCreativeProject: (item: CreativeProjectItem) => void;
  onSaveNote: (note: NoteItem) => void;
}

type StudioKind = CreativeProjectItem['kind'] | 'raster_image';

export const CreativeStudioView: React.FC<CreativeStudioViewProps> = ({
  capabilities,
  creativeProjects,
  onAddCreativeProject,
  onSaveNote,
}) => {
  const [kind, setKind] = useState<StudioKind>('logo');
  const [prompt, setPrompt] = useState('');
  const [uploadedDataUrl, setUploadedDataUrl] = useState<string>('');
  const [uploadedMime, setUploadedMime] = useState<string>('image/png');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [activeResult, setActiveResult] = useState<CreativeProjectItem | null>(
    creativeProjects[0] || null
  );
  const [savedToast, setSavedToast] = useState(false);

  const imgInputRef = useRef<HTMLInputElement | null>(null);

  const handleImagePick = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadedMime(file.type || 'image/png');
    const reader = new FileReader();
    reader.onload = () => setUploadedDataUrl(String(reader.result || ''));
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (kind === 'vision' && !uploadedDataUrl) {
      setError('Upload an image first to run Image Understanding.');
      return;
    }
    if (kind !== 'vision' && !prompt.trim()) return;

    setBusy(true);
    setError(null);
    setSavedToast(false);

    try {
      const res = await apiJson<{
        title?: string;
        outputText: string;
        svgMarkup?: string;
        imageDataUrl?: string;
      }>('/api/creative/generate', {
        method: 'POST',
        body: JSON.stringify({
          kind,
          prompt: prompt.trim() || 'Analyze this image thoroughly.',
          imageBase64: kind === 'vision' ? uploadedDataUrl : undefined,
          imageMime: kind === 'vision' ? uploadedMime : undefined,
        }),
      });

      const project: CreativeProjectItem = {
        id: `crt_${Date.now()}`,
        kind: kind === 'raster_image' ? 'poster' : kind,
        title: res.title || `${kind.toUpperCase()}: ${prompt.slice(0, 42) || 'Asset'}`,
        prompt: prompt.trim(),
        outputText: res.outputText,
        svgMarkup: res.svgMarkup,
        imageDataUrl: res.imageDataUrl,
        createdAt: new Date().toISOString(),
      };
      setActiveResult(project);
      onAddCreativeProject(project);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Creative generation failed');
    } finally {
      setBusy(false);
    }
  };

  const renderSafeSvgImg = (svgMarkup: string) => {
    const encoded = `data:image/svg+xml;utf8,${encodeURIComponent(svgMarkup)}`;
    return (
      <img
        src={encoded}
        alt="Generated SVG Concept"
        className="max-h-80 w-full rounded-lg border border-slate-200 dark:border-slate-800 bg-[#050912] object-contain p-3"
      />
    );
  };

  return (
    <div className="flex h-full flex-col gap-5 p-6 overflow-y-auto">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 dark:border-slate-800/80 pb-4">
        <div>
          <h2 className="font-display text-2xl font-semibold text-slate-900 dark:text-white">
            Creative &amp; Image Studio
          </h2>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Vision image understanding, SVG brand concepts (Logos, Banners, Posters, Thumbnails), creative writing, and presentations.
          </p>
        </div>

        <span className="text-xs text-slate-500">
          {capabilities?.rasterImageConfigured
            ? 'Raster Image API: Configured'
            : 'Raster Image API: Unconfigured (SVG Vector & Vision Active)'}
        </span>
      </div>

      {/* Mode Switcher */}
      <div className="flex flex-wrap gap-1.5">
        {(
          [
            { id: 'logo', label: 'SVG Logo', icon: <PenTool className="h-3.5 w-3.5" /> },
            { id: 'banner', label: 'Banner SVG', icon: <Layers className="h-3.5 w-3.5" /> },
            { id: 'poster', label: 'Poster SVG', icon: <Layers className="h-3.5 w-3.5" /> },
            { id: 'thumbnail', label: 'Thumbnail SVG', icon: <ImageIcon className="h-3.5 w-3.5" /> },
            { id: 'vision', label: 'Image Understanding', icon: <ImageIcon className="h-3.5 w-3.5" /> },
            { id: 'writing', label: 'Creative Writing', icon: <Sparkles className="h-3.5 w-3.5" /> },
            { id: 'story', label: 'Story', icon: <Sparkles className="h-3.5 w-3.5" /> },
            { id: 'presentation', label: 'Presentation Deck', icon: <Presentation className="h-3.5 w-3.5" /> },
          ] as const
        ).map((m) => (
          <button
            key={m.id}
            type="button"
            onClick={() => setKind(m.id)}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
              kind === m.id
                ? 'bg-blue-600 text-white'
                : 'border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#080D18] text-slate-600 dark:text-slate-300 hover:border-cyan-500/50'
            }`}
          >
            {m.icon}
            <span>{m.label}</span>
          </button>
        ))}

        {capabilities?.rasterImageConfigured && (
          <button
            type="button"
            onClick={() => setKind('raster_image')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
              kind === 'raster_image'
                ? 'bg-blue-600 text-white'
                : 'border border-cyan-500/40 bg-cyan-500/10 text-cyan-400'
            }`}
          >
            <ImageIcon className="h-3.5 w-3.5" />
            <span>Raster Image</span>
          </button>
        )}
      </div>

      {/* Input Form */}
      <form onSubmit={handleGenerate} className="space-y-3">
        {kind === 'vision' && (
          <div className="flex flex-wrap items-center gap-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#080D18] p-3">
            <input
              ref={imgInputRef}
              type="file"
              accept="image/*"
              onChange={handleImagePick}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => imgInputRef.current?.click()}
              className="inline-flex items-center gap-2 rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-1.5 text-xs font-medium"
            >
              <Upload className="h-3.5 w-3.5" />
              <span>{uploadedDataUrl ? 'Change Image' : 'Upload Image for Vision'}</span>
            </button>
            {uploadedDataUrl && (
              <img
                src={uploadedDataUrl}
                alt="Selected upload"
                className="h-14 rounded border border-slate-700 object-contain"
              />
            )}
          </div>
        )}

        <div className="flex flex-wrap items-center gap-3">
          <input
            type="text"
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            placeholder={
              kind === 'vision'
                ? 'Optional question about the uploaded image...'
                : `Describe the ${kind} concept, style, theme, or topic...`
            }
            className="flex-1 min-w-[240px] rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0A0F1A] px-4 py-2.5 text-sm text-slate-900 dark:text-slate-100 focus:border-cyan-500 focus:outline-none"
          />
          <button
            type="submit"
            disabled={busy || (kind !== 'vision' && !prompt.trim())}
            className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-5 py-2.5 text-sm font-medium text-white hover:bg-blue-500 disabled:opacity-50 whitespace-nowrap"
          >
            <Sparkles className="h-4 w-4" />
            <span>{busy ? 'Creating...' : 'Generate'}</span>
          </button>
        </div>
      </form>

      {error && (
        <div className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-4 py-2.5 text-xs text-rose-400">
          {error}
        </div>
      )}

      {/* Workspace Split: Output Preview + Creative History */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 flex-1 min-h-0">
        <div className="lg:col-span-8 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#080D18] p-5 space-y-4 overflow-y-auto">
          {!activeResult ? (
            <div className="py-16 text-center text-sm text-slate-500">
              Generate an SVG design concept, analyze an image, or create a story or slide deck above.
            </div>
          ) : (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 dark:border-slate-800 pb-3">
                <h3 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                  {activeResult.title}
                </h3>
                <div className="flex items-center gap-2">
                  {activeResult.svgMarkup && (
                    <button
                      type="button"
                      onClick={() =>
                        downloadBlob(
                          `${activeResult.title.replace(/\s+/g, '_')}.svg`,
                          activeResult.svgMarkup || '',
                          'image/svg+xml'
                        )
                      }
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-1 text-xs hover:bg-slate-100 dark:hover:bg-slate-800"
                    >
                      <Download className="h-3.5 w-3.5" />
                      <span>Download SVG</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      onSaveNote({
                        id: `note_${Date.now()}`,
                        title: `Creative: ${activeResult.title}`,
                        content: activeResult.outputText,
                        tags: ['creative', activeResult.kind],
                        updatedAt: new Date().toISOString(),
                      });
                      setSavedToast(true);
                    }}
                    className="inline-flex items-center gap-1 rounded-lg bg-cyan-600 px-3 py-1 text-xs font-medium text-white hover:bg-cyan-500"
                  >
                    <BookmarkPlus className="h-3.5 w-3.5" />
                    <span>{savedToast ? 'Saved' : 'Save to Notes'}</span>
                  </button>
                </div>
              </div>

              {activeResult.imageDataUrl && (
                <img
                  src={activeResult.imageDataUrl}
                  alt={activeResult.title}
                  className="max-h-96 mx-auto rounded-lg border border-slate-800 object-contain"
                />
              )}

              {activeResult.svgMarkup && renderSafeSvgImg(activeResult.svgMarkup)}

              {activeResult.outputText && <MarkdownRenderer content={activeResult.outputText} />}
            </>
          )}
        </div>

        <aside className="lg:col-span-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#080D18] p-4 overflow-y-auto">
          <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-white mb-3">
            Creative Project History ({creativeProjects.length})
          </h3>
          {creativeProjects.length === 0 ? (
            <p className="text-xs text-slate-500">No saved creative assets yet.</p>
          ) : (
            <div className="space-y-2">
              {creativeProjects.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveResult(item)}
                  className={`w-full rounded-lg border p-3 text-left transition-colors ${
                    activeResult?.id === item.id
                      ? 'border-cyan-500/50 bg-blue-50/60 dark:bg-blue-950/30'
                      : 'border-slate-100 dark:border-slate-800/80 hover:border-cyan-500/40'
                  }`}
                >
                  <p className="truncate text-xs font-medium text-slate-900 dark:text-slate-100">
                    {item.title}
                  </p>
                  <p className="mt-1 text-[11px] text-slate-500 uppercase">
                    {item.kind} · {new Date(item.createdAt).toLocaleDateString()}
                  </p>
                </button>
              ))}
            </div>
          )}
        </aside>
      </div>
    </div>
  );
};
