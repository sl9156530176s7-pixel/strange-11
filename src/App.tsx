import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  Activity,
  BarChart3,
  Bot,
  Brain,
  Clock,
  Code2,
  FileText,
  FolderKanban,
  FolderOpen,
  Globe,
  Home,
  Info,
  Menu,
  MessageSquare,
  Mic,
  Palette,
  PanelLeftClose,
  PanelLeftOpen,
  Settings,
  ShieldCheck,
  SlidersHorizontal,
  Wand2,
  X,
  Youtube,
} from 'lucide-react';
import { AboutView } from './components/AboutView';
import { AdminControlView } from './components/AdminControlView';
import { ChatWorkspace } from './components/ChatWorkspace';
import { CodingStudioView } from './components/CodingStudioView';
import { CreativeStudioView } from './components/CreativeStudioView';
import { CustomizeDrawer } from './components/CustomizeDrawer';
import { DataAnalysisView } from './components/DataAnalysisView';
import { DocumentIntelligenceView } from './components/DocumentIntelligenceView';
import { FileWorkspaceView } from './components/FileWorkspaceView';
import { HistoryView } from './components/HistoryView';
import { HomeDashboard } from './components/HomeDashboard';
import { ImageStudioView } from './components/ImageStudioView';
import { MemoryView } from './components/MemoryView';
import { NameOnboardingModal } from './components/NameOnboardingModal';
import { NeuralBackdrop } from './components/NeuralBackdrop';
import { OfflineIndicator, PWAInstallButton } from './components/PWAInstallButton';
import { ProjectWorkspaceView } from './components/ProjectWorkspaceView';
import { ResearchView } from './components/ResearchView';
import { SettingsView } from './components/SettingsView';
import { StartupIntro } from './components/StartupIntro';
import { StrangeCore } from './components/StrangeCore';
import { TasksAgentView } from './components/TasksAgentView';
import { UsageView } from './components/UsageView';
import { VoiceOverlay } from './components/VoiceOverlay';
import { VoiceWorkspace } from './components/VoiceWorkspace';
import { YouTubeView } from './components/YouTubeView';
import { useVoiceEngine } from './hooks/useVoiceEngine';
import type {
  AdminFeatureConfig,
  AgentTask,
  AIMode,
  AppSettings,
  ChatMessage,
  CodeProjectFile,
  Conversation,
  CoreState,
  CreativeProjectItem,
  GroundingSource,
  KnowledgeCollection,
  MemoryEntry,
  ModelDescriptor,
  ModelPerformanceStat,
  NoteItem,
  OwnerStatus,
  ProjectWorkspaceItem,
  ReminderItem,
  ResearchHistoryItem,
  SavedSourceItem,
  SavedVideoCollection,
  ServiceCapabilities,
  TodoItem,
  UserAccount,
  WorkspaceFile,
  WorkspaceTab,
  YouTubeVideoResult,
} from './types/strange';
import { apiFetch, apiJson, getAuthToken, setAuthToken, setOwnerToken } from './utils/api';

const DEFAULT_SETTINGS: AppSettings = {
  theme: 'dark',
  accentColor: 'blue',
  fontSize: 'md',
  language: 'en',
  customLanguage: '',
  personality: 'executive',
  selectedModelId: 'gemini-4-hydrogen',
  selectedMode: 'auto',
  autoRoute: true,
  voiceProvider: 'gemini',
  voiceProfileId: 'executive',
  voiceName: 'Zephyr',
  voiceLanguage: 'en-IN',
  voiceAccent: 'en-IN',
  voiceStyle: 'expressive',
  voiceCustomStyle: '',
  voiceSpeed: 1.0,
  voicePitch: 1.0,
  voiceVolume: 1.0,
  voicePronunciationHints: 'STRANGE 11 = Strange Eleven',
  browserVoiceURI: '',
  micDeviceId: '',
  autoSpeakResponses: false,
  wakeWordEnabled: false,
  memoryEnabled: true,
  notificationsEnabled: false,
  showStartupIntro: true,
  reducedMotion: false,
  animationsEnabled: true,
  operatorName: '',
};

const LOCAL_PREF_KEY = 'strange11_ui_prefs_v2';
const VOICE_DEFAULT_PRESET_KEY = 'strange11_voice_defaults_v1';
const OPERATOR_NAME_KEY = 'strange11_operator_name_v1';

export default function App() {
  const [activeTab, setActiveTab] = useState<WorkspaceTab>('home');
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [activeConvId, setActiveConvId] = useState<string | null>(null);
  const [memories, setMemories] = useState<MemoryEntry[]>([]);
  const [notes, setNotes] = useState<NoteItem[]>([]);
  const [todos, setTodos] = useState<TodoItem[]>([]);
  const [reminders, setReminders] = useState<ReminderItem[]>([]);
  const [researchHistory, setResearchHistory] = useState<ResearchHistoryItem[]>([]);
  const [savedSources, setSavedSources] = useState<SavedSourceItem[]>([]);
  const [codeFiles, setCodeFiles] = useState<CodeProjectFile[]>([]);
  const [creativeProjects, setCreativeProjects] = useState<CreativeProjectItem[]>([]);
  const [agentTasks, setAgentTasks] = useState<AgentTask[]>([]);
  const [projects, setProjects] = useState<ProjectWorkspaceItem[]>([]);
  const [videoCollections, setVideoCollections] = useState<SavedVideoCollection[]>([]);
  const [knowledgeCollections, setKnowledgeCollections] = useState<KnowledgeCollection[]>([]);
  const [files, setFiles] = useState<WorkspaceFile[]>([]);
  const [docIntelFileId, setDocIntelFileId] = useState<string | null>(null);
  const [adminConfig, setAdminConfig] = useState<AdminFeatureConfig>({
    maintenanceBanner: '',
    disabledTabs: [],
  });

  const [settings, setSettings] = useState<AppSettings>(() => {
    try {
      const saved = localStorage.getItem(LOCAL_PREF_KEY);
      const savedName = localStorage.getItem(OPERATOR_NAME_KEY) || '';
      if (saved) {
        const parsed = JSON.parse(saved) as Partial<AppSettings>;
        return {
          ...DEFAULT_SETTINGS,
          ...parsed,
          operatorName: (parsed.operatorName || savedName || '').trim(),
        };
      }
      if (savedName) {
        return { ...DEFAULT_SETTINGS, operatorName: savedName.trim() };
      }
    } catch {
      // ignore storage failure
    }
    return DEFAULT_SETTINGS;
  });

  const [introDone, setIntroDone] = useState(() => !settings.showStartupIntro);
  const [healthStatus, setHealthStatus] = useState<{
    geminiConfigured: boolean;
    status: string;
  } | null>(null);
  const [capabilities, setCapabilities] = useState<ServiceCapabilities | null>(null);
  const [models, setModels] = useState<ModelDescriptor[]>([]);
  const [modelStats, setModelStats] = useState<ModelPerformanceStat[]>([]);
  const [account, setAccount] = useState<UserAccount | null>(null);

  const [streaming, setStreaming] = useState(false);
  const [coreErrorFlag, setCoreErrorFlag] = useState(false);
  const [attachedFileIds, setAttachedFileIds] = useState<string[]>([]);
  const [inlineYoutubeVideos, setInlineYoutubeVideos] = useState<YouTubeVideoResult[]>([]);
  const [pendingMemoryProposals, setPendingMemoryProposals] = useState<
    Array<{
      id: string;
      category: MemoryEntry['category'];
      content: string;
    }>
  >([]);

  const [voiceOverlayOpen, setVoiceOverlayOpen] = useState(false);
  const [customizeOpen, setCustomizeOpen] = useState(false);
  const [ownerStatus, setOwnerStatus] = useState<OwnerStatus>({
    configuredViaEnv: false,
    claimed: false,
    setupRequired: false,
    ownerUnlocked: false,
  });
  const [loadedFromServer, setLoadedFromServer] = useState(false);

  // Sync theme, font size & UI preferences
  useEffect(() => {
    const root = document.documentElement;
    if (settings.theme === 'dark') {
      root.classList.add('dark');
      document.body.className =
        'bg-[#05070C] text-slate-100 antialiased selection:bg-cyan-500/30 selection:text-cyan-100';
    } else {
      root.classList.remove('dark');
      document.body.className =
        'bg-[#F8FAFC] text-slate-900 antialiased selection:bg-blue-500/20 selection:text-blue-900';
    }
    root.style.fontSize =
      settings.fontSize === 'sm' ? '14px' : settings.fontSize === 'lg' ? '17px' : '15px';

    if (settings.reducedMotion || !settings.animationsEnabled) {
      root.classList.add('reduce-motion');
    } else {
      root.classList.remove('reduce-motion');
    }

    try {
      localStorage.setItem(LOCAL_PREF_KEY, JSON.stringify(settings));
    } catch {
      // ignore
    }
  }, [settings]);

  const refreshSystemDiagnostics = useCallback(async () => {
    try {
      const [hRes, capRes, modRes, ownRes] = await Promise.all([
        apiJson<{ ok: boolean; geminiConfigured: boolean }>('/api/health').catch(() => null),
        apiJson<{ capabilities: ServiceCapabilities; adminConfig?: AdminFeatureConfig }>(
          '/api/capabilities'
        ).catch(() => null),
        apiJson<{ models: ModelDescriptor[]; stats: ModelPerformanceStat[] }>('/api/models').catch(
          () => null
        ),
        apiJson<OwnerStatus>('/api/owner/status').catch(() => null),
      ]);
      if (hRes) {
        setHealthStatus({
          geminiConfigured: hRes.geminiConfigured,
          status: hRes.ok ? 'online' : 'degraded',
        });
      }
      if (capRes) {
        setCapabilities(capRes.capabilities);
        if (capRes.adminConfig) setAdminConfig(capRes.adminConfig);
      }
      if (modRes) {
        setModels(modRes.models);
        setModelStats(modRes.stats);
      }
      if (ownRes) {
        setOwnerStatus(ownRes);
      }
    } catch (err) {
      console.error('Diagnostics error:', err);
    }
  }, []);

  const refreshModels = useCallback(async () => {
    try {
      const res = await apiJson<{
        models: ModelDescriptor[];
        stats: ModelPerformanceStat[];
      }>('/api/models');
      setModels(res.models);
      setModelStats(res.stats);
    } catch (err) {
      console.error('Failed to fetch models:', err);
    }
  }, []);

  const handleClaimOwnerPasscode = useCallback(
    async (passcode: string): Promise<{ ok: boolean; error?: string }> => {
      try {
        const res = await apiJson<OwnerStatus & { ownerToken: string }>('/api/owner/setup', {
          method: 'POST',
          body: JSON.stringify({ passcode }),
        });
        setOwnerToken(res.ownerToken);
        setOwnerStatus({
          configuredViaEnv: res.configuredViaEnv,
          claimed: res.claimed,
          setupRequired: res.setupRequired,
          ownerUnlocked: true,
        });
        await refreshModels();
        return { ok: true };
      } catch (err) {
        return { ok: false, error: err instanceof Error ? err.message : 'Owner setup failed' };
      }
    },
    [refreshModels]
  );

  const handleUnlockOwner = useCallback(
    async (passcode: string): Promise<{ ok: boolean; error?: string }> => {
      try {
        const res = await apiJson<OwnerStatus & { ownerToken: string }>('/api/owner/unlock', {
          method: 'POST',
          body: JSON.stringify({ passcode }),
        });
        setOwnerToken(res.ownerToken);
        setOwnerStatus({
          configuredViaEnv: res.configuredViaEnv,
          claimed: res.claimed,
          setupRequired: res.setupRequired,
          ownerUnlocked: true,
        });
        await refreshModels();
        return { ok: true };
      } catch (err) {
        return { ok: false, error: err instanceof Error ? err.message : 'Unlock failed' };
      }
    },
    [refreshModels]
  );

  const handleLockOwner = useCallback(() => {
    setOwnerToken(null);
    setOwnerStatus((prev) => ({ ...prev, ownerUnlocked: false }));
    void apiFetch('/api/owner/lock', { method: 'POST' }).catch(() => undefined);
    setActiveTab((prev) => (prev === 'coding' || prev === 'admin' ? 'home' : prev));
  }, []);

  const refreshWorkspace = useCallback(async () => {
    try {
      const state = await apiJson<{
        conversations: Conversation[];
        memories: MemoryEntry[];
        notes: NoteItem[];
        todos: TodoItem[];
        reminders: ReminderItem[];
        researchHistory?: ResearchHistoryItem[];
        savedSources?: SavedSourceItem[];
        codeFiles?: CodeProjectFile[];
        creativeProjects?: CreativeProjectItem[];
        agentTasks?: AgentTask[];
        projects?: ProjectWorkspaceItem[];
        videoCollections?: SavedVideoCollection[];
        knowledgeCollections?: KnowledgeCollection[];
        files: WorkspaceFile[];
        settings: AppSettings;
      }>('/api/workspace/state');

      setConversations(state.conversations || []);
      setActiveConvId((prev) => prev || state.conversations?.[0]?.id || null);
      setMemories(state.memories || []);
      setNotes(state.notes || []);
      setTodos(state.todos || []);
      setReminders(state.reminders || []);
      setResearchHistory(state.researchHistory || []);
      setSavedSources(state.savedSources || []);
      setCodeFiles(state.codeFiles || []);
      setCreativeProjects(state.creativeProjects || []);
      setAgentTasks(state.agentTasks || []);
      setProjects(state.projects || []);
      setVideoCollections(state.videoCollections || []);
      setKnowledgeCollections(state.knowledgeCollections || []);
      setFiles(state.files || []);
      if (state.files?.[0]) {
        setDocIntelFileId((prev) => prev || state.files[0].id);
      }
      if (state.settings) {
        setSettings((prev) => ({
          ...prev,
          ...state.settings,
          operatorName:
            state.settings.operatorName?.trim() || prev.operatorName?.trim() || '',
        }));
      }
      setLoadedFromServer(true);
    } catch (err) {
      console.error('Workspace load error:', err);
      setLoadedFromServer(true);
    }
  }, []);

  useEffect(() => {
    const boot = async () => {
      if (!getAuthToken()) {
        try {
          const guest = await apiJson<{ token: string }>('/api/auth/guest-session', {
            method: 'POST',
          });
          if (guest.token && !getAuthToken()) {
            setAuthToken(guest.token);
          }
        } catch {
          // non-fatal; user can still inspect capabilities or sign in
        }
      }
      await Promise.all([refreshSystemDiagnostics(), refreshWorkspace()]);
    };
    void boot();
  }, [refreshSystemDiagnostics, refreshWorkspace]);

  // Debounced persist workspace to server
  useEffect(() => {
    if (!loadedFromServer) return;
    const timer = setTimeout(() => {
      void apiFetch('/api/workspace/state', {
        method: 'PUT',
        body: JSON.stringify({
          conversations,
          memories,
          notes,
          todos,
          reminders,
          researchHistory,
          savedSources,
          codeFiles,
          creativeProjects,
          agentTasks,
          projects,
          videoCollections,
          knowledgeCollections,
          settings,
        }),
      }).catch(() => undefined);
    }, 800);
    return () => clearTimeout(timer);
  }, [
    conversations,
    memories,
    notes,
    todos,
    reminders,
    researchHistory,
    savedSources,
    codeFiles,
    creativeProjects,
    agentTasks,
    projects,
    videoCollections,
    knowledgeCollections,
    settings,
    loadedFromServer,
  ]);

  // Reminder due-time checker
  useEffect(() => {
    if (!settings.notificationsEnabled || reminders.length === 0) return;
    const interval = setInterval(() => {
      const now = Date.now();
      let changed = false;
      const next = reminders.map((r) => {
        if (!r.notified && new Date(r.datetime).getTime() <= now) {
          changed = true;
          if ('Notification' in window && Notification.permission === 'granted') {
            new Notification('STRANGE 11 Reminder', { body: r.title });
          }
          return { ...r, notified: true };
        }
        return r;
      });
      if (changed) setReminders(next);
    }, 15_000);
    return () => clearInterval(interval);
  }, [reminders, settings.notificationsEnabled]);

  const activeConversation = useMemo(
    () => conversations.find((c) => c.id === activeConvId) || null,
    [conversations, activeConvId]
  );

  const ensureActiveConversation = useCallback(
    (initialTitle?: string, temporary = false): Conversation => {
      if (activeConversation) return activeConversation;
      const now = new Date().toISOString();
      const created: Conversation = {
        id: `conv_${Date.now()}`,
        title: initialTitle ? initialTitle.slice(0, 48) : 'New Conversation',
        createdAt: now,
        updatedAt: now,
        isPinned: false,
        isTemporary: temporary,
        messages: [],
      };
      setConversations((prev) => [created, ...prev]);
      setActiveConvId(created.id);
      return created;
    },
    [activeConversation]
  );

  const handleLiveTranscript = useCallback(
    (role: 'user' | 'assistant', text: string) => {
      const now = new Date().toISOString();
      setConversations((prev) => {
        const target = prev.find((c) => c.id === activeConvId);
        if (!target) {
          const newConv: Conversation = {
            id: `conv_${Date.now()}`,
            title: `Voice Session · ${new Date().toLocaleTimeString()}`,
            createdAt: now,
            updatedAt: now,
            isPinned: false,
            isTemporary: false,
            messages: [
              {
                id: `msg_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
                role,
                content: text,
                createdAt: now,
                viaVoice: true,
                modelUsed: role === 'assistant' ? 'gemini-4-live' : undefined,
              },
            ],
          };
          setActiveConvId(newConv.id);
          return [newConv, ...prev];
        }

        return prev.map((c) =>
          c.id === target.id
            ? {
                ...c,
                updatedAt: now,
                messages: [
                  ...c.messages,
                  {
                    id: `msg_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
                    role,
                    content: text,
                    createdAt: now,
                    viaVoice: true,
                    modelUsed: role === 'assistant' ? 'gemini-4-live' : undefined,
                  },
                ],
              }
            : c
        );
      });
    },
    [activeConvId]
  );

  const voice = useVoiceEngine({
    voiceProvider: settings.voiceProvider,
    voiceProfileId: settings.voiceProfileId,
    voiceName: settings.voiceName,
    voiceLanguage: settings.voiceLanguage,
    voiceAccent: settings.voiceAccent,
    voiceStyle: settings.voiceStyle,
    voiceCustomStyle: settings.voiceCustomStyle,
    voiceSpeed: settings.voiceSpeed,
    voicePitch: settings.voicePitch,
    voiceVolume: settings.voiceVolume,
    voicePronunciationHints: settings.voicePronunciationHints,
    browserVoiceURI: settings.browserVoiceURI,
    micDeviceId: settings.micDeviceId,
    language: settings.language,
    personality: settings.personality,
    wakeWordEnabled: settings.wakeWordEnabled,
    onWakeWordDetected: () => {
      setVoiceOverlayOpen(true);
      void voice.startLiveSession();
    },
    onLiveTranscript: handleLiveTranscript,
  });

  // Global keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (!(e.metaKey || e.ctrlKey)) return;
      if (e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setActiveTab('home');
      } else if (e.key.toLowerCase() === 'm') {
        e.preventDefault();
        setVoiceOverlayOpen((v) => !v);
      } else if (e.key === ',') {
        e.preventDefault();
        setActiveTab('settings');
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const streamAssistantTurn = useCallback(
    async (convId: string, messagesHistory: ChatMessage[]) => {
      setStreaming(true);
      setCoreErrorFlag(false);
      setInlineYoutubeVideos([]);
      const assistantMsgId = `msg_${Date.now()}_ai`;
      const now = new Date().toISOString();

      const placeholder: ChatMessage = {
        id: assistantMsgId,
        role: 'assistant',
        content: '',
        createdAt: now,
      };

      setConversations((prev) =>
        prev.map((c) =>
          c.id === convId
            ? { ...c, updatedAt: now, messages: [...messagesHistory, placeholder] }
            : c
        )
      );

      let accumulated = '';
      let finalSources: GroundingSource[] = [];
      let metaModel = settings.selectedModelId;
      let metaMode: AIMode = settings.selectedMode;
      let metaReason = '';
      let metaFallback: string | undefined;

      try {
        const resp = await apiFetch('/api/ai/chat/stream', {
          method: 'POST',
          body: JSON.stringify({
            messages: messagesHistory,
            selectedMode: settings.selectedMode,
            selectedModelId: settings.selectedModelId,
            autoRoute: settings.autoRoute,
            personality: settings.personality,
            language: settings.language,
            customLanguage: settings.customLanguage,
            memories: settings.memoryEnabled
              ? memories.filter((m) => m.approved).map((m) => ({
                  category: m.category,
                  content: m.content,
                }))
              : [],
            temporaryMode: activeConversation?.isTemporary,
            attachedFileIds,
            operatorName: account?.name || settings.operatorName?.trim() || '',
            customOwnerInstructions: ownerStatus.ownerUnlocked
              ? settings.customOwnerInstructions || ''
              : '',
          }),
        });

        if (!resp.ok || !resp.body) {
          const errJson = await resp.json().catch(() => ({}));
          throw new Error((errJson as { error?: string }).error || 'AI stream failed');
        }

        const reader = resp.body.getReader();
        const decoder = new TextDecoder();
        let buffer = '';

        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });

          const blocks = buffer.split('\n\n');
          buffer = blocks.pop() || '';

          for (const block of blocks) {
            const lines = block.split('\n');
            let evType = 'message';
            let dataLine = '';
            for (const line of lines) {
              if (line.startsWith('event:')) evType = line.slice(6).trim();
              if (line.startsWith('data:')) dataLine += line.slice(5).trim();
            }
            if (!dataLine) continue;
            const parsed = JSON.parse(dataLine) as Record<string, any>;

            if (evType === 'meta') {
              metaModel = parsed.modelId || metaModel;
              metaMode = parsed.mode || metaMode;
              metaReason = parsed.reason || metaReason;
              metaFallback = parsed.fallbackFrom;
            } else if (evType === 'chunk') {
              accumulated += parsed.text || '';
              setConversations((prev) =>
                prev.map((c) =>
                  c.id === convId
                    ? {
                        ...c,
                        messages: c.messages.map((m) =>
                          m.id === assistantMsgId
                            ? {
                                ...m,
                                content: accumulated,
                                modelUsed: metaModel,
                                modeUsed: metaMode,
                                routedReason: metaReason,
                                fallbackFrom: metaFallback,
                              }
                            : m
                        ),
                      }
                    : c
                )
              );
            } else if (evType === 'youtube' && Array.isArray(parsed.videos)) {
              setInlineYoutubeVideos(parsed.videos);
            } else if (evType === 'tool_action') {
              const args = parsed.args || {};
              if (parsed.tool === 'save_note') {
                setNotes((prev) => [
                  {
                    id: `note_${Date.now()}`,
                    title: String(args.title || 'Assistant Note'),
                    content: String(args.content || ''),
                    tags: Array.isArray(args.tags) ? args.tags.map(String) : [],
                    updatedAt: new Date().toISOString(),
                  },
                  ...prev,
                ]);
              } else if (parsed.tool === 'create_todo') {
                setTodos((prev) => [
                  {
                    id: `todo_${Date.now()}`,
                    title: String(args.title || 'Task'),
                    priority:
                      args.priority === 'high' || args.priority === 'low'
                        ? args.priority
                        : 'medium',
                    dueDate: args.dueDate ? String(args.dueDate) : undefined,
                    completed: false,
                    createdAt: new Date().toISOString(),
                  },
                  ...prev,
                ]);
              } else if (parsed.tool === 'create_reminder') {
                setReminders((prev) => [
                  {
                    id: `rem_${Date.now()}`,
                    title: String(args.title || 'Reminder'),
                    datetime: String(args.datetime || new Date().toISOString()),
                    notes: args.notes ? String(args.notes) : undefined,
                    notified: false,
                  },
                  ...prev,
                ]);
              } else if (parsed.tool === 'propose_memory' && !activeConversation?.isTemporary) {
                setPendingMemoryProposals((prev) => [
                  ...prev,
                  {
                    id: `prop_${Date.now()}`,
                    category: (args.category || 'preference') as MemoryEntry['category'],
                    content: String(args.content || ''),
                  },
                ]);
              }
            } else if (evType === 'done') {
              finalSources = parsed.sources || [];
              setConversations((prev) =>
                prev.map((c) =>
                  c.id === convId
                    ? {
                        ...c,
                        messages: c.messages.map((m) =>
                          m.id === assistantMsgId
                            ? {
                                ...m,
                                content: accumulated,
                                modelUsed: parsed.modelId || metaModel,
                                modeUsed: metaMode,
                                routedReason: metaReason,
                                fallbackFrom: parsed.fallbackFrom || metaFallback,
                                latencyMs: parsed.latencyMs,
                                sources: finalSources,
                                followUps: Array.isArray(parsed.followUps)
                                  ? parsed.followUps.map(String)
                                  : undefined,
                                tokenUsage: parsed.tokenUsage,
                              }
                            : m
                        ),
                      }
                    : c
                )
              );
              if (settings.autoSpeakResponses && accumulated.trim()) {
                void voice.speakText(accumulated, assistantMsgId, { allowFallbackOnError: true });
              }
              void refreshModels();
            } else if (evType === 'error') {
              throw new Error(parsed.error || 'Model error');
            }
          }
        }
      } catch (err) {
        setCoreErrorFlag(true);
        const msg = err instanceof Error ? err.message : 'Unable to reach STRANGE 11 backend';
        setConversations((prev) =>
          prev.map((c) =>
            c.id === convId
              ? {
                  ...c,
                  messages: c.messages.map((m) =>
                    m.id === assistantMsgId
                      ? { ...m, content: accumulated || `Error: ${msg}` }
                      : m
                  ),
                }
              : c
          )
        );
      } finally {
        setStreaming(false);
        setAttachedFileIds([]);
      }
    },
    [
      settings,
      memories,
      activeConversation?.isTemporary,
      attachedFileIds,
      voice,
      refreshModels,
    ]
  );

  const handleSendMessage = async (text: string) => {
    const conv = ensureActiveConversation(text);
    const userMsg: ChatMessage = {
      id: `msg_${Date.now()}_u`,
      role: 'user',
      content: text,
      createdAt: new Date().toISOString(),
    };
    const nextHistory = [...conv.messages, userMsg];
    setConversations((prev) =>
      prev.map((c) =>
        c.id === conv.id
          ? {
              ...c,
              title: c.messages.length === 0 ? text.slice(0, 48) : c.title,
              updatedAt: new Date().toISOString(),
              messages: nextHistory,
            }
          : c
      )
    );
    setActiveTab('chat');
    await streamAssistantTurn(conv.id, nextHistory);
  };

  const handleEditAndResend = async (messageId: string, newText: string) => {
    if (!activeConversation) return;
    const idx = activeConversation.messages.findIndex((m) => m.id === messageId);
    if (idx === -1) return;
    const truncated = activeConversation.messages.slice(0, idx);
    const updatedMsg: ChatMessage = {
      ...activeConversation.messages[idx],
      content: newText,
      createdAt: new Date().toISOString(),
    };
    const nextHistory = [...truncated, updatedMsg];
    await streamAssistantTurn(activeConversation.id, nextHistory);
  };

  const handleRegenerateLast = async () => {
    if (!activeConversation || activeConversation.messages.length < 2) return;
    const last = activeConversation.messages[activeConversation.messages.length - 1];
    const history =
      last.role === 'assistant'
        ? activeConversation.messages.slice(0, -1)
        : activeConversation.messages;
    await streamAssistantTurn(activeConversation.id, history);
  };

  const handleNewConversation = (temporary = false) => {
    const now = new Date().toISOString();
    const conv: Conversation = {
      id: `conv_${Date.now()}`,
      title: temporary ? 'Temporary Chat' : 'New Conversation',
      createdAt: now,
      updatedAt: now,
      isPinned: false,
      isTemporary: temporary,
      messages: [],
    };
    setConversations((prev) => [conv, ...prev]);
    setActiveConvId(conv.id);
    setInlineYoutubeVideos([]);
    setActiveTab('chat');
  };

  const handleRenameConversation = (id: string, title: string) => {
    const trimmed = title.trim();
    if (!trimmed) return;
    setConversations((prev) =>
      prev.map((c) =>
        c.id === id ? { ...c, title: trimmed, updatedAt: new Date().toISOString() } : c
      )
    );
  };

  const handleSetConversationFolder = (id: string, folder: string) => {
    setConversations((prev) =>
      prev.map((c) =>
        c.id === id
          ? { ...c, folder: folder.trim() || undefined, updatedAt: new Date().toISOString() }
          : c
      )
    );
  };

  const handleBranchConversation = (convId: string, messageId: string) => {
    const source = conversations.find((c) => c.id === convId);
    if (!source) return;
    const msgIdx = source.messages.findIndex((m) => m.id === messageId);
    const sliced = msgIdx >= 0 ? source.messages.slice(0, msgIdx + 1) : [...source.messages];
    const now = new Date().toISOString();
    const branched: Conversation = {
      id: `conv_branch_${Date.now()}`,
      title: `${source.title} (Branch)`,
      createdAt: now,
      updatedAt: now,
      isPinned: false,
      isTemporary: source.isTemporary,
      folder: source.folder,
      parentConversationId: convId,
      branchedFromMessageId: messageId,
      messages: sliced,
    };
    setConversations((prev) => [branched, ...prev]);
    setActiveConvId(branched.id);
    setActiveTab('chat');
  };

  const handleQuickUploadFile = async (file: File) => {
    const base64Data = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ''));
      reader.onerror = () => reject(new Error('Failed to read file'));
      reader.readAsDataURL(file);
    });
    const res = await apiJson<{ file: WorkspaceFile }>('/api/files/upload', {
      method: 'POST',
      body: JSON.stringify({
        name: file.name,
        mimeType: file.type || 'application/octet-stream',
        base64Data,
        folder: 'General',
      }),
    });
    setFiles((prev) => [res.file, ...prev]);
    setAttachedFileIds((prev) => [...prev, res.file.id]);
    setDocIntelFileId(res.file.id);
  };

  // All Sidebar Modules (Coding Studio, Admin Control & hidden/disabled modules protected/filtered cleanly)
  const hiddenModulesSet = new Set(settings.hiddenModules || []);
  const adminDisabledSet = new Set(adminConfig.disabledTabs || []);
  const rawNavItems: Array<{ id: WorkspaceTab; label: string; icon: React.ReactNode }> = [
    { id: 'home', label: 'Home', icon: <Home className="h-4 w-4 shrink-0" /> },
    { id: 'chat', label: 'AI Chat', icon: <MessageSquare className="h-4 w-4 shrink-0" /> },
    { id: 'voice', label: 'Voice Assistant', icon: <Mic className="h-4 w-4 shrink-0" /> },
    { id: 'image_studio', label: 'AI Image Studio', icon: <Wand2 className="h-4 w-4 shrink-0" /> },
    { id: 'research', label: 'AI Research', icon: <Globe className="h-4 w-4 shrink-0" /> },
    { id: 'youtube', label: 'YouTube Intelligence', icon: <Youtube className="h-4 w-4 shrink-0" /> },
    { id: 'files', label: 'File Manager', icon: <FolderOpen className="h-4 w-4 shrink-0" /> },
    { id: 'documents', label: 'Document Intelligence', icon: <FileText className="h-4 w-4 shrink-0" /> },
    { id: 'projects', label: 'STRANGE Workspace', icon: <FolderKanban className="h-4 w-4 shrink-0" /> },
    ...(ownerStatus.ownerUnlocked
      ? [{ id: 'coding' as WorkspaceTab, label: 'Coding Studio', icon: <Code2 className="h-4 w-4 shrink-0" /> }]
      : []),
    { id: 'creative', label: 'Creative Studio', icon: <Palette className="h-4 w-4 shrink-0" /> },
    { id: 'data', label: 'Data Analysis', icon: <BarChart3 className="h-4 w-4 shrink-0" /> },
    { id: 'memory', label: 'Memory Center', icon: <Brain className="h-4 w-4 shrink-0" /> },
    { id: 'tasks', label: 'Tasks and Automation', icon: <Bot className="h-4 w-4 shrink-0" /> },
    { id: 'history', label: 'History', icon: <Clock className="h-4 w-4 shrink-0" /> },
    { id: 'usage', label: 'Usage & Quotas', icon: <Activity className="h-4 w-4 shrink-0" /> },
    ...(ownerStatus.ownerUnlocked
      ? [{ id: 'admin' as WorkspaceTab, label: 'Admin Control', icon: <ShieldCheck className="h-4 w-4 shrink-0" /> }]
      : []),
    { id: 'settings', label: 'Settings', icon: <Settings className="h-4 w-4 shrink-0" /> },
    { id: 'about', label: 'About STRANGE 11', icon: <Info className="h-4 w-4 shrink-0" /> },
  ];
  const navItems = rawNavItems.filter(
    (item) =>
      item.id === 'home' ||
      item.id === 'settings' ||
      item.id === 'about' ||
      item.id === 'admin' ||
      (!hiddenModulesSet.has(item.id) && !adminDisabledSet.has(item.id))
  );

  const activeModelObj = models.find((m) => m.id === settings.selectedModelId);

  const coreState: CoreState =
    coreErrorFlag || voice.liveError
      ? 'error'
      : capabilities && !capabilities.geminiConfigured
        ? 'offline'
        : voice.liveStatus === 'speaking' || voice.ttsState === 'playing'
          ? 'speaking'
          : voice.liveStatus === 'listening' || voice.dictating
            ? 'listening'
            : voice.liveStatus === 'connecting'
              ? 'processing'
              : streaming
                ? 'thinking'
                : 'idle';

  const voiceHistoryTurns = useMemo(
    () =>
      conversations
        .flatMap((c) => c.messages)
        .filter((m) => m.viaVoice)
        .slice(-30)
        .map((m) => ({
          id: m.id,
          role: (m.role === 'assistant' ? 'assistant' : 'user') as 'user' | 'assistant',
          content: m.content,
          createdAt: m.createdAt,
        })),
    [conversations]
  );

  const disableMotion = settings.reducedMotion || !settings.animationsEnabled;

  return (
    <>
      {!introDone && (
        <StartupIntro
          reducedMotion={settings.reducedMotion}
          animationsEnabled={settings.animationsEnabled}
          capabilities={capabilities}
          models={models}
          workspaceReady={loadedFromServer}
          healthStatus={healthStatus}
          onComplete={() => setIntroDone(true)}
          onDisableIntroFuture={() =>
            setSettings((prev) => ({ ...prev, showStartupIntro: false }))
          }
        />
      )}

      {introDone && !(account?.name || settings.operatorName?.trim()) && (
        <NameOnboardingModal
          reducedMotion={settings.reducedMotion}
          animationsEnabled={settings.animationsEnabled}
          onSubmitName={(name) => {
            try {
              localStorage.setItem(OPERATOR_NAME_KEY, name);
            } catch {
              // ignore storage error
            }
            setSettings((prev) => ({ ...prev, operatorName: name }));
          }}
        />
      )}

      <div className="relative flex h-[100dvh] w-full overflow-hidden bg-[#F6F8FC] dark:bg-[#03060E] text-slate-900 dark:text-slate-100">
        <NeuralBackdrop
          coreState={coreState}
          accentColor={settings.accentColor}
          amplitude={voice.liveAmplitude}
          theme={settings.theme}
          reducedMotion={settings.reducedMotion}
          animationsEnabled={settings.animationsEnabled}
        />

        {/* Desktop Collapsible Sidebar */}
        <aside
          className={`relative z-10 hidden lg:flex shrink-0 flex-col justify-between border-r border-slate-200/80 dark:border-slate-800/70 bg-white/85 dark:bg-[#060A13]/90 backdrop-blur-xl transition-all duration-200 ${
            sidebarCollapsed ? 'w-16' : 'w-60'
          }`}
        >
          <div className="flex flex-col min-h-0 flex-1">
            <div className="flex items-center justify-between px-3.5 py-4 border-b border-slate-200/80 dark:border-slate-800/70">
              {!sidebarCollapsed && (
                <div className="min-w-0">
                  <h1 className="font-display text-lg font-bold tracking-tight text-slate-900 dark:text-white truncate">
                    {settings.assistantTitle?.trim() || 'STRANGE 11'}
                  </h1>
                  <p className="text-[10px] tracking-[0.16em] text-cyan-500 uppercase truncate">
                    STRANGE CREATION
                  </p>
                </div>
              )}
              <button
                type="button"
                onClick={() => setSidebarCollapsed((v) => !v)}
                aria-label={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
                title={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
                className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-cyan-400 mx-auto"
              >
                {sidebarCollapsed ? (
                  <PanelLeftOpen className="h-4 w-4" />
                ) : (
                  <PanelLeftClose className="h-4 w-4" />
                )}
              </button>
            </div>

            <nav className="flex-1 overflow-y-auto p-2 space-y-0.5">
              {navItems.map((item) => {
                const isActive = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    title={item.label}
                    onClick={() => setActiveTab(item.id)}
                    className={`relative flex w-full items-center gap-3 rounded-lg px-2.5 py-2 text-xs font-medium transition-colors whitespace-nowrap ${
                      isActive
                        ? 'text-white'
                        : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100/80 dark:hover:bg-slate-900/70'
                    } ${sidebarCollapsed ? 'justify-center' : ''}`}
                  >
                    {isActive && (
                      <motion.span
                        layoutId={disableMotion ? undefined : 'sidebarActivePill'}
                        transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                        className="absolute inset-0 rounded-lg bg-gradient-to-r from-blue-600 to-cyan-500 shadow-[0_4px_16px_rgba(37,99,235,0.35)]"
                      />
                    )}
                    <span className="relative z-10 flex items-center gap-3 min-w-0">
                      {item.icon}
                      {!sidebarCollapsed && <span className="truncate">{item.label}</span>}
                    </span>
                  </button>
                );
              })}
            </nav>
          </div>

          {!sidebarCollapsed && (
            <div className="border-t border-slate-200 dark:border-slate-800/80 p-3.5 space-y-1 text-[11px] text-slate-500 dark:text-slate-400">
              <p className="truncate font-medium text-slate-800 dark:text-slate-200">
                {account?.name || settings.operatorName?.trim() || 'Local Operator'}
              </p>
              <p className="truncate">
                {activeModelObj?.name || 'AI Offline'} · {settings.language.toUpperCase()}
              </p>
            </div>
          )}
        </aside>

        {/* Mobile Drawer */}
        <AnimatePresence>
          {mobileNavOpen && (
            <motion.div
              key="mobile-drawer"
              initial={disableMotion ? false : { opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={disableMotion ? undefined : { opacity: 0 }}
              transition={{ duration: disableMotion ? 0 : 0.18 }}
              className="fixed inset-0 z-40 flex lg:hidden"
            >
              <div
                className="fixed inset-0 bg-black/60 backdrop-blur-xs"
                onClick={() => setMobileNavOpen(false)}
              />
              <motion.aside
                initial={disableMotion ? false : { x: -260 }}
                animate={{ x: 0 }}
                exit={disableMotion ? undefined : { x: -260 }}
                transition={{ duration: disableMotion ? 0 : 0.22, ease: [0.16, 1, 0.3, 1] }}
                className="relative z-10 flex w-64 flex-col bg-white dark:bg-[#070B13] border-r border-slate-200 dark:border-slate-800 overflow-y-auto"
              >
                <div className="flex items-center justify-between px-4 py-4 border-b border-slate-200 dark:border-slate-800">
                  <span className="font-display text-lg font-bold">STRANGE 11</span>
                  <button
                    type="button"
                    onClick={() => setMobileNavOpen(false)}
                    aria-label="Close navigation"
                  >
                    <X className="h-5 w-5" />
                  </button>
                </div>
                <nav className="p-2.5 space-y-0.5">
                  {navItems.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        setActiveTab(item.id);
                        setMobileNavOpen(false);
                      }}
                      className={`flex w-full items-center gap-3 rounded-lg px-3 py-2 text-xs font-medium ${
                        activeTab === item.id
                          ? 'bg-blue-600 text-white'
                          : 'text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      {item.icon}
                      <span>{item.label}</span>
                    </button>
                  ))}
                </nav>
              </motion.aside>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Main Content Viewport */}
        <div className="relative z-10 flex flex-1 flex-col min-w-0">
          {/* Top Bar */}
          <header className="flex items-center justify-between gap-6 border-b border-slate-200/80 dark:border-slate-800/70 bg-white/80 dark:bg-[#050811]/85 px-5 py-2.5 backdrop-blur-xl">
            <div className="flex items-center gap-3 min-w-0">
              <button
                type="button"
                onClick={() => setMobileNavOpen(true)}
                aria-label="Open menu"
                className="rounded-lg p-1.5 text-slate-600 dark:text-slate-300 lg:hidden"
              >
                <Menu className="h-5 w-5" />
              </button>
              <StrangeCore
                state={coreState}
                amplitude={voice.liveAmplitude}
                size="xs"
                accentColor={settings.accentColor}
                reducedMotion={settings.reducedMotion}
                animationsEnabled={settings.animationsEnabled}
                showLabel={false}
                onClick={() => {
                  setVoiceOverlayOpen(true);
                  void voice.startLiveSession();
                }}
              />
              <span className="font-display text-sm sm:text-base font-semibold tracking-tight text-slate-900 dark:text-white whitespace-nowrap truncate">
                {navItems.find((n) => n.id === activeTab)?.label || 'STRANGE 11'}
              </span>
            </div>

            <div className="hidden md:flex items-center gap-3 text-xs text-slate-500 dark:text-slate-400 whitespace-nowrap">
              <span>{activeModelObj?.name || 'AI Unconfigured'}</span>
              <span aria-hidden="true">·</span>
              <span className="capitalize">{settings.personality}</span>
              <span aria-hidden="true">·</span>
              <span>
                {coreState === 'offline'
                  ? 'Offline'
                  : coreState === 'error'
                    ? 'Error'
                    : streaming
                      ? 'Thinking'
                      : 'Ready'}
              </span>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <PWAInstallButton compact />
              <button
                type="button"
                onClick={() => setCustomizeOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1220] px-2.5 sm:px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:border-cyan-500/50 hover:text-cyan-400 transition-colors whitespace-nowrap"
              >
                <SlidersHorizontal className="h-3.5 w-3.5 text-cyan-400" />
                <span className="hidden sm:inline">Customize</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setVoiceOverlayOpen(true);
                  void voice.startLiveSession();
                }}
                className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-2.5 sm:px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-500 transition-colors whitespace-nowrap"
              >
                <Mic className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Voice Mode</span>
              </button>
            </div>
          </header>

          {adminConfig.maintenanceBanner.trim() && (
            <div className="border-b border-amber-500/30 bg-amber-500/10 px-5 py-2 text-xs text-amber-300 flex items-center justify-between gap-3">
              <span>{adminConfig.maintenanceBanner}</span>
            </div>
          )}

          {/* View Switcher */}
          <main className="flex-1 min-h-0 overflow-hidden">
            <AnimatePresence mode="wait">
              <motion.div
                key={activeTab}
                initial={disableMotion ? false : { opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={disableMotion ? undefined : { opacity: 0, y: -6 }}
                transition={{ duration: disableMotion ? 0 : 0.18, ease: [0.16, 1, 0.3, 1] }}
                className="h-full w-full"
              >
            {activeTab === 'home' && (
              <HomeDashboard
                account={account}
                settings={settings}
                coreState={coreState}
                liveAmplitude={voice.liveAmplitude}
                capabilities={capabilities}
                models={models}
                conversations={conversations}
                files={files}
                todos={todos}
                agentTasks={agentTasks}
                attachedFileIds={attachedFileIds}
                dictating={voice.dictating}
                ownerUnlocked={ownerStatus.ownerUnlocked}
                onSendMessage={handleSendMessage}
                onQuickUploadFile={handleQuickUploadFile}
                onToggleAttachment={(fid) =>
                  setAttachedFileIds((prev) =>
                    prev.includes(fid) ? prev.filter((x) => x !== fid) : [...prev, fid]
                  )
                }
                onToggleDictation={(cb) => void voice.toggleDictation(cb)}
                onOpenVoiceMode={() => {
                  setVoiceOverlayOpen(true);
                  void voice.startLiveSession();
                }}
                onOpenCustomize={() => setCustomizeOpen(true)}
                onNavigate={setActiveTab}
                onOpenConversation={(id) => {
                  setActiveConvId(id);
                  setActiveTab('chat');
                }}
              />
            )}

            {activeTab === 'chat' && (
              <ChatWorkspace
                conversations={conversations}
                activeConversation={activeConversation}
                settings={settings}
                models={models}
                files={files}
                attachedFileIds={attachedFileIds}
                streaming={streaming}
                ttsState={voice.ttsState}
                speakingMessageId={voice.speakingMessageId}
                dictating={voice.dictating}
                inlineYoutubeVideos={inlineYoutubeVideos}
                pendingMemoryProposals={pendingMemoryProposals}
                onSelectConversation={(id) => setActiveConvId(id)}
                onNewConversation={handleNewConversation}
                onPinConversation={(id) =>
                  setConversations((prev) =>
                    prev.map((c) => (c.id === id ? { ...c, isPinned: !c.isPinned } : c))
                  )
                }
                onDeleteConversation={(id) => {
                  setConversations((prev) => prev.filter((c) => c.id !== id));
                  if (activeConvId === id) setActiveConvId(null);
                }}
                onRenameConversation={handleRenameConversation}
                onSetConversationFolder={handleSetConversationFolder}
                onBranchConversation={handleBranchConversation}
                onSendMessage={handleSendMessage}
                onEditAndResend={handleEditAndResend}
                onRegenerateLast={handleRegenerateLast}
                onToggleAttachment={(fid) =>
                  setAttachedFileIds((prev) =>
                    prev.includes(fid) ? prev.filter((x) => x !== fid) : [...prev, fid]
                  )
                }
                onQuickUploadFile={handleQuickUploadFile}
                onSettingsChange={(patch) => setSettings((prev) => ({ ...prev, ...patch }))}
                onSpeakMessage={(text, msgId) => void voice.speakText(text, msgId)}
                onPauseSpeech={voice.pauseSpeech}
                onResumeSpeech={voice.resumeSpeech}
                onStopSpeech={voice.stopSpeech}
                onToggleDictation={(cb) => void voice.toggleDictation(cb)}
                onOpenVoiceMode={() => {
                  setVoiceOverlayOpen(true);
                  void voice.startLiveSession();
                }}
                onApproveMemory={(prop) => {
                  const now = new Date().toISOString();
                  setMemories((prev) => [
                    {
                      id: `mem_${Date.now()}`,
                      category: prop.category,
                      content: prop.content,
                      createdAt: now,
                      updatedAt: now,
                      approved: true,
                    },
                    ...prev,
                  ]);
                  setPendingMemoryProposals((prev) => prev.filter((p) => p.id !== prop.id));
                }}
                onDismissMemory={(id) =>
                  setPendingMemoryProposals((prev) => prev.filter((p) => p.id !== id))
                }
                onOpenYoutubeTab={() => setActiveTab('youtube')}
              />
            )}

            {activeTab === 'voice' && (
              <VoiceWorkspace
                settings={settings}
                capabilities={capabilities}
                voiceCatalog={voice.voiceCatalog}
                browserVoices={voice.browserVoices}
                speechSynthesisSupported={voice.speechSynthesisSupported}
                ttsState={voice.ttsState}
                ttsError={voice.ttsError}
                activeEngineLabel={voice.activeEngineLabel}
                waveformBars={voice.waveformBars}
                liveConnected={voice.liveConnected}
                liveStatus={voice.liveStatus}
                liveAmplitude={voice.liveAmplitude}
                liveError={voice.liveError}
                dictating={voice.dictating}
                dictationMode={voice.dictationMode}
                dictationError={voice.dictationError}
                micPermission={voice.micPermission}
                micDevices={voice.micDevices}
                wakeWordSupported={voice.wakeWordSupported}
                wakeWordListening={voice.wakeWordListening}
                voiceHistory={voiceHistoryTurns}
                onSettingsChange={(patch) => setSettings((prev) => ({ ...prev, ...patch }))}
                onSaveVoiceDefault={() => {
                  try {
                    const preset = {
                      voiceProvider: settings.voiceProvider,
                      voiceProfileId: settings.voiceProfileId,
                      voiceName: settings.voiceName,
                      voiceLanguage: settings.voiceLanguage,
                      voiceAccent: settings.voiceAccent,
                      voiceStyle: settings.voiceStyle,
                      voiceCustomStyle: settings.voiceCustomStyle,
                      voiceSpeed: settings.voiceSpeed,
                      voicePitch: settings.voicePitch,
                      voiceVolume: settings.voiceVolume,
                      voicePronunciationHints: settings.voicePronunciationHints,
                      browserVoiceURI: settings.browserVoiceURI,
                      micDeviceId: settings.micDeviceId,
                    };
                    localStorage.setItem(VOICE_DEFAULT_PRESET_KEY, JSON.stringify(preset));
                  } catch {
                    // ignore storage error
                  }
                }}
                onResetVoiceSettings={() => {
                  try {
                    localStorage.removeItem(VOICE_DEFAULT_PRESET_KEY);
                  } catch {
                    // ignore
                  }
                  setSettings((prev) => ({
                    ...prev,
                    voiceProvider: DEFAULT_SETTINGS.voiceProvider,
                    voiceProfileId: DEFAULT_SETTINGS.voiceProfileId,
                    voiceName: DEFAULT_SETTINGS.voiceName,
                    voiceLanguage: DEFAULT_SETTINGS.voiceLanguage,
                    voiceAccent: DEFAULT_SETTINGS.voiceAccent,
                    voiceStyle: DEFAULT_SETTINGS.voiceStyle,
                    voiceCustomStyle: DEFAULT_SETTINGS.voiceCustomStyle,
                    voiceSpeed: DEFAULT_SETTINGS.voiceSpeed,
                    voicePitch: DEFAULT_SETTINGS.voicePitch,
                    voiceVolume: DEFAULT_SETTINGS.voiceVolume,
                    voicePronunciationHints: DEFAULT_SETTINGS.voicePronunciationHints,
                    browserVoiceURI: DEFAULT_SETTINGS.browserVoiceURI,
                    micDeviceId: DEFAULT_SETTINGS.micDeviceId,
                    autoSpeakResponses: false,
                    wakeWordEnabled: false,
                  }));
                }}
                onRefreshVoiceCatalog={() => void voice.refreshVoiceCatalog()}
                onClearTtsError={voice.clearTtsError}
                onStartLive={() => void voice.startLiveSession()}
                onStopLive={voice.stopLiveSession}
                onInterrupt={voice.interruptLiveAssistant}
                onSpeakText={(text, id, opts) => void voice.speakText(text, id, opts)}
                onSpeakBrowserFallback={(text, id) => voice.speakWithBrowserFallback(text, id)}
                onPauseSpeech={() => void voice.pauseSpeech()}
                onResumeSpeech={() => void voice.resumeSpeech()}
                onStopSpeech={voice.stopSpeech}
                onRequestMicPermission={voice.requestMicPermission}
                onStartDictation={voice.startStudioDictation}
                onStopDictation={voice.stopDictation}
                onSendTranscriptToChat={(text) => void handleSendMessage(text)}
              />
            )}

            {activeTab === 'research' && (
              <ResearchView
                language={settings.language}
                researchHistory={researchHistory}
                savedSources={savedSources}
                onAddResearchHistory={(item) =>
                  setResearchHistory((prev) => [item, ...prev].slice(0, 50))
                }
                onSaveSource={(src) =>
                  setSavedSources((prev) => [src, ...prev].slice(0, 100))
                }
                onRemoveSavedSource={(id) =>
                  setSavedSources((prev) => prev.filter((s) => s.id !== id))
                }
                onSaveNote={(note) => setNotes((prev) => [note, ...prev])}
              />
            )}

            {activeTab === 'youtube' && (
              <YouTubeView
                onSaveNote={(note) => setNotes((prev) => [note, ...prev])}
                videoCollections={videoCollections}
                onVideoCollectionsChange={setVideoCollections}
              />
            )}

            {activeTab === 'files' && (
              <FileWorkspaceView
                files={files}
                onFilesChange={setFiles}
                onAttachToChat={(file) => {
                  setAttachedFileIds((prev) =>
                    prev.includes(file.id) ? prev : [...prev, file.id]
                  );
                  setActiveTab('chat');
                }}
                onOpenInDocumentIntel={(fid) => {
                  setDocIntelFileId(fid);
                  setActiveTab('documents');
                }}
              />
            )}

            {activeTab === 'documents' && (
              <DocumentIntelligenceView
                files={files}
                selectedFileId={docIntelFileId}
                onSelectFile={setDocIntelFileId}
                onSaveNote={(note) => setNotes((prev) => [note, ...prev])}
              />
            )}

            {activeTab === 'projects' && (
              <ProjectWorkspaceView projects={projects} onProjectsChange={setProjects} />
            )}

            {activeTab === 'coding' && ownerStatus.ownerUnlocked && (
              <CodingStudioView
                codeFiles={codeFiles}
                onCodeFilesChange={setCodeFiles}
              />
            )}

            {activeTab === 'image_studio' && (
              <ImageStudioView
                reducedMotion={settings.reducedMotion}
                animationsEnabled={settings.animationsEnabled}
              />
            )}

            {activeTab === 'creative' && (
              <CreativeStudioView
                capabilities={capabilities}
                creativeProjects={creativeProjects}
                onAddCreativeProject={(item) =>
                  setCreativeProjects((prev) => [item, ...prev].slice(0, 50))
                }
                onSaveNote={(note) => setNotes((prev) => [note, ...prev])}
              />
            )}

            {activeTab === 'data' && (
              <DataAnalysisView files={files} onFilesChange={setFiles} />
            )}

            {activeTab === 'memory' && (
              <MemoryView
                memories={memories}
                files={files}
                knowledgeCollections={knowledgeCollections}
                memoryEnabled={settings.memoryEnabled}
                onMemoriesChange={setMemories}
                onKnowledgeCollectionsChange={setKnowledgeCollections}
                onToggleMemoryEnabled={(enabled) =>
                  setSettings((prev) => ({ ...prev, memoryEnabled: enabled }))
                }
                onStartTemporaryChat={() => handleNewConversation(true)}
              />
            )}

            {activeTab === 'tasks' && (
              <TasksAgentView
                language={settings.language}
                agentTasks={agentTasks}
                notes={notes}
                todos={todos}
                reminders={reminders}
                onAgentTasksChange={setAgentTasks}
                onNotesChange={setNotes}
                onTodosChange={setTodos}
                onRemindersChange={setReminders}
              />
            )}

            {activeTab === 'history' && (
              <HistoryView
                conversations={conversations}
                researchHistory={researchHistory}
                creativeProjects={creativeProjects}
                agentTasks={agentTasks}
                onOpenConversation={(id) => {
                  setActiveConvId(id);
                  setActiveTab('chat');
                }}
                onNavigate={setActiveTab}
              />
            )}

            {activeTab === 'usage' && <UsageView />}

            {activeTab === 'admin' && ownerStatus.ownerUnlocked && (
              <AdminControlView onAdminConfigUpdated={setAdminConfig} />
            )}

            {activeTab === 'settings' && (
              <SettingsView
                settings={settings}
                models={models}
                modelStats={modelStats}
                account={account}
                ownerStatus={ownerStatus}
                onSettingsChange={(patch) => setSettings((prev) => ({ ...prev, ...patch }))}
                onAccountChange={setAccount}
                onRefreshWorkspace={refreshWorkspace}
                onRefreshModels={refreshModels}
                onOpenCustomize={() => setCustomizeOpen(true)}
                onClaimOwnerPasscode={handleClaimOwnerPasscode}
                onUnlockOwner={handleUnlockOwner}
                onLockOwner={handleLockOwner}
              />
            )}

            {activeTab === 'about' && <AboutView />}
              </motion.div>
            </AnimatePresence>
          </main>
        </div>

        <CustomizeDrawer
          open={customizeOpen}
          settings={settings}
          ownerStatus={ownerStatus}
          reducedMotion={settings.reducedMotion}
          animationsEnabled={settings.animationsEnabled}
          onClose={() => setCustomizeOpen(false)}
          onSettingsChange={(patch) => setSettings((prev) => ({ ...prev, ...patch }))}
          onClaimOwnerPasscode={handleClaimOwnerPasscode}
          onUnlockOwner={handleUnlockOwner}
          onLockOwner={handleLockOwner}
        />

        {/* Quick Live Voice Overlay */}
        <VoiceOverlay
          open={voiceOverlayOpen}
          liveConnected={voice.liveConnected}
          liveStatus={voice.liveStatus}
          liveAmplitude={voice.liveAmplitude}
          liveError={voice.liveError}
          voiceName={settings.voiceName}
          accentColor={settings.accentColor}
          reducedMotion={settings.reducedMotion}
          animationsEnabled={settings.animationsEnabled}
          recentTranscripts={(activeConversation?.messages || [])
            .filter((m) => m.viaVoice)
            .map((m) => ({
              id: m.id,
              role: m.role === 'assistant' ? 'assistant' : 'user',
              content: m.content,
            }))}
          onStartLive={() => void voice.startLiveSession()}
          onStopLive={voice.stopLiveSession}
          onInterrupt={voice.interruptLiveAssistant}
          onClose={() => setVoiceOverlayOpen(false)}
        />
      </div>
      <OfflineIndicator />
    </>
  );
}
