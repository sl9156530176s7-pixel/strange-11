import React, { useMemo, useState } from 'react';
import {
  Download,
  Eye,
  FilePlus2,
  FolderKanban,
  History,
  Plus,
  RotateCcw,
  Trash2,
} from 'lucide-react';
import type {
  ProjectDocumentArtifact,
  ProjectVersionSnapshot,
  ProjectWorkspaceItem,
} from '../types/strange';
import { apiFetch, downloadBlob } from '../utils/api';
import { ConfirmDialog } from './ConfirmDialog';
import { MarkdownRenderer } from './MarkdownRenderer';

interface ProjectWorkspaceViewProps {
  projects: ProjectWorkspaceItem[];
  onProjectsChange: (next: ProjectWorkspaceItem[]) => void;
}

export const ProjectWorkspaceView: React.FC<ProjectWorkspaceViewProps> = ({
  projects,
  onProjectsChange,
}) => {
  const [selectedProjectId, setSelectedProjectId] = useState<string | null>(projects[0]?.id || null);
  const [selectedDocId, setSelectedDocId] = useState<string | null>(
    projects[0]?.documents?.[0]?.id || null
  );
  const [newProjTitle, setNewProjTitle] = useState('');
  const [newProjDesc, setNewProjDesc] = useState('');
  const [newDocTitle, setNewDocTitle] = useState('');
  const [newDocKind, setNewDocKind] = useState<ProjectDocumentArtifact['kind']>('doc');
  const [previewMode, setPreviewMode] = useState(false);
  const [snapshotLabel, setSnapshotLabel] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<ProjectWorkspaceItem | null>(null);

  const activeProject = useMemo(
    () => projects.find((p) => p.id === selectedProjectId) || projects[0] || null,
    [projects, selectedProjectId]
  );

  const activeDoc = useMemo(
    () =>
      activeProject?.documents.find((d) => d.id === selectedDocId) ||
      activeProject?.documents[0] ||
      null,
    [activeProject, selectedDocId]
  );

  const updateActiveProject = (updater: (proj: ProjectWorkspaceItem) => ProjectWorkspaceItem) => {
    if (!activeProject) return;
    onProjectsChange(
      projects.map((p) =>
        p.id === activeProject.id ? { ...updater(p), updatedAt: new Date().toISOString() } : p
      )
    );
  };

  const handleCreateProject = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newProjTitle.trim()) return;
    const now = new Date().toISOString();
    const initialDoc: ProjectDocumentArtifact = {
      id: `pdoc_${Date.now()}`,
      title: 'Project Overview',
      kind: 'doc',
      content: `# ${newProjTitle.trim()}\n\n${newProjDesc.trim() || 'Project objectives, research notes, and deliverables.'}\n`,
      updatedAt: now,
    };
    const created: ProjectWorkspaceItem = {
      id: `proj_${Date.now()}`,
      title: newProjTitle.trim(),
      description: newProjDesc.trim(),
      tags: ['workspace'],
      documents: [initialDoc],
      versions: [],
      updatedAt: now,
    };
    onProjectsChange([created, ...projects]);
    setSelectedProjectId(created.id);
    setSelectedDocId(initialDoc.id);
    setNewProjTitle('');
    setNewProjDesc('');
  };

  const handleAddArtifact = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeProject || !newDocTitle.trim()) return;
    const now = new Date().toISOString();
    const doc: ProjectDocumentArtifact = {
      id: `pdoc_${Date.now()}`,
      title: newDocTitle.trim(),
      kind: newDocKind,
      content: `# ${newDocTitle.trim()}\n\n`,
      updatedAt: now,
    };
    updateActiveProject((proj) => ({
      ...proj,
      documents: [...proj.documents, doc],
    }));
    setSelectedDocId(doc.id);
    setNewDocTitle('');
  };

  const handleUpdateDocContent = (content: string) => {
    if (!activeProject || !activeDoc) return;
    const now = new Date().toISOString();
    updateActiveProject((proj) => ({
      ...proj,
      documents: proj.documents.map((d) =>
        d.id === activeDoc.id ? { ...d, content, updatedAt: now } : d
      ),
    }));
  };

  const handleSaveSnapshot = () => {
    if (!activeProject) return;
    const snap: ProjectVersionSnapshot = {
      id: `snap_${Date.now()}`,
      label:
        snapshotLabel.trim() ||
        `Snapshot v${activeProject.versions.length + 1} · ${new Date().toLocaleTimeString()}`,
      snapshotAt: new Date().toISOString(),
      documents: activeProject.documents.map((d) => ({ ...d })),
    };
    updateActiveProject((proj) => ({
      ...proj,
      versions: [snap, ...proj.versions].slice(0, 20),
    }));
    setSnapshotLabel('');
  };

  const handleRestoreSnapshot = (snap: ProjectVersionSnapshot) => {
    if (!activeProject) return;
    updateActiveProject((proj) => ({
      ...proj,
      documents: snap.documents.map((d) => ({ ...d })),
    }));
    if (snap.documents[0]) setSelectedDocId(snap.documents[0].id);
  };

  const handleExportArtifact = async (format: 'md' | 'pdf' | 'docx') => {
    if (!activeProject || !activeDoc) return;
    setError(null);
    if (format === 'md') {
      downloadBlob(
        `${activeDoc.title.replace(/\s+/g, '_')}.md`,
        activeDoc.content,
        'text/markdown; charset=utf-8'
      );
      return;
    }
    try {
      const resp = await apiFetch('/api/files/generate-report', {
        method: 'POST',
        body: JSON.stringify({
          title: `${activeProject.title} — ${activeDoc.title}`,
          format,
          content: activeDoc.content,
        }),
      });
      if (!resp.ok) throw new Error('Export failed');
      const blob = await resp.blob();
      downloadBlob(
        `${activeDoc.title.replace(/\s+/g, '_')}.${format}`,
        blob,
        resp.headers.get('Content-Type') || 'application/octet-stream'
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Artifact export failed');
    }
  };

  return (
    <div className="flex h-full flex-col gap-4 p-5 overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 dark:border-slate-800/80 pb-3">
        <div>
          <h2 className="font-display text-xl font-semibold text-slate-900 dark:text-white">
            STRANGE Workspace
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Persistent multi-artifact projects with inline Markdown editing, version snapshots, and PDF/DOCX export.
          </p>
        </div>

        {activeProject && (
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="text"
              value={snapshotLabel}
              onChange={(e) => setSnapshotLabel(e.target.value)}
              placeholder="Version label..."
              className="w-36 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0A0F1A] px-2.5 py-1.5 text-xs focus:border-cyan-500 focus:outline-none"
            />
            <button
              type="button"
              onClick={handleSaveSnapshot}
              className="inline-flex items-center gap-1.5 rounded-lg border border-cyan-500/40 bg-cyan-500/10 px-3 py-1.5 text-xs font-medium text-cyan-500 hover:bg-cyan-500/20 whitespace-nowrap"
            >
              <History className="h-3.5 w-3.5" />
              <span>Save Snapshot</span>
            </button>
          </div>
        )}
      </div>

      {error && (
        <div className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-4 py-2 text-xs text-rose-400">
          {error}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 flex-1 min-h-0">
        {/* Left: Project List & Creation */}
        <aside className="lg:col-span-3 flex flex-col rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#080D18] overflow-hidden">
          <form
            onSubmit={handleCreateProject}
            className="p-3 border-b border-slate-200 dark:border-slate-800 space-y-2"
          >
            <input
              type="text"
              value={newProjTitle}
              onChange={(e) => setNewProjTitle(e.target.value)}
              placeholder="New project name..."
              className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#050912] px-2.5 py-1.5 text-xs focus:border-cyan-500 focus:outline-none"
            />
            <input
              type="text"
              value={newProjDesc}
              onChange={(e) => setNewProjDesc(e.target.value)}
              placeholder="Description (optional)..."
              className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#050912] px-2.5 py-1.5 text-xs focus:border-cyan-500 focus:outline-none"
            />
            <button
              type="submit"
              disabled={!newProjTitle.trim()}
              className="w-full inline-flex items-center justify-center gap-1.5 rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-500 disabled:opacity-40"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Create Project</span>
            </button>
          </form>

          <div className="flex-1 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800/60">
            {projects.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-500">
                Create your first project workspace above.
              </div>
            ) : (
              projects.map((proj) => (
                <div
                  key={proj.id}
                  onClick={() => {
                    setSelectedProjectId(proj.id);
                    setSelectedDocId(proj.documents[0]?.id || null);
                  }}
                  className={`group flex items-start justify-between gap-2 px-3 py-3 cursor-pointer text-xs ${
                    activeProject?.id === proj.id
                      ? 'bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-cyan-300'
                      : 'text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-900/60'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <FolderKanban className="h-3.5 w-3.5 shrink-0 text-cyan-500" />
                      <span className="truncate font-semibold">{proj.title}</span>
                    </div>
                    <p className="mt-0.5 text-[11px] text-slate-500 tabular-nums">
                      {proj.documents.length} artifacts · {proj.versions.length} snapshots
                    </p>
                  </div>
                  <button
                    type="button"
                    aria-label={`Delete ${proj.title}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      setDeleteTarget(proj);
                    }}
                    className="opacity-0 group-hover:opacity-100 text-slate-400 hover:text-rose-500"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))
            )}
          </div>
        </aside>

        {/* Center/Right: Project Artifacts, Editor & Snapshots */}
        <div className="lg:col-span-9 flex flex-col rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#080D18] overflow-hidden min-h-0">
          {!activeProject ? (
            <div className="flex flex-1 flex-col items-center justify-center p-8 text-center">
              <FolderKanban className="h-10 w-10 text-slate-400 mb-3" />
              <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
                No project selected
              </p>
              <p className="mt-1 text-xs text-slate-500">
                Organize documents, research briefs, code specs, and slide outlines inside named STRANGE Workspaces.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-12 flex-1 min-h-0">
              {/* Artifact & Snapshot Rail */}
              <div className="lg:col-span-4 border-b lg:border-b-0 lg:border-r border-slate-200 dark:border-slate-800 flex flex-col min-h-0">
                <form
                  onSubmit={handleAddArtifact}
                  className="p-3 border-b border-slate-200 dark:border-slate-800 space-y-2"
                >
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                    Project Artifacts
                  </p>
                  <input
                    type="text"
                    value={newDocTitle}
                    onChange={(e) => setNewDocTitle(e.target.value)}
                    placeholder="Artifact title..."
                    className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#050912] px-2.5 py-1.5 text-xs focus:border-cyan-500 focus:outline-none"
                  />
                  <div className="flex items-center gap-1.5">
                    <select
                      value={newDocKind}
                      onChange={(e) =>
                        setNewDocKind(e.target.value as ProjectDocumentArtifact['kind'])
                      }
                      className="flex-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#050912] px-2 py-1.5 text-xs"
                    >
                      <option value="doc">Document</option>
                      <option value="research">Research Brief</option>
                      <option value="code">Code Spec</option>
                      <option value="presentation">Presentation Deck</option>
                    </select>
                    <button
                      type="submit"
                      disabled={!newDocTitle.trim()}
                      className="inline-flex items-center gap-1 rounded-lg bg-slate-900 dark:bg-slate-800 px-2.5 py-1.5 text-xs font-medium text-white hover:bg-slate-700 disabled:opacity-40"
                    >
                      <FilePlus2 className="h-3.5 w-3.5" />
                      <span>Add</span>
                    </button>
                  </div>
                </form>

                <div className="flex-1 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800/60">
                  {activeProject.documents.map((doc) => (
                    <div
                      key={doc.id}
                      onClick={() => setSelectedDocId(doc.id)}
                      className={`flex items-center justify-between gap-2 px-3 py-2.5 cursor-pointer text-xs ${
                        activeDoc?.id === doc.id
                          ? 'bg-cyan-500/10 text-cyan-500 font-medium'
                          : 'text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-900/50'
                      }`}
                    >
                      <div className="min-w-0">
                        <p className="truncate">{doc.title}</p>
                        <p className="text-[10px] uppercase text-slate-500">{doc.kind}</p>
                      </div>
                      {activeProject.documents.length > 1 && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            updateActiveProject((proj) => ({
                              ...proj,
                              documents: proj.documents.filter((d) => d.id !== doc.id),
                            }));
                          }}
                          className="text-slate-400 hover:text-rose-500"
                        >
                          <Trash2 className="h-3 w-3" />
                        </button>
                      )}
                    </div>
                  ))}
                </div>

                {activeProject.versions.length > 0 && (
                  <div className="border-t border-slate-200 dark:border-slate-800 p-3 max-h-48 overflow-y-auto space-y-1.5">
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                      Version Snapshots
                    </p>
                    {activeProject.versions.map((snap) => (
                      <div
                        key={snap.id}
                        className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#050912] px-2.5 py-1.5 text-[11px]"
                      >
                        <span className="truncate text-slate-700 dark:text-slate-300">
                          {snap.label}
                        </span>
                        <button
                          type="button"
                          onClick={() => handleRestoreSnapshot(snap)}
                          title="Restore this snapshot"
                          className="inline-flex items-center gap-1 text-cyan-500 hover:underline shrink-0"
                        >
                          <RotateCcw className="h-3 w-3" />
                          <span>Restore</span>
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Editor / Preview */}
              <div className="lg:col-span-8 flex flex-col min-h-0">
                {activeDoc ? (
                  <>
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 dark:border-slate-800 px-4 py-2.5 text-xs">
                      <span className="font-semibold text-slate-900 dark:text-white truncate">
                        {activeDoc.title}
                      </span>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setPreviewMode((v) => !v)}
                          className="inline-flex items-center gap-1 rounded border border-slate-200 dark:border-slate-700 px-2.5 py-1 hover:border-cyan-500"
                        >
                          <Eye className="h-3.5 w-3.5 text-cyan-500" />
                          <span>{previewMode ? 'Edit Raw' : 'Preview'}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleExportArtifact('md')}
                          className="inline-flex items-center gap-1 text-blue-500 hover:underline"
                        >
                          <Download className="h-3.5 w-3.5" />
                          <span>.MD</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleExportArtifact('pdf')}
                          className="inline-flex items-center gap-1 text-cyan-500 hover:underline"
                        >
                          <Download className="h-3.5 w-3.5" />
                          <span>.PDF</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleExportArtifact('docx')}
                          className="inline-flex items-center gap-1 text-cyan-500 hover:underline"
                        >
                          <Download className="h-3.5 w-3.5" />
                          <span>.DOCX</span>
                        </button>
                      </div>
                    </div>

                    <div className="flex-1 min-h-0 overflow-y-auto p-4 bg-slate-50/60 dark:bg-[#050912]">
                      {previewMode ? (
                        <MarkdownRenderer content={activeDoc.content} />
                      ) : (
                        <textarea
                          value={activeDoc.content}
                          onChange={(e) => handleUpdateDocContent(e.target.value)}
                          placeholder="Write Markdown, formulas ($E=mc^2$), code blocks, or research drafts..."
                          className="h-full min-h-[340px] w-full resize-none bg-transparent font-mono text-xs text-slate-900 dark:text-slate-100 leading-relaxed focus:outline-none"
                        />
                      )}
                    </div>
                  </>
                ) : (
                  <div className="flex flex-1 items-center justify-center text-xs text-slate-500">
                    Add or select an artifact on the left.
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete Project Workspace"
        description={`Permanently delete project "${deleteTarget?.title}" and all its artifacts & snapshots?`}
        confirmLabel="Delete Project"
        onConfirm={() => {
          if (deleteTarget) {
            const remaining = projects.filter((p) => p.id !== deleteTarget.id);
            onProjectsChange(remaining);
            if (selectedProjectId === deleteTarget.id) {
              setSelectedProjectId(remaining[0]?.id || null);
              setSelectedDocId(remaining[0]?.documents[0]?.id || null);
            }
          }
          setDeleteTarget(null);
        }}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
};
