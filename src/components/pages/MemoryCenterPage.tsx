import React, { useEffect, useState } from 'react';
import { Brain, Edit2, Plus, Trash2 } from 'lucide-react';
import { MemoryRecord } from '../../types/platform.ts';
import { apiFetch } from '../../services/apiClient.ts';

interface MemoryCenterProps {
  memoryEnabled: boolean;
  onToggleMemory: (enabled: boolean) => Promise<void>;
}

export const MemoryCenterPage: React.FC<MemoryCenterProps> = ({
  memoryEnabled,
  onToggleMemory,
}) => {
  const [memories, setMemories] = useState<MemoryRecord[]>([]);
  const [category, setCategory] = useState('preference');
  const [content, setContent] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState('');

  const loadMemories = async () => {
    const res = await apiFetch<{ memories: MemoryRecord[] }>('/api/memories');
    setMemories(res.memories);
  };

  useEffect(() => {
    void loadMemories();
  }, []);

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!content.trim()) return;
    const res = await apiFetch<{ memory: MemoryRecord }>('/api/memories', {
      method: 'POST',
      body: JSON.stringify({ category, content: content.trim() }),
    });
    setMemories((prev) => [res.memory, ...prev]);
    setContent('');
  };

  const handleSaveEdit = async (id: string) => {
    if (!editDraft.trim()) return;
    const res = await apiFetch<{ memory: MemoryRecord }>(`/api/memories/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({ content: editDraft.trim() }),
    });
    setMemories((prev) => prev.map((m) => (m.id === id ? res.memory : m)));
    setEditingId(null);
  };

  const handleDelete = async (id: string) => {
    await apiFetch(`/api/memories/${id}`, { method: 'DELETE' });
    setMemories((prev) => prev.filter((m) => m.id !== id));
  };

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 py-8 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl font-bold text-slate-900 dark:text-white">
            Memory Center
          </h2>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            Manage approved preferences and project context saved exclusively to your account. Temporary chats bypass memory automatically.
          </p>
        </div>

        <label className="inline-flex items-center gap-2.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B111E] px-3.5 py-2 text-xs font-medium cursor-pointer">
          <input
            type="checkbox"
            checked={memoryEnabled}
            onChange={(e) => void onToggleMemory(e.target.checked)}
          />
          <span>Memory {memoryEnabled ? 'Enabled' : 'Disabled'}</span>
        </label>
      </div>

      <form
        onSubmit={(e) => void handleAdd(e)}
        className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B111E] p-5 space-y-3"
      >
        <div className="text-xs font-semibold text-slate-900 dark:text-white">
          Add Approved Memory
        </div>
        <div className="flex flex-col sm:flex-row gap-2.5">
          <select
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            className="rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#05070B] px-3 py-2 text-xs"
          >
            <option value="preference">Preference</option>
            <option value="project">Project Context</option>
            <option value="coding">Coding Stack</option>
            <option value="communication">Tone & Style</option>
          </select>
          <input
            type="text"
            value={content}
            onChange={(e) => setContent(e.target.value)}
            placeholder="e.g. Prefer TypeScript with strict typing and concise explanations..."
            className="flex-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#05070B] px-3 py-2 text-xs"
          />
          <button
            type="submit"
            disabled={!content.trim()}
            className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-500 disabled:opacity-40 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Save Memory</span>
          </button>
        </div>
      </form>

      {memories.length === 0 ? (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B111E] p-12 text-center text-sm text-slate-500">
          <Brain className="w-6 h-6 mx-auto mb-2 opacity-50" />
          No saved memories yet.
        </div>
      ) : (
        <div className="divide-y divide-slate-200 dark:divide-slate-800 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B111E]">
          {memories.map((m) => (
            <div key={m.id} className="p-4 flex items-start justify-between gap-4">
              <div className="flex-1 space-y-1">
                <div className="text-[11px] font-mono text-sky-500 capitalize">{m.category}</div>
                {editingId === m.id ? (
                  <div className="flex gap-2 pt-1">
                    <input
                      type="text"
                      value={editDraft}
                      onChange={(e) => setEditDraft(e.target.value)}
                      className="flex-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#05070B] px-2.5 py-1 text-xs"
                    />
                    <button
                      type="button"
                      onClick={() => void handleSaveEdit(m.id)}
                      className="rounded-lg bg-blue-600 px-3 py-1 text-xs text-white"
                    >
                      Save
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditingId(null)}
                      className="rounded-lg border border-slate-300 dark:border-slate-700 px-2.5 py-1 text-xs"
                    >
                      Cancel
                    </button>
                  </div>
                ) : (
                  <p className="text-sm text-slate-800 dark:text-slate-200">{m.content}</p>
                )}
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    setEditingId(m.id);
                    setEditDraft(m.content);
                  }}
                  className="p-1.5 text-slate-400 hover:text-sky-400 cursor-pointer"
                >
                  <Edit2 className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => void handleDelete(m.id)}
                  className="p-1.5 text-slate-400 hover:text-red-400 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
