import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  BookOpen,
  Bot,
  Check,
  ChevronDown,
  Code2,
  Copy,
  Database,
  Download,
  Edit3,
  EyeOff,
  FileText,
  Globe,
  Image as ImageIcon,
  Layers,
  Lightbulb,
  Mic,
  Paperclip,
  PenLine,
  Plus,
  RotateCcw,
  Send,
  Square,
  ThumbsDown,
  ThumbsUp,
  Volume2,
  Wrench,
  X,
  Zap,
} from 'lucide-react';
import {
  AIModeId,
  AuthUser,
  ChatMessage,
  Conversation,
  ModelInfo,
  ProjectRecord,
  ProviderStatus,
  UserPreferences,
} from '../../types/platform.ts';
import {
  apiDownloadBlob,
  apiFetch,
  fileToBase64,
  isStaticModeWithoutBackend,
  streamSsePost,
} from '../../services/apiClient.ts';
import { browserAiClient, type BrowserAiStatus } from '../../services/browserAiClient.ts';
import { APP_ICON_URL } from '../../utils/assets.ts';
import { MarkdownRenderer } from '../MarkdownRenderer.tsx';
import { VoiceModeOverlay } from '../voice/VoiceModeOverlay.tsx';

interface ChatPageProps {
  user: AuthUser;
  activeConversationId: string | null;
  initialPrompt?: string | null;
  onConsumeInitialPrompt?: () => void;
  initialMode?: AIModeId | null;
  onConsumeInitialMode?: () => void;
  initialModel?: string | null;
  onConsumeInitialModel?: () => void;
  onConversationCreatedOrUpdated: (convId: string) => void;
  onUpdatePreferences: (prefs: Partial<UserPreferences>) => Promise<void>;
}

interface ModeDefinition {
  id: AIModeId;
  label: string;
  description: string;
  icon: React.ComponentType<{ className?: string }>;
  requires?: 'search' | 'image';
}

const EASY_MODES: ModeDefinition[] = [
  {
    id: 'auto',
    label: 'Auto',
    description: 'Automatically selects the suitable available model and tools.',
    icon: Layers,
  },
  {
    id: 'fast',
    label: 'Fast',
    description: 'Quick responses with minimal latency.',
    icon: Zap,
  },
  {
    id: 'reasoning',
    label: 'Thinking',
    description: 'Deeper step-by-step reasoning where supported.',
    icon: Lightbulb,
  },
  {
    id: 'research',
    label: 'Research',
    description: 'Web research with live citations when configured.',
    icon: Globe,
    requires: 'search',
  },
  {
    id: 'coding',
    label: 'Coding',
    description: 'Programming architecture, debugging, and code generation.',
    icon: Code2,
  },
  {
    id: 'learning',
    label: 'Learning',
    description: 'Explain complex topics in simple, intuitive steps.',
    icon: BookOpen,
  },
  {
    id: 'creative',
    label: 'Creative',
    description: 'Stories, brainstorming, concepts, and creative writing.',
    icon: Bot,
  },
  {
    id: 'writing',
    label: 'Writing',
    description: 'Emails, polished documents, and clear editing.',
    icon: PenLine,
  },
  {
    id: 'data',
    label: 'Data Analysis',
    description: 'Analyze uploaded CSV/XLSX datasets and metrics.',
    icon: Database,
  },
  {
    id: 'vision',
    label: 'Image',
    description: 'Generate or understand images when supported.',
    icon: ImageIcon,
    requires: 'image',
  },
];

const WELCOME_SUGGESTIONS: Array<{
  title: string;
  subtitle: string;
  prompt: string;
  mode: AIModeId;
}> = [
  {
    title: 'Explain something to me',
    subtitle: 'Clear, step-by-step intuition',
    prompt: 'Explain how modern AI models understand context and reason through problems in simple steps.',
    mode: 'learning',
  },
  {
    title: 'Help me write code',
    subtitle: 'Clean architecture & debugging',
    prompt: 'Help me write a clean, well-typed utility function with edge-case handling in TypeScript.',
    mode: 'coding',
  },
  {
    title: 'Research a topic',
    subtitle: 'Verified findings & sources',
    prompt: 'Research current breakthroughs in multimodal AI assistants and compare their capabilities.',
    mode: 'research',
  },
  {
    title: 'Analyze a file',
    subtitle: 'PDF, DOCX, XLSX, CSV, or images',
    prompt: 'Explain what kinds of documents, spreadsheets, and images I can upload here and how STRANGE 11 analyzes them.',
    mode: 'document',
  },
];

export const ChatPage: React.FC<ChatPageProps> = ({
  user,
  activeConversationId,
  initialPrompt,
  onConsumeInitialPrompt,
  initialMode,
  onConsumeInitialMode,
  initialModel,
  onConsumeInitialModel,
  onConversationCreatedOrUpdated,
  onUpdatePreferences,
}) => {
  const [providers, setProviders] = useState<ProviderStatus[]>([]);
  const [models, setModels] = useState<ModelInfo[]>([]);
  const [projects, setProjects] = useState<ProjectRecord[]>([]);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [temporary, setTemporary] = useState(false);
  const [mode, setMode] = useState<AIModeId>(
    (user.preferences.defaultMode as AIModeId) || 'auto'
  );
  const [selectedModel, setSelectedModel] = useState<string>(
    user.preferences.defaultModel || 'auto'
  );
  const [selectedProjectId, setSelectedProjectId] = useState<string>('');
  const [input, setInput] = useState('');
  const [pendingAttachments, setPendingAttachments] = useState<
    Array<{ name: string; mimeType: string; base64Data?: string; extractedText?: string }>
  >([]);
  const [streaming, setStreaming] = useState(false);
  const [streamingText, setStreamingText] = useState('');
  const [error, setError] = useState('');
  const [copiedMsgId, setCopiedMsgId] = useState<string | null>(null);
  const [editingMsgId, setEditingMsgId] = useState<string | null>(null);
  const [editingDraft, setEditingDraft] = useState('');
  const [modeMenuOpen, setModeMenuOpen] = useState(false);
  const [modelMenuOpen, setModelMenuOpen] = useState(false);
  const [attachMenuOpen, setAttachMenuOpen] = useState(false);
  const [voiceOpen, setVoiceOpen] = useState(false);
  const [browserAiStatus, setBrowserAiStatus] = useState<BrowserAiStatus>(() =>
    browserAiClient.getStatus()
  );

  const abortRef = useRef<AbortController | null>(null);
  const bottomRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const imageInputRef = useRef<HTMLInputElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  const loadMetadata = async () => {
    const [mRes, pRes] = await Promise.all([
      apiFetch<{ providers: ProviderStatus[]; models: ModelInfo[] }>('/api/models'),
      apiFetch<{ projects: ProjectRecord[] }>('/api/projects'),
    ]);
    setProviders(mRes.providers);
    setModels(mRes.models.filter((m) => !m.supportsImageGen && !m.supportsSpeech));
    setProjects(pRes.projects);
  };

  useEffect(() => {
    void loadMetadata();
    if (isStaticModeWithoutBackend(user)) {
      return browserAiClient.subscribe(setBrowserAiStatus);
    }
    return undefined;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Load selected conversation messages or reset to welcome screen when null
  useEffect(() => {
    if (!activeConversationId) {
      setMessages([]);
      setStreamingText('');
      setError('');
      return;
    }
    setTemporary(false);
    setError('');
    void apiFetch<{ conversation: Conversation; messages: ChatMessage[] }>(
      `/api/conversations/${activeConversationId}`
    )
      .then((res) => {
        setMessages(res.messages);
        setMode((res.conversation.mode as AIModeId) || 'auto');
        setSelectedModel(res.conversation.model || 'auto');
        setSelectedProjectId(res.conversation.projectId || '');
      })
      .catch((err) => {
        setError(err instanceof Error ? err.message : 'Unable to load conversation.');
      });
  }, [activeConversationId]);

  useEffect(() => {
    if (initialMode) {
      setMode(initialMode);
      onConsumeInitialMode?.();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialMode]);

  useEffect(() => {
    if (initialModel) {
      setSelectedModel(initialModel);
      onConsumeInitialModel?.();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialModel]);

  useEffect(() => {
    if (initialPrompt && initialPrompt.trim()) {
      const p = initialPrompt.trim();
      onConsumeInitialPrompt?.();
      void handleSendPrompt(p, {
        overrideMode: initialMode || undefined,
        overrideModel: initialModel || undefined,
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialPrompt]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, streamingText]);

  // Auto-resize composer textarea cleanly
  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 168)}px`;
  }, [input]);

  const geminiReady = providers.find((p) => p.id === 'gemini')?.configured ?? false;
  const openaiReady = providers.find((p) => p.id === 'openai')?.configured ?? false;
  const anyChatReady = providers.some((p) => p.configured);

  const isModeAvailable = (m: ModeDefinition): { available: boolean; note?: string } => {
    if (!anyChatReady && providers.length > 0) {
      return { available: false, note: 'Requires a configured server AI provider key' };
    }
    if (m.requires === 'search' && !geminiReady && providers.length > 0) {
      return { available: false, note: 'Requires GEMINI_API_KEY for live web grounding' };
    }
    if (m.requires === 'image' && !geminiReady && !openaiReady && providers.length > 0) {
      return { available: false, note: 'Requires GEMINI_API_KEY or OPENAI_API_KEY' };
    }
    return { available: true };
  };

  const handleAttachFiles = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    if (files.length === 0) return;
    setError('');
    setAttachMenuOpen(false);

    try {
      for (const file of files.slice(0, 4)) {
        const base64 = await fileToBase64(file);
        const isBinaryMultimodal =
          file.type.startsWith('image/') ||
          file.type === 'application/pdf' ||
          file.type.startsWith('audio/');

        if (isBinaryMultimodal) {
          setPendingAttachments((prev) => [
            ...prev,
            {
              name: file.name,
              mimeType: file.type || 'application/octet-stream',
              base64Data: base64,
            },
          ]);
        } else {
          const uploaded = await apiFetch<{
            file: { extractedText: string; mimeType: string; originalName: string };
          }>('/api/files/upload', {
            method: 'POST',
            body: JSON.stringify({
              filename: file.name,
              mimeType: file.type || 'text/plain',
              base64Data: base64,
              projectId: selectedProjectId || null,
            }),
          });
          setPendingAttachments((prev) => [
            ...prev,
            {
              name: uploaded.file.originalName,
              mimeType: uploaded.file.mimeType,
              extractedText: uploaded.file.extractedText,
            },
          ]);
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to process attachment.');
    } finally {
      e.target.value = '';
    }
  };

  const handleSendPrompt = async (
    overrideText?: string,
    opts?: { editMessageId?: string; regenerate?: boolean; overrideMode?: AIModeId; overrideModel?: string }
  ) => {
    const promptToSend = (overrideText ?? input).trim();
    if (!promptToSend && !opts?.regenerate) return;
    if (streaming) return;

    const effectiveMode = opts?.overrideMode || mode;
    const effectiveModel = opts?.overrideModel || selectedModel;
    setError('');
    setModeMenuOpen(false);
    setModelMenuOpen(false);

    const attachmentsToSend = [...pendingAttachments];
    if (!overrideText) setInput('');
    setPendingAttachments([]);

    // When Image mode is active without attached image, generate an image cleanly via Creative Studio
    if (effectiveMode === 'vision' && attachmentsToSend.length === 0 && !opts?.regenerate) {
      const userTempMsg: ChatMessage = {
        id: `temp_${Date.now()}`,
        conversationId: activeConversationId || 'temp',
        role: 'user',
        content: promptToSend,
        modelUsed: '',
        providerUsed: '',
        sources: [],
        attachments: [],
        createdAt: new Date().toISOString(),
      };
      setMessages((prev) => [...prev, userTempMsg]);
      setStreaming(true);
      try {
        const res = await apiFetch<{
          asset: { imageUrl: string; modelUsed: string; prompt: string };
          caption?: string;
        }>('/api/creative/generate', {
          method: 'POST',
          body: JSON.stringify({
            prompt: promptToSend,
            preset: 'general',
            aspectRatio: '1:1',
            projectId: selectedProjectId || null,
          }),
        });
        const mdImage = `![${promptToSend.slice(0, 80)}](${res.asset.imageUrl})${
          res.caption ? `\n\n${res.caption}` : ''
        }`;
        if (!temporary) {
          const logged = await apiFetch<{ conversationId: string; assistantMessageId: string }>(
            '/api/chat/voice-log',
            {
              method: 'POST',
              body: JSON.stringify({
                conversationId: activeConversationId,
                projectId: selectedProjectId || null,
                userText: promptToSend,
                assistantText: mdImage,
                modelUsed: res.asset.modelUsed,
                providerUsed: 'gemini',
              }),
            }
          );
          onConversationCreatedOrUpdated(logged.conversationId);
        }
        setMessages((prev) => [
          ...prev,
          {
            id: `img_${Date.now()}`,
            conversationId: activeConversationId || 'temp',
            role: 'assistant',
            content: mdImage,
            modelUsed: res.asset.modelUsed,
            providerUsed: 'gemini',
            sources: [],
            attachments: [],
            createdAt: new Date().toISOString(),
          },
        ]);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Image generation failed.');
      } finally {
        setStreaming(false);
      }
      return;
    }

    const optimisticUserMsg: ChatMessage | null = opts?.regenerate
      ? null
      : {
          id: `temp_${Date.now()}`,
          conversationId: activeConversationId || 'temp',
          role: 'user',
          content: promptToSend,
          modelUsed: '',
          providerUsed: '',
          sources: [],
          attachments: attachmentsToSend.map((a) => ({ name: a.name, mimeType: a.mimeType })),
          createdAt: new Date().toISOString(),
        };

    let baseHistory = messages;
    if (opts?.editMessageId) {
      const idx = messages.findIndex((m) => m.id === opts.editMessageId);
      if (idx !== -1) baseHistory = messages.slice(0, idx);
    } else if (opts?.regenerate) {
      const copy = [...messages];
      while (copy.length > 0 && copy[copy.length - 1].role === 'assistant') {
        copy.pop();
      }
      baseHistory = copy;
    }

    const updatedHistory = optimisticUserMsg ? [...baseHistory, optimisticUserMsg] : baseHistory;
    setMessages(updatedHistory);
    setStreaming(true);
    setStreamingText('');

    const controller = new AbortController();
    abortRef.current = controller;
    let accumulated = '';
    let resolvedConvId = activeConversationId;

    try {
      await streamSsePost(
        '/api/chat/stream',
        {
          conversationId: temporary ? null : activeConversationId,
          prompt: promptToSend,
          mode: effectiveMode,
          provider: 'auto',
          model: effectiveModel,
          temporary,
          projectId: selectedProjectId || null,
          inlineAttachments: attachmentsToSend,
          temporaryMessages: temporary
            ? baseHistory.map((m) => ({ role: m.role, content: m.content }))
            : undefined,
          editMessageId: opts?.editMessageId,
          regenerate: opts?.regenerate,
        },
        {
          onMeta: (meta) => {
            if (meta.conversationId) {
              resolvedConvId = meta.conversationId;
              onConversationCreatedOrUpdated(meta.conversationId);
            }
          },
          onChunk: (delta) => {
            accumulated += delta;
            setStreamingText(accumulated);
          },
          onDone: (done) => {
            if (done.conversationId) {
              resolvedConvId = done.conversationId;
              onConversationCreatedOrUpdated(done.conversationId);
            }
            const assistantMsg: ChatMessage = {
              id: done.messageId,
              conversationId: resolvedConvId || 'temp',
              role: 'assistant',
              content: accumulated,
              modelUsed: done.modelUsed,
              providerUsed: done.providerUsed,
              sources: done.sources || [],
              attachments: [],
              toolEvents: done.toolEvents || [],
              feedback: 0,
              createdAt: new Date().toISOString(),
            };
            setMessages([...updatedHistory, assistantMsg]);
            setStreamingText('');
          },
        },
        controller.signal
      );
    } catch (err) {
      if ((err as { name?: string })?.name === 'AbortError') {
        if (accumulated.trim()) {
          setMessages([
            ...updatedHistory,
            {
              id: `stopped_${Date.now()}`,
              conversationId: resolvedConvId || 'temp',
              role: 'assistant',
              content: accumulated + '\n\n*(Stopped)*',
              modelUsed: selectedModel,
              providerUsed: '',
              sources: [],
              attachments: [],
              createdAt: new Date().toISOString(),
            },
          ]);
        }
      } else {
        setError(err instanceof Error ? err.message : 'Unable to reach AI provider.');
      }
      setStreamingText('');
    } finally {
      setStreaming(false);
      abortRef.current = null;
    }
  };

  const handleFeedback = async (msg: ChatMessage, value: 1 | -1) => {
    const nextVal = msg.feedback === value ? 0 : value;
    setMessages((prev) => prev.map((m) => (m.id === msg.id ? { ...m, feedback: nextVal } : m)));
    if (!msg.id.startsWith('temp_') && !msg.id.startsWith('stopped_')) {
      await apiFetch(`/api/messages/${msg.id}/feedback`, {
        method: 'PATCH',
        body: JSON.stringify({ feedback: nextVal }),
      }).catch(() => {});
    }
  };

  const handleSpeakMessage = (text: string) => {
    if (!('speechSynthesis' in window)) return;
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(text.replace(/[#*`>_~]/g, ' ').trim());
    utter.lang = user.preferences.voiceLanguage || 'en-US';
    utter.rate = user.preferences.voiceSpeed || 1;
    window.speechSynthesis.speak(utter);
  };

  const handleExportConversation = async (format: 'md' | 'json') => {
    if (activeConversationId && !temporary) {
      try {
        await apiDownloadBlob(
          `/api/conversations/${activeConversationId}/export?format=${format}`,
          {},
          `strange11-chat.${format}`
        );
        return;
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Export failed.');
        return;
      }
    }

    if (format === 'json') {
      const jsonStr = JSON.stringify(
        {
          platform: 'STRANGE 11',
          exportedAt: new Date().toISOString(),
          temporary,
          messages,
        },
        null,
        2
      );
      const blob = new Blob([jsonStr], { type: 'application/json;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'strange11-chat.json';
      a.click();
      URL.revokeObjectURL(url);
      return;
    }

    const md = [
      '# STRANGE 11 Conversation',
      `Exported ${new Date().toISOString()}`,
      '',
      ...messages.map(
        (m) => `### ${m.role === 'user' ? user.name : `STRANGE 11 (${m.modelUsed || 'AI'})`}\n\n${m.content}\n`
      ),
    ].join('\n');
    const blob = new Blob([md], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'strange11-chat.md';
    a.click();
    URL.revokeObjectURL(url);
  };

  const currentModeDef = EASY_MODES.find((m) => m.id === mode) || EASY_MODES[0];
  const CurrentModeIcon = currentModeDef.icon;
  const currentModelObj = models.find((m) => m.id === selectedModel);
  const currentModeStatus = isModeAvailable(currentModeDef);

  return (
    <div className="relative flex flex-col h-full min-h-0 bg-slate-50 dark:bg-[#05070B]">
      {/* Minimal Top Bar for Model Selection, Temporary Toggle & Export */}
      <div className="shrink-0 px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 border-b border-slate-200/70 dark:border-slate-800/60 bg-white/70 dark:bg-[#05070B]/90 backdrop-blur-xs">
        <div className="relative flex items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setModelMenuOpen((v) => !v);
              setModeMenuOpen(false);
            }}
            className="inline-flex items-center gap-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B111E] px-3 py-1.5 text-xs font-medium text-slate-800 dark:text-slate-100 hover:border-sky-500/50 cursor-pointer"
          >
            <span className="truncate max-w-[180px]">
              {selectedModel === 'auto'
                ? 'Model: Auto Routing'
                : currentModelObj?.label || selectedModel}
            </span>
            <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
          </button>

          {modelMenuOpen && (
            <div className="absolute left-0 top-10 z-30 w-80 max-w-[90vw] rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B111E] p-2 shadow-2xl space-y-1 max-h-96 overflow-y-auto">
              <div className="px-2.5 py-1.5 text-[11px] font-medium text-slate-500">
                Select AI Model Provider
              </div>

              <button
                type="button"
                onClick={() => {
                  setSelectedModel('auto');
                  setModelMenuOpen(false);
                }}
                className={`w-full flex items-center justify-between rounded-xl px-3 py-2 text-left text-xs cursor-pointer ${
                  selectedModel === 'auto'
                    ? 'bg-sky-500/15 text-sky-600 dark:text-sky-300'
                    : 'hover:bg-slate-100 dark:hover:bg-[#111A2E]'
                }`}
              >
                <div>
                  <div className="font-semibold">Automatic Routing</div>
                  <div className="text-[11px] text-slate-500">Routes across active providers</div>
                </div>
                {selectedModel === 'auto' && <Check className="w-4 h-4 shrink-0" />}
              </button>

              {(['gemini', 'openai', 'compat', 'local'] as const).map((provId) => {
                const prov = providers.find((p) => p.id === provId);
                const provModels = models.filter((m) => m.provider === provId);
                return (
                  <div key={provId} className="pt-1.5 border-t border-slate-200 dark:border-slate-800/80">
                    <div className="px-2.5 py-1 flex items-center justify-between text-[11px] text-slate-500">
                      <span className="font-semibold">{prov?.name || provId}</span>
                      <span className={prov?.configured ? 'text-emerald-500' : 'text-amber-500'}>
                        {prov?.configured ? 'Connected' : 'Not configured'}
                      </span>
                    </div>
                    {provModels.length === 0 ? (
                      <div className="px-2.5 py-1 text-[11px] text-slate-500">
                        Set {prov?.envHint} on server
                      </div>
                    ) : (
                      provModels.map((m) => (
                        <button
                          key={m.id}
                          type="button"
                          disabled={!m.configured}
                          onClick={() => {
                            setSelectedModel(m.id);
                            setModelMenuOpen(false);
                          }}
                          className={`w-full flex items-center justify-between rounded-xl px-3 py-2 text-left text-xs transition-colors ${
                            !m.configured
                              ? 'opacity-45 cursor-not-allowed'
                              : selectedModel === m.id
                                ? 'bg-sky-500/15 text-sky-600 dark:text-sky-300 cursor-pointer'
                                : 'hover:bg-slate-100 dark:hover:bg-[#111A2E] cursor-pointer'
                          }`}
                        >
                          <div className="min-w-0">
                            <div className="font-medium truncate">{m.label}</div>
                            <div className="text-[11px] text-slate-500 truncate">{m.category}</div>
                          </div>
                          {selectedModel === m.id && <Check className="w-4 h-4 shrink-0" />}
                        </button>
                      ))
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {projects.length > 0 && (
            <select
              aria-label="Project Scope"
              value={selectedProjectId}
              onChange={(e) => setSelectedProjectId(e.target.value)}
              className="hidden sm:block rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B111E] px-3 py-1.5 text-xs text-slate-700 dark:text-slate-200"
            >
              <option value="">General Context</option>
              {projects.map((p) => (
                <option key={p.id} value={p.id}>
                  Project: {p.name}
                </option>
              ))}
            </select>
          )}
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setTemporary((v) => !v);
              setMessages([]);
            }}
            className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-medium cursor-pointer transition-colors ${
              temporary
                ? 'border-sky-500/60 bg-sky-500/15 text-sky-500 dark:text-sky-300'
                : 'border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:border-sky-500/40'
            }`}
            title="Temporary chat is excluded from saved history and memory"
          >
            <EyeOff className="w-3.5 h-3.5" />
            <span>{temporary ? 'Temporary' : 'Temp Chat'}</span>
          </button>

          {messages.length > 0 && (
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => void handleExportConversation('md')}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-800 px-3 py-1.5 text-xs text-slate-600 dark:text-slate-300 hover:border-sky-500/40 cursor-pointer whitespace-nowrap"
                title="Export conversation to Markdown"
              >
                <Download className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Export .MD</span>
              </button>
              <button
                type="button"
                onClick={() => void handleExportConversation('json')}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-800 px-3 py-1.5 text-xs text-slate-600 dark:text-slate-300 hover:border-sky-500/40 cursor-pointer whitespace-nowrap"
                title="Export conversation to JSON"
              >
                <FileText className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Export .JSON</span>
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Scrollable Conversation Area */}
      <div
        className="flex-1 overflow-y-auto px-4 sm:px-6"
        onClick={() => {
          if (modeMenuOpen) setModeMenuOpen(false);
          if (modelMenuOpen) setModelMenuOpen(false);
          if (attachMenuOpen) setAttachMenuOpen(false);
        }}
      >
        <div className="max-w-3xl mx-auto py-6 sm:py-8 space-y-6">
          {temporary && (
            <div className="rounded-xl border border-sky-500/30 bg-sky-500/10 px-4 py-2.5 text-xs text-sky-700 dark:text-sky-300 text-center">
              Temporary chat active — messages will not be saved to history or memory.
            </div>
          )}

          {isStaticModeWithoutBackend(user) && (
            <div className="rounded-xl border border-sky-500/35 bg-sky-500/10 px-4 py-3 text-xs text-sky-800 dark:text-sky-200 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-start gap-2.5 min-w-0 flex-1">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-sky-500" />
                <span>
                  {browserAiStatus.phase === 'loading' ? (
                    <>
                      <strong>Downloading On-Device AI to Your Browser Cache ({browserAiStatus.progress}%):</strong>{' '}
                      Runs privately on this device once cached — works offline across Android, iPhone, Windows, macOS &amp; Linux.
                    </>
                  ) : browserAiStatus.phase === 'ready' || browserAiStatus.phase === 'generating' ? (
                    <>
                      <strong>On-Device AI Active ({browserAiStatus.device.toUpperCase()}):</strong>{' '}
                      All conversations, files, notebooks &amp; memories stay strictly private on this device.
                    </>
                  ) : (
                    <>
                      <strong>On-Device Private Edition:</strong>{' '}
                      All your chats, files, notebooks &amp; memories stay strictly on this device. Your first prompt caches the lightweight AI engine (~95 MB) locally so it runs on any platform without a server.
                    </>
                  )}
                </span>
              </div>
              {browserAiStatus.phase === 'unloaded' && (
                <button
                  type="button"
                  onClick={() => void browserAiClient.ensureLoaded()}
                  className="rounded-lg bg-sky-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-sky-500 cursor-pointer whitespace-nowrap shrink-0"
                >
                  Preload Offline AI
                </button>
              )}
            </div>
          )}

          {!currentModeStatus.available && !isStaticModeWithoutBackend(user) && (
            <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 px-4 py-2.5 text-xs text-amber-700 dark:text-amber-300 flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>
                <strong>{currentModeDef.label} mode:</strong> {currentModeStatus.note}. Configure the required provider key on the server or switch back to Auto.
              </span>
            </div>
          )}

          {/* Welcome Screen */}
          {messages.length === 0 && !streaming && (
            <div className="py-10 sm:py-16 space-y-8">
              <div className="text-center space-y-3">
                <img
                  src={APP_ICON_URL}
                  alt="STRANGE 11"
                  className="w-11 h-11 rounded-2xl mx-auto shadow-lg"
                  referrerPolicy="no-referrer"
                />
                <h2 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-slate-900 dark:text-white text-balance">
                  What can I help with?
                </h2>
                <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
                  STRANGE 11 · {user.name}&apos;s AI Workspace
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {WELCOME_SUGGESTIONS.map((item) => (
                  <button
                    key={item.title}
                    type="button"
                    onClick={() => {
                      setMode(item.mode);
                      void handleSendPrompt(item.prompt, { overrideMode: item.mode });
                    }}
                    className="rounded-2xl border border-slate-200 dark:border-slate-800/90 bg-white dark:bg-[#0B111E] p-4 text-left hover:border-sky-500/60 transition-colors cursor-pointer space-y-1"
                  >
                    <div className="text-sm font-semibold text-slate-900 dark:text-white">
                      {item.title}
                    </div>
                    <div className="text-xs text-slate-500 dark:text-slate-400">{item.subtitle}</div>
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Message List */}
          {messages.map((msg, idx) => (
            <div
              key={msg.id}
              className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
            >
              {msg.role === 'user' ? (
                <div className="max-w-[85%] sm:max-w-[75%] space-y-2">
                  <div className="rounded-2xl border border-blue-500/25 bg-blue-600/10 dark:bg-[#111C33] px-4 py-3 text-sm text-slate-900 dark:text-slate-100">
                    {msg.attachments && msg.attachments.length > 0 && (
                      <div className="mb-2 flex flex-wrap gap-2 text-xs text-sky-600 dark:text-sky-300 font-mono">
                        {msg.attachments.map((att, i) => (
                          <span key={i}>Attached: {att.name}</span>
                        ))}
                      </div>
                    )}

                    {editingMsgId === msg.id ? (
                      <div className="space-y-2">
                        <textarea
                          value={editingDraft}
                          onChange={(e) => setEditingDraft(e.target.value)}
                          rows={3}
                          className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#05070B] p-2.5 text-sm"
                        />
                        <div className="flex justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => setEditingMsgId(null)}
                            className="px-3 py-1 text-xs rounded-lg border border-slate-300 dark:border-slate-700 cursor-pointer"
                          >
                            Cancel
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              const txt = editingDraft;
                              const id = msg.id;
                              setEditingMsgId(null);
                              void handleSendPrompt(txt, { editMessageId: id });
                            }}
                            className="px-3 py-1 text-xs rounded-lg bg-blue-600 text-white cursor-pointer"
                          >
                            Save &amp; Send
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className="whitespace-pre-wrap leading-relaxed">{msg.content}</div>
                    )}
                  </div>

                  {editingMsgId !== msg.id && (
                    <div className="flex justify-end gap-2 text-xs text-slate-400">
                      {!temporary && (
                        <button
                          type="button"
                          onClick={() => {
                            setEditingMsgId(msg.id);
                            setEditingDraft(msg.content);
                          }}
                          className="p-1 hover:text-sky-400 cursor-pointer"
                          title="Edit message"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={async () => {
                          await navigator.clipboard.writeText(msg.content).catch(() => {});
                          setCopiedMsgId(msg.id);
                          setTimeout(() => setCopiedMsgId(null), 1500);
                        }}
                        className="p-1 hover:text-sky-400 cursor-pointer"
                        title="Copy"
                      >
                        {copiedMsgId === msg.id ? (
                          <Check className="w-3.5 h-3.5 text-emerald-400" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )}
                      </button>
                    </div>
                  )}
                </div>
              ) : (
                <div className="w-full space-y-2.5">
                  <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                    <img
                      src={APP_ICON_URL}
                      alt="STRANGE 11"
                      className="w-5 h-5 rounded-md"
                      referrerPolicy="no-referrer"
                    />
                    <span className="font-semibold text-slate-900 dark:text-white">STRANGE 11</span>
                    {msg.modelUsed && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono text-[11px] text-sky-600 dark:text-sky-400">
                          {msg.modelUsed}
                        </span>
                      </>
                    )}
                  </div>

                  <div className="pl-7 space-y-3">
                    {msg.toolEvents && msg.toolEvents.length > 0 && (
                      <div className="flex items-center gap-2 text-[11px] text-slate-500 dark:text-slate-400">
                        <Wrench className="w-3 h-3 text-sky-500 shrink-0" />
                        <span>
                          Workspace tools used:{' '}
                          {msg.toolEvents.map((t) => t.summary).join(' · ')}
                        </span>
                      </div>
                    )}

                    <MarkdownRenderer content={msg.content} />

                    {msg.sources && msg.sources.length > 0 && (
                      <div className="pt-2 border-t border-slate-200 dark:border-slate-800/80 space-y-1">
                        <div className="text-[11px] font-medium text-slate-500">Sources</div>
                        <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs">
                          {msg.sources.map((src, sIdx) => (
                            <a
                              key={sIdx}
                              href={src.uri}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="text-sky-600 dark:text-sky-400 hover:underline truncate max-w-xs"
                            >
                              [{sIdx + 1}] {src.title}
                            </a>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Action Bar */}
                    <div className="flex flex-wrap items-center gap-1 pt-1 text-slate-500 dark:text-slate-400">
                      <button
                        type="button"
                        onClick={async () => {
                          await navigator.clipboard.writeText(msg.content).catch(() => {});
                          setCopiedMsgId(msg.id);
                          setTimeout(() => setCopiedMsgId(null), 1500);
                        }}
                        className="p-1.5 rounded-lg hover:bg-slate-200/60 dark:hover:bg-slate-800 hover:text-sky-400 cursor-pointer"
                        title="Copy response"
                        aria-label="Copy response"
                      >
                        {copiedMsgId === msg.id ? (
                          <Check className="w-3.5 h-3.5 text-emerald-400" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )}
                      </button>

                      {idx === messages.length - 1 && !streaming && (
                        <button
                          type="button"
                          onClick={() => void handleSendPrompt('', { regenerate: true })}
                          className="p-1.5 rounded-lg hover:bg-slate-200/60 dark:hover:bg-slate-800 hover:text-sky-400 cursor-pointer"
                          title="Regenerate"
                          aria-label="Regenerate response"
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => void handleFeedback(msg, 1)}
                        className={`p-1.5 rounded-lg hover:bg-slate-200/60 dark:hover:bg-slate-800 cursor-pointer ${
                          msg.feedback === 1 ? 'text-sky-400' : 'hover:text-sky-400'
                        }`}
                        title="Helpful"
                        aria-label="Thumbs up"
                      >
                        <ThumbsUp className="w-3.5 h-3.5" />
                      </button>

                      <button
                        type="button"
                        onClick={() => void handleFeedback(msg, -1)}
                        className={`p-1.5 rounded-lg hover:bg-slate-200/60 dark:hover:bg-slate-800 cursor-pointer ${
                          msg.feedback === -1 ? 'text-red-400' : 'hover:text-red-400'
                        }`}
                        title="Needs improvement"
                        aria-label="Thumbs down"
                      >
                        <ThumbsDown className="w-3.5 h-3.5" />
                      </button>

                      <button
                        type="button"
                        onClick={() => handleSpeakMessage(msg.content)}
                        className="p-1.5 rounded-lg hover:bg-slate-200/60 dark:hover:bg-slate-800 hover:text-sky-400 cursor-pointer"
                        title="Read aloud"
                        aria-label="Read aloud"
                      >
                        <Volume2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </div>
          ))}

          {streaming && (
            <div className="space-y-2.5">
              <div className="flex items-center gap-2 text-xs text-sky-500 font-medium">
                <img
                  src={APP_ICON_URL}
                  alt="STRANGE 11"
                  className="w-5 h-5 rounded-md"
                  referrerPolicy="no-referrer"
                />
                <span>STRANGE 11</span>
                <span aria-hidden="true">·</span>
                <span>Responding...</span>
              </div>
              <div className="pl-7">
                {streamingText ? (
                  <MarkdownRenderer content={streamingText} />
                ) : isStaticModeWithoutBackend(user) && browserAiStatus.phase === 'loading' ? (
                  <div className="space-y-1.5 text-xs text-sky-400">
                    <div>
                      Downloading on-device AI model to your browser cache ({browserAiStatus.progress}%)...
                    </div>
                    <div className="h-1.5 w-56 rounded-full bg-slate-800 overflow-hidden">
                      <div
                        className="h-full bg-sky-500 transition-all duration-200"
                        style={{ width: `${Math.max(4, browserAiStatus.progress)}%` }}
                      />
                    </div>
                  </div>
                ) : (
                  <div className="text-xs text-slate-500">Thinking...</div>
                )}
              </div>
            </div>
          )}

          {error && (
            <div className="rounded-xl border border-red-500/40 bg-red-950/50 px-4 py-3 text-xs text-red-200">
              {error}
            </div>
          )}

          <div ref={bottomRef} />
        </div>
      </div>

      {/* Bottom Fixed Rounded Message Composer */}
      <div className="shrink-0 px-3 sm:px-6 pb-3 sm:pb-5 pt-2 bg-gradient-to-t from-slate-50 via-slate-50 to-transparent dark:from-[#05070B] dark:via-[#05070B]">
        <div className="max-w-3xl mx-auto">
          <div className="relative rounded-2xl sm:rounded-3xl border border-slate-300 dark:border-slate-700/90 bg-white dark:bg-[#0B111E] shadow-xl focus-within:border-sky-500 transition-colors p-3 sm:p-3.5 space-y-2.5">
            {pendingAttachments.length > 0 && (
              <div className="flex flex-wrap gap-2 pb-1">
                {pendingAttachments.map((att, idx) => (
                  <div
                    key={idx}
                    className="inline-flex items-center gap-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-[#10192D] px-2.5 py-1 text-xs"
                  >
                    <span className="truncate max-w-[160px]">{att.name}</span>
                    <button
                      type="button"
                      onClick={() =>
                        setPendingAttachments((prev) => prev.filter((_, i) => i !== idx))
                      }
                      className="text-slate-500 hover:text-red-400 cursor-pointer"
                      aria-label="Remove attachment"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}

            <textarea
              ref={textareaRef}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  void handleSendPrompt();
                }
              }}
              rows={1}
              placeholder="Ask STRANGE 11 anything..."
              className="w-full resize-none bg-transparent px-1.5 py-1 text-sm sm:text-[15px] text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none max-h-44"
            />

            {/* Hidden File Inputs */}
            <input
              ref={fileInputRef}
              type="file"
              multiple
              accept=".pdf,.docx,.txt,.csv,.xlsx,.pptx"
              onChange={(e) => void handleAttachFiles(e)}
              className="hidden"
            />
            <input
              ref={imageInputRef}
              type="file"
              multiple
              accept="image/png,image/jpeg,image/webp"
              onChange={(e) => void handleAttachFiles(e)}
              className="hidden"
            />

            {/* Composer Action Row */}
            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <div className="flex items-center gap-1.5">
                {/* Attachment Menu */}
                <div className="relative">
                  <button
                    type="button"
                    onClick={() => {
                      setAttachMenuOpen((v) => !v);
                      setModeMenuOpen(false);
                    }}
                    className="p-2 rounded-xl border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:border-sky-500/60 hover:text-sky-400 min-h-[38px] min-w-[38px] flex items-center justify-center cursor-pointer"
                    title="Attach files or images"
                    aria-label="Attach files or images"
                  >
                    <Plus className="w-4 h-4" />
                  </button>

                  {attachMenuOpen && (
                    <div className="absolute left-0 bottom-12 z-30 w-52 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B111E] p-1.5 shadow-2xl space-y-1">
                      <button
                        type="button"
                        onClick={() => imageInputRef.current?.click()}
                        className="w-full flex items-center gap-2.5 rounded-xl px-3 py-2 text-xs text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#111A2E] cursor-pointer"
                      >
                        <ImageIcon className="w-4 h-4 text-sky-400" />
                        <span>Upload Image</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => fileInputRef.current?.click()}
                        className="w-full flex items-center gap-2.5 rounded-xl px-3 py-2 text-xs text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#111A2E] cursor-pointer"
                      >
                        <Paperclip className="w-4 h-4 text-sky-400" />
                        <span>Upload File (PDF/DOCX/CSV)</span>
                      </button>
                    </div>
                  )}
                </div>

                {/* Easy AI Mode Selector Popover */}
                <div className="relative">
                  <button
                    type="button"
                    onClick={() => {
                      setModeMenuOpen((v) => !v);
                      setAttachMenuOpen(false);
                    }}
                    className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-medium transition-colors min-h-[38px] whitespace-nowrap cursor-pointer ${
                      mode !== 'auto'
                        ? 'border-sky-500/50 bg-sky-500/12 text-sky-600 dark:text-sky-300'
                        : 'border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 hover:border-sky-500/50'
                    }`}
                  >
                    <CurrentModeIcon className="w-3.5 h-3.5" />
                    <span>{currentModeDef.label}</span>
                    <ChevronDown className="w-3 h-3 opacity-70" />
                  </button>

                  {modeMenuOpen && (
                    <div className="absolute left-0 bottom-12 z-30 w-80 max-w-[90vw] rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B111E] p-2 shadow-2xl max-h-96 overflow-y-auto space-y-1">
                      <div className="px-2.5 py-1 text-[11px] font-medium text-slate-500">
                        Choose AI Mode
                      </div>
                      {EASY_MODES.map((m) => {
                        const Icon = m.icon;
                        const status = isModeAvailable(m);
                        const selected = mode === m.id;
                        return (
                          <button
                            key={m.id}
                            type="button"
                            onClick={() => {
                              setMode(m.id);
                              setModeMenuOpen(false);
                            }}
                            className={`w-full flex items-start gap-2.5 rounded-xl px-3 py-2 text-left transition-colors cursor-pointer ${
                              selected
                                ? 'bg-sky-500/15 text-sky-600 dark:text-sky-300'
                                : 'hover:bg-slate-100 dark:hover:bg-[#111A2E] text-slate-800 dark:text-slate-200'
                            }`}
                          >
                            <Icon className="w-4 h-4 shrink-0 mt-0.5" />
                            <div className="flex-1 min-w-0">
                              <div className="flex items-center justify-between gap-2 text-xs font-semibold">
                                <span>{m.label}</span>
                                {selected && <Check className="w-3.5 h-3.5 shrink-0" />}
                              </div>
                              <div className="text-[11px] text-slate-500 dark:text-slate-400">
                                {status.available ? m.description : status.note}
                              </div>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>

              {/* Right Cluster: Prominent Start Voice + Send / Stop */}
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setVoiceOpen(true)}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-sky-500/40 bg-sky-500/10 px-3.5 py-2 text-xs font-semibold text-sky-600 dark:text-sky-300 hover:bg-sky-500/20 transition-colors min-h-[38px] whitespace-nowrap cursor-pointer"
                >
                  <Mic className="w-3.5 h-3.5" />
                  <span>Start Voice</span>
                </button>

                {streaming ? (
                  <button
                    type="button"
                    onClick={() => abortRef.current?.abort()}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-red-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-red-500 min-h-[38px] whitespace-nowrap cursor-pointer"
                  >
                    <Square className="w-3.5 h-3.5" />
                    <span>Stop</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => void handleSendPrompt()}
                    disabled={!input.trim() && pendingAttachments.length === 0}
                    className="inline-flex items-center justify-center rounded-xl bg-blue-600 p-2 sm:px-3.5 text-white hover:bg-blue-500 disabled:opacity-40 transition-colors min-h-[38px] min-w-[38px] cursor-pointer"
                    aria-label="Send message"
                    title="Send (Enter)"
                  >
                    <Send className="w-4 h-4" />
                  </button>
                )}
              </div>
            </div>
          </div>
          <div className="mt-1.5 text-center text-[11px] text-slate-400 dark:text-slate-500">
            STRANGE 11 can make mistakes. Verify important information.
          </div>
        </div>
      </div>

      {/* Integrated Full-Screen Real-Time Voice Conversation */}
      <VoiceModeOverlay
        isOpen={voiceOpen}
        user={user}
        conversationId={activeConversationId}
        projectId={selectedProjectId || null}
        recentMessages={messages}
        onClose={() => setVoiceOpen(false)}
        onUpdatePreferences={onUpdatePreferences}
        onVoiceTurnLogged={(payload) => {
          if (payload.conversationId) {
            onConversationCreatedOrUpdated(payload.conversationId);
          }
          setMessages((prev) => [
            ...prev,
            ...(payload.userText
              ? [
                  {
                    id: `v_u_${Date.now()}`,
                    conversationId: payload.conversationId,
                    role: 'user' as const,
                    content: payload.userText,
                    modelUsed: '',
                    providerUsed: '',
                    sources: [],
                    attachments: [],
                    createdAt: new Date().toISOString(),
                  },
                ]
              : []),
            ...(payload.assistantText
              ? [
                  {
                    id: `v_a_${Date.now() + 1}`,
                    conversationId: payload.conversationId,
                    role: 'assistant' as const,
                    content: payload.assistantText,
                    modelUsed: payload.modelUsed,
                    providerUsed: payload.providerUsed,
                    sources: [],
                    attachments: [],
                    feedback: 0,
                    createdAt: new Date().toISOString(),
                  },
                ]
              : []),
          ]);
        }}
      />
    </div>
  );
};
