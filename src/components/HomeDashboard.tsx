import React, { useEffect, useRef, useState } from 'react';
import { motion } from 'motion/react';
import {
  Activity,
  BarChart3,
  Bot,
  CheckCircle2,
  Code2,
  FileText,
  FolderKanban,
  FolderOpen,
  Globe,
  Image as ImageIcon,
  MessageSquare,
  Mic,
  MicOff,
  Paperclip,
  Send,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Wand2,
  Youtube,
} from 'lucide-react';
import type {
  AgentTask,
  AppSettings,
  Conversation,
  CoreState,
  ModelDescriptor,
  ServiceCapabilities,
  TodoItem,
  UserAccount,
  WorkspaceFile,
  WorkspaceTab,
} from '../types/strange';
import { formatBytes } from '../utils/api';
import { StrangeCore } from './StrangeCore';

interface HomeDashboardProps {
  account: UserAccount | null;
  settings: AppSettings;
  coreState: CoreState;
  liveAmplitude: number;
  capabilities: ServiceCapabilities | null;
  models: ModelDescriptor[];
  conversations: Conversation[];
  files: WorkspaceFile[];
  todos: TodoItem[];
  agentTasks: AgentTask[];
  attachedFileIds: string[];
  dictating: boolean;
  ownerUnlocked?: boolean;
  onSendMessage: (text: string) => void;
  onQuickUploadFile: (file: File) => Promise<void>;
  onToggleAttachment: (fileId: string) => void;
  onToggleDictation: (cb: (transcript: string) => void) => void;
  onOpenVoiceMode: () => void;
  onOpenCustomize: () => void;
  onNavigate: (tab: WorkspaceTab) => void;
  onOpenConversation: (convId: string) => void;
}

export const HomeDashboard: React.FC<HomeDashboardProps> = ({
  account,
  settings,
  coreState,
  liveAmplitude,
  capabilities,
  models,
  conversations,
  files,
  todos,
  agentTasks,
  attachedFileIds,
  dictating,
  ownerUnlocked = false,
  onSendMessage,
  onQuickUploadFile,
  onToggleAttachment,
  onToggleDictation,
  onOpenVoiceMode,
  onOpenCustomize,
  onNavigate,
  onOpenConversation,
}) => {
  const [commandInput, setCommandInput] = useState('');
  const [now, setNow] = useState(() => new Date());
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const imageInputRef = useRef<HTMLInputElement | null>(null);
  const commandInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 30_000);
    return () => clearInterval(timer);
  }, []);

  const hour = now.getHours();
  const timeGreeting =
    hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';
  const operatorName = account?.name || settings.operatorName?.trim() || 'Operator';

  const connectedModels = models.filter((m) => m.connected);
  const activeModel = models.find((m) => m.id === settings.selectedModelId) || connectedModels[0];
  const openTodos = todos.filter((t) => !t.completed);
  const activeAgents = agentTasks.filter(
    (t) => t.status === 'running' || t.status === 'awaiting_approval' || t.status === 'planned'
  );
  const totalMessages = conversations.reduce((acc, c) => acc + c.messages.length, 0);
  const storageBytes = files.reduce((acc, f) => acc + f.size, 0);

  const handleCommandSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const raw = commandInput.trim();
    if (!raw) return;

    if (raw.startsWith('/research ')) {
      setCommandInput('');
      onNavigate('research');
      return;
    }
    if (raw.startsWith('/youtube ')) {
      setCommandInput('');
      onNavigate('youtube');
      return;
    }
    if (raw.startsWith('/code') && ownerUnlocked) {
      setCommandInput('');
      onNavigate('coding');
      return;
    }
    if (raw.startsWith('/analyze')) {
      setCommandInput('');
      onNavigate('data');
      return;
    }
    if (raw.startsWith('/task')) {
      setCommandInput('');
      onNavigate('tasks');
      return;
    }
    if (raw.startsWith('/image')) {
      setCommandInput('');
      onNavigate('image_studio');
      return;
    }

    setCommandInput('');
    onSendMessage(raw);
  };

  const applyShortcut = (prefix: string, hint: string) => {
    setCommandInput(prefix);
    commandInputRef.current?.focus();
    commandInputRef.current?.setAttribute('placeholder', hint);
  };

  const rawQuickActions: Array<{
    tab: WorkspaceTab;
    title: string;
    detail: string;
    icon: React.ReactNode;
  }> = [
    {
      tab: 'chat',
      title: 'AI Chat',
      detail: `${conversations.length} threads`,
      icon: <MessageSquare className="h-4 w-4 text-cyan-400" />,
    },
    {
      tab: 'voice',
      title: 'Voice Assistant',
      detail: capabilities?.liveVoiceConfigured ? 'Live Voice Ready' : 'Voice Offline',
      icon: <Mic className="h-4 w-4 text-cyan-400" />,
    },
    {
      tab: 'image_studio',
      title: 'AI Image Studio',
      detail: capabilities?.rasterImageConfigured ? 'Generate & Edit' : 'Needs Image Key',
      icon: <Wand2 className="h-4 w-4 text-cyan-400" />,
    },
    {
      tab: 'research',
      title: 'AI Research',
      detail: capabilities?.webSearchConfigured ? 'Web Grounding' : 'Unavailable',
      icon: <Globe className="h-4 w-4 text-cyan-400" />,
    },
    {
      tab: 'youtube',
      title: 'YouTube Intel',
      detail: 'Search & Transcripts',
      icon: <Youtube className="h-4 w-4 text-cyan-400" />,
    },
    {
      tab: 'documents',
      title: 'Document Intel',
      detail: `${files.length} files`,
      icon: <FileText className="h-4 w-4 text-cyan-400" />,
    },
    {
      tab: 'projects',
      title: 'STRANGE Workspace',
      detail: 'Projects & Snapshots',
      icon: <FolderKanban className="h-4 w-4 text-cyan-400" />,
    },
    ...(ownerUnlocked
      ? [
          {
            tab: 'coding' as WorkspaceTab,
            title: 'Coding Studio',
            detail: 'Owner Editor & Sandbox',
            icon: <Code2 className="h-4 w-4 text-cyan-400" />,
          },
          {
            tab: 'admin' as WorkspaceTab,
            title: 'Admin Control',
            detail: 'Owner System Telemetry',
            icon: <ShieldCheck className="h-4 w-4 text-cyan-400" />,
          },
        ]
      : []),
    {
      tab: 'data',
      title: 'Data Analysis',
      detail: 'Stats & Charts',
      icon: <BarChart3 className="h-4 w-4 text-cyan-400" />,
    },
    {
      tab: 'tasks',
      title: 'Tasks & Agent',
      detail: `${openTodos.length} tasks · ${activeAgents.length} flows`,
      icon: <Bot className="h-4 w-4 text-cyan-400" />,
    },
    {
      tab: 'usage',
      title: 'Usage & Quotas',
      detail: 'Tokens & Latency',
      icon: <Activity className="h-4 w-4 text-cyan-400" />,
    },
  ];
  const quickActions = rawQuickActions.filter(
    (item) => !(settings.hiddenModules || []).includes(item.tab)
  );

  const disableMotion = settings.reducedMotion || !settings.animationsEnabled;

  return (
    <div className="h-full overflow-y-auto px-5 sm:px-8 py-6">
      <div className="mx-auto max-w-6xl space-y-7">
        {/* Top Greeting + System Status Strip */}
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4 border-b border-slate-200 dark:border-slate-800/80 pb-5">
          <div>
            <p className="font-mono text-xs uppercase tracking-[0.2em] text-cyan-600 dark:text-cyan-400">
              {now.toLocaleDateString(undefined, {
                weekday: 'long',
                month: 'short',
                day: 'numeric',
                year: 'numeric',
              })}{' '}
              ·{' '}
              <span className="tabular-nums">
                {now.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })}
              </span>
            </p>
            <h2 className="mt-1 font-display text-2xl sm:text-3xl font-semibold tracking-tight text-slate-900 dark:text-white">
              {timeGreeting}, {operatorName}
            </h2>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              STRANGE 11 V3 · One AI. Multiple Intelligences. ·{' '}
              {ownerUnlocked ? 'Owner Mode Active' : 'Private Name-Only Session'} ·{' '}
              {connectedModels.length} connected model{connectedModels.length === 1 ? '' : 's'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-5 text-xs text-slate-600 dark:text-slate-300">
            <div>
              <p className="text-[11px] text-slate-500">AI Engine</p>
              <p className="font-medium text-slate-900 dark:text-white">
                {capabilities?.geminiConfigured ? 'Online' : 'Not Configured'}
              </p>
            </div>
            <div>
              <p className="text-[11px] text-slate-500">Selected Model</p>
              <p className="font-medium text-slate-900 dark:text-white">
                {activeModel?.name || 'None Connected'}
              </p>
            </div>
            <div>
              <p className="text-[11px] text-slate-500">Usage</p>
              <p className="font-mono font-medium tabular-nums text-slate-900 dark:text-white">
                {totalMessages} msgs · {formatBytes(storageBytes)}
              </p>
            </div>
            <button
              type="button"
              onClick={onOpenCustomize}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1220] px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:border-cyan-500/60 hover:text-cyan-400 transition-colors"
            >
              <SlidersHorizontal className="h-3.5 w-3.5 text-cyan-400" />
              <span>Customize</span>
            </button>
          </div>
        </div>

        {/* Central AI Core + "HOW CAN I HELP YOU TODAY?" Command Center */}
        <section className="relative overflow-hidden flex flex-col items-center rounded-2xl border border-slate-200 dark:border-slate-800/80 glass-hud px-5 py-9 shadow-sm">
          {/* Architectural Grid, Radial Bloom & Specular Top Beam */}
          <div aria-hidden="true" className="pointer-events-none absolute inset-0 hud-grid-bg opacity-65 dark:opacity-55" />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-cyan-400/60 to-transparent"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -top-28 h-56 w-[28rem] rounded-full bg-gradient-to-r from-blue-600/15 via-cyan-400/20 to-indigo-500/15 blur-3xl animate-aurora-pulse"
          />
          {/* Subtle HUD Corner Brackets */}
          <span aria-hidden="true" className="pointer-events-none absolute top-3 left-3 h-3 w-3 border-t border-l border-cyan-500/40" />
          <span aria-hidden="true" className="pointer-events-none absolute top-3 right-3 h-3 w-3 border-t border-r border-cyan-500/40" />
          <span aria-hidden="true" className="pointer-events-none absolute bottom-3 left-3 h-3 w-3 border-b border-l border-cyan-500/40" />
          <span aria-hidden="true" className="pointer-events-none absolute bottom-3 right-3 h-3 w-3 border-b border-r border-cyan-500/40" />

          <div className="relative z-10 flex flex-col items-center w-full">
            <StrangeCore
              state={coreState}
              amplitude={liveAmplitude}
              size="md"
              accentColor={settings.accentColor}
              reducedMotion={settings.reducedMotion}
              animationsEnabled={settings.animationsEnabled}
              onClick={onOpenVoiceMode}
            />

            <h1 className="mt-4 font-display text-xl sm:text-2xl font-semibold tracking-[0.06em] text-slate-900 dark:text-white text-center text-balance">
              HOW CAN I HELP YOU TODAY?
            </h1>

            {/* Attached Files Preview */}
            {attachedFileIds.length > 0 && (
              <div className="mt-3 flex flex-wrap justify-center gap-2">
                {attachedFileIds.map((fid) => {
                  const file = files.find((f) => f.id === fid);
                  if (!file) return null;
                  return (
                    <button
                      key={fid}
                      type="button"
                      onClick={() => onToggleAttachment(fid)}
                      className="rounded-md border border-cyan-500/40 bg-cyan-500/10 px-2.5 py-1 text-xs text-cyan-600 dark:text-cyan-300"
                    >
                      {file.name} ×
                    </button>
                  );
                })}
              </div>
            )}

            {/* Central Command Input */}
            <form
              onSubmit={handleCommandSubmit}
              className="mt-5 flex w-full max-w-3xl items-center gap-2 rounded-xl border border-slate-200 dark:border-slate-700/80 bg-white/90 dark:bg-[#040812]/90 p-2 backdrop-blur-md focus-within:border-cyan-400/80 focus-within:shadow-[0_0_28px_rgba(34,211,238,0.16)] transition-all duration-200"
            >
              <input
                ref={fileInputRef}
                type="file"
                className="hidden"
                onChange={async (e) => {
                  const f = e.target.files?.[0];
                  if (f) await onQuickUploadFile(f);
                  e.target.value = '';
                }}
              />
              <input
                ref={imageInputRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={async (e) => {
                  const f = e.target.files?.[0];
                  if (f) await onQuickUploadFile(f);
                  e.target.value = '';
                }}
              />

              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                title="Attach document or dataset"
                aria-label="Attach file"
                className="rounded-lg p-2 text-slate-500 hover:bg-slate-200 dark:hover:bg-slate-800 hover:text-cyan-400 transition-colors"
              >
                <Paperclip className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => imageInputRef.current?.click()}
                title="Attach image for vision analysis"
                aria-label="Attach image"
                className="rounded-lg p-2 text-slate-500 hover:bg-slate-200 dark:hover:bg-slate-800 hover:text-cyan-400 transition-colors"
              >
                <ImageIcon className="h-4 w-4" />
              </button>

              <input
                ref={commandInputRef}
                type="text"
                value={commandInput}
                onChange={(e) => setCommandInput(e.target.value)}
                placeholder="Ask anything, paste a task, or use shortcuts (/research, /code, /youtube)..."
                className="flex-1 bg-transparent px-2 py-2 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none"
              />

              <button
                type="button"
                onClick={() =>
                  onToggleDictation((t) => setCommandInput((prev) => (prev ? `${prev} ${t}` : t)))
                }
                title={dictating ? 'Stop voice input' : 'Voice dictation'}
                aria-label="Voice input"
                className={`rounded-lg p-2 transition-colors ${
                  dictating
                    ? 'bg-red-500/20 text-red-400'
                    : 'text-slate-500 hover:bg-slate-200 dark:hover:bg-slate-800 hover:text-cyan-400'
                }`}
              >
                {dictating ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
              </button>

              <button
                type="submit"
                disabled={!commandInput.trim()}
                className="inline-flex items-center gap-1.5 rounded-lg bg-gradient-to-r from-blue-600 to-cyan-500 px-4 py-2 text-xs font-medium text-white shadow-[0_4px_14px_rgba(37,99,235,0.35)] hover:from-blue-500 hover:to-cyan-400 disabled:opacity-40 transition-all"
              >
                <Send className="h-3.5 w-3.5" />
                <span>Execute</span>
              </button>
            </form>

            {/* Command Shortcuts */}
            <div className="mt-3.5 flex flex-wrap items-center justify-center gap-2 text-xs">
              {[
                { label: 'Deep Explain', prompt: 'Explain step-by-step: ' },
                { label: '/image', prompt: '/image' },
                { label: '/research', prompt: '/research ' },
                { label: '/youtube', prompt: '/youtube ' },
                ...(ownerUnlocked ? [{ label: '/code', prompt: '/code' }] : []),
                { label: '/analyze', prompt: '/analyze' },
                { label: '/task', prompt: '/task' },
              ].map((sc) => (
                <button
                  key={sc.label}
                  type="button"
                  onClick={() => applyShortcut(sc.prompt, `Enter prompt after ${sc.label}`)}
                  className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white/80 dark:bg-[#0A1120]/85 px-2.5 py-1 text-slate-600 dark:text-slate-300 hover:border-cyan-400/60 hover:text-cyan-400 transition-colors font-mono text-[11px]"
                >
                  {sc.label}
                </button>
              ))}
            </div>
          </div>
        </section>

        {/* Quick Actions Grid */}
        <section>
          <div className="flex items-center justify-between mb-3">
            <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
              Quick Modules
            </h3>
            <span className="text-xs text-slate-500">Shortcut: Ctrl/Cmd + K for Home</span>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3.5">
            {quickActions.map((card, idx) => (
              <motion.button
                key={card.tab}
                type="button"
                onClick={() => onNavigate(card.tab)}
                initial={disableMotion ? false : { opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{
                  duration: disableMotion ? 0 : 0.22,
                  delay: disableMotion ? 0 : idx * 0.022,
                  ease: [0.16, 1, 0.3, 1],
                }}
                whileHover={disableMotion ? undefined : { y: -2 }}
                whileTap={disableMotion ? undefined : { scale: 0.985 }}
                className="group relative overflow-hidden rounded-xl border border-slate-200 dark:border-slate-800/80 glass-hud p-4 text-left hover:border-cyan-500/60 hover:shadow-[0_10px_28px_rgba(34,211,238,0.12)] transition-all"
              >
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-cyan-400/0 to-transparent group-hover:via-cyan-400/60 transition-all"
                />
                <div className="flex items-center justify-between">
                  <div className="flex h-8 w-8 items-center justify-center rounded-lg border border-cyan-500/25 bg-cyan-500/10 group-hover:bg-cyan-500/15 group-hover:border-cyan-400/50 transition-colors">
                    {card.icon}
                  </div>
                  <Sparkles className="h-3.5 w-3.5 text-cyan-400 opacity-0 group-hover:opacity-100 transition-opacity" />
                </div>
                <p className="mt-3 text-sm font-semibold text-slate-900 dark:text-white">
                  {card.title}
                </p>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400 truncate">
                  {card.detail}
                </p>
              </motion.button>
            ))}
          </div>
        </section>

        {/* 3-Column Operational Feed: Recent Conversations, Recent Files, Active Tasks */}
        <section className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          {/* Recent Conversations */}
          <div className="rounded-xl border border-slate-200 dark:border-slate-800/80 bg-white dark:bg-[#080D18] p-4">
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                Recent Conversations
              </h3>
              <button
                type="button"
                onClick={() => onNavigate('chat')}
                className="text-xs text-blue-600 dark:text-cyan-400 hover:underline"
              >
                Open Chat
              </button>
            </div>
            {conversations.length === 0 ? (
              <p className="text-xs text-slate-500 py-4">No conversations yet.</p>
            ) : (
              <div className="space-y-2">
                {conversations.slice(0, 4).map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => onOpenConversation(c.id)}
                    className="w-full rounded-lg border border-slate-100 dark:border-slate-800/70 px-3 py-2 text-left hover:border-cyan-500/40 transition-colors"
                  >
                    <p className="truncate text-xs font-medium text-slate-900 dark:text-slate-100">
                      {c.title}
                    </p>
                    <p className="mt-0.5 text-[11px] text-slate-500 tabular-nums">
                      {c.messages.length} msgs · {new Date(c.updatedAt).toLocaleDateString()}
                    </p>
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Recent Files */}
          <div className="rounded-xl border border-slate-200 dark:border-slate-800/80 bg-white dark:bg-[#080D18] p-4">
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                Recent Files
              </h3>
              <button
                type="button"
                onClick={() => onNavigate('files')}
                className="text-xs text-blue-600 dark:text-cyan-400 hover:underline"
              >
                File Manager
              </button>
            </div>
            {files.length === 0 ? (
              <p className="text-xs text-slate-500 py-4">No uploaded files yet.</p>
            ) : (
              <div className="space-y-2">
                {files.slice(0, 4).map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => onNavigate('documents')}
                    className="flex w-full items-center justify-between gap-2 rounded-lg border border-slate-100 dark:border-slate-800/70 px-3 py-2 text-left hover:border-cyan-500/40 transition-colors"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <FolderOpen className="h-3.5 w-3.5 shrink-0 text-cyan-500" />
                      <span className="truncate text-xs font-medium text-slate-900 dark:text-slate-100">
                        {f.name}
                      </span>
                    </div>
                    <span className="shrink-0 font-mono text-[11px] text-slate-500 tabular-nums">
                      {formatBytes(f.size)}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Active Tasks & Automation */}
          <div className="rounded-xl border border-slate-200 dark:border-slate-800/80 bg-white dark:bg-[#080D18] p-4">
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                Active Tasks
              </h3>
              <button
                type="button"
                onClick={() => onNavigate('tasks')}
                className="text-xs text-blue-600 dark:text-cyan-400 hover:underline"
              >
                Task Center
              </button>
            </div>
            {openTodos.length === 0 && activeAgents.length === 0 ? (
              <p className="text-xs text-slate-500 py-4">All tasks completed or clear.</p>
            ) : (
              <div className="space-y-2">
                {activeAgents.slice(0, 2).map((task) => (
                  <button
                    key={task.id}
                    type="button"
                    onClick={() => onNavigate('tasks')}
                    className="w-full rounded-lg border border-cyan-500/30 bg-cyan-500/5 px-3 py-2 text-left"
                  >
                    <p className="truncate text-xs font-medium text-slate-900 dark:text-slate-100">
                      Agent: {task.goal}
                    </p>
                    <p className="mt-0.5 text-[11px] text-cyan-500 capitalize">
                      {task.status.replace('_', ' ')}
                    </p>
                  </button>
                ))}
                {openTodos.slice(0, 3).map((todo) => (
                  <div
                    key={todo.id}
                    className="flex items-center justify-between gap-2 rounded-lg border border-slate-100 dark:border-slate-800/70 px-3 py-2"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                      <span className="truncate text-xs text-slate-800 dark:text-slate-200">
                        {todo.title}
                      </span>
                    </div>
                    <span className="text-[11px] uppercase text-slate-500">{todo.priority}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>
      </div>
    </div>
  );
};
