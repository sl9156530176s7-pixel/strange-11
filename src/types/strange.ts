export type AIProviderId = 'gemini' | 'openai' | 'anthropic' | 'openrouter' | 'local';

export type ModelCategory =
  | 'QUICK'
  | 'ADVANCED'
  | 'CODING'
  | 'RESEARCH'
  | 'CREATIVE'
  | 'VISION'
  | 'VOICE';

export type AIMode =
  | 'auto'
  | 'quick'
  | 'deep_think'
  | 'research'
  | 'coding'
  | 'creative'
  | 'learning'
  | 'writing'
  | 'data_analysis';

export type PersonalityId =
  | 'professional'
  | 'friendly'
  | 'technical'
  | 'research'
  | 'executive';

export type LanguageCode = 'en' | 'hi' | 'mr' | 'es' | 'fr' | 'de' | 'ja';

export type CoreState =
  | 'idle'
  | 'listening'
  | 'processing'
  | 'thinking'
  | 'speaking'
  | 'error'
  | 'offline';

export type WorkspaceTab =
  | 'home'
  | 'chat'
  | 'voice'
  | 'research'
  | 'youtube'
  | 'files'
  | 'documents'
  | 'projects'
  | 'coding'
  | 'image_studio'
  | 'creative'
  | 'data'
  | 'memory'
  | 'tasks'
  | 'history'
  | 'usage'
  | 'admin'
  | 'settings'
  | 'about';

export type AccentColorId = 'blue' | 'cyan' | 'indigo' | 'emerald';
export type FontSizeOption = 'sm' | 'md' | 'lg';
export type ResearchLevel = 'quick' | 'standard' | 'deep';

export interface ModelDescriptor {
  id: string;
  name: string;
  provider: AIProviderId;
  providerLabel: string;
  category: ModelCategory;
  description: string;
  strengths: string[];
  connected: boolean;
  requiresEnvKey: string;
  isLiveVoice?: boolean;
  supportsVision?: boolean;
  supportsStreaming?: boolean;
}

export interface ModelPerformanceStat {
  modelId: string;
  totalCalls: number;
  successCount: number;
  fallbackCount: number;
  errorCount: number;
  avgLatencyMs: number;
  lastLatencyMs: number;
  lastUsedAt: string | null;
  lastError: string | null;
  promptTokens?: number;
  candidatesTokens?: number;
  totalTokens?: number;
  estimatedCostUsd?: number;
  rateLimitHits?: number;
}

export interface UsageHistoryEntry {
  id: string;
  timestamp: string;
  modelId: string;
  endpoint: string;
  outcome: 'success' | 'fallback' | 'error';
  latencyMs: number;
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
  tokensEstimated: boolean;
  estimatedCostUsd: number;
}

export interface UsageSummaryPayload {
  stats: ModelPerformanceStat[];
  recentEntries: UsageHistoryEntry[];
  totals: {
    totalCalls: number;
    totalTokens: number;
    estimatedCostUsd: number;
    rateLimitHits: number;
    storageBytes: number;
  };
  costDisclaimer: string;
  limitsNote: string;
}

export interface GroundingSource {
  title: string;
  uri: string;
  reliabilityTier?: 'official_or_academic' | 'reputable_news_or_docs' | 'general_web';
}

export interface ChatAttachmentRef {
  id: string;
  name: string;
  mimeType: string;
  size: number;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant' | 'system';
  content: string;
  createdAt: string;
  modelUsed?: string;
  modeUsed?: AIMode;
  routedReason?: string;
  fallbackFrom?: string;
  latencyMs?: number;
  sources?: GroundingSource[];
  attachments?: ChatAttachmentRef[];
  viaVoice?: boolean;
  followUps?: string[];
  tokenUsage?: {
    promptTokens?: number;
    completionTokens?: number;
    totalTokens?: number;
  };
}

export interface Conversation {
  id: string;
  title: string;
  folder?: string;
  parentConversationId?: string;
  branchedFromMessageId?: string;
  createdAt: string;
  updatedAt: string;
  isPinned: boolean;
  isTemporary: boolean;
  messages: ChatMessage[];
}

export interface MemoryEntry {
  id: string;
  category: 'preference' | 'project' | 'instruction' | 'context' | 'task';
  content: string;
  createdAt: string;
  updatedAt: string;
  approved: boolean;
}

export interface WorkspaceFile {
  id: string;
  name: string;
  folder: string;
  tags?: string[];
  mimeType: string;
  size: number;
  createdAt: string;
  updatedAt: string;
  extractedText?: string;
  summary?: string;
  previewType: 'text' | 'table' | 'image' | 'audio' | 'video' | 'pdf' | 'binary';
  tablePreview?: string[][];
}

export interface YouTubeVideoResult {
  id: string;
  title: string;
  channel: string;
  url: string;
  thumbnail: string;
  snippet?: string;
}

export interface YouTubeAnalysisResult {
  videoId: string;
  title: string;
  channel: string;
  transcriptAvailable: boolean;
  transcriptSource: string;
  transcriptExcerpt?: string;
  summary: string;
  learningPoints: string[];
  notesMarkdown: string;
}

export interface ResearchHistoryItem {
  id: string;
  query: string;
  level: ResearchLevel;
  reportMarkdown: string;
  sources: GroundingSource[];
  subtopics?: string[];
  createdAt: string;
}

export interface SavedSourceItem {
  id: string;
  title: string;
  uri: string;
  topic: string;
  savedAt: string;
}

export interface CodeFileVersion {
  id: string;
  label: string;
  content: string;
  createdAt: string;
}

export interface CodeProjectFile {
  id: string;
  path: string;
  language: 'python' | 'java' | 'javascript' | 'typescript' | 'cpp' | 'html' | 'css' | 'sql';
  content: string;
  updatedAt: string;
  versions?: CodeFileVersion[];
}

export interface CreativeProjectItem {
  id: string;
  kind: 'logo' | 'banner' | 'poster' | 'thumbnail' | 'writing' | 'story' | 'presentation' | 'vision';
  title: string;
  prompt: string;
  outputText: string;
  svgMarkup?: string;
  imageDataUrl?: string;
  createdAt: string;
}

export interface AgentTaskStep {
  id: string;
  title: string;
  tool: 'web_research' | 'youtube_search' | 'analysis' | 'writing' | 'save_note' | 'communication_approval';
  description: string;
  requiresApproval: boolean;
  approved: boolean;
  status: 'pending' | 'awaiting_approval' | 'running' | 'completed' | 'paused' | 'cancelled' | 'failed';
  output?: string;
  error?: string;
}

export interface AgentTask {
  id: string;
  goal: string;
  status: 'planned' | 'running' | 'paused' | 'awaiting_approval' | 'completed' | 'cancelled' | 'failed';
  createdAt: string;
  updatedAt: string;
  steps: AgentTaskStep[];
  logs: string[];
  finalOutput?: string;
}

export interface NoteItem {
  id: string;
  title: string;
  content: string;
  tags: string[];
  updatedAt: string;
}

export interface TodoItem {
  id: string;
  title: string;
  priority: 'low' | 'medium' | 'high';
  dueDate?: string;
  completed: boolean;
  createdAt: string;
}

export interface ReminderItem {
  id: string;
  title: string;
  datetime: string;
  notes?: string;
  notified: boolean;
}

export type GeminiVoiceId = 'Zephyr' | 'Charon' | 'Kore' | 'Puck' | 'Fenrir';
export type VoiceProviderId = 'gemini' | 'browser';
export type VoiceProfileCategory = 'executive' | 'man' | 'woman' | 'girl';

export type VoiceProfileId =
  | 'executive'
  | 'professional'
  | 'british'
  | 'american'
  | 'indian'
  | 'calm'
  | 'deep'
  | 'energetic'
  | 'neutral'
  | 'man_executive'
  | 'man_warm'
  | 'man_cinematic'
  | 'woman_graceful'
  | 'woman_warm'
  | 'woman_anchor'
  | 'girl_bright'
  | 'girl_sweet'
  | 'girl_storyteller';

export type VoiceStyleId =
  | 'expressive'
  | 'composed'
  | 'conversational'
  | 'analytical'
  | 'energetic'
  | 'storyteller'
  | 'cinematic'
  | 'whisper_soft'
  | 'cheerful'
  | 'news_anchor'
  | 'motivational'
  | 'poetic';

export interface VoiceStyleDescriptor {
  id: VoiceStyleId;
  label: string;
  description: string;
}

export interface VoiceDescriptor {
  id: GeminiVoiceId;
  name: string;
  genderLabel: string;
  toneSummary: string;
  accentSupportNote: string;
  selectable: boolean;
  verified: boolean;
  lastTestedAt: string | null;
  lastLatencyMs: number | null;
  lastError: string | null;
}

export interface VoiceProfileDescriptor {
  id: VoiceProfileId;
  label: string;
  subtitle: string;
  category: VoiceProfileCategory;
  personaTag: string;
  mappedVoiceId: GeminiVoiceId;
  defaultAccent: string;
  defaultStyle: VoiceStyleId;
  defaultPitch?: number;
  recommendedModel: 'gemini-3.8-flash-lite-tts' | 'gemini-3.8-flash-tts';
  instruction: string;
}

export interface VoiceUsageStats {
  totalRequests: number;
  successCount: number;
  errorCount: number;
  cancelledCount: number;
  avgLatencyMs: number;
  lastLatencyMs: number | null;
  lastUsedAt: string | null;
  lastError: string | null;
  verifiedConnected: boolean;
}

export interface VoiceCatalogPayload {
  providerConfigured: boolean;
  defaultModel: string;
  expressiveModel: string;
  defaultInstruction: string;
  previewText: string;
  voices: VoiceDescriptor[];
  profiles: VoiceProfileDescriptor[];
  styles: VoiceStyleDescriptor[];
  usage: VoiceUsageStats;
}

export interface AppSettings {
  theme: 'dark' | 'light';
  accentColor: AccentColorId;
  fontSize: FontSizeOption;
  language: LanguageCode;
  customLanguage: string;
  personality: PersonalityId;
  selectedModelId: string;
  selectedMode: AIMode;
  autoRoute: boolean;
  voiceProvider: VoiceProviderId;
  voiceProfileId: VoiceProfileId;
  voiceName: GeminiVoiceId;
  voiceLanguage: string;
  voiceAccent: string;
  voiceStyle: VoiceStyleId;
  voiceCustomStyle?: string;
  voiceSpeed: number;
  voicePitch: number;
  voiceVolume: number;
  voicePronunciationHints: string;
  browserVoiceURI: string;
  micDeviceId: string;
  autoSpeakResponses: boolean;
  wakeWordEnabled: boolean;
  memoryEnabled: boolean;
  notificationsEnabled: boolean;
  showStartupIntro: boolean;
  reducedMotion: boolean;
  animationsEnabled: boolean;
  operatorName?: string;
  assistantTitle?: string;
  customOwnerInstructions?: string;
  hiddenModules?: WorkspaceTab[];
}

export interface OwnerStatus {
  configuredViaEnv: boolean;
  claimed: boolean;
  setupRequired: boolean;
  ownerUnlocked: boolean;
}

export interface LoginHistoryEntry {
  id: string;
  timestamp: string;
  ip: string;
  userAgent: string;
  method: string;
}

export interface ActiveSessionInfo {
  sessionId: string;
  createdAt: string;
  lastSeenAt: string;
  userAgent: string;
  current?: boolean;
}

export interface UserAccount {
  id: string;
  name: string;
  email: string;
  avatarDataUrl?: string;
  createdAt: string;
  isGuest?: boolean;
}

export interface ServiceCapabilities {
  geminiConfigured: boolean;
  liveVoiceConfigured: boolean;
  ttsConfigured: boolean;
  webSearchConfigured: boolean;
  youtubeApiConfigured: boolean;
  rasterImageConfigured: boolean;
  externalProviders: Array<{ id: AIProviderId; name: string; connected: boolean; envVar: string }>;
}

export type ImageStyleId =
  | 'ultra-realistic'
  | 'cinematic'
  | '3d-realistic'
  | 'anime'
  | 'digital-art'
  | 'fantasy'
  | 'architecture'
  | 'portrait'
  | 'product'
  | 'landscape'
  | 'concept-art'
  | 'minimalist'
  | 'surrealism';

export type ImageAspectRatio = '1:1' | '3:4' | '16:9' | '21:9' | '4:3' | '9:16';

export type ImageResolutionId = 'standard' | '1K' | '2K' | '4K';

export type ImageProviderId =
  | 'gemini'
  | 'openai'
  | 'openrouter'
  | 'stability'
  | 'huggingface';

export interface ImageModelDescriptor {
  id: string;
  name: string;
  provider: ImageProviderId;
  providerLabel: string;
  description: string;
  supportsEditing: boolean;
  supportsReferenceImage: boolean;
  supportedAspectRatios: ImageAspectRatio[];
  supportedResolutions: ImageResolutionId[];
  maxBatchCount: number;
  configured: boolean;
  verifiedConnected: boolean;
  requiresEnvKey: string;
  note?: string;
}

export interface GeneratedImageItem {
  id: string;
  prompt: string;
  negativePrompt?: string;
  compiledPrompt: string;
  style: ImageStyleId;
  aspectRatio: ImageAspectRatio;
  resolution: ImageResolutionId;
  lightingStyle?: string;
  cameraStyle?: string;
  colorPreference?: string;
  compositionPreference?: string;
  seed?: number;
  modelId: string;
  modelName: string;
  provider: ImageProviderId;
  mimeType: string;
  isEdited?: boolean;
  editInstruction?: string;
  parentImageId?: string;
  favorite: boolean;
  createdAt: string;
  latencyMs?: number;
  notesText?: string;
}

export interface ProjectDocumentArtifact {
  id: string;
  title: string;
  kind: 'doc' | 'research' | 'code' | 'presentation';
  content: string;
  updatedAt: string;
}

export interface ProjectVersionSnapshot {
  id: string;
  label: string;
  snapshotAt: string;
  documents: ProjectDocumentArtifact[];
}

export interface ProjectWorkspaceItem {
  id: string;
  title: string;
  description: string;
  tags: string[];
  documents: ProjectDocumentArtifact[];
  versions: ProjectVersionSnapshot[];
  updatedAt: string;
}

export interface SavedVideoCollection {
  id: string;
  name: string;
  videos: YouTubeVideoResult[];
  createdAt: string;
}

export interface KnowledgeCollection {
  id: string;
  name: string;
  description: string;
  fileIds: string[];
  memoryIds: string[];
  createdAt: string;
}

export interface AuditLogEntry {
  id: string;
  timestamp: string;
  action: string;
  actor: 'owner' | 'user' | 'system';
  detail: string;
}

export interface AdminFeatureConfig {
  maintenanceBanner: string;
  disabledTabs: WorkspaceTab[];
}

export interface WorkspaceSnapshot {
  schemaVersion?: number;
  conversations: Conversation[];
  memories: MemoryEntry[];
  notes: NoteItem[];
  todos: TodoItem[];
  reminders: ReminderItem[];
  researchHistory: ResearchHistoryItem[];
  savedSources: SavedSourceItem[];
  codeFiles: CodeProjectFile[];
  creativeProjects: CreativeProjectItem[];
  generatedImages?: GeneratedImageItem[];
  agentTasks: AgentTask[];
  projects?: ProjectWorkspaceItem[];
  videoCollections?: SavedVideoCollection[];
  knowledgeCollections?: KnowledgeCollection[];
  settings: AppSettings;
}


