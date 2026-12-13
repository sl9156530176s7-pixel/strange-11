export type AIProviderId = 'gemini' | 'openai' | 'compat' | 'local';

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

export interface ProviderStatus {
  id: AIProviderId;
  name: string;
  configured: boolean;
  envHint: string;
  description: string;
  capabilities: string[];
}

export interface ModelInfo {
  id: string;
  provider: AIProviderId;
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

export interface ChatAttachmentInput {
  name: string;
  mimeType: string;
  base64Data?: string;
  extractedText?: string;
}

export interface ChatTurnInput {
  role: 'user' | 'assistant';
  content: string;
  attachments?: ChatAttachmentInput[];
}

export interface GroundingSource {
  title: string;
  uri: string;
  origin: 'live_web' | 'url_context' | 'document';
}

export interface AICompletionRequest {
  messages: ChatTurnInput[];
  systemInstruction?: string;
  mode?: AIModeId;
  provider?: AIProviderId | 'auto';
  model?: string;
  useWebSearch?: boolean;
  urlsToRead?: string[];
  enableWorkspaceTools?: boolean;
  userId?: string;
  feature?: string;
  responseMimeType?: string;
  responseSchema?: unknown;
  signal?: AbortSignal;
}

export interface AICompletionResult {
  text: string;
  modelUsed: string;
  providerUsed: AIProviderId;
  sources: GroundingSource[];
  liveGrounded: boolean;
  toolEvents?: Array<{ name: string; summary: string }>;
}
