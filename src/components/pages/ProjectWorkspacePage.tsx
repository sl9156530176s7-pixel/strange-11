import React, { useEffect, useState } from 'react';
import { FolderKanban, Plus, Save, Trash2 } from 'lucide-react';
import { PageId, ProjectRecord } from '../../types/platform.ts';
import { apiFetch } from '../../services/apiClient.ts';
import { MarkdownRenderer } from '../MarkdownRenderer.tsx';

interface ProjectWorkspaceProps {
  onNavigate: (page: PageId) => void;
  onOpenConversation: (convId: string) => void;
}

interface ProjectDetailsResponse {
  project: ProjectRecord;
  conversations: Array<{ id: string; title: string; mode: string; updated_at: string }>;
  files: Array<{ id: string; original_name: string; size_bytes: number }>;
  notebooks: Array<{ id: string; title: string; language: string }>;
  research: Array<{ id: string; query: string }>;
}

export const ProjectWorkspacePage: React.FC<ProjectWorkspaceProps> = ({
  onNavigate,
  onOpenConversation,
}) => {
  const [projects, setProjects] = useState<ProjectRecord[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [details, setDetails] = useState<ProjectDetailsResponse | null>(null);
  const [newName, setNewName] = useState('');
  const [newDesc, setNewDesc] = useState('');
  const [editInstructions, setEditInstructions] = useState('');
  const [saving, setSaving] = useState(false);

  const loadProjects = async (selectId?: string) => {
    const res = await apiFetch<{ projects: ProjectRecord[] }>('/api/projects');
    setProjects(res.projects);
    const targetId = selectId || selectedId || res.projects[0]?.id || null;
    if (targetId) {
      await loadProjectDetails(targetId);
    }
  };

  const loadProjectDetails = async (id: string) => {
    setSelectedId(id);
    const res = await apiFetch<ProjectDetailsResponse>(`/api/projects/${id}`);
    setDetails(res);
    setEditInstructions(res.project.instructions || '');
  };

  useEffect(() => {
    void loadProjects();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim()) return;
    const res = await apiFetch<{ project: ProjectRecord }>('/api/projects', {
      method: 'POST',
      body: JSON.stringify({ name: newName.trim(), description: newDesc.trim() }),
    });
    setNewName('');
    setNewDesc('');
    await loadProjects(res.project.id);
  };

  const handleSaveInstructions = async () => {
    if (!selectedId) return;
    setSaving(true);
    try {
      await apiFetch(`/api/projects/${selectedId}`, {
        method: 'PATCH',
        body: JSON.stringify({ instructions: editInstructions }),
      });
      await loadProjectDetails(selectedId);
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteProject = async (id: string) => {
    await apiFetch(`/api/projects/${id}`, { method: 'DELETE' });
    setSelectedId(null);
    setDetails(null);
    await loadProjects();
  };

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 py-8 space-y-6">
      <div>
        <h2 className="font-display text-2xl font-bold text-slate-900 dark:text-white">
          Project Workspace
        </h2>
        <p className="text-sm text-slate-600 dark:text-slate-400">
          Organize conversations, files, notebooks, research, custom instructions, and agent deliverables into dedicated projects.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-4 space-y-4">
          <form
            onSubmit={(e) => void handleCreate(e)}
            className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B111E] p-4 space-y-2.5"
          >
            <div className="text-xs font-semibold text-slate-900 dark:text-white">New Project</div>
            <input
              type="text"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="Project name..."
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#05070B] px-3 py-2 text-xs"
            />
            <input
              type="text"
              value={newDesc}
              onChange={(e) => setNewDesc(e.target.value)}
              placeholder="Short description..."
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#05070B] px-3 py-2 text-xs"
            />
            <button
              type="submit"
              className="w-full inline-flex items-center justify-center gap-1.5 rounded-lg bg-blue-600 py-2 text-xs font-semibold text-white hover:bg-blue-500 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Create Project</span>
            </button>
          </form>

          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B111E] p-3 space-y-1">
            {projects.map((p) => (
              <div
                key={p.id}
                className={`flex items-center justify-between gap-2 rounded-lg px-3 py-2 text-xs ${
                  selectedId === p.id
                    ? 'bg-sky-500/12 text-sky-600 dark:text-sky-300 font-medium'
                    : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#10182A]'
                }`}
              >
                <button
                  type="button"
                  onClick={() => void loadProjectDetails(p.id)}
                  className="flex-1 text-left truncate cursor-pointer flex items-center gap-2"
                >
                  <FolderKanban className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">{p.name}</span>
                </button>
                <button
                  type="button"
                  onClick={() => void handleDeleteProject(p.id)}
                  className="p-1 text-slate-400 hover:text-red-400 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>
        </div>

        <div className="lg:col-span-8 space-y-5">
          {details ? (
            <>
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B111E] p-5 space-y-4">
                <div>
                  <h3 className="text-lg font-semibold text-slate-900 dark:text-white">
                    {details.project.name}
                  </h3>
                  {details.project.description && (
                    <p className="text-xs text-slate-500 mt-1">{details.project.description}</p>
                  )}
                </div>

                <div className="space-y-2">
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Project System Instructions (applied automatically in scoped chats)
                  </label>
                  <textarea
                    value={editInstructions}
                    onChange={(e) => setEditInstructions(e.target.value)}
                    rows={3}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#05070B] p-3 text-xs"
                  />
                  <button
                    type="button"
                    onClick={() => void handleSaveInstructions()}
                    disabled={saving}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-500 cursor-pointer"
                  >
                    <Save className="w-3.5 h-3.5" />
                    <span>{saving ? 'Saving...' : 'Save Instructions'}</span>
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B111E] p-4 space-y-2">
                  <div className="flex items-center justify-between text-xs font-semibold">
                    <span>Linked Chats ({details.conversations.length})</span>
                    <button
                      type="button"
                      onClick={() => onNavigate('chat')}
                      className="text-sky-500 hover:underline cursor-pointer"
                    >
                      Open Chat
                    </button>
                  </div>
                  {details.conversations.length === 0 ? (
                    <div className="text-xs text-slate-500">No linked chats yet.</div>
                  ) : (
                    <div className="space-y-1">
                      {details.conversations.map((c) => (
                        <button
                          key={c.id}
                          type="button"
                          onClick={() => onOpenConversation(c.id)}
                          className="block w-full text-left text-xs text-slate-700 dark:text-slate-300 hover:text-sky-400 truncate cursor-pointer"
                        >
                          {c.title}
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B111E] p-4 space-y-2">
                  <div className="flex items-center justify-between text-xs font-semibold">
                    <span>Notebooks ({details.notebooks.length})</span>
                    <button
                      type="button"
                      onClick={() => onNavigate('notebooks')}
                      className="text-sky-500 hover:underline cursor-pointer"
                    >
                      Open Lab
                    </button>
                  </div>
                  {details.notebooks.length === 0 ? (
                    <div className="text-xs text-slate-500">No linked notebooks.</div>
                  ) : (
                    <div className="space-y-1">
                      {details.notebooks.map((n) => (
                        <div key={n.id} className="text-xs text-slate-700 dark:text-slate-300 truncate">
                          {n.title} · {n.language}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              {details.project.savedOutputs.length > 0 && (
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B111E] p-5 space-y-4">
                  <h4 className="text-sm font-semibold text-slate-900 dark:text-white">
                    Saved Project Outputs
                  </h4>
                  <div className="space-y-4">
                    {details.project.savedOutputs.map((out) => (
                      <div
                        key={out.id}
                        className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#05070B] p-4 space-y-2"
                      >
                        <div className="text-xs font-semibold text-sky-400">{out.title}</div>
                        <MarkdownRenderer content={out.content} />
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </>
          ) : (
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B111E] p-12 text-center text-sm text-slate-500">
              Select or create a project to manage instructions and linked assets.
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
