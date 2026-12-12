import React, { useEffect, useRef, useState } from 'react';
import {
  Brain,
  Check,
  Columns2,
  Copy,
  Download,
  Edit3,
  ExternalLink,
  EyeOff,
  FilePlus2,
  FolderOpen,
  GitBranch,
  Mic,
  MicOff,
  Pause,
  Pencil,
  Pin,
  Play,
  RefreshCw,
  Send,
  Square,
  Trash2,
  Volume2,
  X,
  Youtube,
} from 'lucide-react';
import type {
  AIMode,
  AppSettings,
  ChatMessage,
  Conversation,
  ModelDescriptor,
  WorkspaceFile,
  YouTubeVideoResult,
} from '../types/strange';
import type { TtsPlaybackState } from '../hooks/useVoiceEngine';
import { apiJson, downloadBlob } from '../utils/api';
import { ConfirmDialog } from './ConfirmDialog';
import { MarkdownRenderer } from './MarkdownRenderer';
import { StrangeCore } from './StrangeCore';

interface PendingMemoryProposal {
  id: string;
  category: 'preference' | 'project' | 'instruction' | 'context' | 'task';
  content: string;
}

interface ComparisonResult {
  modelId: string;
  modelName: string;
  provider: string;
  ok: boolean;
  outputText?: string;
  error?: string;
  latencyMs: number;
  totalTokens?: number;
}

interface ChatWorkspaceProps {
  conversations: Conversation[];
  activeConversation: Conversation | null;
  settings: AppSettings;
  models: ModelDescriptor[];
  files: WorkspaceFile[];
  attachedFileIds: string[];
  streaming: boolean;
  ttsState: TtsPlaybackState;
  speakingMessageId: string | null;
  dictating: boolean;
  inlineYoutubeVideos: YouTubeVideoResult[];
  pendingMemoryProposals: PendingMemoryProposal[];
  onSelectConversation: (id: string) => void;
  onNewConversation: (temporary?: boolean) => void;
  onPinConversation: (id: string) => void;
  onRenameConversation: (id: string, title: string) => void;
  onSetConversationFolder: (id: string, folder: string) => void;
  onBranchConversation: (convId: string, messageId: string) => void;
  onDeleteConversation: (id: string) => void;
  onSendMessage: (text: string) => void;
  onEditAndResend: (messageId: string, newText: string) => void;
  onRegenerateLast: () => void;
  onToggleAttachment: (fileId: string) => void;
  onQuickUploadFile: (file: File) => Promise<void>;
  onSettingsChange: (patch: Partial<AppSettings>) => void;
  onSpeakMessage: (text: string, messageId: string) => void;
  onPauseSpeech: () => void;
  onResumeSpeech: () => void;
  onStopSpeech: () => void;
  onToggleDictation: (onTranscript: (text: string) => void) => void;
  onOpenVoiceMode: () => void;
  onApproveMemory: (proposal: PendingMemoryProposal) => void;
  onDismissMemory: (id: string) => void;
  onOpenYoutubeTab: () => void;
}

export const ChatWorkspace: React.FC<ChatWorkspaceProps> = ({
  conversations,
  activeConversation,
  settings,
  models,
  files,
  attachedFileIds,
  streaming,
  ttsState,
  speakingMessageId,
  dictating,
  inlineYoutubeVideos,
  pendingMemoryProposals,
  onSelectConversation,
  onNewConversation,
  onPinConversation,
  onRenameConversation,
  onSetConversationFolder,
  onBranchConversation,
  onDeleteConversation,
  onSendMessage,
  onEditAndResend,
  onRegenerateLast,
  onToggleAttachment,
  onQuickUploadFile,
  onSettingsChange,
  onSpeakMessage,
  onPauseSpeech,
  onResumeSpeech,
  onStopSpeech,
  onToggleDictation,
  onOpenVoiceMode,
  onApproveMemory,
  onDismissMemory,
  onOpenYoutubeTab,
}) => {
  const [input, setInput] = useState('');
  const [searchConv, setSearchConv] = useState('');
  const [folderFilter, setFolderFilter] = useState('All');
  const [renamingConvId, setRenamingConvId] = useState<string | null>(null);
  const [renameTitleInput, setRenameTitleInput] = useState('');
  const [editingMsgId, setEditingMsgId] = useState<string | null>(null);
  const [editingText, setEditingText] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [showAttachMenu, setShowAttachMenu] = useState(false);
  const [deleteConvTarget, setDeleteConvTarget] = useState<Conversation | null>(null);

  // Side-by-Side Model Comparison State
  const [compareOpen, setCompareOpen] = useState(false);
  const [comparePrompt, setComparePrompt] = useState('');
  const [compareModelsSelected, setCompareModelsSelected] = useState<string[]>(() =>
    models
      .filter((m) => !m.isLiveVoice && m.connected)
      .slice(0, 2)
      .map((m) => m.id)
  );
  const [compareBusy, setCompareBusy] = useState(false);
  const [compareError, setCompareError] = useState<string | null>(null);
  const [compareResults, setCompareResults] = useState<ComparisonResult[]>([]);

  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const quickFileRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [activeConversation?.messages.length, streaming]);

  const folderOptions = ['All', 'General', 'Work', 'Coding', 'Research', 'Learning'];

  const sortedConversations = [...conversations]
    .filter((c) => {
      if (folderFilter !== 'All' && (c.folder || 'General') !== folderFilter) return false;
      if (!searchConv.trim()) return true;
      const q = searchConv.toLowerCase();
      return (
        c.title.toLowerCase().includes(q) ||
        c.messages.some((m) => m.content.toLowerCase().includes(q))
      );
    })
    .sort((a, b) => {
      if (a.isPinned !== b.isPinned) return a.isPinned ? -1 : 1;
      return new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime();
    });

  const handleRunCompare = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!comparePrompt.trim() || compareModelsSelected.length < 2) return;
    setCompareBusy(true);
    setCompareError(null);
    try {
      const res = await apiJson<{ results: ComparisonResult[] }>('/api/ai/compare', {
        method: 'POST',
        body: JSON.stringify({
          prompt: comparePrompt.trim(),
          modelIds: compareModelsSelected,
          personality: settings.personality,
          language: settings.language,
        }),
      });
      setCompareResults(res.results || []);
    } catch (err) {
      setCompareError(err instanceof Error ? err.message : 'Model comparison failed');
    } finally {
      setCompareBusy(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!input.trim() || streaming) return;
    onSendMessage(input.trim());
    setInput('');
  };

  const handleCopy = async (msg: ChatMessage) => {
    await navigator.clipboard.writeText(msg.content);
    setCopiedId(msg.id);
    setTimeout(() => setCopiedId(null), 1600);
  };

  const handleExportConversation = (fmt: 'md' | 'json') => {
    if (!activeConversation) return;
    if (fmt === 'json') {
      downloadBlob(
        `${activeConversation.title.replace(/\s+/g, '_')}.json`,
        JSON.stringify(activeConversation, null, 2),
        'application/json'
      );
      return;
    }
    const md = activeConversation.messages
      .map(
        (m) =>
          `### ${m.role === 'user' ? 'User' : 'STRANGE 11'} (${new Date(
            m.createdAt
          ).toLocaleString()})\n\n${m.content}\n`
      )
      .join('\n---\n\n');
    downloadBlob(
      `${activeConversation.title.replace(/\s+/g, '_')}.md`,
      `# ${activeConversation.title}\n\n${md}`,
      'text/markdown; charset=utf-8'
    );
  };

  return (
    <div className="flex h-full min-h-0 flex-1 overflow-hidden">
      {/* Conversation History Rail */}
      <aside className="hidden md:flex w-64 shrink-0 flex-col border-r border-slate-200 dark:border-slate-800/80 bg-slate-50/60 dark:bg-[#070B13]">
        <div className="p-3 space-y-2 border-b border-slate-200 dark:border-slate-800/80">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => onNewConversation(false)}
              className="flex-1 rounded-lg bg-blue-600 px-3 py-2 text-xs font-medium text-white hover:bg-blue-500 transition-colors"
            >
              New Chat
            </button>
            <button
              type="button"
              onClick={() => onNewConversation(true)}
              title="Start Temporary Chat (not saved)"
              aria-label="Start Temporary Chat"
              className="rounded-lg border border-slate-200 dark:border-slate-700 p-2 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-800"
            >
              <EyeOff className="h-3.5 w-3.5" />
            </button>
          </div>
          <input
            type="text"
            value={searchConv}
            onChange={(e) => setSearchConv(e.target.value)}
            placeholder="Search conversations..."
            className="w-full rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B101B] px-3 py-1.5 text-xs text-slate-900 dark:text-slate-100 focus:border-cyan-500 focus:outline-none"
          />
          <div className="flex items-center gap-1.5">
            <FolderOpen className="h-3.5 w-3.5 text-slate-400 shrink-0" />
            <select
              aria-label="Filter chats by folder"
              value={folderFilter}
              onChange={(e) => setFolderFilter(e.target.value)}
              className="flex-1 rounded-md border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B101B] px-2 py-1 text-[11px] text-slate-600 dark:text-slate-300"
            >
              {folderOptions.map((f) => (
                <option key={f} value={f}>
                  Folder: {f}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800/50">
          {sortedConversations.length === 0 ? (
            <p className="p-4 text-xs text-slate-500 text-center">No conversations yet.</p>
          ) : (
            sortedConversations.map((c) => (
              <div
                key={c.id}
                onClick={() => onSelectConversation(c.id)}
                className={`group flex items-center justify-between gap-2 px-3 py-2.5 cursor-pointer transition-colors ${
                  activeConversation?.id === c.id
                    ? 'bg-blue-50 dark:bg-blue-950/40'
                    : 'hover:bg-slate-100 dark:hover:bg-slate-900/60'
                }`}
              >
                <div className="min-w-0 flex-1">
                  {renamingConvId === c.id ? (
                    <form
                      onClick={(e) => e.stopPropagation()}
                      onSubmit={(e) => {
                        e.preventDefault();
                        if (renameTitleInput.trim()) {
                          onRenameConversation(c.id, renameTitleInput.trim());
                        }
                        setRenamingConvId(null);
                      }}
                    >
                      <input
                        autoFocus
                        type="text"
                        value={renameTitleInput}
                        onChange={(e) => setRenameTitleInput(e.target.value)}
                        onBlur={() => setRenamingConvId(null)}
                        className="w-full rounded border border-cyan-500 bg-slate-950 px-1.5 py-0.5 text-xs text-white focus:outline-none"
                      />
                    </form>
                  ) : (
                    <>
                      <div className="flex items-center gap-1.5">
                        {c.isPinned && <Pin className="h-3 w-3 shrink-0 text-cyan-500" />}
                        {c.isTemporary && <EyeOff className="h-3 w-3 shrink-0 text-amber-500" />}
                        {c.parentConversationId && (
                          <GitBranch className="h-3 w-3 shrink-0 text-blue-400" />
                        )}
                        <p className="truncate text-xs font-medium text-slate-900 dark:text-slate-100">
                          {c.title}
                        </p>
                      </div>
                      <p className="mt-0.5 text-[11px] text-slate-500 tabular-nums truncate">
                        {c.folder || 'General'} · {c.messages.length} msgs ·{' '}
                        {new Date(c.updatedAt).toLocaleDateString()}
                      </p>
                    </>
                  )}
                </div>

                <div
                  className="flex items-center gap-0.5 opacity-0 group-hover:opacity-100 transition-opacity"
                  onClick={(e) => e.stopPropagation()}
                >
                  <button
                    type="button"
                    onClick={() => {
                      setRenamingConvId(c.id);
                      setRenameTitleInput(c.title);
                    }}
                    aria-label="Rename conversation"
                    className="rounded p-1 text-slate-400 hover:text-cyan-500"
                  >
                    <Pencil className="h-3 w-3" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onPinConversation(c.id)}
                    aria-label={c.isPinned ? 'Unpin conversation' : 'Pin conversation'}
                    className="rounded p-1 text-slate-400 hover:text-cyan-500"
                  >
                    <Pin className="h-3 w-3" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setDeleteConvTarget(c)}
                    aria-label="Delete conversation"
                    className="rounded p-1 text-slate-400 hover:text-red-500"
                  >
                    <Trash2 className="h-3 w-3" />
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      </aside>

      {/* Main Conversation Canvas */}
      <div className="flex flex-1 flex-col min-w-0">
        {/* Conversation Toolbar */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 dark:border-slate-800/80 px-5 py-2.5">
          <div className="flex items-center gap-2.5 min-w-0">
            <h2 className="truncate font-display text-sm font-semibold text-slate-900 dark:text-white">
              {activeConversation?.title || 'New Conversation'}
            </h2>
            {activeConversation && !activeConversation.isTemporary && (
              <select
                aria-label="Assign conversation folder"
                value={activeConversation.folder || 'General'}
                onChange={(e) => onSetConversationFolder(activeConversation.id, e.target.value)}
                className="rounded border border-slate-200 dark:border-slate-800 bg-transparent px-1.5 py-0.5 text-[11px] text-slate-500"
              >
                {folderOptions
                  .filter((f) => f !== 'All')
                  .map((f) => (
                    <option key={f} value={f} className="bg-[#0A0F1A] text-slate-200">
                      {f}
                    </option>
                  ))}
              </select>
            )}
            {activeConversation?.isTemporary && (
              <span className="text-xs font-medium text-amber-600 dark:text-amber-400 whitespace-nowrap">
                Temporary Session (Unsaved)
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Intelligence Mode"
              value={settings.selectedMode}
              onChange={(e) => onSettingsChange({ selectedMode: e.target.value as AIMode })}
              className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0A0F1A] px-2.5 py-1.5 text-xs text-slate-700 dark:text-slate-200"
            >
              <option value="auto">Mode: Auto Route</option>
              <option value="quick">Mode: Quick Answer</option>
              <option value="deep_think">Mode: Deep Think</option>
              <option value="research">Mode: Research</option>
              <option value="coding">Mode: Coding</option>
              <option value="creative">Mode: Creative</option>
              <option value="learning">Mode: Learning</option>
              <option value="writing">Mode: Professional Writing</option>
              <option value="data_analysis">Mode: Data Analysis</option>
            </select>

            <select
              aria-label="Primary AI Model"
              value={settings.selectedModelId}
              onChange={(e) => onSettingsChange({ selectedModelId: e.target.value })}
              className="max-w-[220px] rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0A0F1A] px-2.5 py-1.5 text-xs text-slate-700 dark:text-slate-200"
            >
              {models.filter((m) => !m.isLiveVoice && m.connected).length === 0 ? (
                <option value={settings.selectedModelId}>No AI Model Connected</option>
              ) : (
                models
                  .filter((m) => !m.isLiveVoice && m.connected)
                  .map((m) => (
                    <option key={m.id} value={m.id}>
                      [{m.category}] {m.name}
                    </option>
                  ))
              )}
            </select>

            <button
              type="button"
              onClick={() => {
                setComparePrompt(input || '');
                setCompareOpen(true);
              }}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-800 px-2.5 py-1.5 text-xs text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap"
            >
              <Columns2 className="h-3.5 w-3.5" />
              <span>Compare Models</span>
            </button>

            {activeConversation && activeConversation.messages.length > 0 && (
              <button
                type="button"
                onClick={() => handleExportConversation('md')}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-800 px-2.5 py-1.5 text-xs text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap"
              >
                <Download className="h-3.5 w-3.5" />
                <span>Export</span>
              </button>
            )}
          </div>
        </div>

        {/* Active Microphone Privacy Indicator */}
        {dictating && (
          <div className="flex items-center justify-between border-b border-rose-500/30 bg-rose-500/10 px-5 py-1.5 text-xs text-rose-400">
            <span className="font-medium">
              Microphone Active — Recording dictation for speech-to-text
            </span>
            <button
              type="button"
              onClick={() => onToggleDictation(() => undefined)}
              className="underline hover:text-rose-300"
            >
              Stop Mic
            </button>
          </div>
        )}

        {/* Speech Playback Bar (when active) */}
        {ttsState !== 'idle' && (
          <div className="flex items-center justify-between border-b border-cyan-500/20 bg-cyan-500/5 px-5 py-2 text-xs text-cyan-700 dark:text-cyan-300">
            <span>
              {ttsState === 'loading'
                ? 'Synthesizing voice...'
                : ttsState === 'paused'
                  ? 'Speech paused'
                  : 'STRANGE 11 speaking...'}
            </span>
            <div className="flex items-center gap-2">
              {ttsState === 'playing' ? (
                <button
                  type="button"
                  onClick={onPauseSpeech}
                  className="inline-flex items-center gap-1 rounded px-2 py-1 hover:bg-cyan-500/10"
                >
                  <Pause className="h-3.5 w-3.5" />
                  <span>Pause</span>
                </button>
              ) : ttsState === 'paused' ? (
                <button
                  type="button"
                  onClick={onResumeSpeech}
                  className="inline-flex items-center gap-1 rounded px-2 py-1 hover:bg-cyan-500/10"
                >
                  <Play className="h-3.5 w-3.5" />
                  <span>Resume</span>
                </button>
              ) : null}
              <button
                type="button"
                onClick={onStopSpeech}
                className="inline-flex items-center gap-1 rounded px-2 py-1 text-red-500 hover:bg-red-500/10"
              >
                <Square className="h-3.5 w-3.5" />
                <span>Stop</span>
              </button>
            </div>
          </div>
        )}

        {/* Messages Feed */}
        <div className="flex-1 overflow-y-auto px-4 sm:px-8 py-6 space-y-6">
          {!activeConversation || activeConversation.messages.length === 0 ? (
            <div className="relative flex h-full flex-col items-center justify-center text-center max-w-2xl mx-auto">
              <div className="relative overflow-hidden flex flex-col items-center rounded-2xl border border-slate-200 dark:border-slate-800/80 glass-hud px-6 py-8 w-full">
                <div aria-hidden="true" className="pointer-events-none absolute inset-0 hud-grid-bg opacity-45" />
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-cyan-400/60 to-transparent"
                />
                <div className="relative z-10 flex flex-col items-center w-full">
                  <StrangeCore
                    state={streaming ? 'thinking' : 'idle'}
                    size="md"
                    accentColor={settings.accentColor}
                    reducedMotion={settings.reducedMotion}
                    animationsEnabled={settings.animationsEnabled}
                    onClick={onOpenVoiceMode}
                  />
                  <h3 className="mt-4 font-display text-2xl font-semibold text-slate-900 dark:text-white text-balance">
                    How can I assist you?
                  </h3>
                  <p className="mt-1.5 max-w-md text-sm text-slate-500 dark:text-slate-400">
                    Ask complex questions, analyze uploaded documents, research YouTube or the web, or tap the Core for live voice conversation.
                  </p>
                  <div className="mt-6 grid grid-cols-1 sm:grid-cols-2 gap-3 w-full text-left">
                    {[
                      'Create a 5-step architecture plan for a real-time multiplayer game',
                      'Explain quantum computing simply in Hindi and English',
                      'Find videos explaining game development in Unreal Engine',
                      'Compare recent developments in open-weight AI models with sources',
                    ].map((sample) => (
                      <button
                        key={sample}
                        type="button"
                        onClick={() => onSendMessage(sample)}
                        className="rounded-xl border border-slate-200 dark:border-slate-800/90 bg-white/85 dark:bg-[#050A16]/90 p-3.5 text-xs text-slate-700 dark:text-slate-200 hover:border-cyan-400/60 hover:shadow-[0_6px_20px_rgba(34,211,238,0.1)] transition-all"
                      >
                        {sample}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          ) : (
            activeConversation.messages.map((msg, index) => {
              const isUser = msg.role === 'user';
              const isLastAssistant =
                !isUser && index === activeConversation.messages.length - 1;

              return (
                <div
                  key={msg.id}
                  className={`flex flex-col ${isUser ? 'items-end' : 'items-start'} max-w-4xl mx-auto w-full`}
                >
                  <div
                    className={`max-w-[88%] rounded-xl px-4 py-3 ${
                      isUser
                        ? 'bg-gradient-to-br from-blue-600 to-blue-700 text-white shadow-[0_6px_20px_rgba(37,99,235,0.25)]'
                        : 'border border-slate-200 dark:border-slate-800/80 glass-hud text-slate-900 dark:text-slate-100'
                    }`}
                  >
                    {editingMsgId === msg.id ? (
                      <div className="space-y-2 min-w-[260px]">
                        <textarea
                          rows={3}
                          value={editingText}
                          onChange={(e) => setEditingText(e.target.value)}
                          className="w-full rounded-lg bg-blue-700/60 p-2 text-sm text-white focus:outline-none"
                        />
                        <div className="flex justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => setEditingMsgId(null)}
                            className="rounded px-2.5 py-1 text-xs text-blue-100 hover:bg-blue-700"
                          >
                            Cancel
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              if (editingText.trim()) {
                                onEditAndResend(msg.id, editingText.trim());
                              }
                              setEditingMsgId(null);
                            }}
                            className="rounded bg-white px-3 py-1 text-xs font-medium text-blue-700"
                          >
                            Save & Resend
                          </button>
                        </div>
                      </div>
                    ) : isUser ? (
                      <p className="whitespace-pre-wrap text-[15px] leading-relaxed">{msg.content}</p>
                    ) : (
                      <MarkdownRenderer content={msg.content || (streaming ? 'Thinking...' : '')} />
                    )}

                    {/* Grounded Sources */}
                    {msg.sources && msg.sources.length > 0 && (
                      <div className="mt-3 border-t border-slate-200 dark:border-slate-800 pt-2.5">
                        <p className="text-[11px] font-medium text-slate-500 mb-1.5">
                          Sources
                        </p>
                        <div className="flex flex-wrap gap-x-4 gap-y-1">
                          {msg.sources.map((s, si) => (
                            <a
                              key={s.uri + si}
                              href={s.uri}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 text-xs text-blue-600 dark:text-cyan-400 hover:underline"
                            >
                              <span className="truncate max-w-[220px]">{s.title}</span>
                              <ExternalLink className="h-3 w-3 shrink-0" />
                            </a>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Clean unboxed metadata & action bar */}
                  <div className="mt-1.5 flex flex-wrap items-center gap-3 px-1 text-[11px] text-slate-500 dark:text-slate-400">
                    <span>{isUser ? 'You' : 'STRANGE 11'}</span>
                    {msg.viaVoice && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span>Voice</span>
                      </>
                    )}
                    {msg.modelUsed && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span>{msg.modelUsed}</span>
                      </>
                    )}
                    {msg.modeUsed && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span>{msg.modeUsed}</span>
                      </>
                    )}
                    {msg.latencyMs && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono tabular-nums">{msg.latencyMs}ms</span>
                      </>
                    )}
                    {msg.tokenUsage?.totalTokens && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono tabular-nums">
                          {msg.tokenUsage.totalTokens.toLocaleString()} tok
                        </span>
                      </>
                    )}
                    {msg.fallbackFrom && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="text-amber-500">Fallback from {msg.fallbackFrom}</span>
                      </>
                    )}

                    <div className="flex items-center gap-2 ml-1">
                      <button
                        type="button"
                        onClick={() => handleCopy(msg)}
                        aria-label="Copy message"
                        className="hover:text-cyan-400 transition-colors"
                      >
                        {copiedId === msg.id ? (
                          <Check className="h-3.5 w-3.5 text-emerald-500" />
                        ) : (
                          <Copy className="h-3.5 w-3.5" />
                        )}
                      </button>

                      {activeConversation && !activeConversation.isTemporary && !streaming && (
                        <button
                          type="button"
                          title="Branch conversation from this message"
                          onClick={() => onBranchConversation(activeConversation.id, msg.id)}
                          aria-label="Branch conversation"
                          className="hover:text-cyan-400 transition-colors"
                        >
                          <GitBranch className="h-3.5 w-3.5" />
                        </button>
                      )}

                      {isUser && !streaming && (
                        <button
                          type="button"
                          onClick={() => {
                            setEditingMsgId(msg.id);
                            setEditingText(msg.content);
                          }}
                          aria-label="Edit message"
                          className="hover:text-cyan-400 transition-colors"
                        >
                          <Edit3 className="h-3.5 w-3.5" />
                        </button>
                      )}

                      {!isUser && msg.content && (
                        <button
                          type="button"
                          onClick={() =>
                            speakingMessageId === msg.id && ttsState === 'playing'
                              ? onStopSpeech()
                              : onSpeakMessage(msg.content, msg.id)
                          }
                          aria-label="Speak response"
                          className={`hover:text-cyan-400 transition-colors ${
                            speakingMessageId === msg.id ? 'text-cyan-400' : ''
                          }`}
                        >
                          <Volume2 className="h-3.5 w-3.5" />
                        </button>
                      )}

                      {isLastAssistant && !streaming && (
                        <button
                          type="button"
                          onClick={onRegenerateLast}
                          aria-label="Regenerate response"
                          className="hover:text-cyan-400 transition-colors"
                        >
                          <RefreshCw className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Context-aware follow-up suggestions */}
                  {isLastAssistant && !streaming && msg.followUps && msg.followUps.length > 0 && (
                    <div className="mt-2.5 flex flex-wrap gap-2">
                      {msg.followUps.map((fq, fqi) => (
                        <button
                          key={fqi}
                          type="button"
                          onClick={() => onSendMessage(fq)}
                          className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0A0F1A] px-3 py-1.5 text-left text-xs text-slate-600 dark:text-cyan-300 hover:border-cyan-500/60 transition-colors"
                        >
                          {fq}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              );
            })
          )}

          {/* Inline YouTube Research Results when triggered in Chat */}
          {inlineYoutubeVideos.length > 0 && (
            <div className="max-w-4xl mx-auto rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0A0F1A] p-4 space-y-3">
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-2 text-xs font-semibold text-slate-900 dark:text-white">
                  <Youtube className="h-4 w-4 text-red-500" />
                  <span>YouTube Research Results</span>
                </span>
                <button
                  type="button"
                  onClick={onOpenYoutubeTab}
                  className="text-xs text-blue-600 dark:text-cyan-400 hover:underline"
                >
                  Open in YouTube Intelligence
                </button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {inlineYoutubeVideos.slice(0, 6).map((v) => (
                  <a
                    key={v.id}
                    href={v.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="rounded-lg border border-slate-200 dark:border-slate-800 overflow-hidden hover:border-cyan-500/50 transition-colors"
                  >
                    <img
                      src={v.thumbnail}
                      alt={v.title}
                      referrerPolicy="no-referrer"
                      className="h-28 w-full object-cover bg-slate-900"
                    />
                    <div className="p-2.5">
                      <p className="line-clamp-2 text-xs font-medium text-slate-900 dark:text-slate-100">
                        {v.title}
                      </p>
                      <p className="mt-1 text-[11px] text-slate-500 truncate">{v.channel}</p>
                    </div>
                  </a>
                ))}
              </div>
            </div>
          )}

          {/* User-Approved Memory Proposals */}
          {pendingMemoryProposals.map((prop) => (
            <div
              key={prop.id}
              className="max-w-4xl mx-auto flex flex-wrap items-center justify-between gap-3 rounded-xl border border-cyan-500/40 bg-cyan-500/5 px-4 py-3"
            >
              <div className="flex items-start gap-2.5">
                <Brain className="h-4 w-4 text-cyan-500 mt-0.5 shrink-0" />
                <div>
                  <p className="text-xs font-semibold text-slate-900 dark:text-white">
                    Permission to store long-term memory ({prop.category})
                  </p>
                  <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">
                    {prop.content}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => onDismissMemory(prop.id)}
                  className="rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-xs text-slate-600 dark:text-slate-300"
                >
                  Dismiss
                </button>
                <button
                  type="button"
                  onClick={() => onApproveMemory(prop)}
                  className="rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-500"
                >
                  Approve & Remember
                </button>
              </div>
            </div>
          ))}

          <div ref={messagesEndRef} />
        </div>

        {/* Composer */}
        <div className="border-t border-slate-200 dark:border-slate-800/80 bg-white dark:bg-[#070B13] px-4 sm:px-8 py-3">
          {attachedFileIds.length > 0 && (
            <div className="mb-2 flex flex-wrap items-center gap-2 max-w-4xl mx-auto">
              {attachedFileIds.map((fid) => {
                const f = files.find((x) => x.id === fid);
                if (!f) return null;
                return (
                  <span
                    key={fid}
                    className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-900 px-2.5 py-1 text-xs text-slate-700 dark:text-slate-200"
                  >
                    <span className="truncate max-w-[160px]">{f.name}</span>
                    <button
                      type="button"
                      onClick={() => onToggleAttachment(fid)}
                      aria-label="Remove attachment"
                      className="text-slate-400 hover:text-red-500"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </span>
                );
              })}
            </div>
          )}

          <form
            onSubmit={handleSubmit}
            className="relative max-w-4xl mx-auto flex items-end gap-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0A0F1A] px-3 py-2 focus-within:border-cyan-500/70"
          >
            <input
              ref={quickFileRef}
              type="file"
              className="hidden"
              onChange={async (e) => {
                const file = e.target.files?.[0];
                if (file) await onQuickUploadFile(file);
                e.target.value = '';
              }}
            />

            <div className="relative">
              <button
                type="button"
                onClick={() => setShowAttachMenu((v) => !v)}
                title="Attach workspace file or upload"
                aria-label="Attach file"
                className="rounded-lg p-2 text-slate-500 hover:bg-slate-200 dark:hover:bg-slate-800 hover:text-cyan-400"
              >
                <FilePlus2 className="h-4 w-4" />
              </button>

              {showAttachMenu && (
                <div className="absolute bottom-12 left-0 z-30 w-64 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B101B] p-2 shadow-xl">
                  <button
                    type="button"
                    onClick={() => {
                      setShowAttachMenu(false);
                      quickFileRef.current?.click();
                    }}
                    className="w-full rounded-lg px-3 py-2 text-left text-xs font-medium text-cyan-600 dark:text-cyan-400 hover:bg-slate-100 dark:hover:bg-slate-800"
                  >
                    + Upload new file to chat
                  </button>
                  {files.length > 0 && (
                    <div className="mt-1 max-h-40 overflow-y-auto border-t border-slate-100 dark:border-slate-800 pt-1">
                      {files.slice(0, 12).map((f) => {
                        const attached = attachedFileIds.includes(f.id);
                        return (
                          <button
                            key={f.id}
                            type="button"
                            onClick={() => {
                              onToggleAttachment(f.id);
                              setShowAttachMenu(false);
                            }}
                            className="flex w-full items-center justify-between rounded-lg px-3 py-1.5 text-left text-xs text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
                          >
                            <span className="truncate">{f.name}</span>
                            {attached && <Check className="h-3.5 w-3.5 text-cyan-400 shrink-0" />}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}
            </div>

            <textarea
              rows={1}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  handleSubmit(e);
                }
              }}
              placeholder="Message STRANGE 11 in English, Hindi, or Marathi..."
              className="flex-1 resize-none bg-transparent py-1.5 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none max-h-36"
            />

            <button
              type="button"
              onClick={() =>
                onToggleDictation((transcript) =>
                  setInput((prev) => (prev ? `${prev} ${transcript}` : transcript))
                )
              }
              title={dictating ? 'Stop voice dictation' : 'Dictate via microphone'}
              aria-label="Voice dictation"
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
              disabled={streaming || !input.trim()}
              aria-label="Send message"
              className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-medium text-white hover:bg-blue-500 disabled:opacity-40 transition-colors"
            >
              <Send className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">{streaming ? 'Thinking' : 'Send'}</span>
            </button>
          </form>
        </div>
      </div>

      {/* Side-by-Side Model Comparison Modal */}
      {compareOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-xs">
          <div className="flex max-h-[90vh] w-full max-w-5xl flex-col rounded-2xl border border-slate-800 bg-[#070B13] text-slate-100 shadow-2xl overflow-hidden">
            <div className="flex items-center justify-between border-b border-slate-800 px-5 py-3.5">
              <div>
                <h3 className="font-display text-base font-semibold text-white">
                  Side-by-Side Model Comparison
                </h3>
                <p className="text-xs text-slate-400">
                  Run the same prompt across 2–3 connected models to inspect real outputs and latency.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setCompareOpen(false)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleRunCompare} className="border-b border-slate-800 p-4 space-y-3">
              <div className="flex flex-wrap gap-2">
                {models
                  .filter((m) => !m.isLiveVoice && m.connected)
                  .map((m) => {
                    const checked = compareModelsSelected.includes(m.id);
                    return (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() =>
                          setCompareModelsSelected((prev) =>
                            prev.includes(m.id)
                              ? prev.filter((x) => x !== m.id)
                              : prev.length < 3
                                ? [...prev, m.id]
                                : prev
                          )
                        }
                        className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors ${
                          checked
                            ? 'border-cyan-500 bg-cyan-500/15 text-cyan-200'
                            : 'border-slate-800 bg-[#0B101B] text-slate-400'
                        }`}
                      >
                        [{m.category}] {m.name}
                      </button>
                    );
                  })}
              </div>

              <div className="flex gap-2">
                <input
                  type="text"
                  value={comparePrompt}
                  onChange={(e) => setComparePrompt(e.target.value)}
                  placeholder="Enter prompt to evaluate across selected models..."
                  className="flex-1 rounded-lg border border-slate-800 bg-[#0B101B] px-3.5 py-2 text-xs text-white focus:border-cyan-500 focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={compareBusy || !comparePrompt.trim() || compareModelsSelected.length < 2}
                  className="rounded-lg bg-blue-600 px-4 py-2 text-xs font-medium text-white hover:bg-blue-500 disabled:opacity-40 whitespace-nowrap"
                >
                  {compareBusy ? 'Running...' : 'Compare Models'}
                </button>
              </div>
              {compareError && <p className="text-xs text-rose-400">{compareError}</p>}
            </form>

            <div className="flex-1 overflow-y-auto p-4">
              {compareResults.length === 0 ? (
                <p className="py-12 text-center text-xs text-slate-500">
                  Select at least 2 connected models above and submit a prompt to compare real outputs.
                </p>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                  {compareResults.map((res) => (
                    <div
                      key={res.modelId}
                      className="flex flex-col rounded-xl border border-slate-800 bg-[#0A0F1A] p-4 space-y-2.5"
                    >
                      <div className="flex items-center justify-between border-b border-slate-800 pb-2">
                        <div>
                          <p className="text-xs font-semibold text-white">{res.modelName}</p>
                          <p className="text-[11px] text-slate-500">{res.provider}</p>
                        </div>
                        <span className="font-mono text-[11px] text-cyan-400 tabular-nums">
                          {res.latencyMs}ms{res.totalTokens ? ` · ${res.totalTokens} tok` : ''}
                        </span>
                      </div>
                      {res.ok ? (
                        <div className="text-xs overflow-y-auto max-h-96">
                          <MarkdownRenderer content={res.outputText || ''} />
                        </div>
                      ) : (
                        <p className="text-xs text-rose-400">{res.error}</p>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deleteConvTarget)}
        title="Delete Conversation"
        description={`Delete "${deleteConvTarget?.title}" permanently from your history?`}
        confirmLabel="Delete Chat"
        onConfirm={() => {
          if (deleteConvTarget) onDeleteConversation(deleteConvTarget.id);
          setDeleteConvTarget(null);
        }}
        onCancel={() => setDeleteConvTarget(null)}
      />
    </div>
  );
};
