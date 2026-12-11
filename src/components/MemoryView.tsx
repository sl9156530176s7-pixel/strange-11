import React, { useMemo, useState } from 'react';
import {
  Brain,
  Check,
  Download,
  Edit3,
  EyeOff,
  Plus,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import type { MemoryEntry } from '../types/strange';
import { downloadBlob } from '../utils/api';
import { ConfirmDialog } from './ConfirmDialog';

interface MemoryViewProps {
  memories: MemoryEntry[];
  memoryEnabled: boolean;
  onMemoriesChange: (next: MemoryEntry[]) => void;
  onToggleMemoryEnabled: (enabled: boolean) => void;
  onStartTemporaryChat: () => void;
}

type MemoryTabFilter = 'all' | 'preference' | 'project' | 'instruction' | 'context';

export const MemoryView: React.FC<MemoryViewProps> = ({
  memories,
  memoryEnabled,
  onMemoriesChange,
  onToggleMemoryEnabled,
  onStartTemporaryChat,
}) => {
  const [activeTab, setActiveTab] = useState<MemoryTabFilter>('all');
  const [category, setCategory] = useState<MemoryEntry['category']>('preference');
  const [content, setContent] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editValue, setEditValue] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<MemoryEntry | null>(null);
  const [confirmClearAll, setConfirmClearAll] = useState(false);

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
