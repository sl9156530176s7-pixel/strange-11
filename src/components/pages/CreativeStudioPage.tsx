import React, { useEffect, useRef, useState } from 'react';
import { Download, Image as ImageIcon, Sparkles, Trash2, Upload, X } from 'lucide-react';
import { CreativeAsset } from '../../types/platform.ts';
import { apiFetch, fileToBase64 } from '../../services/apiClient.ts';

const PRESETS = [
  { id: 'general', label: 'General Image' },
  { id: 'poster', label: 'Poster' },
  { id: 'banner', label: 'Banner' },
  { id: 'logo', label: 'Logo Concept' },
  { id: 'thumbnail', label: 'Thumbnail' },
];

const RATIOS = ['1:1', '3:4', '4:3', '16:9', '9:16', '21:9'];
const STYLES = [
  'Photorealistic studio photography',
  'Minimalist architectural',
  'Editorial digital illustration',
  'Cinematic moody lighting',
  'Clean 3D product render',
  'Modern vector emblem',
];

export const CreativeStudioPage: React.FC = () => {
  const [assets, setAssets] = useState<CreativeAsset[]>([]);
  const [prompt, setPrompt] = useState('');
  const [preset, setPreset] = useState('general');
  const [style, setStyle] = useState(STYLES[0]);
  const [background, setBackground] = useState('');
  const [aspectRatio, setAspectRatio] = useState('1:1');
  const [model, setModel] = useState('gemini-3.1-flash-lite-image');
  const [sourceImage, setSourceImage] = useState<{
    name: string;
    mimeType: string;
    base64Data: string;
    previewUrl: string;
  } | null>(null);
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState('');

  const uploadRef = useRef<HTMLInputElement | null>(null);

  const loadAssets = async () => {
    const res = await apiFetch<{ assets: CreativeAsset[] }>('/api/creative/assets');
    setAssets(res.assets);
  };

  useEffect(() => {
    void loadAssets();
  }, []);

  const handleUploadSource = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const base64Data = await fileToBase64(file);
    const previewUrl = `data:${file.type};base64,${base64Data}`;
    setSourceImage({
      name: file.name,
      mimeType: file.type || 'image/png',
      base64Data,
      previewUrl,
    });
    e.target.value = '';
  };

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!prompt.trim() || generating) return;
    setGenerating(true);
    setError('');
    try {
      const res = await apiFetch<{ asset: CreativeAsset }>('/api/creative/generate', {
        method: 'POST',
        body: JSON.stringify({
          prompt: prompt.trim(),
          preset,
          style,
          background,
          aspectRatio,
          model,
          sourceImageBase64: sourceImage?.base64Data,
          sourceImageMimeType: sourceImage?.mimeType,
        }),
      });
      setAssets((prev) => [res.asset, ...prev]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Image generation failed.');
    } finally {
      setGenerating(false);
    }
  };

  const handleDelete = async (id: string) => {
    await apiFetch(`/api/creative/assets/${id}`, { method: 'DELETE' });
    setAssets((prev) => prev.filter((a) => a.id !== id));
  };

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 py-8 space-y-8">
      <div>
        <h2 className="font-display text-2xl font-bold text-slate-900 dark:text-white">
          Creative Studio
        </h2>
        <p className="text-sm text-slate-600 dark:text-slate-400">
          Generate original imagery, posters, banners, logo concepts, thumbnails, or edit uploaded images via server-connected image models.
        </p>
      </div>

      <form
        onSubmit={(e) => void handleGenerate(e)}
        className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B111E] p-5 space-y-4"
      >
        <div className="flex flex-wrap gap-1.5">
          {PRESETS.map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => setPreset(p.id)}
              className={`rounded-lg px-3 py-1.5 text-xs font-medium cursor-pointer ${
                preset === p.id
                  ? 'bg-blue-600 text-white'
                  : 'bg-slate-100 dark:bg-[#05070B] text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-800'
              }`}
            >
              {p.label}
            </button>
          ))}
        </div>

        <textarea
          value={prompt}
          onChange={(e) => setPrompt(e.target.value)}
          rows={3}
          placeholder={
            sourceImage
              ? 'Describe how to edit the uploaded image (e.g. Replace background with midnight alpine studio)...'
              : 'Describe the image, poster, logo concept, or scene you want to create...'
          }
          className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#05070B] p-3.5 text-sm text-slate-900 dark:text-white focus:outline-none focus:border-sky-500"
        />

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div>
            <label className="block text-xs text-slate-500 mb-1">Style</label>
            <select
              value={style}
              onChange={(e) => setStyle(e.target.value)}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#05070B] px-3 py-2 text-xs"
            >
              {STYLES.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs text-slate-500 mb-1">Aspect Ratio</label>
            <select
              value={aspectRatio}
              onChange={(e) => setAspectRatio(e.target.value)}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#05070B] px-3 py-2 text-xs"
            >
              {RATIOS.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs text-slate-500 mb-1">Model</label>
            <select
              value={model}
              onChange={(e) => setModel(e.target.value)}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#05070B] px-3 py-2 text-xs"
            >
              <option value="gemini-3.1-flash-lite-image">Gemini Flash Image</option>
              <option value="gemini-nano-banana-3">Nano Banana 3 (HD)</option>
            </select>
          </div>

          <div>
            <label className="block text-xs text-slate-500 mb-1">Background / Lighting</label>
            <input
              type="text"
              value={background}
              onChange={(e) => setBackground(e.target.value)}
              placeholder="e.g. obsidian dark studio"
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#05070B] px-3 py-2 text-xs"
            />
          </div>
        </div>

        {sourceImage && (
          <div className="flex items-center gap-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#05070B] p-2.5">
            <img
              src={sourceImage.previewUrl}
              alt="Source edit reference"
              className="w-12 h-12 rounded object-cover"
              referrerPolicy="no-referrer"
            />
            <div className="flex-1 text-xs">
              <div className="font-medium text-slate-900 dark:text-white">Editing: {sourceImage.name}</div>
              <div className="text-slate-500">Your prompt will modify this reference image.</div>
            </div>
            <button
              type="button"
              onClick={() => setSourceImage(null)}
              className="p-1 text-slate-500 hover:text-red-400 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        <div className="flex flex-wrap items-center gap-3">
          <input
            ref={uploadRef}
            type="file"
            accept="image/png,image/jpeg,image/webp"
            onChange={(e) => void handleUploadSource(e)}
            className="hidden"
          />
          <button
            type="button"
            onClick={() => uploadRef.current?.click()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 px-3.5 py-2 text-xs font-medium hover:border-sky-500 cursor-pointer"
          >
            <Upload className="w-3.5 h-3.5" />
            <span>Upload Image to Edit</span>
          </button>

          <button
            type="submit"
            disabled={generating || !prompt.trim()}
            className="ml-auto inline-flex items-center gap-2 rounded-lg bg-blue-600 px-5 py-2.5 text-xs font-semibold text-white hover:bg-blue-500 disabled:opacity-40 cursor-pointer"
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>{generating ? 'Generating...' : sourceImage ? 'Apply Image Edit' : 'Generate Image'}</span>
          </button>
        </div>

        {error && (
          <div className="rounded-lg border border-red-500/40 bg-red-950/50 p-3 text-xs text-red-200">
            {error}
          </div>
        )}
      </form>

      {/* Gallery */}
      <section className="space-y-3">
        <h3 className="text-base font-semibold text-slate-900 dark:text-white">
          Generated Image History
        </h3>
        {assets.length === 0 ? (
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B111E] p-12 text-center text-sm text-slate-500">
            <ImageIcon className="w-6 h-6 mx-auto mb-2 opacity-60" />
            No generated images yet.
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
            {assets.map((asset) => (
              <div
                key={asset.id}
                className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B111E] overflow-hidden flex flex-col"
              >
                <div className="aspect-square bg-slate-950 overflow-hidden">
                  <img
                    src={asset.imageUrl}
                    alt={asset.prompt}
                    className="w-full h-full object-cover"
                    referrerPolicy="no-referrer"
                  />
                </div>
                <div className="p-4 flex-1 flex flex-col justify-between space-y-3">
                  <div>
                    <div className="text-[11px] font-mono text-slate-500">
                      {asset.preset} · {asset.aspectRatio} · {asset.modelUsed}
                    </div>
                    <p className="mt-1 text-xs text-slate-800 dark:text-slate-200 line-clamp-2">
                      {asset.prompt}
                    </p>
                  </div>
                  <div className="flex items-center justify-between pt-2 border-t border-slate-200 dark:border-slate-800">
                    <a
                      href={asset.imageUrl}
                      download={`strange11_${asset.id}.png`}
                      className="inline-flex items-center gap-1.5 text-xs font-medium text-sky-500 hover:underline"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>Download</span>
                    </a>
                    <button
                      type="button"
                      onClick={() => void handleDelete(asset.id)}
                      className="text-slate-500 hover:text-red-400 cursor-pointer"
                      title="Delete asset"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
};
