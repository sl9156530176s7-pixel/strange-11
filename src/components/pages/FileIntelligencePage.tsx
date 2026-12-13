import React, { useEffect, useRef, useState } from 'react';
import {
  Download,
  FileText,
  GitCompare,
  Search,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import { WorkspaceFile } from '../../types/platform.ts';
import { apiDownloadBlob, apiFetch, fileToBase64 } from '../../services/apiClient.ts';
import { MarkdownRenderer } from '../MarkdownRenderer.tsx';

export const FileIntelligencePage: React.FC = () => {
  const [files, setFiles] = useState<WorkspaceFile[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [compareId, setCompareId] = useState<string>('');
  const [question, setQuestion] = useState('');
  const [docSearch, setDocSearch] = useState('');
  const [analysisText, setAnalysisText] = useState('');
  const [modelUsed, setModelUsed] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const uploadRef = useRef<HTMLInputElement | null>(null);

  const loadFiles = async () => {
    const res = await apiFetch<{ files: WorkspaceFile[] }>('/api/files');
    setFiles(res.files);
    if (!selectedId && res.files[0]) setSelectedId(res.files[0].id);
  };

  useEffect(() => {
    void loadFiles();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const selectedFile = files.find((f) => f.id === selectedId) || null;

  const handleUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError('');
    setBusy(true);
    try {
      const base64Data = await fileToBase64(file);
      const res = await apiFetch<{ file: WorkspaceFile }>('/api/files/upload', {
        method: 'POST',
        body: JSON.stringify({
          filename: file.name,
          mimeType: file.type || 'application/octet-stream',
          base64Data,
        }),
      });
      setFiles((prev) => [res.file, ...prev]);
      setSelectedId(res.file.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'File upload failed.');
    } finally {
      setBusy(false);
      e.target.value = '';
    }
  };

  const handleAnalyze = async (
    action: 'summarize' | 'extract_info' | 'extract_tables' | 'notes' | 'report' | 'qa'
  ) => {
    if (!selectedFile) return;
    setBusy(true);
    setError('');
    try {
      const res = await apiFetch<{ text: string; modelUsed: string }>(
        `/api/files/${selectedFile.id}/analyze`,
        {
          method: 'POST',
          body: JSON.stringify({ action, question }),
        }
      );
      setAnalysisText(res.text);
      setModelUsed(res.modelUsed);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Analysis failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleCompare = async () => {
    if (!selectedFile || !compareId) return;
    setBusy(true);
    setError('');
    try {
      const res = await apiFetch<{ text: string; modelUsed: string }>('/api/files/compare', {
        method: 'POST',
        body: JSON.stringify({ fileIdA: selectedFile.id, fileIdB: compareId }),
      });
      setAnalysisText(res.text);
      setModelUsed(res.modelUsed);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Comparison failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleExport = async (format: 'pdf' | 'docx') => {
    if (!analysisText.trim()) return;
    await apiDownloadBlob(
      '/api/files/export-report',
      {
        method: 'POST',
        body: JSON.stringify({
          title: selectedFile ? `${selectedFile.originalName} Analysis` : 'Document Report',
          body: analysisText,
          format,
        }),
      },
      `strange11-report.${format}`
    );
  };

  const handleDelete = async (id: string) => {
    await apiFetch(`/api/files/${id}`, { method: 'DELETE' });
    setFiles((prev) => prev.filter((f) => f.id !== id));
    if (selectedId === id) setSelectedId(null);
  };

  const searchMatches =
    selectedFile && docSearch.trim()
      ? selectedFile.extractedText
          .split('\n')
          .filter((line) => line.toLowerCase().includes(docSearch.trim().toLowerCase()))
          .slice(0, 20)
      : [];

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 py-8 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl font-bold text-slate-900 dark:text-white">
            File Intelligence
          </h2>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            Supports PDF, DOCX, TXT, CSV, XLSX, PPTX, PNG, JPG, JPEG, WEBP (up to 12 MB). Ask questions with page/section references.
          </p>
        </div>

        <div>
          <input
            ref={uploadRef}
            type="file"
            accept=".pdf,.docx,.txt,.csv,.xlsx,.pptx,.png,.jpg,.jpeg,.webp"
            onChange={(e) => void handleUpload(e)}
            className="hidden"
          />
          <button
            type="button"
            onClick={() => uploadRef.current?.click()}
            disabled={busy}
            className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2.5 text-xs font-semibold text-white hover:bg-blue-500 cursor-pointer"
          >
            <Upload className="w-4 h-4" />
            <span>Upload Document</span>
          </button>
        </div>
      </div>

      {error && (
        <div className="rounded-lg border border-red-500/40 bg-red-950/50 p-3 text-xs text-red-200">
          {error}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Stored Files List */}
        <div className="lg:col-span-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B111E] p-4 space-y-3">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Uploaded Files</h3>
          {files.length === 0 ? (
            <div className="text-xs text-slate-500 py-6 text-center">
              Upload a document, spreadsheet, presentation, or image to inspect it.
            </div>
          ) : (
            <div className="space-y-1.5 max-h-[480px] overflow-y-auto">
              {files.map((f) => (
                <div
                  key={f.id}
                  className={`flex items-center justify-between gap-2 rounded-lg px-3 py-2 text-xs ${
                    selectedId === f.id
                      ? 'bg-sky-500/12 text-sky-600 dark:text-sky-300 font-medium'
                      : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#10182A]'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => setSelectedId(f.id)}
                    className="flex-1 text-left truncate cursor-pointer"
                  >
                    <div className="truncate">{f.originalName}</div>
                    <div className="text-[11px] text-slate-500 tabular-nums">
                      {Math.max(1, Math.round(f.sizeBytes / 1024))} KB · {f.previewType}
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleDelete(f.id)}
                    className="p-1 text-slate-400 hover:text-red-400 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Workspace */}
        <div className="lg:col-span-8 space-y-5">
          {selectedFile ? (
            <>
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B111E] p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <FileText className="w-4 h-4 text-sky-400" />
                    <span className="text-sm font-semibold text-slate-900 dark:text-white">
                      {selectedFile.originalName}
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {(
                      [
                        ['summarize', 'Summarize'],
                        ['extract_info', 'Extract Info'],
                        ['extract_tables', 'Extract Tables'],
                        ['notes', 'Generate Notes'],
                        ['report', 'Create Report'],
                      ] as const
                    ).map(([act, label]) => (
                      <button
                        key={act}
                        type="button"
                        onClick={() => void handleAnalyze(act)}
                        disabled={busy}
                        className="rounded-lg border border-slate-300 dark:border-slate-700 px-2.5 py-1.5 text-xs hover:border-sky-500 cursor-pointer"
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    type="text"
                    value={question}
                    onChange={(e) => setQuestion(e.target.value)}
                    placeholder="Ask a question about this document (answers cite pages/sections)..."
                    className="flex-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#05070B] px-3 py-2 text-xs"
                  />
                  <button
                    type="button"
                    onClick={() => void handleAnalyze('qa')}
                    disabled={busy || !question.trim()}
                    className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-500 disabled:opacity-40 cursor-pointer"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>Ask Document</span>
                  </button>
                </div>

                {files.length > 1 && (
                  <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
                    <select
                      value={compareId}
                      onChange={(e) => setCompareId(e.target.value)}
                      className="rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#05070B] px-3 py-1.5 text-xs"
                    >
                      <option value="">Compare with another document...</option>
                      {files
                        .filter((f) => f.id !== selectedFile.id)
                        .map((f) => (
                          <option key={f.id} value={f.id}>
                            {f.originalName}
                          </option>
                        ))}
                    </select>
                    <button
                      type="button"
                      onClick={() => void handleCompare()}
                      disabled={busy || !compareId}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-1.5 text-xs hover:border-sky-500 disabled:opacity-40 cursor-pointer"
                    >
                      <GitCompare className="w-3.5 h-3.5" />
                      <span>Compare Documents</span>
                    </button>
                  </div>
                )}
              </div>

              {/* In-Document Search & Preview */}
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B111E] p-5 space-y-3">
                <div className="flex items-center justify-between gap-3">
                  <h4 className="text-xs font-semibold text-slate-900 dark:text-white">
                    File Preview & Text Search
                  </h4>
                  <div className="relative w-64">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="search"
                      value={docSearch}
                      onChange={(e) => setDocSearch(e.target.value)}
                      placeholder="Search inside file..."
                      className="w-full rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#05070B] pl-8 pr-2.5 py-1 text-xs"
                    />
                  </div>
                </div>

                {docSearch.trim() ? (
                  <div className="rounded-lg bg-slate-50 dark:bg-[#05070B] p-3 text-xs space-y-1 max-h-48 overflow-y-auto font-mono">
                    {searchMatches.length === 0 ? (
                      <div className="text-slate-500">No matches for "{docSearch}".</div>
                    ) : (
                      searchMatches.map((line, idx) => <div key={idx}>{line}</div>)
                    )}
                  </div>
                ) : selectedFile.previewType === 'image' ? (
                  <img
                    src={`/api/files/${selectedFile.id}/content`}
                    alt={selectedFile.originalName}
                    className="max-h-64 rounded-lg object-contain"
                    referrerPolicy="no-referrer"
                  />
                ) : selectedFile.previewType === 'table' && selectedFile.metadata.tablePreview ? (
                  <div className="overflow-x-auto max-h-56 border border-slate-200 dark:border-slate-800 rounded-lg">
                    <table className="w-full text-left text-xs tabular-nums">
                      <tbody>
                        {selectedFile.metadata.tablePreview.slice(0, 15).map((row, rIdx) => (
                          <tr key={rIdx} className={rIdx === 0 ? 'bg-slate-100 dark:bg-[#080C16] font-semibold' : ''}>
                            {row.slice(0, 10).map((cell, cIdx) => (
                              <td key={cIdx} className="border-b border-slate-200 dark:border-slate-800 px-2.5 py-1.5">
                                {cell}
                              </td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <pre className="rounded-lg bg-slate-50 dark:bg-[#05070B] p-3 text-xs font-mono text-slate-700 dark:text-slate-300 max-h-48 overflow-y-auto whitespace-pre-wrap">
                    {selectedFile.extractedText.slice(0, 4000)}
                  </pre>
                )}
              </div>

              {/* AI Analysis Result */}
              {analysisText && (
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B111E] p-5 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-mono text-slate-500">
                      Analysis · {modelUsed}
                    </span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => void handleExport('pdf')}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-300 dark:border-slate-700 px-2.5 py-1 text-xs hover:border-sky-500 cursor-pointer"
                      >
                        <Download className="w-3 h-3" />
                        <span>Export PDF</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleExport('docx')}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-300 dark:border-slate-700 px-2.5 py-1 text-xs hover:border-sky-500 cursor-pointer"
                      >
                        <Download className="w-3 h-3" />
                        <span>Export DOCX</span>
                      </button>
                    </div>
                  </div>
                  <MarkdownRenderer content={analysisText} />
                </div>
              )}
            </>
          ) : (
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B111E] p-12 text-center text-sm text-slate-500">
              Select or upload a file to run intelligence tasks.
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
