import React, { useEffect, useState } from 'react';
import { Download, Edit2, MessageSquare, Pin, Search, Trash2 } from 'lucide-react';
import { Conversation } from '../../types/platform.ts';
import { apiFetch } from '../../services/apiClient.ts';

interface ChatHistoryPageProps {
  onOpenConversation: (id: string) => void;
}

export const ChatHistoryPage: React.FC<ChatHistoryPageProps> = ({ onOpenConversation }) => {
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [query, setQuery] = useState('');
  const [pinnedOnly, setPinnedOnly] = useState(false);
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameText, setRenameText] = useState('');

  const load = async () => {
    const params = new URLSearchParams();
    if (query.trim()) params.set('q', query.trim());
    if (pinnedOnly) params.set('pinnedOnly', '1');
    const res = await apiFetch<{ conversations: Conversation[] }>(
      `/api/conversations?${params.toString()}`
    );
    setConversations(res.conversations);
  };

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query, pinnedOnly]);

  const handleRename = async (id: string) => {
    if (!renameText.trim()) return;
    await apiFetch(`/api/conversations/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({ title: renameText.trim() }),
    });
    setRenamingId(null);
    await load();
  };

  const handlePin = async (conv: Conversation) => {
    await apiFetch(`/api/conversations/${conv.id}`, {
      method: 'PATCH',
      body: JSON.stringify({ pinned: !conv.pinned }),
    });
    await load();
  };

  const handleExport = async (conv: Conversation) => {
    const res = await apiFetch<{ conversation: Conversation; messages: Array<{ role: string; content: string }> }>(
      `/api/conversations/${conv.id}`
    );
    const md = [
      `# ${res.conversation.title}`,
      '',
      ...res.messages.map((m) => `### ${m.role.toUpperCase()}\n\n${m.content}\n`),
    ].join('\n');
    const blob = new Blob([md], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${conv.title.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 40)}.md`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleDelete = async (id: string) => {
    await apiFetch(`/api/conversations/${id}`, { method: 'DELETE' });
    await load();
  };

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 py-8 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl font-bold text-slate-900 dark:text-white">
            Chat History
          </h2>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            Search, pin, rename, export, or reopen your saved conversations.
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-200/70 dark:bg-[#0B111E] border border-slate-200 dark:border-slate-800">
          <button
            type="button"
            onClick={() => setPinnedOnly(false)}
            className={`px-3 py-1.5 text-xs font-medium rounded-md cursor-pointer ${
              !pinnedOnly ? 'bg-white dark:bg-[#131F38] text-slate-900 dark:text-white' : 'text-slate-500'
            }`}
          >
            All Chats
          </button>
          <button
            type="button"
            onClick={() => setPinnedOnly(true)}
            className={`px-3 py-1.5 text-xs font-medium rounded-md cursor-pointer ${
              pinnedOnly ? 'bg-white dark:bg-[#131F38] text-slate-900 dark:text-white' : 'text-slate-500'
            }`}
          >
            Pinned
          </button>
        </div>
      </div>

      <div className="relative">
        <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search conversation titles and message contents..."
          className="w-full rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B111E] pl-10 pr-4 py-2.5 text-sm text-slate-900 dark:text-white focus:outline-none focus:border-sky-500"
        />
      </div>

      {conversations.length === 0 ? (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B111E] p-10 text-center text-sm text-slate-500">
          No conversations found.
        </div>
      ) : (
        <div className="divide-y divide-slate-200 dark:divide-slate-800 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B111E]">
          {conversations.map((conv) => (
            <div
              key={conv.id}
              className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
            >
              <div className="min-w-0 flex-1">
                {renamingId === conv.id ? (
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      value={renameText}
                      onChange={(e) => setRenameText(e.target.value)}
                      className="flex-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#05070B] px-2.5 py-1 text-sm"
                    />
                    <button
                      type="button"
                      onClick={() => void handleRename(conv.id)}
                      className="px-3 py-1 text-xs rounded-lg bg-blue-600 text-white"
                    >
                      Save
                    </button>
                    <button
                      type="button"
                      onClick={() => setRenamingId(null)}
                      className="px-2.5 py-1 text-xs rounded-lg border border-slate-300 dark:border-slate-700"
                    >
                      Cancel
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => onOpenConversation(conv.id)}
                    className="text-left group cursor-pointer"
                  >
                    <div className="text-sm font-semibold text-slate-900 dark:text-white group-hover:text-sky-500 truncate">
                      {conv.pinned ? '★ ' : ''}
                      {conv.title}
                    </div>
                    <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
                      Mode: {conv.mode} · Updated {new Date(conv.updatedAt).toLocaleString()}
                    </div>
                  </button>
                )}
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => onOpenConversation(conv.id)}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-800 px-2.5 py-1.5 text-xs hover:border-sky-500 cursor-pointer"
                >
                  <MessageSquare className="w-3.5 h-3.5" />
                  <span>Open</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setRenamingId(conv.id);
                    setRenameText(conv.title);
                  }}
                  className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-800 hover:border-sky-500 cursor-pointer"
                  title="Rename"
                >
                  <Edit2 className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => void handlePin(conv)}
                  className={`p-1.5 rounded-lg border border-slate-200 dark:border-slate-800 hover:border-sky-500 cursor-pointer ${
                    conv.pinned ? 'text-sky-500' : ''
                  }`}
                  title={conv.pinned ? 'Unpin' : 'Pin'}
                >
                  <Pin className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => void handleExport(conv)}
                  className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-800 hover:border-sky-500 cursor-pointer"
                  title="Export Markdown"
                >
                  <Download className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => void handleDelete(conv.id)}
                  className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-800 hover:border-red-500 hover:text-red-500 cursor-pointer"
                  title="Delete"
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
