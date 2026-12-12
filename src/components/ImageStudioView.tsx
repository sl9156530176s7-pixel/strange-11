import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Bookmark,
  ChevronDown,
  ChevronUp,
  Copy,
  Crop,
  Download,
  Eye,
  Heart,
  Image as ImageIcon,
  Layers,
  Maximize2,
  RefreshCw,
  ScanEye,
  Sliders,
  Sparkles,
  Trash2,
  Upload,
  Wand2,
  X,
} from 'lucide-react';
import type {
  GeneratedImageItem,
  ImageAspectRatio,
  ImageModelDescriptor,
  ImageResolutionId,
  ImageStyleId,
} from '../types/strange';
import { apiFetch, apiJson } from '../utils/api';
import { MarkdownRenderer } from './MarkdownRenderer';

interface StyleDescriptor {
  id: ImageStyleId;
  label: string;
}

const ALL_STYLES: StyleDescriptor[] = [
  { id: 'ultra-realistic', label: 'Ultra-realistic photography' },
  { id: 'cinematic', label: 'Cinematic' },
  { id: '3d-realistic', label: '3D realistic' },
  { id: 'anime', label: 'Anime' },
  { id: 'digital-art', label: 'Digital art' },
  { id: 'fantasy', label: 'Fantasy' },
  { id: 'architecture', label: 'Architecture' },
  { id: 'portrait', label: 'Portrait photography' },
  { id: 'product', label: 'Product photography' },
  { id: 'landscape', label: 'Landscape' },
  { id: 'concept-art', label: 'Concept art' },
  { id: 'minimalist', label: 'Minimalist' },
  { id: 'surrealism', label: 'Surrealism' },
];

const ASPECT_RATIOS: ReadonlyArray<{ id: ImageAspectRatio; label: string; tag: string }> = [
  { id: '1:1', label: 'Square', tag: '1:1' },
  { id: '3:4', label: 'Portrait', tag: '3:4' },
  { id: '16:9', label: 'Landscape', tag: '16:9' },
  { id: '21:9', label: 'Wide', tag: '21:9' },
];

const EDIT_QUICK_PROMPTS = [
  'Change the background to a sleek obsidian architectural atrium at dusk',
  'Improve lighting with soft studio rim illumination and balanced shadows',
  'Transform into cinematic photography on 35mm anamorphic film',
  'Add realistic environmental details, mist, and natural surface reflections',
  'Remove unwanted objects cleanly and restore natural background texture',
  'Change artistic style to refined minimalist monochrome editorial',
  'Expand image composition outward seamlessly with balanced framing',
];

const LIGHTING_OPTIONS = [
  '',
  'Studio Rim & Softbox',
  'Golden Hour Natural Light',
  'Dramatic Chiaroscuro',
  'Atmospheric Volumetric Fog',
  'Overcast Diffused Daylight',
  'Moody Low-Key Obsidian',
];

const CAMERA_OPTIONS = [
  '',
  '35mm Anamorphic Cinema Lens',
  '85mm f/1.4 Portrait Prime',
  '24mm Wide Architectural Tilt-Shift',
  '100mm Macro Precision',
  'Medium Format 120mm Film',
];

const COLOR_COMPOSITION_OPTIONS = [
  '',
  'Obsidian, Charcoal & Silver Monochrome Accent',
  'Natural Editorial Color Grading',
  'Warm Kodak Portra Tones',
  'Symmetrical Architectural Framing',
  'Rule of Thirds with Deep Negative Space',
  'Low-Angle Hero Perspective',
];

// Fetches user-isolated image binaries with Authorization Bearer header (no tokens in URL)
const AuthenticatedStudioImage: React.FC<{
  imageId: string;
  previewDataUrl?: string;
  alt: string;
  className?: string;
}> = ({ imageId, previewDataUrl, alt, className = '' }) => {
  const [blobUrl, setBlobUrl] = useState<string | null>(previewDataUrl || null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (previewDataUrl) {
      setBlobUrl(previewDataUrl);
      setFailed(false);
      return;
    }
    let active = true;
    let createdUrl: string | null = null;
    setFailed(false);

    void apiFetch(`/api/images/file/${encodeURIComponent(imageId)}`)
      .then(async (resp) => {
        if (!resp.ok) throw new Error('Image unavailable');
        const blob = await resp.blob();
        createdUrl = URL.createObjectURL(blob);
        if (active) setBlobUrl(createdUrl);
      })
      .catch(() => {
        if (active) setFailed(true);
      });

    return () => {
      active = false;
      if (createdUrl) URL.revokeObjectURL(createdUrl);
    };
  }, [imageId, previewDataUrl]);

  if (failed || !blobUrl) {
    return (
      <div
        className={`flex flex-col items-center justify-center bg-gradient-to-br from-[#0E1015] to-[#050507] text-zinc-500 ${className}`}
      >
        <ImageIcon className="h-7 w-7 text-zinc-600 mb-2" />
        <span className="text-xs text-zinc-500">
          {failed ? 'Image preview unavailable' : 'Loading visual...'}
        </span>
      </div>
    );
  }

  return (
    <img
      src={blobUrl}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={className}
    />
  );
};

interface ImageStudioViewProps {
  reducedMotion?: boolean;
  animationsEnabled?: boolean;
}

export const ImageStudioView: React.FC<ImageStudioViewProps> = ({
  reducedMotion = false,
  animationsEnabled = true,
}) => {
  const [studioMode, setStudioMode] = useState<'generate' | 'edit' | 'analyze'>('generate');
  const [models, setModels] = useState<ImageModelDescriptor[]>([]);
  const [gallery, setGallery] = useState<GeneratedImageItem[]>([]);
  const [previewMap, setPreviewMap] = useState<Record<string, string>>({});

  // Generation State
  const [prompt, setPrompt] = useState('');
  const [negativePrompt, setNegativePrompt] = useState('');
  const [style, setStyle] = useState<ImageStyleId>('ultra-realistic');
  const [aspectRatio, setAspectRatio] = useState<ImageAspectRatio>('1:1');
  const [resolution, setResolution] = useState<ImageResolutionId>('standard');
  const [imageCount, setImageCount] = useState<number>(1);
  const [selectedModelId, setSelectedModelId] = useState<string>('gemini-3.1-flash-lite-image');
  const [lightingStyle, setLightingStyle] = useState('');
  const [cameraStyle, setCameraStyle] = useState('');
  const [colorPreference, setColorPreference] = useState('');
  const [compositionPreference, setCompositionPreference] = useState('');
  const [seedInput, setSeedInput] = useState('');
  const [transparentBg, setTransparentBg] = useState(false);
  const [useSearchGrounding, setUseSearchGrounding] = useState(false);
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [referenceDataUrl, setReferenceDataUrl] = useState('');

  // Editor State
  const [editSourceDataUrl, setEditSourceDataUrl] = useState('');
  const [editSourceId, setEditSourceId] = useState<string | undefined>(undefined);
  const [editInstruction, setEditInstruction] = useState('');
  const [editStyle, setEditStyle] = useState<ImageStyleId>('cinematic');

  // Image Understanding (Vision & Compare) State
  const [visionImageA, setVisionImageA] = useState('');
  const [visionImageB, setVisionImageB] = useState('');
  const [visionPrompt, setVisionPrompt] = useState(
    'Analyze this image in detail: subjects, composition, readable text (OCR), and visual quality.'
  );
  const [visionResult, setVisionResult] = useState('');

  // Canvas Crop / Resize Tool State
  const [cropModalOpen, setCropModalOpen] = useState(false);
  const [cropAspect, setCropAspect] = useState<'original' | '1:1' | '16:9' | '3:4'>('1:1');
  const [cropMaxWidth, setCropMaxWidth] = useState<number>(1024);

  // Execution & Progress State
  const [busy, setBusy] = useState(false);
  const [progressStage, setProgressStage] = useState<string>('');
  const [progressPct, setProgressPct] = useState<number>(0);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [requiresBillingHint, setRequiresBillingHint] = useState(false);

  // Gallery UI State
  const [galleryFilter, setGalleryFilter] = useState<'all' | 'favorites'>('all');
  const [gallerySearch, setGallerySearch] = useState('');
  const [viewerImageId, setViewerImageId] = useState<string | null>(null);
  const [promptModalItem, setPromptModalItem] = useState<GeneratedImageItem | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const refUploadInput = useRef<HTMLInputElement | null>(null);
  const editUploadInput = useRef<HTMLInputElement | null>(null);
  const visionUploadA = useRef<HTMLInputElement | null>(null);
  const visionUploadB = useRef<HTMLInputElement | null>(null);
  const disableMotion = reducedMotion || !animationsEnabled;

  const loadProvidersAndGallery = useCallback(async () => {
    try {
      const [provRes, galRes] = await Promise.all([
        apiJson<{ models: ImageModelDescriptor[] }>('/api/images/providers'),
        apiJson<{ images: GeneratedImageItem[] }>('/api/images/gallery').catch(() => ({
          images: [],
        })),
      ]);
      if (provRes.models?.length) {
        setModels(provRes.models);
        const currentValid = provRes.models.find((m) => m.id === selectedModelId && m.configured);
        if (!currentValid) {
          const firstConfigured =
            provRes.models.find((m) => m.configured && m.provider !== 'gemini') ||
            provRes.models.find((m) => m.configured) ||
            provRes.models[0];
          if (firstConfigured) {
            setSelectedModelId(firstConfigured.id);
            setResolution(firstConfigured.supportedResolutions[0] || 'standard');
          }
        }
      }
      setGallery(galRes.images || []);
    } catch (err) {
      console.error('Image studio init failed:', err);
    }
  }, [selectedModelId]);

  useEffect(() => {
    void loadProvidersAndGallery();
  }, [loadProvidersAndGallery]);

  const activeModel = useMemo(
    () => models.find((m) => m.id === selectedModelId) || models[0] || null,
    [models, selectedModelId]
  );

  // Keep resolution valid for selected model
  useEffect(() => {
    if (!activeModel) return;
    if (!activeModel.supportedResolutions.includes(resolution)) {
      setResolution(activeModel.supportedResolutions[0] || 'standard');
    }
    if (!activeModel.supportedAspectRatios.includes(aspectRatio)) {
      setAspectRatio(activeModel.supportedAspectRatios[0] || '1:1');
    }
  }, [activeModel, aspectRatio, resolution]);

  const readFileAsDataUrl = (file: File, onDone: (dataUrl: string) => void) => {
    if (file.size > 10 * 1024 * 1024) {
      setErrorMsg('Uploaded image exceeds the 10MB limit.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => onDone(String(reader.result || ''));
    reader.readAsDataURL(file);
  };

  const runGeneration = async (overrides?: {
    prompt?: string;
    negativePrompt?: string;
    style?: ImageStyleId;
    aspectRatio?: ImageAspectRatio;
    resolution?: ImageResolutionId;
    count?: number;
    modelId?: string;
    seed?: number;
  }) => {
    const finalPrompt = (overrides?.prompt ?? prompt).trim();
    if (!finalPrompt) return;

    setBusy(true);
    setErrorMsg(null);
    setRequiresBillingHint(false);
    setProgressPct(18);
    setProgressStage('Compiling style, lighting & camera parameters...');

    const tickTimer = window.setInterval(() => {
      setProgressPct((prev) => (prev < 86 ? prev + 6 : prev));
    }, 650);

    try {
      setProgressPct(40);
      setProgressStage(`Synthesizing via ${activeModel?.name || selectedModelId}...`);

      const parsedSeed =
        overrides?.seed ??
        (seedInput.trim() && Number.isFinite(Number(seedInput)) ? Number(seedInput) : undefined);

      const resp = await apiFetch('/api/images/generate', {
        method: 'POST',
        body: JSON.stringify({
          prompt: finalPrompt,
          negativePrompt: overrides?.negativePrompt ?? negativePrompt,
          style: overrides?.style ?? style,
          aspectRatio: overrides?.aspectRatio ?? aspectRatio,
          resolution: overrides?.resolution ?? resolution,
          count: overrides?.count ?? imageCount,
          modelId: overrides?.modelId ?? selectedModelId,
          lightingStyle,
          cameraStyle,
          colorPreference,
          compositionPreference,
          seed: parsedSeed,
          referenceImageDataUrl: referenceDataUrl || undefined,
          transparentBackground: transparentBg,
          useSearchGrounding,
        }),
      });

      const json = (await resp.json()) as {
        images?: Array<GeneratedImageItem & { previewDataUrl?: string }>;
        models?: ImageModelDescriptor[];
        error?: string;
        partialError?: string;
        requiresBillingUpgrade?: boolean;
      };

      if (json.models) setModels(json.models);

      if (!resp.ok) {
        setRequiresBillingHint(Boolean(json.requiresBillingUpgrade));
        throw new Error(json.error || `Generation failed (${resp.status})`);
      }

      const generated = json.images || [];
      if (generated.length > 0) {
        setPreviewMap((prev) => {
          const next = { ...prev };
          for (const g of generated) {
            if (g.previewDataUrl) next[g.id] = g.previewDataUrl;
          }
          return next;
        });
        setGallery((prev) => [...generated, ...prev]);
        setViewerImageId(generated[0].id);
      }
      if (json.partialError) {
        setErrorMsg(json.partialError);
      }
      setProgressPct(100);
      setProgressStage('Rendered to Studio Gallery');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Image generation failed');
    } finally {
      window.clearInterval(tickTimer);
      setBusy(false);
    }
  };

  const runImageEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editInstruction.trim()) return;
    if (!editSourceDataUrl && !editSourceId) {
      setErrorMsg('Upload an image or select one from the gallery to edit.');
      return;
    }

    setBusy(true);
    setErrorMsg(null);
    setRequiresBillingHint(false);
    setProgressPct(25);
    setProgressStage(`Applying AI edits via ${activeModel?.name || selectedModelId}...`);

    const tickTimer = window.setInterval(() => {
      setProgressPct((prev) => (prev < 88 ? prev + 5 : prev));
    }, 650);

    try {
      const resp = await apiFetch('/api/images/edit', {
        method: 'POST',
        body: JSON.stringify({
          instruction: editInstruction.trim(),
          sourceImageDataUrl: editSourceDataUrl || undefined,
          sourceImageId: editSourceId,
          style: editStyle,
          aspectRatio,
          resolution,
          modelId: selectedModelId,
          negativePrompt,
        }),
      });

      const json = (await resp.json()) as {
        image?: GeneratedImageItem & { previewDataUrl?: string };
        models?: ImageModelDescriptor[];
        error?: string;
        requiresBillingUpgrade?: boolean;
      };

      if (json.models) setModels(json.models);
      if (!resp.ok) {
        setRequiresBillingHint(Boolean(json.requiresBillingUpgrade));
        throw new Error(json.error || `Image edit failed (${resp.status})`);
      }

      if (json.image) {
        const created = json.image;
        if (created.previewDataUrl) {
          setPreviewMap((prev) => ({ ...prev, [created.id]: created.previewDataUrl! }));
        }
        setGallery((prev) => [created, ...prev]);
        setViewerImageId(created.id);
      }
      setProgressPct(100);
      setProgressStage('Edited asset saved to gallery');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Image editing failed');
    } finally {
      window.clearInterval(tickTimer);
      setBusy(false);
    }
  };

  const handleToggleFavorite = async (item: GeneratedImageItem) => {
    try {
      const res = await apiJson<{ image: GeneratedImageItem }>(`/api/images/${item.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ favorite: !item.favorite }),
      });
      setGallery((prev) => prev.map((g) => (g.id === item.id ? res.image : g)));
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to update favorite');
    }
  };

  const handleDeleteImage = async (imageId: string) => {
    try {
      await apiJson<{ ok: boolean }>(`/api/images/${imageId}`, { method: 'DELETE' });
      setGallery((prev) => prev.filter((g) => g.id !== imageId));
      if (viewerImageId === imageId) setViewerImageId(null);
      if (promptModalItem?.id === imageId) setPromptModalItem(null);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to delete image');
    }
  };

  const handleDownloadImage = async (item: GeneratedImageItem) => {
    try {
      const ext = item.mimeType === 'image/jpeg' ? 'jpg' : item.mimeType === 'image/webp' ? 'webp' : 'png';
      const dataUrl = previewMap[item.id];
      if (dataUrl) {
        const a = document.createElement('a');
        a.href = dataUrl;
        a.download = `strange11-${item.id}.${ext}`;
        document.body.appendChild(a);
        a.click();
        a.remove();
        return;
      }
      const resp = await apiFetch(`/api/images/file/${encodeURIComponent(item.id)}`);
      if (!resp.ok) throw new Error('Download unavailable');
      const blob = await resp.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `strange11-${item.id}.${ext}`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Download failed');
    }
  };

  const handleLoadIntoEditor = (item: GeneratedImageItem) => {
    setStudioMode('edit');
    setEditSourceId(item.id);
    setEditSourceDataUrl(previewMap[item.id] || '');
    setViewerImageId(null);
  };

  const runVisionAnalysis = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!visionImageA) {
      setErrorMsg('Upload at least one image to analyze.');
      return;
    }
    setBusy(true);
    setErrorMsg(null);
    setProgressPct(35);
    setProgressStage('Analyzing visual details & OCR...');
    try {
      let imagePayload = visionImageA;
      let promptPayload = visionPrompt.trim();
      if (visionImageB) {
        const loadImg = (src: string) =>
          new Promise<HTMLImageElement>((resolve, reject) => {
            const img = new Image();
            img.onload = () => resolve(img);
            img.onerror = () => reject(new Error('Failed to decode comparison image'));
            img.src = src;
          });
        const [imgA, imgB] = await Promise.all([loadImg(visionImageA), loadImg(visionImageB)]);
        const targetH = 512;
        const wA = Math.max(120, Math.round((imgA.width / Math.max(1, imgA.height)) * targetH));
        const wB = Math.max(120, Math.round((imgB.width / Math.max(1, imgB.height)) * targetH));
        const canvas = document.createElement('canvas');
        canvas.width = wA + wB + 16;
        canvas.height = targetH;
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.fillStyle = '#050507';
          ctx.fillRect(0, 0, canvas.width, canvas.height);
          ctx.drawImage(imgA, 0, 0, wA, targetH);
          ctx.drawImage(imgB, wA + 16, 0, wB, targetH);
          imagePayload = canvas.toDataURL('image/png');
          promptPayload = `Compare the LEFT image (Image A) and RIGHT image (Image B) carefully.\n${promptPayload}`;
        }
      }
      const res = await apiJson<{ outputText: string }>('/api/creative/generate', {
        method: 'POST',
        body: JSON.stringify({
          kind: 'vision',
          prompt: promptPayload,
          imageBase64: imagePayload,
          imageMime: 'image/png',
        }),
      });
      setVisionResult(res.outputText || '');
      setProgressPct(100);
      setProgressStage('Vision analysis complete');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Vision analysis failed');
    } finally {
      setBusy(false);
    }
  };

  const applyCanvasCropResize = async () => {
    let sourceUrl = editSourceDataUrl;
    if (!sourceUrl && editSourceId) {
      const resp = await apiFetch(`/api/images/file/${encodeURIComponent(editSourceId)}`);
      if (resp.ok) {
        const blob = await resp.blob();
        sourceUrl = await new Promise<string>((resolve) => {
          const r = new FileReader();
          r.onload = () => resolve(String(r.result || ''));
          r.readAsDataURL(blob);
        });
      }
    }
    if (!sourceUrl) return;
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Failed to load source image'));
      el.src = sourceUrl;
    });
    let sx = 0;
    let sy = 0;
    let sw = img.width;
    let sh = img.height;
    if (cropAspect !== 'original') {
      const [rw, rh] = cropAspect.split(':').map(Number);
      const targetRatio = rw / rh;
      const curRatio = sw / Math.max(1, sh);
      if (curRatio > targetRatio) {
        sw = Math.round(sh * targetRatio);
        sx = Math.round((img.width - sw) / 2);
      } else {
        sh = Math.round(sw / targetRatio);
        sy = Math.round((img.height - sh) / 2);
      }
    }
    const outW = Math.min(cropMaxWidth, sw);
    const outH = Math.max(1, Math.round((outW / Math.max(1, sw)) * sh));
    const canvas = document.createElement('canvas');
    canvas.width = outW;
    canvas.height = outH;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(img, sx, sy, sw, sh, 0, 0, outW, outH);
    const cropped = canvas.toDataURL('image/png');
    setEditSourceId(undefined);
    setEditSourceDataUrl(cropped);
    setCropModalOpen(false);
  };

  const filteredGallery = useMemo(() => {
    return gallery.filter((item) => {
      if (galleryFilter === 'favorites' && !item.favorite) return false;
      if (gallerySearch.trim()) {
        const q = gallerySearch.toLowerCase();
        return (
          item.prompt.toLowerCase().includes(q) ||
          item.style.toLowerCase().includes(q) ||
          item.modelName.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [gallery, galleryFilter, gallerySearch]);

  const viewerIndex = useMemo(
    () => (viewerImageId ? filteredGallery.findIndex((i) => i.id === viewerImageId) : -1),
    [filteredGallery, viewerImageId]
  );
  const viewerItem = viewerIndex >= 0 ? filteredGallery[viewerIndex] : null;

  useEffect(() => {
    if (!viewerItem) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setViewerImageId(null);
      if (e.key === 'ArrowRight' && viewerIndex < filteredGallery.length - 1) {
        setViewerImageId(filteredGallery[viewerIndex + 1].id);
      }
      if (e.key === 'ArrowLeft' && viewerIndex > 0) {
        setViewerImageId(filteredGallery[viewerIndex - 1].id);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [filteredGallery, viewerIndex, viewerItem]);

  const configuredModels = models.filter((m) => m.configured);

  return (
    <div className="h-full overflow-y-auto bg-[#000000] text-zinc-100 px-4 sm:px-8 py-6">
      <div className="mx-auto max-w-7xl space-y-6">
        {/* Studio Header */}
        <div className="flex flex-wrap items-end justify-between gap-4 border-b border-zinc-800 pb-5">
          <div>
            <p className="text-xs font-mono tracking-widest text-zinc-400 uppercase">
              STRANGE CREATION · Visual Engine
            </p>
            <h2 className="mt-1 font-display text-2xl sm:text-3xl font-semibold tracking-tight text-white">
              AI Image Studio
            </h2>
            <p className="mt-1 text-sm text-zinc-400">
              High-craft visual synthesis, creative style direction, and natural-language image editing.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            {/* Mode Switcher */}
            <div className="inline-flex rounded-lg border border-zinc-800 bg-[#0A0B0E] p-1">
              <button
                type="button"
                onClick={() => {
                  setStudioMode('generate');
                  setErrorMsg(null);
                }}
                className={`inline-flex items-center gap-1.5 rounded-md px-3.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                  studioMode === 'generate'
                    ? 'bg-white text-black'
                    : 'text-zinc-400 hover:text-white'
                }`}
              >
                <Sparkles className="h-3.5 w-3.5" />
                <span>Generate Studio</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setStudioMode('edit');
                  setErrorMsg(null);
                }}
                className={`inline-flex items-center gap-1.5 rounded-md px-3.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                  studioMode === 'edit'
                    ? 'bg-white text-black'
                    : 'text-zinc-400 hover:text-white'
                }`}
              >
                <Wand2 className="h-3.5 w-3.5" />
                <span>AI Image Editor</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setStudioMode('analyze');
                  setErrorMsg(null);
                }}
                className={`inline-flex items-center gap-1.5 rounded-md px-3.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                  studioMode === 'analyze'
                    ? 'bg-white text-black'
                    : 'text-zinc-400 hover:text-white'
                }`}
              >
                <ScanEye className="h-3.5 w-3.5" />
                <span>Image Understanding</span>
              </button>
            </div>

            <button
              type="button"
              onClick={() => void loadProvidersAndGallery()}
              title="Refresh image providers"
              className="rounded-lg border border-zinc-800 bg-[#0A0B0E] p-2 text-zinc-400 hover:border-zinc-500 hover:text-white transition-colors"
            >
              <RefreshCw className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Provider Status Strip */}
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-zinc-800 bg-[#0A0B0E] px-4 py-3 text-xs">
          <div className="flex flex-wrap items-center gap-2 text-zinc-300">
            <Layers className="h-4 w-4 text-zinc-400 shrink-0" />
            <span>
              Active Provider:{' '}
              <strong className="text-white">{activeModel?.name || 'None Selected'}</strong>
            </span>
            <span aria-hidden="true" className="text-zinc-600">
              ·
            </span>
            <span className="text-zinc-400">
              {configuredModels.length} of {models.length} server image models configured
            </span>
            {activeModel?.note && (
              <>
                <span aria-hidden="true" className="text-zinc-600">
                  ·
                </span>
                <span className="text-zinc-400">{activeModel.note}</span>
              </>
            )}
          </div>
          <span className="font-mono text-[11px] tabular-nums text-zinc-400">
            {gallery.length} studio asset{gallery.length === 1 ? '' : 's'}
          </span>
        </div>

        {/* Workspace Controls Grid */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left Column: Prompt / Editor Console */}
          <div className="lg:col-span-7 rounded-2xl border border-zinc-800 bg-[#0A0B0E] p-5 sm:p-6 space-y-5">
            {studioMode === 'generate' ? (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void runGeneration();
                }}
                className="space-y-5"
              >
                <div>
                  <div className="flex items-center justify-between mb-2">
                    <label
                      htmlFor="image-prompt-input"
                      className="text-xs font-medium tracking-wide text-zinc-300 uppercase"
                    >
                      Creative Prompt
                    </label>
                    {prompt && (
                      <button
                        type="button"
                        onClick={() => setPrompt('')}
                        className="text-xs text-zinc-500 hover:text-white"
                      >
                        Clear
                      </button>
                    )}
                  </div>
                  <textarea
                    id="image-prompt-input"
                    rows={4}
                    value={prompt}
                    onChange={(e) => setPrompt(e.target.value)}
                    placeholder="Describe your subject, environment, lighting, textures, lens framing, and mood..."
                    className="w-full rounded-xl border border-zinc-800 bg-[#050507] p-4 text-sm text-white placeholder:text-zinc-600 focus:border-zinc-400 focus:outline-none transition-colors"
                  />
                </div>

                {/* Negative Prompt */}
                <div>
                  <label
                    htmlFor="negative-prompt-input"
                    className="block text-xs font-medium text-zinc-400 mb-1.5"
                  >
                    Negative Prompt (optional elements to exclude)
                  </label>
                  <input
                    id="negative-prompt-input"
                    type="text"
                    value={negativePrompt}
                    onChange={(e) => setNegativePrompt(e.target.value)}
                    placeholder="blurry, distorted anatomy, watermark, extra limbs, low contrast..."
                    className="w-full rounded-xl border border-zinc-800 bg-[#050507] px-3.5 py-2.5 text-xs text-zinc-100 placeholder:text-zinc-600 focus:border-zinc-400 focus:outline-none"
                  />
                </div>

                {/* 13 Image Styles Grid */}
                <div>
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-xs font-medium tracking-wide text-zinc-300 uppercase">
                      Image Style
                    </span>
                    <span className="text-xs text-zinc-400">
                      {ALL_STYLES.find((s) => s.id === style)?.label}
                    </span>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                    {ALL_STYLES.map((st) => (
                      <button
                        key={st.id}
                        type="button"
                        onClick={() => setStyle(st.id)}
                        className={`rounded-lg border px-3 py-2 text-left text-xs font-medium transition-all truncate ${
                          style === st.id
                            ? 'border-zinc-200 bg-zinc-100 text-black'
                            : 'border-zinc-800 bg-[#050507] text-zinc-300 hover:border-zinc-600 hover:text-white'
                        }`}
                      >
                        {st.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Reference Image Upload */}
                <div className="rounded-xl border border-zinc-800 bg-[#050507] p-3.5 flex flex-wrap items-center justify-between gap-3">
                  <input
                    ref={refUploadInput}
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) readFileAsDataUrl(f, setReferenceDataUrl);
                      e.target.value = '';
                    }}
                  />
                  <div className="flex items-center gap-3 min-w-0">
                    {referenceDataUrl ? (
                      <img
                        src={referenceDataUrl}
                        alt="Reference guidance"
                        className="h-12 w-12 rounded-lg border border-zinc-700 object-cover shrink-0"
                      />
                    ) : (
                      <div className="flex h-12 w-12 items-center justify-center rounded-lg border border-zinc-800 bg-[#0A0B0E] text-zinc-500 shrink-0">
                        <Upload className="h-4 w-4" />
                      </div>
                    )}
                    <div className="min-w-0">
                      <p className="text-xs font-medium text-white">
                        Reference Image (Optional)
                      </p>
                      <p className="text-[11px] text-zinc-500 truncate">
                        {referenceDataUrl
                          ? 'Reference attached for visual guidance'
                          : 'Upload an image for composition or subject inspiration'}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => refUploadInput.current?.click()}
                      className="rounded-lg border border-zinc-700 px-3 py-1.5 text-xs font-medium text-zinc-200 hover:border-zinc-400 whitespace-nowrap"
                    >
                      {referenceDataUrl ? 'Replace' : 'Upload Reference'}
                    </button>
                    {referenceDataUrl && (
                      <button
                        type="button"
                        onClick={() => setReferenceDataUrl('')}
                        className="rounded-lg border border-zinc-800 px-2.5 py-1.5 text-xs text-zinc-400 hover:text-white"
                      >
                        Remove
                      </button>
                    )}
                  </div>
                </div>

                {/* Progress Indicator */}
                {busy && (
                  <div className="rounded-xl border border-zinc-700 bg-[#050507] p-4 space-y-2.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-zinc-200 font-medium">{progressStage}</span>
                      <span className="font-mono tabular-nums text-zinc-400">{progressPct}%</span>
                    </div>
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-zinc-800">
                      <div
                        className="h-full bg-white transition-all duration-300"
                        style={{ width: `${progressPct}%` }}
                      />
                    </div>
                  </div>
                )}

                {errorMsg && (
                  <div className="rounded-xl border border-rose-500/40 bg-rose-950/30 p-3.5 text-xs text-rose-200 space-y-1.5">
                    <div className="flex items-start gap-2">
                      <AlertTriangle className="h-4 w-4 text-rose-400 shrink-0 mt-0.5" />
                      <p>{errorMsg}</p>
                    </div>
                    {requiresBillingHint && (
                      <p className="text-[11px] text-zinc-400 pl-6">
                        Tip: Select a billing-enabled Gemini key or configure another image provider key in Settings &gt; Secrets on the server.
                      </p>
                    )}
                  </div>
                )}

                <button
                  type="submit"
                  disabled={busy || !prompt.trim() || !activeModel?.configured}
                  className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-white px-5 py-3 text-sm font-semibold text-black hover:bg-zinc-200 disabled:opacity-40 transition-colors"
                >
                  <Sparkles className="h-4 w-4" />
                  <span>
                    {busy
                      ? `Generating ${imageCount > 1 ? `${imageCount} Images` : 'Image'}...`
                      : `Generate ${imageCount > 1 ? `${imageCount} Images` : 'Image'}`}
                  </span>
                </button>
              </form>
            ) : (
              /* AI IMAGE EDITOR CONSOLE */
              <form onSubmit={runImageEdit} className="space-y-5">
                <div className="rounded-xl border border-zinc-800 bg-[#050507] p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="text-xs font-semibold uppercase tracking-wide text-white">
                        Source Image Canvas
                      </p>
                      <p className="text-[11px] text-zinc-500">
                        Upload any image or click Edit on any image in the gallery below.
                      </p>
                    </div>
                    <input
                      ref={editUploadInput}
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) {
                          setEditSourceId(undefined);
                          readFileAsDataUrl(f, setEditSourceDataUrl);
                        }
                        e.target.value = '';
                      }}
                    />
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => editUploadInput.current?.click()}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-700 bg-[#0A0B0E] px-3 py-1.5 text-xs font-medium text-white hover:border-zinc-400"
                      >
                        <Upload className="h-3.5 w-3.5" />
                        <span>{editSourceDataUrl || editSourceId ? 'Change Image' : 'Upload Image'}</span>
                      </button>
                      {(editSourceDataUrl || editSourceId) && (
                        <>
                          <button
                            type="button"
                            onClick={() => setCropModalOpen(true)}
                            className="inline-flex items-center gap-1 rounded-lg border border-zinc-700 bg-[#0A0B0E] px-2.5 py-1.5 text-xs text-zinc-200 hover:border-zinc-400"
                          >
                            <Crop className="h-3.5 w-3.5" />
                            <span>Crop / Resize</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setEditSourceDataUrl('');
                              setEditSourceId(undefined);
                            }}
                            className="rounded-lg border border-zinc-800 px-2.5 py-1.5 text-xs text-zinc-400 hover:text-white"
                          >
                            Clear
                          </button>
                        </>
                      )}
                    </div>
                  </div>

                  {editSourceDataUrl || editSourceId ? (
                    <div className="overflow-hidden rounded-xl border border-zinc-800 bg-black">
                      {editSourceDataUrl ? (
                        <img
                          src={editSourceDataUrl}
                          alt="Image selected for editing"
                          referrerPolicy="no-referrer"
                          className="max-h-72 w-full object-contain"
                        />
                      ) : editSourceId ? (
                        <AuthenticatedStudioImage
                          imageId={editSourceId}
                          previewDataUrl={previewMap[editSourceId]}
                          alt="Gallery image selected for editing"
                          className="max-h-72 w-full object-contain"
                        />
                      ) : null}
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => editUploadInput.current?.click()}
                      className="flex h-44 w-full flex-col items-center justify-center rounded-xl border border-dashed border-zinc-700 bg-[#0A0B0E] text-zinc-400 hover:border-zinc-500 hover:text-white transition-colors"
                    >
                      <Upload className="h-6 w-6 mb-2" />
                      <span className="text-xs font-medium">Click to upload an existing image</span>
                      <span className="mt-1 text-[11px] text-zinc-500">PNG, JPEG, or WebP up to 10MB</span>
                    </button>
                  )}
                </div>

                <div>
                  <label
                    htmlFor="image-edit-instruction"
                    className="block text-xs font-medium uppercase tracking-wide text-zinc-300 mb-2"
                  >
                    Natural-Language Edit Instruction
                  </label>
                  <textarea
                    id="image-edit-instruction"
                    rows={3}
                    value={editInstruction}
                    onChange={(e) => setEditInstruction(e.target.value)}
                    placeholder="Describe exact changes: change the background, improve lighting, remove an object, expand composition, or restyle..."
                    className="w-full rounded-xl border border-zinc-800 bg-[#050507] p-3.5 text-sm text-white placeholder:text-zinc-600 focus:border-zinc-400 focus:outline-none"
                  />
                </div>

                <div className="space-y-1.5">
                  <p className="text-[11px] text-zinc-500">Quick Edit Presets</p>
                  <div className="flex flex-wrap gap-1.5">
                    {EDIT_QUICK_PROMPTS.map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => setEditInstruction(preset)}
                        className="rounded-lg border border-zinc-800 bg-[#050507] px-2.5 py-1 text-[11px] text-zinc-300 hover:border-zinc-500 hover:text-white transition-colors text-left"
                      >
                        {preset.split(' with ')[0].split(' to ')[0].split(' outward')[0]}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-zinc-400 mb-1.5">
                    Target Style Refinement
                  </label>
                  <select
                    value={editStyle}
                    onChange={(e) => setEditStyle(e.target.value as ImageStyleId)}
                    className="w-full rounded-xl border border-zinc-800 bg-[#050507] px-3 py-2 text-xs text-zinc-100"
                  >
                    {ALL_STYLES.map((st) => (
                      <option key={st.id} value={st.id}>
                        {st.label}
                      </option>
                    ))}
                  </select>
                </div>

                {busy && (
                  <div className="rounded-xl border border-zinc-700 bg-[#050507] p-4 space-y-2.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-zinc-200 font-medium">{progressStage}</span>
                      <span className="font-mono tabular-nums text-zinc-400">{progressPct}%</span>
                    </div>
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-zinc-800">
                      <div
                        className="h-full bg-white transition-all duration-300"
                        style={{ width: `${progressPct}%` }}
                      />
                    </div>
                  </div>
                )}

                {errorMsg && (
                  <div className="rounded-xl border border-rose-500/40 bg-rose-950/30 p-3.5 text-xs text-rose-200 flex items-start gap-2">
                    <AlertTriangle className="h-4 w-4 text-rose-400 shrink-0 mt-0.5" />
                    <p>{errorMsg}</p>
                  </div>
                )}

                <button
                  type="submit"
                  disabled={
                    busy ||
                    !editInstruction.trim() ||
                    (!editSourceDataUrl && !editSourceId) ||
                    !activeModel?.configured ||
                    !activeModel?.supportsEditing
                  }
                  className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-white px-5 py-3 text-sm font-semibold text-black hover:bg-zinc-200 disabled:opacity-40 transition-colors"
                >
                  <Wand2 className="h-4 w-4" />
                  <span>{busy ? 'Applying AI Edit...' : 'Apply AI Edit'}</span>
                </button>
              </form>
            )}

            {studioMode === 'analyze' && (
              <form onSubmit={runVisionAnalysis} className="space-y-5">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="rounded-xl border border-zinc-800 bg-[#050507] p-3.5 space-y-2.5">
                    <input
                      ref={visionUploadA}
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) readFileAsDataUrl(f, setVisionImageA);
                        e.target.value = '';
                      }}
                    />
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-semibold text-white">Primary Image</span>
                      <button
                        type="button"
                        onClick={() => visionUploadA.current?.click()}
                        className="text-zinc-300 hover:text-white underline"
                      >
                        {visionImageA ? 'Replace' : 'Upload'}
                      </button>
                    </div>
                    {visionImageA ? (
                      <img
                        src={visionImageA}
                        alt="Primary vision target"
                        className="h-36 w-full rounded-lg border border-zinc-800 object-contain bg-black"
                      />
                    ) : (
                      <button
                        type="button"
                        onClick={() => visionUploadA.current?.click()}
                        className="flex h-36 w-full flex-col items-center justify-center rounded-lg border border-dashed border-zinc-700 text-xs text-zinc-500 hover:border-zinc-500 hover:text-zinc-300"
                      >
                        <Upload className="h-5 w-5 mb-1.5" />
                        <span>Upload Image A</span>
                      </button>
                    )}
                  </div>

                  <div className="rounded-xl border border-zinc-800 bg-[#050507] p-3.5 space-y-2.5">
                    <input
                      ref={visionUploadB}
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) readFileAsDataUrl(f, setVisionImageB);
                        e.target.value = '';
                      }}
                    />
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-semibold text-zinc-300">Compare Image (Optional)</span>
                      <div className="flex items-center gap-2">
                        {visionImageB && (
                          <button
                            type="button"
                            onClick={() => setVisionImageB('')}
                            className="text-zinc-500 hover:text-white"
                          >
                            Clear
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => visionUploadB.current?.click()}
                          className="text-zinc-300 hover:text-white underline"
                        >
                          {visionImageB ? 'Replace' : 'Upload'}
                        </button>
                      </div>
                    </div>
                    {visionImageB ? (
                      <img
                        src={visionImageB}
                        alt="Comparison vision target"
                        className="h-36 w-full rounded-lg border border-zinc-800 object-contain bg-black"
                      />
                    ) : (
                      <button
                        type="button"
                        onClick={() => visionUploadB.current?.click()}
                        className="flex h-36 w-full flex-col items-center justify-center rounded-lg border border-dashed border-zinc-800 text-xs text-zinc-600 hover:border-zinc-600 hover:text-zinc-300"
                      >
                        <Layers className="h-5 w-5 mb-1.5" />
                        <span>Optional Image B</span>
                      </button>
                    )}
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium uppercase tracking-wide text-zinc-300 mb-2">
                    Vision Analysis Prompt
                  </label>
                  <textarea
                    rows={3}
                    value={visionPrompt}
                    onChange={(e) => setVisionPrompt(e.target.value)}
                    placeholder="Ask anything about the image(s): OCR extraction, diagram breakdown, UI/UX audit, or side-by-side comparison..."
                    className="w-full rounded-xl border border-zinc-800 bg-[#050507] p-3.5 text-sm text-white placeholder:text-zinc-600 focus:border-zinc-400 focus:outline-none"
                  />
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {[
                      { label: 'Extract Text (OCR)', p: 'Extract and format all visible text, tables, and numbers accurately.' },
                      { label: 'Diagram / Chart', p: 'Explain this diagram or chart step-by-step and summarize key insights.' },
                      { label: 'UI / Design Critique', p: 'Audit typography, spacing, hierarchy, contrast, and usability issues.' },
                      { label: 'Compare A vs B', p: 'List exact visual, layout, lighting, and content differences between Image A and Image B.' },
                    ].map((preset) => (
                      <button
                        key={preset.label}
                        type="button"
                        onClick={() => setVisionPrompt(preset.p)}
                        className="rounded-lg border border-zinc-800 bg-[#050507] px-2.5 py-1 text-[11px] text-zinc-300 hover:border-zinc-500 hover:text-white"
                      >
                        {preset.label}
                      </button>
                    ))}
                  </div>
                </div>

                {errorMsg && (
                  <div className="rounded-xl border border-rose-500/40 bg-rose-950/30 p-3.5 text-xs text-rose-200 flex items-start gap-2">
                    <AlertTriangle className="h-4 w-4 text-rose-400 shrink-0 mt-0.5" />
                    <p>{errorMsg}</p>
                  </div>
                )}

                <button
                  type="submit"
                  disabled={busy || !visionImageA}
                  className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-white px-5 py-3 text-sm font-semibold text-black hover:bg-zinc-200 disabled:opacity-40 transition-colors"
                >
                  <ScanEye className="h-4 w-4" />
                  <span>{busy ? 'Analyzing Vision...' : 'Run Vision Analysis'}</span>
                </button>

                {visionResult && (
                  <div className="rounded-xl border border-zinc-800 bg-[#050507] p-4 max-h-96 overflow-y-auto">
                    <MarkdownRenderer content={visionResult} />
                  </div>
                )}
              </form>
            )}
          </div>

          {/* Right Column: Model Switching, Customization & Advanced Controls */}
          <div className="lg:col-span-5 rounded-2xl border border-zinc-800 bg-[#0A0B0E] p-5 sm:p-6 space-y-5">
            <div className="flex items-center justify-between border-b border-zinc-800 pb-3">
              <h3 className="font-display text-sm font-semibold text-white flex items-center gap-2">
                <Sliders className="h-4 w-4 text-zinc-400" />
                <span>Model &amp; Generation Parameters</span>
              </h3>
              <span className="text-[11px] font-mono text-zinc-500">
                {activeModel?.providerLabel || 'Provider'}
              </span>
            </div>

            {/* Image Model / Provider Switcher */}
            <div>
              <label
                htmlFor="image-model-select"
                className="block text-xs font-medium text-zinc-400 mb-1.5"
              >
                Image Generation Model
              </label>
              <select
                id="image-model-select"
                value={selectedModelId}
                onChange={(e) => setSelectedModelId(e.target.value)}
                className="w-full rounded-xl border border-zinc-800 bg-[#050507] px-3 py-2.5 text-xs text-white focus:border-zinc-400 focus:outline-none"
              >
                {models.map((m) => (
                  <option key={m.id} value={m.id} disabled={!m.configured}>
                    {m.name} ({m.providerLabel})
                    {!m.configured
                      ? ` — Unconfigured (${m.requiresEnvKey})`
                      : m.verifiedConnected
                        ? ' — Verified'
                        : ''}
                  </option>
                ))}
              </select>
              {activeModel && (
                <p className="mt-1.5 text-[11px] text-zinc-500">{activeModel.description}</p>
              )}
            </div>

            {/* Aspect Ratio Selector */}
            <div>
              <label className="block text-xs font-medium text-zinc-400 mb-2">
                Aspect Ratio
              </label>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {ASPECT_RATIOS.map((ar) => {
                  const supported = !activeModel || activeModel.supportedAspectRatios.includes(ar.id);
                  return (
                    <button
                      key={ar.id}
                      type="button"
                      disabled={!supported}
                      onClick={() => setAspectRatio(ar.id)}
                      className={`rounded-lg border px-2.5 py-2 text-center transition-colors disabled:opacity-35 ${
                        aspectRatio === ar.id
                          ? 'border-zinc-200 bg-zinc-100 text-black'
                          : 'border-zinc-800 bg-[#050507] text-zinc-300 hover:border-zinc-600'
                      }`}
                    >
                      <span className="block text-xs font-semibold">{ar.label}</span>
                      <span className="block font-mono text-[10px] opacity-75">{ar.tag}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Resolution + Number of Images */}
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-zinc-400 mb-2">
                  Resolution
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {(activeModel?.supportedResolutions || ['standard']).map((resOpt) => (
                    <button
                      key={resOpt}
                      type="button"
                      onClick={() => setResolution(resOpt)}
                      className={`flex-1 rounded-lg border px-2.5 py-2 text-xs font-mono uppercase transition-colors ${
                        resolution === resOpt
                          ? 'border-zinc-200 bg-zinc-100 text-black font-semibold'
                          : 'border-zinc-800 bg-[#050507] text-zinc-300 hover:border-zinc-600'
                      }`}
                    >
                      {resOpt}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-zinc-400 mb-2">
                  Number of Images
                </label>
                <div className="grid grid-cols-4 gap-1.5">
                  {[1, 2, 3, 4].map((num) => (
                    <button
                      key={num}
                      type="button"
                      disabled={studioMode === 'edit'}
                      onClick={() => setImageCount(num)}
                      className={`rounded-lg border py-2 text-xs font-mono tabular-nums transition-colors disabled:opacity-35 ${
                        imageCount === num
                          ? 'border-zinc-200 bg-zinc-100 text-black font-semibold'
                          : 'border-zinc-800 bg-[#050507] text-zinc-300 hover:border-zinc-600'
                      }`}
                    >
                      {num}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Expandable Advanced Generation Settings */}
            <div className="border-t border-zinc-800 pt-3">
              <button
                type="button"
                onClick={() => setShowAdvanced((v) => !v)}
                className="flex w-full items-center justify-between text-xs font-medium text-zinc-300 hover:text-white"
              >
                <span>Advanced Generation Settings (Lighting, Camera, Palette, Seed)</span>
                {showAdvanced ? (
                  <ChevronUp className="h-4 w-4 text-zinc-500" />
                ) : (
                  <ChevronDown className="h-4 w-4 text-zinc-500" />
                )}
              </button>

              {showAdvanced && (
                <div className="mt-4 space-y-3 text-xs">
                  <div>
                    <label className="block text-zinc-400 mb-1">Lighting Style</label>
                    <select
                      value={lightingStyle}
                      onChange={(e) => setLightingStyle(e.target.value)}
                      className="w-full rounded-lg border border-zinc-800 bg-[#050507] px-3 py-2 text-zinc-100"
                    >
                      {LIGHTING_OPTIONS.map((opt) => (
                        <option key={opt || 'auto'} value={opt}>
                          {opt || 'Automatic (Style-matched lighting)'}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-zinc-400 mb-1">Camera &amp; Lens</label>
                    <select
                      value={cameraStyle}
                      onChange={(e) => setCameraStyle(e.target.value)}
                      className="w-full rounded-lg border border-zinc-800 bg-[#050507] px-3 py-2 text-zinc-100"
                    >
                      {CAMERA_OPTIONS.map((opt) => (
                        <option key={opt || 'auto'} value={opt}>
                          {opt || 'Automatic Framing & Lens'}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-zinc-400 mb-1">Color &amp; Composition</label>
                    <select
                      value={colorPreference || compositionPreference}
                      onChange={(e) => {
                        setColorPreference(e.target.value);
                        setCompositionPreference('');
                      }}
                      className="w-full rounded-lg border border-zinc-800 bg-[#050507] px-3 py-2 text-zinc-100"
                    >
                      {COLOR_COMPOSITION_OPTIONS.map((opt) => (
                        <option key={opt || 'auto'} value={opt}>
                          {opt || 'Balanced Default Composition'}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-zinc-400 mb-1">Seed (optional integer)</label>
                    <input
                      type="number"
                      value={seedInput}
                      onChange={(e) => setSeedInput(e.target.value)}
                      placeholder="Random seed if empty"
                      className="w-full rounded-lg border border-zinc-800 bg-[#050507] px-3 py-2 font-mono text-zinc-100 placeholder:text-zinc-600"
                    />
                  </div>

                  {selectedModelId === 'gemini-nano-banana-3' && (
                    <div className="space-y-2 pt-1">
                      <label className="flex items-center justify-between cursor-pointer text-zinc-300">
                        <span>Transparent PNG Background</span>
                        <input
                          type="checkbox"
                          checked={transparentBg}
                          onChange={(e) => setTransparentBg(e.target.checked)}
                          className="accent-zinc-200"
                        />
                      </label>
                      <label className="flex items-center justify-between cursor-pointer text-zinc-300">
                        <span>Web &amp; Image Search Grounding</span>
                        <input
                          type="checkbox"
                          checked={useSearchGrounding}
                          onChange={(e) => setUseSearchGrounding(e.target.checked)}
                          className="accent-zinc-200"
                        />
                      </label>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Generated Image Gallery */}
        <section className="space-y-4 pt-2">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-zinc-800 pb-3">
            <div>
              <h3 className="font-display text-lg font-semibold text-white">
                Studio Gallery
              </h3>
              <p className="text-xs text-zinc-500">
                Inspect full resolution previews, edit in natural language, create variations, or export assets.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <input
                type="text"
                value={gallerySearch}
                onChange={(e) => setGallerySearch(e.target.value)}
                placeholder="Search prompts or styles..."
                className="rounded-lg border border-zinc-800 bg-[#0A0B0E] px-3 py-1.5 text-xs text-white placeholder:text-zinc-600 focus:border-zinc-500 focus:outline-none"
              />
              <div className="inline-flex rounded-lg border border-zinc-800 bg-[#0A0B0E] p-0.5 text-xs">
                <button
                  type="button"
                  onClick={() => setGalleryFilter('all')}
                  className={`rounded-md px-3 py-1 font-medium transition-colors ${
                    galleryFilter === 'all' ? 'bg-zinc-100 text-black' : 'text-zinc-400 hover:text-white'
                  }`}
                >
                  All ({gallery.length})
                </button>
                <button
                  type="button"
                  onClick={() => setGalleryFilter('favorites')}
                  className={`rounded-md px-3 py-1 font-medium transition-colors ${
                    galleryFilter === 'favorites'
                      ? 'bg-zinc-100 text-black'
                      : 'text-zinc-400 hover:text-white'
                  }`}
                >
                  Favorites ({gallery.filter((g) => g.favorite).length})
                </button>
              </div>
            </div>
          </div>

          {filteredGallery.length === 0 ? (
            <div className="rounded-2xl border border-zinc-800 bg-[#0A0B0E] px-6 py-16 text-center space-y-2">
              <ImageIcon className="h-8 w-8 text-zinc-600 mx-auto" />
              <p className="text-sm font-medium text-zinc-300">
                {gallery.length === 0
                  ? 'No generated images yet.'
                  : 'No gallery images match your current filter.'}
              </p>
              <p className="text-xs text-zinc-500 max-w-md mx-auto">
                Enter a detailed prompt above, select a creative style and aspect ratio, and generate your first visual asset.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
              {filteredGallery.map((item, idx) => (
                <motion.article
                  key={item.id}
                  initial={disableMotion ? false : { opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{
                    duration: disableMotion ? 0 : 0.2,
                    delay: disableMotion ? 0 : Math.min(idx * 0.03, 0.24),
                    ease: [0.16, 1, 0.3, 1],
                  }}
                  className="group overflow-hidden rounded-2xl border border-zinc-800 bg-[#0A0B0E] hover:border-zinc-600 transition-colors flex flex-col"
                >
                  {/* Large Image Preview Stage */}
                  <div className="relative aspect-square w-full overflow-hidden bg-[#050507]">
                    <AuthenticatedStudioImage
                      imageId={item.id}
                      previewDataUrl={previewMap[item.id]}
                      alt={item.prompt}
                      className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.02]"
                    />
                    <div className="pointer-events-none absolute inset-x-0 bottom-0 h-24 bg-gradient-to-t from-black/85 via-black/35 to-transparent" />
                    <div className="absolute top-3 right-3 flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => void handleToggleFavorite(item)}
                        aria-label={item.favorite ? 'Remove from favorites' : 'Save to favorites'}
                        title={item.favorite ? 'Favorited' : 'Save to favorites'}
                        className={`rounded-lg border p-2 backdrop-blur-md transition-colors ${
                          item.favorite
                            ? 'border-zinc-200 bg-white text-black'
                            : 'border-zinc-700/80 bg-black/70 text-zinc-200 hover:border-zinc-400'
                        }`}
                      >
                        <Heart className={`h-3.5 w-3.5 ${item.favorite ? 'fill-current' : ''}`} />
                      </button>
                      <button
                        type="button"
                        onClick={() => setViewerImageId(item.id)}
                        aria-label="Open full-screen viewer"
                        title="Full-screen viewer"
                        className="rounded-lg border border-zinc-700/80 bg-black/70 p-2 text-zinc-200 backdrop-blur-md hover:border-zinc-400 hover:text-white"
                      >
                        <Maximize2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>

                  {/* Clean Metadata & Action Bar */}
                  <div className="p-4 space-y-3 flex-1 flex flex-col justify-between">
                    <div>
                      <p className="line-clamp-2 text-sm font-medium text-white">
                        {item.prompt}
                      </p>
                      <p className="mt-1.5 text-xs text-zinc-400 tabular-nums">
                        {ALL_STYLES.find((s) => s.id === item.style)?.label || item.style} ·{' '}
                        {item.aspectRatio} · {item.resolution} · {item.modelName}
                        {item.isEdited ? ' · Edited' : ''}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-zinc-800/80">
                      <button
                        type="button"
                        onClick={() => void handleDownloadImage(item)}
                        className="inline-flex items-center gap-1 rounded-lg border border-zinc-800 bg-[#050507] px-2.5 py-1.5 text-[11px] font-medium text-zinc-200 hover:border-zinc-500 hover:text-white"
                      >
                        <Download className="h-3 w-3" />
                        <span>Download</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleLoadIntoEditor(item)}
                        className="inline-flex items-center gap-1 rounded-lg border border-zinc-800 bg-[#050507] px-2.5 py-1.5 text-[11px] font-medium text-zinc-200 hover:border-zinc-500 hover:text-white"
                      >
                        <Wand2 className="h-3 w-3" />
                        <span>Edit</span>
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() =>
                          void runGeneration({
                            prompt: item.prompt,
                            negativePrompt: item.negativePrompt,
                            style: item.style,
                            aspectRatio: item.aspectRatio,
                            resolution: item.resolution,
                            count: 2,
                            modelId: item.modelId,
                          })
                        }
                        className="inline-flex items-center gap-1 rounded-lg border border-zinc-800 bg-[#050507] px-2.5 py-1.5 text-[11px] font-medium text-zinc-200 hover:border-zinc-500 hover:text-white disabled:opacity-40"
                      >
                        <Layers className="h-3 w-3" />
                        <span>Variations</span>
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() =>
                          void runGeneration({
                            prompt: item.prompt,
                            negativePrompt: item.negativePrompt,
                            style: item.style,
                            aspectRatio: item.aspectRatio,
                            resolution: item.resolution,
                            count: 1,
                            modelId: item.modelId,
                          })
                        }
                        className="inline-flex items-center gap-1 rounded-lg border border-zinc-800 bg-[#050507] px-2.5 py-1.5 text-[11px] font-medium text-zinc-200 hover:border-zinc-500 hover:text-white disabled:opacity-40"
                      >
                        <RefreshCw className="h-3 w-3" />
                        <span>Regenerate</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setPromptModalItem(item)}
                        className="inline-flex items-center gap-1 rounded-lg border border-zinc-800 bg-[#050507] px-2.5 py-1.5 text-[11px] font-medium text-zinc-200 hover:border-zinc-500 hover:text-white"
                      >
                        <Eye className="h-3 w-3" />
                        <span>Prompt</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDeleteImage(item.id)}
                        aria-label="Delete image"
                        className="ml-auto rounded-lg border border-zinc-800 bg-[#050507] p-1.5 text-zinc-500 hover:border-rose-500/50 hover:text-rose-400"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                </motion.article>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* Full-Screen Luxury Image Viewer */}
      <AnimatePresence>
        {viewerItem && (
          <motion.div
            initial={disableMotion ? false : { opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={disableMotion ? undefined : { opacity: 0 }}
            className="fixed inset-0 z-50 flex flex-col bg-black/95 backdrop-blur-md"
          >
            <div className="flex items-center justify-between border-b border-zinc-800 px-5 py-3.5">
              <div className="min-w-0">
                <p className="truncate text-sm font-medium text-white">{viewerItem.prompt}</p>
                <p className="text-xs text-zinc-400 tabular-nums">
                  {viewerItem.modelName} · {viewerItem.aspectRatio} · {viewerItem.resolution}
                  {viewerItem.latencyMs ? ` · ${(viewerItem.latencyMs / 1000).toFixed(1)}s` : ''}
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => void handleToggleFavorite(viewerItem)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-700 px-3 py-1.5 text-xs text-zinc-200 hover:border-white"
                >
                  <Bookmark className={`h-3.5 w-3.5 ${viewerItem.favorite ? 'fill-white' : ''}`} />
                  <span>{viewerItem.favorite ? 'Favorited' : 'Favorite'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleLoadIntoEditor(viewerItem)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-700 px-3 py-1.5 text-xs text-zinc-200 hover:border-white"
                >
                  <Wand2 className="h-3.5 w-3.5" />
                  <span>Edit Image</span>
                </button>
                <button
                  type="button"
                  onClick={() => void handleDownloadImage(viewerItem)}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-white px-3 py-1.5 text-xs font-semibold text-black hover:bg-zinc-200"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>Download</span>
                </button>
                <button
                  type="button"
                  onClick={() => setViewerImageId(null)}
                  aria-label="Close full-screen viewer"
                  className="rounded-lg border border-zinc-700 p-1.5 text-zinc-300 hover:text-white"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            <div className="relative flex-1 min-h-0 flex items-center justify-center p-6">
              {viewerIndex > 0 && (
                <button
                  type="button"
                  onClick={() => setViewerImageId(filteredGallery[viewerIndex - 1].id)}
                  aria-label="Previous image"
                  className="absolute left-4 z-10 rounded-full border border-zinc-700 bg-black/80 p-3 text-white hover:border-white"
                >
                  <ArrowLeft className="h-4 w-4" />
                </button>
              )}

              <AuthenticatedStudioImage
                imageId={viewerItem.id}
                previewDataUrl={previewMap[viewerItem.id]}
                alt={viewerItem.prompt}
                className="max-h-full max-w-full rounded-xl border border-zinc-800 object-contain"
              />

              {viewerIndex < filteredGallery.length - 1 && (
                <button
                  type="button"
                  onClick={() => setViewerImageId(filteredGallery[viewerIndex + 1].id)}
                  aria-label="Next image"
                  className="absolute right-4 z-10 rounded-full border border-zinc-700 bg-black/80 p-3 text-white hover:border-white"
                >
                  <ArrowRight className="h-4 w-4" />
                </button>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Generation Prompt & Metadata Inspector Modal */}
      {promptModalItem && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-xs">
          <div className="w-full max-w-xl rounded-2xl border border-zinc-700 bg-[#0A0B0E] p-6 space-y-4 text-xs">
            <div className="flex items-center justify-between border-b border-zinc-800 pb-3">
              <h4 className="font-display text-base font-semibold text-white">
                Generation Prompt &amp; Metadata
              </h4>
              <button
                type="button"
                onClick={() => setPromptModalItem(null)}
                className="text-zinc-400 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-3">
              <div>
                <p className="text-zinc-500 uppercase font-mono text-[10px] mb-1">Original Prompt</p>
                <p className="rounded-lg border border-zinc-800 bg-[#050507] p-3 text-zinc-100 leading-relaxed">
                  {promptModalItem.prompt}
                </p>
              </div>
              {promptModalItem.negativePrompt && (
                <div>
                  <p className="text-zinc-500 uppercase font-mono text-[10px] mb-1">Negative Prompt</p>
                  <p className="rounded-lg border border-zinc-800 bg-[#050507] p-2.5 text-zinc-300">
                    {promptModalItem.negativePrompt}
                  </p>
                </div>
              )}
              <div>
                <p className="text-zinc-500 uppercase font-mono text-[10px] mb-1">
                  Compiled Provider Directive
                </p>
                <p className="rounded-lg border border-zinc-800 bg-[#050507] p-3 text-zinc-300 whitespace-pre-wrap">
                  {promptModalItem.compiledPrompt}
                </p>
              </div>
              <div className="grid grid-cols-2 gap-2 pt-1 text-zinc-400 tabular-nums">
                <span>Model: {promptModalItem.modelName}</span>
                <span>Aspect: {promptModalItem.aspectRatio}</span>
                <span>Resolution: {promptModalItem.resolution}</span>
                <span>Style: {promptModalItem.style}</span>
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => {
                  void navigator.clipboard.writeText(promptModalItem.prompt);
                  setCopiedId(promptModalItem.id);
                  setTimeout(() => setCopiedId(null), 2000);
                }}
                className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-700 px-3 py-1.5 text-xs text-white hover:border-zinc-400"
              >
                <Copy className="h-3.5 w-3.5" />
                <span>{copiedId === promptModalItem.id ? 'Copied' : 'Copy Prompt'}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setPrompt(promptModalItem.prompt);
                  if (promptModalItem.negativePrompt) setNegativePrompt(promptModalItem.negativePrompt);
                  setStyle(promptModalItem.style);
                  setAspectRatio(promptModalItem.aspectRatio);
                  setResolution(promptModalItem.resolution);
                  setStudioMode('generate');
                  setPromptModalItem(null);
                }}
                className="rounded-lg bg-white px-3.5 py-1.5 text-xs font-semibold text-black hover:bg-zinc-200"
              >
                Reuse in Studio
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Client-Side Canvas Crop & Aspect Resize Modal */}
      {cropModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-xs">
          <div className="w-full max-w-md rounded-2xl border border-zinc-700 bg-[#0A0B0E] p-6 space-y-4 text-xs">
            <div className="flex items-center justify-between border-b border-zinc-800 pb-3">
              <h4 className="font-display text-base font-semibold text-white flex items-center gap-2">
                <Crop className="h-4 w-4 text-zinc-300" />
                <span>Crop &amp; Resize Canvas</span>
              </h4>
              <button
                type="button"
                onClick={() => setCropModalOpen(false)}
                className="text-zinc-400 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-3">
              <div>
                <label className="block text-zinc-400 mb-1.5">Center Crop Aspect Ratio</label>
                <div className="grid grid-cols-4 gap-2">
                  {(['original', '1:1', '16:9', '3:4'] as const).map((ar) => (
                    <button
                      key={ar}
                      type="button"
                      onClick={() => setCropAspect(ar)}
                      className={`rounded-lg border py-2 font-mono ${
                        cropAspect === ar
                          ? 'border-white bg-white text-black font-semibold'
                          : 'border-zinc-800 bg-[#050507] text-zinc-300'
                      }`}
                    >
                      {ar === 'original' ? 'Orig' : ar}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-zinc-400 mb-1.5">Max Output Width (px)</label>
                <select
                  value={cropMaxWidth}
                  onChange={(e) => setCropMaxWidth(Number(e.target.value))}
                  className="w-full rounded-lg border border-zinc-800 bg-[#050507] px-3 py-2 text-zinc-100"
                >
                  <option value={512}>512 px</option>
                  <option value={1024}>1024 px</option>
                  <option value={1536}>1536 px</option>
                  <option value={2048}>2048 px</option>
                </select>
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setCropModalOpen(false)}
                className="rounded-lg border border-zinc-700 px-3 py-1.5 text-zinc-300 hover:text-white"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void applyCanvasCropResize()}
                className="rounded-lg bg-white px-4 py-1.5 font-semibold text-black hover:bg-zinc-200"
              >
                Apply to Editor Canvas
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
