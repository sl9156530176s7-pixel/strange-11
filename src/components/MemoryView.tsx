import React, { useMemo, useState } from 'react';
import {
  Brain,
  Check,
  Download,
  Edit3,
  EyeOff,
  FolderOpen,
  Plus,
  Search,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import type {
  KnowledgeCollection,
  MemoryEntry,
  WorkspaceFile,
} from '../types/strange';
import { apiJson, downloadBlob } from '../utils/api';
import { ConfirmDialog } from './ConfirmDialog';

interface MemoryViewProps {
  memories: MemoryEntry[];
  memoryEnabled: boolean;
  onMemoriesChange: (next: MemoryEntry[]) => void;
  onToggleMemoryEnabled: (enabled: boolean) => void;
  onStartTemporaryChat: () => void;
  files?: WorkspaceFile[];
  knowledgeCollections?: KnowledgeCollection[];
  onKnowledgeCollectionsChange?: (next: KnowledgeCollection[]) => void;
}

interface RetrievalSearchHit {
  sourceType: 'file' | 'memory' | 'project';
  sourceId: string;
  title: string;
  sectionHint: string;
  excerpt: string;
  score: number;
}

type MemoryTabFilter = 'all' | 'preference' | 'project' | 'instruction' | 'context';

export const MemoryView: React.FC<MemoryViewProps> = ({
  memories,
  memoryEnabled,
  onMemoriesChange,
  onToggleMemoryEnabled,
  onStartTemporaryChat,
  files = [],
  knowledgeCollections = [],
  onKnowledgeCollectionsChange,
}) => {
  const [activeTab, setActiveTab] = useState<MemoryTabFilter>('all');
  const [category, setCategory] = useState<MemoryEntry['category']>('preference');
  const [content, setContent] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editValue, setEditValue] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<MemoryEntry | null>(null);
  const [confirmClearAll, setConfirmClearAll] = useState(false);

  // Knowledge Retrieval Search state
  const [searchQuery, setSearchQuery] = useState('');
  const [searchingKnowledge, setSearchingKnowledge] = useState(false);
  const [retrievalHits, setRetrievalHits] = useState<RetrievalSearchHit[]>([]);
  const [searchNotice, setSearchNotice] = useState('');

  // Knowledge Collections state
  const [colName, setColName] = useState('');
  const [colDesc, setColDesc] = useState('');
  const [selectedFileIds, setSelectedFileIds] = useState<string[]>([]);
  const [selectedMemIds, setSelectedMemIds] = useState<string[]>([]);

  const visibleMemories = useMemo(() => {
    if (activeTab === 'all') return memories;
    if (activeTab === 'context') {
      return memories.filter((m) => m.category === 'context' || m.category === 'task');
    }
    return memories.filter((m) => m.category === activeTab);
  }, [memories, activeTab]);

  const handleAdd = (e: React.FormEvent) => {
    e.preventDefault();
    if (!content.trim()) return;
    const now = new Date().toISOString();
    onMemoriesChange([
      {
        id: `mem_${Date.now()}`,
        category,
        content: content.trim(),
        createdAt: now,
        updatedAt: now,
        approved: true,
      },
      ...memories,
    ]);
    setContent('');
  };

  const handleSaveEdit = (id: string) => {
    if (!editValue.trim()) {
      setEditingId(null);
      return;
    }
    onMemoriesChange(
      memories.map((m) =>
        m.id === id
          ? { ...m, content: editValue.trim(), updatedAt: new Date().toISOString() }
          : m
      )
    );
    setEditingId(null);
  };

  const handleKnowledgeSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!searchQuery.trim()) return;
    setSearchingKnowledge(true);
    setSearchNotice('');
    try {
      const res = await apiJson<{ chunks: RetrievalSearchHit[] }>('/api/knowledge/search', {
        method: 'POST',
        body: JSON.stringify({ query: searchQuery.trim(), limit: 8 }),
      });
      setRetrievalHits(res.chunks || []);
      if ((res.chunks || []).length === 0) {
        setSearchNotice('No matching files, memories, or workspace projects found.');
      }
    } catch (err) {
      setSearchNotice(err instanceof Error ? err.message : 'Knowledge search failed');
    } finally {
      setSearchingKnowledge(false);
    }
  };

  const handleCreateCollection = (e: React.FormEvent) => {
    e.preventDefault();
    if (!onKnowledgeCollectionsChange || !colName.trim()) return;
    const item: KnowledgeCollection = {
      id: `kcol_${Date.now()}`,
      name: colName.trim(),
      description: colDesc.trim(),
      fileIds: selectedFileIds,
      memoryIds: selectedMemIds,
      createdAt: new Date().toISOString(),
    };
    onKnowledgeCollectionsChange([item, ...knowledgeCollections]);
    setColName('');
    setColDesc('');
    setSelectedFileIds([]);
    setSelectedMemIds([]);
  };

  return (
    <div className="flex h-full flex-col gap-5 p-6 overflow-y-auto">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 dark:border-slate-800/80 pb-4">
        <div>
          <h2 className="font-display text-2xl font-semibold text-slate-900 dark:text-white">
            Memory Center
          </h2>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Explicitly approve, organize, edit, pause, export, or erase remembered preferences, projects, and instructions.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-300 cursor-pointer">
            <input
              type="checkbox"
              checked={memoryEnabled}
              onChange={(e) => onToggleMemoryEnabled(e.target.checked)}
              className="h-4 w-4 rounded accent-blue-600"
            />
            <span>Memory Active</span>
          </label>

          <button
            type="button"
            onClick={onStartTemporaryChat}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <EyeOff className="h-3.5 w-3.5 text-amber-500" />
            <span>Temporary Chat</span>
          </button>

          <button
            type="button"
            onClick={() =>
              downloadBlob(
                'strange11-memories.json',
                JSON.stringify(memories, null, 2),
                'application/json'
              )
            }
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <Download className="h-3.5 w-3.5" />
            <span>Export</span>
          </button>

          {memories.length > 0 && (
            <button
              type="button"
              onClick={() => setConfirmClearAll(true)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs font-medium text-rose-500 hover:bg-rose-500/20"
            >
              <Trash2 className="h-3.5 w-3.5" />
              <span>Clear All</span>
            </button>
          )}
        </div>
      </div>

      {/* Privacy Notice */}
      <div className="flex items-center gap-2.5 rounded-xl border border-cyan-500/30 bg-cyan-500/5 px-4 py-2.5 text-xs text-slate-600 dark:text-slate-300">
        <ShieldCheck className="h-4 w-4 text-cyan-500 shrink-0" />
        <span>
          STRANGE 11 never stores passwords, private credentials, or background chats silently. Every long-term memory entry requires your explicit approval.
        </span>
      </div>

      {/* Separate Category Tabs */}
      <div className="flex flex-wrap gap-1.5 border-b border-slate-200 dark:border-slate-800/80 pb-2">
        {(
          [
            { id: 'all', label: `All (${memories.length})` },
            {
              id: 'preference',
              label: `User Preferences (${memories.filter((m) => m.category === 'preference').length})`,
            },
            {
              id: 'project',
              label: `Project Info (${memories.filter((m) => m.category === 'project').length})`,
            },
            {
              id: 'instruction',
              label: `Saved Instructions (${memories.filter((m) => m.category === 'instruction').length})`,
            },
            {
              id: 'context',
              label: `Conversation Context (${
                memories.filter((m) => m.category === 'context' || m.category === 'task').length
              })`,
            },
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setActiveTab(tab.id)}
            className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
              activeTab === tab.id
                ? 'bg-blue-600 text-white'
                : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-900'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      <form onSubmit={handleAdd} className="flex flex-wrap items-center gap-2">
        <select
          value={category}
          onChange={(e) => setCategory(e.target.value as MemoryEntry['category'])}
          className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0A0F1A] px-3 py-2.5 text-xs text-slate-700 dark:text-slate-200"
        >
          <option value="preference">User Preference</option>
          <option value="project">Project Info</option>
          <option value="instruction">Saved Instruction</option>
          <option value="context">Conversation Context</option>
          <option value="task">Ongoing Task</option>
        </select>
        <input
          type="text"
          value={content}
          onChange={(e) => setContent(e.target.value)}
          placeholder="Add an approved memory (e.g. 'Prefer TypeScript strict mode and concise explanations')..."
          className="flex-1 min-w-[240px] rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0A0F1A] px-3.5 py-2.5 text-sm text-slate-900 dark:text-slate-100 focus:border-cyan-500 focus:outline-none"
        />
        <button
          type="submit"
          disabled={!content.trim()}
          className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2.5 text-xs font-medium text-white hover:bg-blue-500 disabled:opacity-50"
        >
          <Plus className="h-3.5 w-3.5" />
          <span>Save Memory</span>
        </button>
      </form>

      <div className="divide-y divide-slate-200 dark:divide-slate-800 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0A0F1A]">
        {visibleMemories.length === 0 ? (
          <div className="flex flex-col items-center justify-center p-10 text-center">
            <Brain className="h-9 w-9 text-slate-400 mb-2" />
            <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
              No stored memories in this category
            </p>
            <p className="mt-1 text-xs text-slate-500">
              Add entries above or approve proposals from STRANGE 11 inside AI Chat.
            </p>
          </div>
        ) : (
          visibleMemories.map((m) => (
            <div key={m.id} className="flex items-start justify-between gap-4 px-5 py-4">
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                  <span className="font-medium capitalize text-cyan-700 dark:text-cyan-400">
                    {m.category}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>{m.approved ? 'Active' : 'Paused'}</span>
                  <span aria-hidden="true">·</span>
                  <span className="tabular-nums">
                    {new Date(m.updatedAt).toLocaleDateString()}
                  </span>
                </div>
                {editingId === m.id ? (
                  <div className="mt-2 flex items-center gap-2">
                    <input
                      type="text"
                      value={editValue}
                      onChange={(e) => setEditValue(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') handleSaveEdit(m.id);
                      }}
                      className="flex-1 rounded border border-cyan-500 bg-slate-50 dark:bg-slate-900 px-3 py-1.5 text-sm text-slate-900 dark:text-white focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => handleSaveEdit(m.id)}
                      className="rounded bg-blue-600 px-3 py-1.5 text-xs text-white"
                    >
                      Save
                    </button>
                  </div>
                ) : (
                  <p className="mt-1 text-sm text-slate-900 dark:text-slate-100">{m.content}</p>
                )}
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() =>
                    onMemoriesChange(
                      memories.map((x) => (x.id === m.id ? { ...x, approved: !x.approved } : x))
                    )
                  }
                  title={m.approved ? 'Pause memory' : 'Activate memory'}
                  className="rounded p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-cyan-500"
                >
                  <Check className={`h-4 w-4 ${m.approved ? 'text-emerald-500' : ''}`} />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setEditingId(m.id);
                    setEditValue(m.content);
                  }}
                  aria-label="Edit memory"
                  className="rounded p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-700 dark:hover:text-slate-200"
                >
                  <Edit3 className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setDeleteTarget(m)}
                  aria-label="Delete memory"
                  className="rounded p-1.5 text-slate-400 hover:bg-red-500/10 hover:text-red-500"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            </div>
          ))
        )}
      </div>

      {/* Knowledge Retrieval Search & Collections */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-7 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0A0F1A] p-5 space-y-3">
          <div>
            <h3 className="font-display text-base font-semibold text-slate-900 dark:text-white">
              Knowledge Retrieval Search
            </h3>
            <p className="text-xs text-slate-500">
              Search indexed excerpts across uploaded documents, approved memories, and workspace projects.
            </p>
          </div>

          <form onSubmit={handleKnowledgeSearch} className="flex items-center gap-2">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Query across files, memories & projects..."
                className="w-full rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#060911] pl-8 pr-3 py-2 text-xs text-slate-900 dark:text-slate-100 focus:border-cyan-500 focus:outline-none"
              />
            </div>
            <button
              type="submit"
              disabled={searchingKnowledge || !searchQuery.trim()}
              className="rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-medium text-white hover:bg-blue-500 disabled:opacity-40 whitespace-nowrap"
            >
              {searchingKnowledge ? 'Searching...' : 'Retrieve'}
            </button>
          </form>

          {searchNotice && <p className="text-xs text-slate-500">{searchNotice}</p>}

          {retrievalHits.length > 0 && (
            <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
              {retrievalHits.map((hit, idx) => (
                <div
                  key={`${hit.sourceId}_${idx}`}
                  className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#060911] p-3 text-xs space-y-1"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-slate-800 dark:text-slate-200 truncate">
                      [{hit.sourceType.toUpperCase()}] {hit.title} · {hit.sectionHint}
                    </span>
                    <span className="font-mono text-[11px] text-cyan-500 tabular-nums shrink-0">
                      score {hit.score.toFixed(2)}
                    </span>
                  </div>
                  <p className="text-slate-600 dark:text-slate-400 leading-relaxed">{hit.excerpt}</p>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="lg:col-span-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0A0F1A] p-5 space-y-3">
          <h3 className="font-display text-base font-semibold text-slate-900 dark:text-white flex items-center gap-2">
            <FolderOpen className="h-4 w-4 text-cyan-500" />
            <span>Knowledge Collections ({knowledgeCollections.length})</span>
          </h3>

          {onKnowledgeCollectionsChange && (
            <form onSubmit={handleCreateCollection} className="space-y-2 border-b border-slate-200 dark:border-slate-800 pb-3">
              <input
                type="text"
                value={colName}
                onChange={(e) => setColName(e.target.value)}
                placeholder="Collection title (e.g. Q4 Engineering Specs)..."
                className="w-full rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#060911] px-3 py-1.5 text-xs focus:border-cyan-500 focus:outline-none"
              />
              <input
                type="text"
                value={colDesc}
                onChange={(e) => setColDesc(e.target.value)}
                placeholder="Short description..."
                className="w-full rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#060911] px-3 py-1.5 text-xs focus:border-cyan-500 focus:outline-none"
              />
              {files.length > 0 && (
                <div className="flex flex-wrap gap-1.5 max-h-20 overflow-y-auto">
                  {files.slice(0, 10).map((f) => {
                    const active = selectedFileIds.includes(f.id);
                    return (
                      <button
                        key={f.id}
                        type="button"
                        onClick={() =>
                          setSelectedFileIds((prev) =>
                            active ? prev.filter((id) => id !== f.id) : [...prev, f.id]
                          )
                        }
                        className={`rounded border px-2 py-0.5 text-[11px] truncate max-w-[150px] ${
                          active
                            ? 'border-cyan-500 bg-cyan-500/15 text-cyan-400'
                            : 'border-slate-200 dark:border-slate-800 text-slate-500'
                        }`}
                      >
                        {f.name}
                      </button>
                    );
                  })}
                </div>
              )}
              <button
                type="submit"
                disabled={!colName.trim()}
                className="w-full rounded-lg bg-slate-900 dark:bg-slate-800 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-700 disabled:opacity-40"
              >
                Create Knowledge Collection
              </button>
            </form>
          )}

          <div className="space-y-2 max-h-56 overflow-y-auto">
            {knowledgeCollections.length === 0 ? (
              <p className="text-xs text-slate-500 py-3">
                Group related files and memories into named collections above.
              </p>
            ) : (
              knowledgeCollections.map((col) => (
                <div
                  key={col.id}
                  className="flex items-start justify-between gap-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#060911] p-2.5 text-xs"
                >
                  <div className="min-w-0">
                    <p className="font-semibold text-slate-800 dark:text-slate-100 truncate">
                      {col.name}
                    </p>
                    {col.description && (
                      <p className="text-[11px] text-slate-500 truncate">{col.description}</p>
                    )}
                    <p className="text-[11px] text-cyan-500 tabular-nums mt-0.5">
                      {col.fileIds.length} files · {col.memoryIds.length} memories
                    </p>
                  </div>
                  {onKnowledgeCollectionsChange && (
                    <button
                      type="button"
                      onClick={() =>
                        onKnowledgeCollectionsChange(
                          knowledgeCollections.filter((c) => c.id !== col.id)
                        )
                      }
                      aria-label={`Delete ${col.name}`}
                      className="text-slate-400 hover:text-rose-500"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete Stored Memory"
        description="Are you sure you want to remove this memory from STRANGE 11?"
        confirmLabel="Delete Memory"
        onConfirm={() => {
          if (deleteTarget) {
            onMemoriesChange(memories.filter((m) => m.id !== deleteTarget.id));
          }
          setDeleteTarget(null);
        }}
        onCancel={() => setDeleteTarget(null)}
      />

      <ConfirmDialog
        open={confirmClearAll}
        title="Clear All Stored Memories"
        description="This will permanently erase all saved preferences, project info, and instructions from your Memory Center."
        confirmLabel="Erase All Memories"
        onConfirm={() => {
          onMemoriesChange([]);
          setConfirmClearAll(false);
        }}
        onCancel={() => setConfirmClearAll(false)}
      />
    </div>
  );
};
