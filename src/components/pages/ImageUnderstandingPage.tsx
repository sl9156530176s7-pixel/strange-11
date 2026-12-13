import React, { useRef, useState } from 'react';
import { ScanEye, Trash2, Upload } from 'lucide-react';
import { apiFetch, fileToBase64 } from '../../services/apiClient.ts';
import { MarkdownRenderer } from '../MarkdownRenderer.tsx';

interface UploadedImage {
  name: string;
  mimeType: string;
  base64Data: string;
  previewUrl: string;
}

export const ImageUnderstandingPage: React.FC = () => {
  const [images, setImages] = useState<UploadedImage[]>([]);
  const [task, setTask] = useState<'describe' | 'ocr' | 'diagram' | 'compare' | 'qa'>('describe');
  const [question, setQuestion] = useState('');
  const [resultText, setResultText] = useState('');
  const [modelUsed, setModelUsed] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const inputRef = useRef<HTMLInputElement | null>(null);

  const handleUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const selected = Array.from(e.target.files || []).slice(0, 2);
    const loaded: UploadedImage[] = [];
    for (const file of selected) {
      const base64Data = await fileToBase64(file);
      loaded.push({
        name: file.name,
        mimeType: file.type || 'image/png',
        base64Data,
        previewUrl: `data:${file.type || 'image/png'};base64,${base64Data}`,
      });
    }
    setImages((prev) => [...prev, ...loaded].slice(0, 2));
    e.target.value = '';
  };

  const handleAnalyze = async (e: React.FormEvent) => {
    e.preventDefault();
    if (images.length === 0) return;
    setBusy(true);
    setError('');
    try {
      const res = await apiFetch<{ text: string; modelUsed: string }>('/api/vision/analyze', {
        method: 'POST',
        body: JSON.stringify({
          images: images.map((i) => ({
            name: i.name,
            mimeType: i.mimeType,
            base64Data: i.base64Data,
          })),
          task,
          question,
        }),
      });
      setResultText(res.text);
      setModelUsed(res.modelUsed);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Vision analysis failed.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 py-8 space-y-6">
      <div>
        <h2 className="font-display text-2xl font-bold text-slate-900 dark:text-white">
          Image Understanding
        </h2>
        <p className="text-sm text-slate-600 dark:text-slate-400">
          Upload one or two images to extract text, analyze diagrams, inspect charts, compare frames, or ask targeted visual questions.
        </p>
      </div>

      <form
        onSubmit={(e) => void handleAnalyze(e)}
        className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B111E] p-5 space-y-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <input
            ref={inputRef}
            type="file"
            multiple
            accept="image/png,image/jpeg,image/webp"
            onChange={(e) => void handleUpload(e)}
            className="hidden"
          />
          <button
            type="button"
            onClick={() => inputRef.current?.click()}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-300 dark:border-slate-700 px-3.5 py-2 text-xs font-medium hover:border-sky-500 cursor-pointer"
          >
            <Upload className="w-3.5 h-3.5" />
            <span>Upload Image(s) (max 2)</span>
          </button>

          <div className="flex flex-wrap gap-1.5">
            {[
              { id: 'describe', label: 'Describe' },
              { id: 'ocr', label: 'Extract Text (OCR)' },
              { id: 'diagram', label: 'Explain Diagram/Chart' },
              { id: 'compare', label: 'Compare 2 Images' },
              { id: 'qa', label: 'Ask Question' },
            ].map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setTask(t.id as typeof task)}
                className={`rounded-lg px-3 py-1.5 text-xs font-medium cursor-pointer ${
                  task === t.id
                    ? 'bg-blue-600 text-white'
                    : 'bg-slate-100 dark:bg-[#05070B] border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>
        </div>

        {images.length > 0 && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {images.map((img, idx) => (
              <div
                key={idx}
                className="relative rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-950 overflow-hidden"
              >
                <img
                  src={img.previewUrl}
                  alt={img.name}
                  className="w-full max-h-64 object-contain"
                  referrerPolicy="no-referrer"
                />
                <div className="flex items-center justify-between px-3 py-2 bg-[#080C16] text-xs text-slate-300">
                  <span className="truncate">{img.name}</span>
                  <button
                    type="button"
                    onClick={() => setImages((prev) => prev.filter((_, i) => i !== idx))}
                    className="text-slate-400 hover:text-red-400 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}

        {task === 'qa' && (
          <input
            type="text"
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            placeholder="Ask a specific question about the uploaded image(s)..."
            className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#05070B] px-3.5 py-2.5 text-sm"
          />
        )}

        <button
          type="submit"
          disabled={busy || images.length === 0}
          className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-5 py-2.5 text-xs font-semibold text-white hover:bg-blue-500 disabled:opacity-40 cursor-pointer"
        >
          <ScanEye className="w-4 h-4" />
          <span>{busy ? 'Analyzing Image...' : 'Analyze Image'}</span>
        </button>

        {error && (
          <div className="rounded-lg border border-red-500/40 bg-red-950/50 p-3 text-xs text-red-200">
            {error}
          </div>
        )}
      </form>

      {resultText && (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B111E] p-5 space-y-3">
          <div className="text-xs text-slate-500 font-mono">
            Vision Output · {modelUsed}
          </div>
          <MarkdownRenderer content={resultText} />
        </div>
      )}
    </div>
  );
};
