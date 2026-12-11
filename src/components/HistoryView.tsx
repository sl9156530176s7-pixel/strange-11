import React, { useMemo, useState } from 'react';
import {
  Bot,
  Clock,
  Globe,
  MessageSquare,
  Mic,
  Palette,
  Search,
} from 'lucide-react';
import type {
  AgentTask,
  Conversation,
  CreativeProjectItem,
  ResearchHistoryItem,
  WorkspaceTab,
} from '../types/strange';

interface HistoryViewProps {
  conversations: Conversation[];
  researchHistory: ResearchHistoryItem[];
  creativeProjects: CreativeProjectItem[];
  agentTasks: AgentTask[];
  onOpenConversation: (id: string) => void;
  onNavigate: (tab: WorkspaceTab) => void;
}

type HistoryFilter = 'all' | 'chats' | 'voice' | 'research' | 'creative' | 'agent';

export const HistoryView: React.FC<HistoryViewProps> = ({
  conversations,
  researchHistory,
  creativeProjects,
  agentTasks,
  onOpenConversation,
  onNavigate,
}) => {
  const [filter, setFilter] = useState<HistoryFilter>('all');
  const [search, setSearch] = useState('');

  const timeline = useMemo(() => {
    const items: Array<{
      id: string;
      kind: Exclude<HistoryFilter, 'all'>;
      title: string;
      summary: string;
      timestamp: string;
      action: () => void;
    }> = [];

    for (const c of conversations) {
      const hasVoice = c.messages.some((m) => m.viaVoice);
      items.push({
        id: c.id,
        kind: hasVoice ? 'voice' : 'chats',
        title: c.title,
        summary: `${c.messages.length} messages · ${hasVoice ? 'Includes Voice' : 'Text Thread'}`,
        timestamp: c.updatedAt,
        action: () => onOpenConversation(c.id),
      });
    }

    for (const r of researchHistory) {
      items.push({
        id: r.id,
        kind: 'research',
        title: r.query,
        summary: `${r.level.toUpperCase()} Research · ${r.sources.length} cited sources`,
        timestamp: r.createdAt,
        action: () => onNavigate('research'),
      });
    }

    for (const cr of creativeProjects) {
      items.push({
        id: cr.id,
        kind: 'creative',
        title: cr.title,
        summary: `Creative Studio (${cr.kind})`,
        timestamp: cr.createdAt,
        action: () => onNavigate('creative'),
      });
    }

    for (const ag of agentTasks) {
      items.push({
        id: ag.id,
        kind: 'agent',
        title: ag.goal,
        summary: `Agent Task · ${ag.status.replace('_', ' ')} (${ag.steps.length} steps)`,
        timestamp: ag.updatedAt,
        action: () => onNavigate('tasks'),
      });
    }

    const q = search.trim().toLowerCase();
    return items
      .filter((it) => (filter === 'all' ? true : it.kind === filter))
      .filter(
        (it) =>
          !q ||
          it.title.toLowerCase().includes(q) ||
          it.summary.toLowerCase().includes(q)
      )
      .sort(
        (a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime()
      );
  }, [
    conversations,
    researchHistory,
    creativeProjects,
    agentTasks,
    filter,
    search,
    onOpenConversation,
    onNavigate,
  ]);

  const iconForKind = (kind: Exclude<HistoryFilter, 'all'>) => {
    if (kind === 'voice') return <Mic className="h-4 w-4 text-cyan-500" />;
    if (kind === 'research') return <Globe className="h-4 w-4 text-blue-500" />;
    if (kind === 'creative') return <Palette className="h-4 w-4 text-indigo-400" />;
    if (kind === 'agent') return <Bot className="h-4 w-4 text-emerald-400" />;
    return <MessageSquare className="h-4 w-4 text-cyan-400" />;
  };

  return (
    <div className="flex h-full flex-col gap-5 p-6 overflow-y-auto max-w-5xl">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 dark:border-slate-800/80 pb-4">
        <div>
          <h2 className="font-display text-2xl font-semibold text-slate-900 dark:text-white">
            Activity &amp; Session History
          </h2>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Unified searchable timeline of conversations, voice sessions, research reports, creative assets, and agent executions.
          </p>
        </div>

        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search history..."
            className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0A0F1A] pl-8 pr-3 py-2 text-xs focus:border-cyan-500 focus:outline-none"
          />
        </div>
      </div>

      <div className="flex flex-wrap gap-1.5">
        {(
          [
            { id: 'all', label: 'All Activity' },
            { id: 'chats', label: 'Chats' },
            { id: 'voice', label: 'Voice Sessions' },
            { id: 'research', label: 'Web Research' },
            { id: 'creative', label: 'Creative Studio' },
            { id: 'agent', label: 'Agent Tasks' },
          ] as const
        ).map((f) => (
          <button
            key={f.id}
            type="button"
            onClick={() => setFilter(f.id)}
            className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
              filter === f.id
                ? 'bg-blue-600 text-white'
                : 'border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300'
            }`}
          >
            {f.label}
          </button>
        ))}
      </div>

      {timeline.length === 0 ? (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#080D18] p-12 text-center">
          <Clock className="h-9 w-9 text-slate-400 mx-auto mb-2" />
          <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
            No matching history records
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Your chats, voice turns, research queries, and agent tasks appear here automatically.
          </p>
        </div>
      ) : (
        <div className="divide-y divide-slate-200 dark:divide-slate-800 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#080D18]">
          {timeline.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={item.action}
              className="flex w-full items-center justify-between gap-4 px-5 py-3.5 text-left hover:bg-slate-50 dark:hover:bg-slate-900/50 transition-colors"
            >
              <div className="flex items-center gap-3 min-w-0 flex-1">
                {iconForKind(item.kind)}
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium text-slate-900 dark:text-slate-100">
                    {item.title}
                  </p>
                  <p className="mt-0.5 text-xs text-slate-500">{item.summary}</p>
                </div>
              </div>
              <span className="shrink-0 font-mono text-[11px] text-slate-500 tabular-nums">
                {new Date(item.timestamp).toLocaleString()}
              </span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
};
