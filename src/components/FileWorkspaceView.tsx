import React, { useMemo, useRef, useState } from 'react';
import {
  ArrowRightLeft,
  Download,
  Edit3,
  FilePlus2,
  FileSpreadsheet,
  FileText,
  FolderPlus,
  MessageSquarePlus,
  Search,
  Sparkles,
  Tag,
  Trash2,
  Upload,
} from 'lucide-react';
import type { WorkspaceFile } from '../types/strange';
import { apiFetch, apiJson, downloadBlob, formatBytes } from '../utils/api';
import { ConfirmDialog } from './ConfirmDialog';
import { MarkdownRenderer } from './MarkdownRenderer';

interface FileWorkspaceViewProps {
  files: WorkspaceFile[];
  onFilesChange: (next: WorkspaceFile[]) => void;
  onAttachToChat: (file: WorkspaceFile) => void;
  onOpenInDocumentIntel: (fileId: string) => void;
}

const WORKSPACE_QUOTA_BYTES = 500 * 1024 * 1024;

export const FileWorkspaceView: React.FC<FileWorkspaceViewProps> = ({
  files,
  onFilesChange,
  onAttachToChat,
  onOpenInDocumentIntel,
}) => {
  const [search, setSearch] = useState('');
  const [activeFolder, setActiveFolder] = useState('All');
  const [sortBy, setSortBy] = useState<'date' | 'name' | 'size' | 'type'>('date');
  const [customFolders, setCustomFolders] = useState<string[]>(['General', 'Research', 'Projects']);
  const [newFolderName, setNewFolderName] = useState('');
  const [newTagInput, setNewTagInput] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(files[0]?.id || null);
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState('');
  const [analysisOutput, setAnalysisOutput] = useState('');
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [convertFmt, setConvertFmt] = useState<'csv' | 'xlsx' | 'md' | 'txt' | 'html' | 'json'>('txt');
  const [error, setError] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<WorkspaceFile | null>(null);
  const [showNewDoc, setShowNewDoc] = useState(false);
  const [newDocTitle, setNewDocTitle] = useState('');
  const [newDocExt, setNewDocExt] = useState<'md' | 'txt'>('md');
  const [newDocContent, setNewDocContent] = useState('');

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const totalUsedBytes = useMemo(
    () => files.reduce((acc, f) => acc + f.size, 0),
    [files]
  );
  const usagePct = Math.min(100, Math.round((totalUsedBytes / WORKSPACE_QUOTA_BYTES) * 1000) / 10);

  const folders = useMemo(() => {
    const set = new Set<string>(customFolders);
    files.forEach((f) => set.add(f.folder || 'General'));
    return ['All', 'Recent', ...Array.from(set)];
  }, [files, customFolders]);

  const filteredFiles = useMemo(() => {
    const list = files.filter((f) => {
      const folderOk =
        activeFolder === 'All' ||
        activeFolder === 'Recent' ||
        (f.folder || 'General') === activeFolder;
      const q = search.trim().toLowerCase();
      const qOk =
        !q ||
        f.name.toLowerCase().includes(q) ||
        (f.tags || []).some((t) => t.toLowerCase().includes(q)) ||
        (f.extractedText || '').toLowerCase().includes(q);
      return folderOk && qOk;
    });

    const sorted = [...list].sort((a, b) => {
      if (sortBy === 'name') return a.name.localeCompare(b.name);
      if (sortBy === 'size') return b.size - a.size;
      if (sortBy === 'type') return a.previewType.localeCompare(b.previewType);
      return new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime();
    });

    return activeFolder === 'Recent' ? sorted.slice(0, 10) : sorted;
  }, [files, activeFolder, search, sortBy]);

  const selectedFile = useMemo(
    () => files.find((f) => f.id === selectedId) || null,
    [files, selectedId]
  );

  const handleUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError(null);
    setUploading(true);

    try {
      const base64Data = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = () => reject(new Error('Failed to read selected file'));
        reader.readAsDataURL(file);
      });

      const targetFolder =
        activeFolder === 'All' || activeFolder === 'Recent' ? 'General' : activeFolder;
      const res = await apiJson<{ file: WorkspaceFile }>('/api/files/upload', {
        method: 'POST',
        body: JSON.stringify({
          name: file.name,
          mimeType: file.type || 'application/octet-stream',
          base64Data,
          folder: targetFolder,
        }),
      });
      onFilesChange([res.file, ...files]);
      setSelectedId(res.file.id);
      setAnalysisOutput('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'File upload failed');
    } finally {
      setUploading(false);
      e.target.value = '';
    }
  };

  const handleCreateFolder = () => {
    const trimmed = newFolderName.trim();
    if (!trimmed) return;
    if (!customFolders.includes(trimmed)) {
      setCustomFolders((prev) => [...prev, trimmed]);
    }
    setActiveFolder(trimmed);
    setNewFolderName('');
  };

  const handleRenameSubmit = async (file: WorkspaceFile) => {
    const trimmed = renameValue.trim();
    if (!trimmed) {
      setRenamingId(null);
      return;
    }
    try {
      const res = await apiJson<{ file: WorkspaceFile }>(`/api/files/${file.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ name: trimmed }),
      });
      onFilesChange(files.map((f) => (f.id === file.id ? res.file : f)));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Rename failed');
    } finally {
      setRenamingId(null);
    }
  };

  const handleMoveFolder = async (file: WorkspaceFile, folder: string) => {
    try {
      const res = await apiJson<{ file: WorkspaceFile }>(`/api/files/${file.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ folder }),
      });
      onFilesChange(files.map((f) => (f.id === file.id ? res.file : f)));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Move failed');
    }
  };

  const handleUpdateTags = async (file: WorkspaceFile, nextTags: string[]) => {
    try {
      const res = await apiJson<{ file: WorkspaceFile }>(`/api/files/${file.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ tags: nextTags }),
      });
      onFilesChange(files.map((f) => (f.id === file.id ? res.file : f)));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Tag update failed');
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    try {
      await apiJson<{ ok: boolean }>(`/api/files/${deleteTarget.id}`, {
        method: 'DELETE',
      });
      const remaining = files.filter((f) => f.id !== deleteTarget.id);
      onFilesChange(remaining);
      if (selectedId === deleteTarget.id) {
        setSelectedId(remaining[0]?.id || null);
        setAnalysisOutput('');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Delete failed');
    } finally {
      setDeleteTarget(null);
    }
  };

  const handleDownloadOriginal = async (file: WorkspaceFile) => {
    try {
      const resp = await apiFetch(`/api/files/${file.id}/raw`);
      if (!resp.ok) throw new Error('Download failed');
      const blob = await resp.blob();
      downloadBlob(file.name, blob, file.mimeType || 'application/octet-stream');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Download failed');
    }
  };

  const handleConvertFile = async (saveToWorkspace: boolean) => {
    if (!selectedFile) return;
    setBusy(true);
    setError(null);
    try {
      if (saveToWorkspace) {
        const res = await apiJson<{ file: WorkspaceFile }>('/api/files/convert', {
          method: 'POST',
          body: JSON.stringify({
            fileId: selectedFile.id,
            targetFormat: convertFmt,
            saveToWorkspace: true,
          }),
        });
        onFilesChange([res.file, ...files]);
        setSelectedId(res.file.id);
      } else {
        const resp = await apiFetch('/api/files/convert', {
          method: 'POST',
          body: JSON.stringify({
            fileId: selectedFile.id,
            targetFormat: convertFmt,
            saveToWorkspace: false,
          }),
        });
        if (!resp.ok) throw new Error('Conversion failed');
        const blob = await resp.blob();
        const baseName = selectedFile.name.replace(/\.[^.]+$/, '');
        downloadBlob(
          `${baseName}.${convertFmt}`,
          blob,
          resp.headers.get('Content-Type') || 'application/octet-stream'
        );
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'File conversion failed');
    } finally {
      setBusy(false);
    }
  };

  const runQuickSummary = async () => {
    if (!selectedFile) return;
    setBusy(true);
    setError(null);
    try {
      const res = await apiJson<{ analysis: string }>('/api/files/analyze', {
        method: 'POST',
        body: JSON.stringify({ fileId: selectedFile.id, action: 'summarize' }),
      });
      setAnalysisOutput(res.analysis);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Analysis failed');
    } finally {
      setBusy(false);
    }
  };

  const handleCreateEditableDoc = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newDocTitle.trim() && !newDocContent.trim()) return;
    setUploading(true);
    setError(null);
    try {
      const rawName = (newDocTitle.trim() || 'untitled-document').replace(/\.(md|txt)$/i, '');
      const fileName = `${rawName}.${newDocExt}`;
      const bodyText = newDocContent || `# ${rawName}\n`;
      const bytes = new TextEncoder().encode(bodyText);
      let bin = '';
      bytes.forEach((b) => {
        bin += String.fromCharCode(b);
      });
      const base64Data = `data:text/plain;base64,${btoa(bin)}`;
      const targetFolder =
        activeFolder === 'All' || activeFolder === 'Recent' ? 'General' : activeFolder;
      const res = await apiJson<{ file: WorkspaceFile }>('/api/files/upload', {
        method: 'POST',
        body: JSON.stringify({
          name: fileName,
          mimeType: newDocExt === 'md' ? 'text/markdown' : 'text/plain',
          base64Data,
          folder: targetFolder,
        }),
      });
      onFilesChange([res.file, ...files]);
      setSelectedId(res.file.id);
      setNewDocTitle('');
      setNewDocContent('');
      setShowNewDoc(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create document');
    } finally {
      setUploading(false);
    }
  };

  const handleExportBinaryDoc = async (format: 'pdf' | 'docx') => {
    if (!selectedFile) return;
    setBusy(true);
    setError(null);
    try {
      const bodyText =
        analysisOutput ||
        selectedFile.extractedText ||
        (selectedFile.tablePreview ? selectedFile.tablePreview.map((r) => r.join(' | ')).join('\n') : '');
      const resp = await apiFetch('/api/files/generate-report', {
        method: 'POST',
        body: JSON.stringify({
          title: selectedFile.name,
          format,
          content: bodyText,
        }),
      });
      if (!resp.ok) throw new Error('Export failed');
      const blob = await resp.blob();
      const baseName = selectedFile.name.replace(/\.[^.]+$/, '');
      downloadBlob(
        `${baseName}.${format}`,
        blob,
        resp.headers.get('Content-Type') || 'application/octet-stream'
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Document export failed');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex h-full flex-col gap-5 p-6 overflow-y-auto">
      {/* Header, Storage Usage Bar & Upload */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 dark:border-slate-800/80 pb-4">
        <div>
          <h2 className="font-display text-2xl font-semibold text-slate-900 dark:text-white">
            File Manager
          </h2>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Organize, preview (PDF, DOCX, PPTX slides, CSV, XLSX, MD, Media), create, convert, and export workspace files.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="w-44">
            <div className="flex justify-between text-[11px] text-slate-500 mb-1 tabular-nums">
              <span>Storage Used</span>
              <span>{formatBytes(totalUsedBytes)} / 500 MB</span>
            </div>
            <div className="h-1.5 w-full rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
              <div
                className="h-full bg-cyan-500 transition-all"
                style={{ width: `${Math.max(2, usagePct)}%` }}
              />
            </div>
          </div>

          <button
            type="button"
            onClick={() => setShowNewDoc((v) => !v)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap"
          >
            <FilePlus2 className="h-4 w-4 text-cyan-500" />
            <span>New Document</span>
          </button>

          <input
            ref={fileInputRef}
            type="file"
            accept=".pdf,.docx,.pptx,.txt,.md,.csv,.xlsx,.xls,.json,image/*,audio/*,video/*"
            onChange={handleUpload}
            className="hidden"
          />
          <button
            type="button"
            disabled={uploading}
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-500 disabled:opacity-60 transition-colors whitespace-nowrap"
          >
            <Upload className="h-4 w-4" />
            <span>{uploading ? 'Uploading...' : 'Upload File'}</span>
          </button>
        </div>
      </div>

      {showNewDoc && (
        <form
          onSubmit={handleCreateEditableDoc}
          className="rounded-xl border border-cyan-500/40 bg-white dark:bg-[#0A0F1A] p-4 space-y-3"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
              Create Editable Workspace Document
            </h3>
            <div className="flex items-center gap-2">
              <select
                value={newDocExt}
                onChange={(e) => setNewDocExt(e.target.value as 'md' | 'txt')}
                className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#060911] px-2.5 py-1 text-xs"
              >
                <option value="md">Markdown (.md)</option>
                <option value="txt">Plain Text (.txt)</option>
              </select>
              <button
                type="button"
                onClick={() => setShowNewDoc(false)}
                className="text-xs text-slate-500 hover:text-white"
              >
                Cancel
              </button>
            </div>
          </div>
          <input
            type="text"
            value={newDocTitle}
            onChange={(e) => setNewDocTitle(e.target.value)}
            placeholder="Document filename (e.g. architecture-brief)"
            className="w-full rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#060911] px-3 py-2 text-xs focus:border-cyan-500 focus:outline-none"
          />
          <textarea
            rows={5}
            value={newDocContent}
            onChange={(e) => setNewDocContent(e.target.value)}
            placeholder="Write document content in Markdown or plain text..."
            className="w-full rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#060911] p-3 font-mono text-xs focus:border-cyan-500 focus:outline-none"
          />
          <div className="flex justify-end">
            <button
              type="submit"
              disabled={uploading || (!newDocTitle.trim() && !newDocContent.trim())}
              className="rounded-lg bg-blue-600 px-4 py-1.5 text-xs font-medium text-white hover:bg-blue-500 disabled:opacity-50"
            >
              Save to Workspace
            </button>
          </div>
        </form>
      )}

      {error && (
        <div className="rounded-lg border border-red-500/40 bg-red-500/10 px-4 py-2.5 text-sm text-red-600 dark:text-red-300">
          {error}
        </div>
      )}

      {/* Folder, Sort & Search Strip */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5">
          {folders.map((folder) => (
            <button
              key={folder}
              type="button"
              onClick={() => setActiveFolder(folder)}
              className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                activeFolder === folder
                  ? 'bg-blue-600 text-white'
                  : 'bg-slate-100 dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-800'
              }`}
            >
              {folder}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Sort files"
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as 'date' | 'name' | 'size' | 'type')}
            className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B101B] px-2.5 py-1.5 text-xs text-slate-700 dark:text-slate-200"
          >
            <option value="date">Sort: Recent</option>
            <option value="name">Sort: Name</option>
            <option value="size">Sort: Size</option>
            <option value="type">Sort: Type</option>
          </select>

          <div className="flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B101B] px-2.5 py-1.5">
            <input
              type="text"
              value={newFolderName}
              onChange={(e) => setNewFolderName(e.target.value)}
              placeholder="New folder..."
              className="w-24 bg-transparent text-xs text-slate-900 dark:text-slate-100 focus:outline-none"
            />
            <button
              type="button"
              onClick={handleCreateFolder}
              aria-label="Create folder"
              className="text-cyan-600 dark:text-cyan-400 hover:text-cyan-300"
            >
              <FolderPlus className="h-4 w-4" />
            </button>
          </div>

          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search name, text, tag..."
              className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B101B] pl-8 pr-3 py-1.5 text-xs text-slate-900 dark:text-slate-100 focus:border-cyan-500 focus:outline-none"
            />
          </div>
        </div>
      </div>

      {/* Main Split: File List + Preview & Conversion */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 flex-1 min-h-0">
        <div className="lg:col-span-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0A0F1A] overflow-hidden flex flex-col">
          <div className="border-b border-slate-200 dark:border-slate-800 px-4 py-3 text-xs font-medium text-slate-500 dark:text-slate-400">
            {filteredFiles.length} {filteredFiles.length === 1 ? 'file' : 'files'}
          </div>
          <div className="flex-1 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800/70">
            {filteredFiles.length === 0 ? (
              <div className="flex flex-col items-center justify-center p-8 text-center">
                <FileText className="h-8 w-8 text-slate-400 mb-2" />
                <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
                  No matching files
                </p>
                <p className="mt-1 text-xs text-slate-500">
                  Upload documents, spreadsheets, media, or images to manage them here.
                </p>
              </div>
            ) : (
              filteredFiles.map((file) => (
                <div
                  key={file.id}
                  onClick={() => {
                    setSelectedId(file.id);
                    setAnalysisOutput(file.summary || '');
                  }}
                  className={`flex items-center justify-between gap-3 px-4 py-3 cursor-pointer transition-colors ${
                    selectedId === file.id
                      ? 'bg-blue-50 dark:bg-blue-950/35'
                      : 'hover:bg-slate-50 dark:hover:bg-slate-900/50'
                  }`}
                >
                  <div className="min-w-0 flex-1">
                    {renamingId === file.id ? (
                      <input
                        type="text"
                        value={renameValue}
                        onChange={(e) => setRenameValue(e.target.value)}
                        onBlur={() => handleRenameSubmit(file)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') void handleRenameSubmit(file);
                          if (e.key === 'Escape') setRenamingId(null);
                        }}
                        autoFocus
                        onClick={(e) => e.stopPropagation()}
                        className="w-full rounded border border-cyan-500 bg-white dark:bg-slate-900 px-2 py-0.5 text-sm text-slate-900 dark:text-white focus:outline-none"
                      />
                    ) : (
                      <p className="truncate text-sm font-medium text-slate-900 dark:text-slate-100">
                        {file.name}
                      </p>
                    )}
                    <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                      <span>{file.folder || 'General'}</span>
                      <span aria-hidden="true">·</span>
                      <span>{formatBytes(file.size)}</span>
                      <span aria-hidden="true">·</span>
                      <span>{file.previewType}</span>
                      {(file.tags || []).length > 0 && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="text-cyan-500">#{(file.tags || []).join(' #')}</span>
                        </>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-1 shrink-0" onClick={(e) => e.stopPropagation()}>
                    <button
                      type="button"
                      onClick={() => handleDownloadOriginal(file)}
                      title="Download file"
                      aria-label="Download file"
                      className="rounded p-1.5 text-slate-400 hover:bg-slate-200 dark:hover:bg-slate-800 hover:text-cyan-500"
                    >
                      <Download className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onAttachToChat(file)}
                      title="Attach to active chat"
                      aria-label="Attach to active chat"
                      className="rounded p-1.5 text-slate-400 hover:bg-slate-200 dark:hover:bg-slate-800 hover:text-cyan-500"
                    >
                      <MessageSquarePlus className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setRenamingId(file.id);
                        setRenameValue(file.name);
                      }}
                      title="Rename file"
                      aria-label="Rename file"
                      className="rounded p-1.5 text-slate-400 hover:bg-slate-200 dark:hover:bg-slate-800 hover:text-slate-700 dark:hover:text-slate-200"
                    >
                      <Edit3 className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeleteTarget(file)}
                      title="Delete file"
                      aria-label="Delete file"
                      className="rounded p-1.5 text-slate-400 hover:bg-red-500/10 hover:text-red-500"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>

        {/* Right Preview & Metadata / Format Conversion */}
        <div className="lg:col-span-7 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0A0F1A] p-5 flex flex-col gap-4 overflow-y-auto">
          {!selectedFile ? (
            <div className="flex flex-1 flex-col items-center justify-center py-12 text-center">
              <FileSpreadsheet className="h-10 w-10 text-slate-400 mb-3" />
              <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
                Select a file to inspect, tag, convert, or analyze
              </p>
            </div>
          ) : (
            <>
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 dark:border-slate-800 pb-3">
                <div className="min-w-0">
                  <h3 className="truncate font-display text-lg font-semibold text-slate-900 dark:text-white">
                    {selectedFile.name}
                  </h3>
                  <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                    <span>{selectedFile.mimeType}</span>
                    <span aria-hidden="true">·</span>
                    <span>{formatBytes(selectedFile.size)}</span>
                    <span aria-hidden="true">·</span>
                    <span>Updated {new Date(selectedFile.updatedAt).toLocaleDateString()}</span>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <select
                    aria-label="Move file to folder"
                    value={selectedFile.folder || 'General'}
                    onChange={(e) => handleMoveFolder(selectedFile, e.target.value)}
                    className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs text-slate-700 dark:text-slate-200"
                  >
                    {folders
                      .filter((f) => f !== 'All' && f !== 'Recent')
                      .map((f) => (
                        <option key={f} value={f}>
                          Folder: {f}
                        </option>
                      ))}
                  </select>
                  <button
                    type="button"
                    onClick={() => onOpenInDocumentIntel(selectedFile.id)}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-500 whitespace-nowrap"
                  >
                    <Sparkles className="h-3.5 w-3.5" />
                    <span>Document Intelligence</span>
                  </button>
                </div>
              </div>

              {/* Tags Manager */}
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <Tag className="h-3.5 w-3.5 text-slate-400" />
                {(selectedFile.tags || []).map((tag) => (
                  <button
                    key={tag}
                    type="button"
                    onClick={() =>
                      handleUpdateTags(
                        selectedFile,
                        (selectedFile.tags || []).filter((t) => t !== tag)
                      )
                    }
                    className="rounded-md border border-slate-200 dark:border-slate-700 px-2 py-0.5 text-slate-600 dark:text-slate-300 hover:border-rose-400"
                  >
                    #{tag} ×
                  </button>
                ))}
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    const clean = newTagInput.trim().replace(/^#/, '');
                    if (!clean) return;
                    const merged = Array.from(new Set([...(selectedFile.tags || []), clean]));
                    void handleUpdateTags(selectedFile, merged);
                    setNewTagInput('');
                  }}
                  className="inline-flex items-center gap-1"
                >
                  <input
                    type="text"
                    value={newTagInput}
                    onChange={(e) => setNewTagInput(e.target.value)}
                    placeholder="Add tag..."
                    className="w-24 rounded border border-slate-200 dark:border-slate-800 bg-transparent px-2 py-0.5 text-xs focus:border-cyan-500 focus:outline-none"
                  />
                  <button type="submit" className="text-cyan-500 hover:underline">
                    Add
                  </button>
                </form>
              </div>

              {/* File Preview */}
              <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#060911] p-3 max-h-64 overflow-auto">
                {selectedFile.previewType === 'image' && (
                  <img
                    src={`/api/files/${selectedFile.id}/raw`}
                    alt={selectedFile.name}
                    referrerPolicy="no-referrer"
                    className="max-h-56 mx-auto rounded object-contain"
                  />
                )}
                {selectedFile.previewType === 'audio' && (
                  <audio controls src={`/api/files/${selectedFile.id}/raw`} className="w-full" />
                )}
                {selectedFile.previewType === 'video' && (
                  <video
                    controls
                    src={`/api/files/${selectedFile.id}/raw`}
                    className="max-h-56 mx-auto rounded"
                  />
                )}
                {selectedFile.previewType === 'pdf' && (
                  <iframe
                    src={`/api/files/${selectedFile.id}/raw`}
                    title={selectedFile.name}
                    className="h-56 w-full rounded bg-white"
                  />
                )}
                {selectedFile.previewType === 'table' && selectedFile.tablePreview && (
                  <table className="w-full border-collapse text-xs font-mono">
                    <tbody>
                      {selectedFile.tablePreview.slice(0, 20).map((row, ri) => (
                        <tr
                          key={ri}
                          className={
                            ri === 0
                              ? 'bg-slate-200/70 dark:bg-slate-800/80 font-semibold'
                              : 'border-t border-slate-200 dark:border-slate-800/60'
                          }
                        >
                          {row.map((cell, ci) => (
                            <td key={ci} className="px-2.5 py-1.5 whitespace-nowrap">
                              {cell}
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
                {selectedFile.previewType === 'text' && (
                  <pre className="whitespace-pre-wrap text-xs font-mono text-slate-700 dark:text-slate-300">
                    {(selectedFile.extractedText || '').slice(0, 8000)}
                  </pre>
                )}
                {selectedFile.previewType === 'binary' && (
                  <p className="text-xs text-slate-500">
                    Binary file stored securely. Use Download or Open in Document Intelligence.
                  </p>
                )}
              </div>

              {/* Format Conversion & Quick Summary Bar */}
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 dark:border-slate-800 p-3 text-xs">
                <div className="flex flex-wrap items-center gap-2">
                  <ArrowRightLeft className="h-3.5 w-3.5 text-cyan-500" />
                  <span className="font-medium text-slate-700 dark:text-slate-200">Convert to:</span>
                  <select
                    aria-label="Target format"
                    value={convertFmt}
                    onChange={(e) =>
                      setConvertFmt(e.target.value as 'csv' | 'xlsx' | 'md' | 'txt' | 'html' | 'json')
                    }
                    className="rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1"
                  >
                    <option value="txt">TXT</option>
                    <option value="md">Markdown (.md)</option>
                    <option value="html">HTML</option>
                    <option value="json">JSON</option>
                    <option value="csv">CSV</option>
                    <option value="xlsx">Excel (.xlsx)</option>
                  </select>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => handleConvertFile(true)}
                    className="rounded bg-slate-900 dark:bg-slate-800 px-2.5 py-1 text-white hover:bg-slate-700 disabled:opacity-50"
                  >
                    Save Copy
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => handleConvertFile(false)}
                    className="rounded border border-slate-300 dark:border-slate-700 px-2.5 py-1 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-50"
                  >
                    Download
                  </button>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => handleExportBinaryDoc('pdf')}
                    className="rounded border border-slate-300 dark:border-slate-700 px-2 py-1 hover:border-cyan-500 disabled:opacity-50 whitespace-nowrap"
                  >
                    Export .PDF
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => handleExportBinaryDoc('docx')}
                    className="rounded border border-slate-300 dark:border-slate-700 px-2 py-1 hover:border-cyan-500 disabled:opacity-50 whitespace-nowrap"
                  >
                    Export .DOCX
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={runQuickSummary}
                    className="inline-flex items-center gap-1 text-cyan-600 dark:text-cyan-400 hover:underline disabled:opacity-50 whitespace-nowrap"
                  >
                    <Sparkles className="h-3.5 w-3.5" />
                    <span>{busy ? 'Summarizing...' : 'Quick Summary'}</span>
                  </button>
                </div>
              </div>

              {analysisOutput && (
                <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#060911] p-4">
                  <MarkdownRenderer content={analysisOutput} />
                </div>
              )}
            </>
          )}
        </div>
      </div>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete File"
        description={`Are you sure you want to permanently delete "${deleteTarget?.name}" from your STRANGE 11 workspace?`}
        confirmLabel="Delete File"
        onConfirm={handleConfirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
};
