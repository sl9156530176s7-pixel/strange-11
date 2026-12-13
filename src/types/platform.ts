export type PageId =
  | 'dashboard'
  | 'chat'
  | 'models'
  | 'voice'
  | 'coding-lab'
  | 'notebooks'
  | 'creative'
  | 'vision'
  | 'files'
  | 'research'
  | 'data'
  | 'projects'
  | 'agents'
  | 'memory'
  | 'history'
  | 'settings'
  | 'about';

export type AIModeId =
  | 'auto'
  | 'fast'
  | 'reasoning'
  | 'research'
  | 'coding'
  | 'creative'
  | 'learning'
  | 'writing'
  | 'document'
  | 'vision'
  | 'data';

export interface UserPreferences {
  theme: 'dark' | 'light';
  reducedMotion: boolean;
  defaultMode: string;
  defaultProvider: string;
  defaultModel: string;
  voiceName: string;
  voiceSpeed: number;
  voiceLanguage: 'en-US' | 'hi-IN' | 'mr-IN';
  voiceStyle: string;
  voiceVolume: number;
  voiceExpressiveness: 'balanced' | 'calm' | 'expressive';
  voiceEngine: 'auto' | 'gemini-live' | 'cloud-tts' | 'browser';
}

export interface AuthUser {
  id: string;
  email: string;
  name: string;
  memoryEnabled: boolean;
  preferences: UserPreferences;
  createdAt: string;
}

export interface ProviderStatus {
  id: 'gemini' | 'openai' | 'compat' | 'local';
  name: string;
  configured: boolean;
  envHint: string;
  description: string;
  capabilities: string[];
}

export interface ModelInfo {
  id: string;
  provider: 'gemini' | 'openai' | 'compat' | 'local';
  label: string;
  category: string;
  description: string;
  configured: boolean;
  supportsStreaming: boolean;
  supportsVision: boolean;
  supportsSearchGrounding: boolean;
  supportsImageGen?: boolean;
  supportsSpeech?: boolean;
  contextWindow: string;
}

export interface GroundingSource {
  title: string;
  uri: string;
  origin: 'live_web' | 'url_context' | 'document';
}

export interface ChatMessage {
  id: string;
  conversationId: string;
  role: 'user' | 'assistant';
  content: string;
  modelUsed: string;
  providerUsed: string;
  sources: GroundingSource[];
  attachments: Array<{ id?: string; name: string; mimeType: string }>;
  toolEvents?: Array<{ name: string; summary: string }>;
  feedback?: number;
  createdAt: string;
}

export interface Conversation {
  id: string;
  projectId: string | null;
  title: string;
  mode: string;
  provider: string;
  model: string;
  pinned: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface NotebookOutputItem {
  type: 'stdout' | 'stderr' | 'result' | 'table' | 'image';
  text?: string;
  headers?: string[];
  rows?: string[][];
  imageDataUrl?: string;
}

export interface NotebookCell {
  id: string;
  type: 'code' | 'markdown';
  source: string;
  outputs: NotebookOutputItem[];
  executionCount: number | null;
  status: 'idle' | 'running' | 'completed' | 'error';
  durationMs?: number;
}

export interface NotebookRecord {
  id: string;
  projectId: string | null;
  title: string;
  language: 'python' | 'javascript' | 'typescript';
  cells: NotebookCell[];
  createdAt: string;
  updatedAt: string;
}

export interface WorkspaceFile {
  id: string;
  projectId: string | null;
  originalName: string;
  mimeType: string;
  sizeBytes: number;
  previewType: 'text' | 'table' | 'image' | 'pdf';
  extractedText: string;
  metadata: {
    tablePreview?: string[][];
    sheetNames?: string[];
    sections?: Array<{ label: string; excerpt: string }>;
  };
  createdAt: string;
}

export interface ProjectRecord {
  id: string;
  name: string;
  description: string;
  instructions: string;
  savedOutputs: Array<{ id: string; title: string; content: string; createdAt: string }>;
  counts?: { conversations: number; files: number; notebooks: number; research: number };
  createdAt: string;
  updatedAt: string;
}

export interface MemoryRecord {
  id: string;
  projectId: string | null;
  category: string;
  content: string;
  createdAt: string;
  updatedAt: string;
}

export interface ResearchRun {
  id: string;
  projectId: string | null;
  query: string;
  summary: string;
  liveGrounded: boolean;
  modelUsed: string;
  sources: GroundingSource[];
  savedReference: boolean;
  createdAt: string;
}

export interface CreativeAsset {
  id: string;
  prompt: string;
  preset: string;
  aspectRatio: string;
  modelUsed: string;
  mimeType: string;
  imageUrl: string;
  createdAt: string;
}

export interface AgentStep {
  id: string;
  index: number;
  title: string;
  tool: string;
  status: 'pending' | 'running' | 'awaiting_approval' | 'completed' | 'failed' | 'cancelled';
  requiresApproval: boolean;
  output: string;
}

export interface AgentRun {
  id: string;
  projectId: string | null;
  goal: string;
  status: 'planning' | 'running' | 'paused' | 'awaiting_approval' | 'completed' | 'failed' | 'cancelled';
  steps: AgentStep[];
  awaitingApproval: boolean;
  approvalPrompt: string;
  finalOutput: string;
  errorMessage: string;
  createdAt: string;
  updatedAt: string;
}

export interface ColumnProfile {
  name: string;
  index: number;
  type: 'numeric' | 'categorical';
  nonEmptyCount: number;
  missingCount: number;
  uniqueCount: number;
  min?: number;
  max?: number;
  mean?: number;
  median?: number;
  stdDev?: number;
  sum?: number;
  topValues?: Array<{ value: string; count: number }>;
}

export interface DatasetAnalysis {
  rowCount: number;
  columnCount: number;
  duplicateRows: number;
  missingCells: number;
  headers: string[];
  previewRows: string[][];
  columns: ColumnProfile[];
}
