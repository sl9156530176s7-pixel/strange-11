import React, { useEffect, useState } from 'react';
import {
  ArrowRight,
  BookOpen,
  Bot,
  Code2,
  Cpu,
  Database,
  FileText,
  FolderKanban,
  Globe,
  Image,
  Layers,
  Lightbulb,
  MessageSquare,
  MessageSquarePlus,
  Mic,
  Send,
  Zap,
} from 'lucide-react';
import {
  AIModeId,
  AuthUser,
  Conversation,
  ModelInfo,
  NotebookRecord,
  PageId,
  ProjectRecord,
  ProviderStatus,
  WorkspaceFile,
} from '../../types/platform.ts';
import { apiFetch } from '../../services/apiClient.ts';

interface HomeDashboardProps {
  user: AuthUser;
  onNavigate: (page: PageId) => void;
  onNewChat: (model?: string) => void;
  onStartMode: (mode: AIModeId, model?: string) => void;
  onQuickPrompt: (prompt: string, mode?: AIModeId, model?: string) => void;
  onOpenConversation: (convId: string) => void;
}

const MODE_SHORTCUTS: Array<{
  mode: AIModeId;
  label: string;
  hint: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { mode: 'auto', label: 'Auto', hint: 'Adaptive routing', icon: Layers },
  { mode: 'fast', label: 'Fast', hint: 'Low-latency answers', icon: Zap },
  { mode: 'reasoning', label: 'Thinking', hint: 'Deep reasoning', icon: Lightbulb },
  { mode: 'research', label: 'Research', hint: 'Live web citations', icon: Globe },
  { mode: 'coding', label: 'Coding', hint: 'Architecture & debug', icon: Code2 },
  { mode: 'creative', label: 'Creative', hint: 'Writing & ideation', icon: Bot },
  { mode: 'data', label: 'Data Analysis', hint: 'Metrics & tables', icon: Database },
  { mode: 'vision', label: 'Vision', hint: 'Images & synthesis', icon: Image },
];

export const HomeDashboardPage: React.FC<HomeDashboardProps> = ({
  user,
  onNavigate,
  onNewChat,
  onStartMode,
  onQuickPrompt,
  onOpenConversation,
}) => {
  const [quickInput, setQuickInput] = useState('');
  const [selectedModel, setSelectedModel] = useState(user.preferences.defaultModel || 'auto');
  const [selectedMode, setSelectedMode] = useState<AIModeId>(
    (user.preferences.defaultMode as AIModeId) || 'auto'
  );
  const [providers, setProviders] = useState<ProviderStatus[]>([]);
  const [models, setModels] = useState<ModelInfo[]>([]);
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [notebooks, setNotebooks] = useState<NotebookRecord[]>([]);
  const [projects, setProjects] = useState<ProjectRecord[]>([]);
  const [files, setFiles] = useState<WorkspaceFile[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    Promise.all([
      apiFetch<{ providers: ProviderStatus[]; models: ModelInfo[] }>('/api/models').catch(() => ({
        providers: [],
        models: [],
      })),
      apiFetch<{ conversations: Conversation[] }>('/api/conversations').catch(() => ({
        conversations: [],
      })),
      apiFetch<{ notebooks: NotebookRecord[] }>('/api/notebooks').catch(() => ({ notebooks: [] })),
      apiFetch<{ projects: ProjectRecord[] }>('/api/projects').catch(() => ({ projects: [] })),
      apiFetch<{ files: WorkspaceFile[] }>('/api/files').catch(() => ({ files: [] })),
    ]).then(([mRes, cRes, nRes, pRes, fRes]) => {
      if (!active) return;
      setProviders(mRes.providers);
      setModels(mRes.models.filter((m) => !m.supportsImageGen && !m.supportsSpeech));
      setConversations(cRes.conversations.slice(0, 5));
      setNotebooks(nRes.notebooks.slice(0, 4));
      setProjects(pRes.projects.slice(0, 4));
      setFiles(fRes.files.slice(0, 5));
      setLoading(false);
    });
    return () => {
      active = false;
    };
  }, []);

  const handleLaunch = (e: React.FormEvent) => {
    e.preventDefault();
    if (!quickInput.trim()) return;
    onQuickPrompt(quickInput.trim(), selectedMode, selectedModel);
  };

  const quickStudios: Array<{
    page: PageId;
    title: string;
    detail: string;
    icon: React.ComponentType<{ className?: string }>;
  }> = [
    { page: 'chat', title: 'AI Chat', detail: 'Streaming multi-model dialogue with math, code & workspace tools', icon: MessageSquare },
    { page: 'coding-lab', title: 'Coding Lab', detail: 'Explain, debug, convert & review code with AI assistance', icon: Code2 },
    { page: 'notebooks', title: 'Notebooks', detail: 'Google Colab-style Python & TypeScript sandboxed cells', icon: BookOpen },
    { page: 'voice', title: 'Voice Assistant', detail: '3D holographic voice core with Gemini Live & neural TTS', icon: Mic },
    { page: 'creative', title: 'Creative Studio', detail: 'Image generation, editing, posters, banners & logos', icon: Image },
    { page: 'research', title: 'Research Center', detail: 'Live web grounding, URL reading & verified source comparison', icon: Globe },
    { page: 'files', title: 'File Intelligence', detail: 'Analyze PDF, DOCX, XLSX, PPTX, CSV with citations', icon: FileText },
    { page: 'data', title: 'Data Analysis', detail: 'Spreadsheet statistics, data cleaning & interactive charts', icon: Database },
  ];

  const connectedCount = providers.filter((p) => p.configured).length;

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 py-8 space-y-10">
      {/* Hero Command Launcher */}
      <section className="rounded-2xl border border-slate-200 dark:border-slate-800/90 bg-gradient-to-br from-white via-slate-50 to-sky-50/40 dark:from-[#0B111E] dark:via-[#080C16] dark:to-[#11152E]/60 p-6 sm:p-8 space-y-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-2 max-w-2xl">
            <div className="text-xs text-slate-500 dark:text-slate-400">
              STRANGE 11 · {user.name} · {connectedCount} {connectedCount === 1 ? 'provider' : 'providers'} connected
            </div>
            <h2 className="font-display text-2xl sm:text-3xl font-bold text-slate-900 dark:text-white [text-wrap:balance]">
              One AI. Multiple Intelligences. Unlimited Possibilities.
            </h2>
            <p className="text-sm text-slate-600 dark:text-slate-400">
              Start a conversation, launch a Python notebook, run grounded web research, or open the holographic voice core.
            </p>
          </div>

          <button
            type="button"
            onClick={() => onNewChat(selectedModel)}
            className="inline-flex items-center gap-2 rounded-xl border border-sky-500/40 bg-sky-500/10 px-4 py-2 text-xs font-semibold text-sky-600 dark:text-sky-300 hover:bg-sky-500/20 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <MessageSquarePlus className="w-4 h-4" />
            <span>New Chat</span>
          </button>
        </div>

        <form onSubmit={handleLaunch} className="space-y-3">
          <div className="flex flex-col sm:flex-row gap-3">
            <input
              type="text"
              value={quickInput}
              onChange={(e) => setQuickInput(e.target.value)}
              placeholder="Ask STRANGE 11 anything, debug code, or outline a research brief..."
              className="flex-1 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#05070B] px-4 py-3 text-sm text-slate-900 dark:text-white placeholder:text-slate-500 focus:outline-none focus:border-sky-500"
            />
            <select
              aria-label="Select Model"
              value={selectedModel}
              onChange={(e) => setSelectedModel(e.target.value)}
              className="rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#05070B] px-3 py-3 text-xs font-medium text-slate-800 dark:text-slate-200 sm:w-52"
            >
              <option value="auto">Model: Auto Routing</option>
              {models.map((m) => (
                <option key={m.id} value={m.id} disabled={!m.configured}>
                  {m.label} {m.configured ? '' : '(Unconfigured)'}
                </option>
              ))}
            </select>
            <button
              type="submit"
              className="inline-flex items-center justify-center gap-2 rounded-xl bg-blue-600 px-5 py-3 text-sm font-semibold text-white hover:bg-blue-500 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <span>Start Chat</span>
              <Send className="w-4 h-4" />
            </button>
          </div>

          {/* AI Mode Shortcuts */}
          <div className="pt-1">
            <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-2">
              Quick AI Modes (launches chat in mode):
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-2">
              {MODE_SHORTCUTS.map((m) => {
                const Icon = m.icon;
                const active = selectedMode === m.mode;
                return (
                  <button
                    key={m.mode}
                    type="button"
                    onClick={() => {
                      setSelectedMode(m.mode);
                      onStartMode(m.mode, selectedModel);
                    }}
                    title={m.hint}
                    className={`flex items-center gap-2 rounded-xl border px-3 py-2 text-left text-xs font-medium transition-colors cursor-pointer ${
                      active
                        ? 'border-sky-500/60 bg-sky-500/15 text-sky-600 dark:text-sky-300'
                        : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-[#05070B]/80 text-slate-700 dark:text-slate-300 hover:border-sky-500/50'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5 shrink-0 text-sky-500 dark:text-sky-400" />
                    <span className="truncate">{m.label}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </form>
      </section>

      {/* Workspaces Grid */}
      <section className="space-y-4">
        <div className="flex items-center justify-between">
          <h3 className="font-display text-base font-semibold text-slate-900 dark:text-white">
            Intelligence Modules
          </h3>
          <button
            type="button"
            onClick={() => onNavigate('models')}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-sky-600 dark:text-sky-400 hover:underline cursor-pointer"
          >
            <Cpu className="w-3.5 h-3.5" />
            <span>View Models &amp; Usage</span>
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {quickStudios.map((studio) => {
            const Icon = studio.icon;
            return (
              <button
                key={studio.page}
                type="button"
                onClick={() => onNavigate(studio.page)}
                className="group text-left rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B111E] p-4 hover:border-sky-500/60 transition-colors cursor-pointer"
              >
                <div className="flex items-center justify-between mb-3">
                  <div className="p-2 rounded-lg bg-slate-100 dark:bg-[#111B30] text-sky-600 dark:text-sky-400">
                    <Icon className="w-4 h-4" />
                  </div>
                  <ArrowRight className="w-4 h-4 text-slate-400 group-hover:text-sky-400 transition-colors" />
                </div>
                <div className="text-sm font-semibold text-slate-900 dark:text-white">
                  {studio.title}
                </div>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                  {studio.detail}
                </p>
              </button>
            );
          })}
        </div>
      </section>

      {/* Recent Activity Grid */}
      <section className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B111E] p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Recent Chats</h3>
            <button
              type="button"
              onClick={() => onNavigate('history')}
              className="text-xs text-sky-600 dark:text-sky-400 hover:underline cursor-pointer"
            >
              View All
            </button>
          </div>
          {loading ? (
            <div className="text-xs text-slate-500">Loading recent conversations...</div>
          ) : conversations.length === 0 ? (
            <div className="text-xs text-slate-500">
              No saved chats yet. Launch a new chat above to get started.
            </div>
          ) : (
            <div className="divide-y divide-slate-200 dark:divide-slate-800/80">
              {conversations.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => onOpenConversation(c.id)}
                  className="w-full py-2.5 text-left hover:text-sky-500 transition-colors cursor-pointer"
                >
                  <div className="text-xs font-medium text-slate-900 dark:text-slate-100 truncate">
                    {c.title}
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                    {c.mode} · {new Date(c.updatedAt).toLocaleDateString()}
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B111E] p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Recent Files</h3>
            <button
              type="button"
              onClick={() => onNavigate('files')}
              className="text-xs text-sky-600 dark:text-sky-400 hover:underline cursor-pointer"
            >
              Open Library
            </button>
          </div>
          {files.length === 0 ? (
            <div className="text-xs text-slate-500">
              Upload PDF, DOCX, XLSX, CSV, or images in File Intelligence.
            </div>
          ) : (
            <div className="divide-y divide-slate-200 dark:divide-slate-800/80">
              {files.map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => onNavigate('files')}
                  className="w-full py-2.5 text-left hover:text-sky-500 transition-colors cursor-pointer"
                >
                  <div className="text-xs font-medium text-slate-900 dark:text-slate-100 truncate">
                    {f.originalName}
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
                    {f.previewType.toUpperCase()} · {Math.max(1, Math.round(f.sizeBytes / 1024))} KB
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B111E] p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Coding Notebooks</h3>
            <button
              type="button"
              onClick={() => onNavigate('notebooks')}
              className="text-xs text-sky-600 dark:text-sky-400 hover:underline cursor-pointer"
            >
              Open Lab
            </button>
          </div>
          {notebooks.length === 0 ? (
            <div className="text-xs text-slate-500">Create a Python or TypeScript notebook in Notebooks.</div>
          ) : (
            <div className="divide-y divide-slate-200 dark:divide-slate-800/80">
              {notebooks.map((nb) => (
                <button
                  key={nb.id}
                  type="button"
                  onClick={() => onNavigate('notebooks')}
                  className="w-full py-2.5 text-left hover:text-sky-500 transition-colors cursor-pointer"
                >
                  <div className="text-xs font-medium text-slate-900 dark:text-slate-100 truncate">
                    {nb.title}
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                    {nb.language} · {nb.cells.length} cells
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B111E] p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Projects &amp; Providers</h3>
            <button
              type="button"
              onClick={() => onNavigate('projects')}
              className="text-xs text-sky-600 dark:text-sky-400 hover:underline cursor-pointer"
            >
              Manage
            </button>
          </div>
          <div className="space-y-3">
            {projects.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => onNavigate('projects')}
                className="w-full flex items-center justify-between text-left py-1 hover:text-sky-500 cursor-pointer"
              >
                <span className="inline-flex items-center gap-2 text-xs font-medium truncate">
                  <FolderKanban className="w-3.5 h-3.5 text-sky-500 shrink-0" />
                  <span className="truncate">{p.name}</span>
                </span>
                <span className="text-[11px] text-slate-500 tabular-nums shrink-0">
                  {p.counts?.conversations ?? 0} chats
                </span>
              </button>
            ))}
            <div className="pt-2 border-t border-slate-200 dark:border-slate-800 space-y-1.5">
              {providers.map((prov) => (
                <div key={prov.id} className="flex items-center justify-between text-xs">
                  <span className="text-slate-700 dark:text-slate-300">{prov.name}</span>
                  <span className={prov.configured ? 'text-emerald-500 font-medium' : 'text-slate-500'}>
                    {prov.configured ? 'Connected' : 'Not configured'}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>
    </div>
  );
};

