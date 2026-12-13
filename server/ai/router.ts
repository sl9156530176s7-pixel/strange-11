import {
  AICompletionRequest,
  AICompletionResult,
  AIModeId,
} from './types.ts';
import {
  isGeminiConfigured,
  isOpenAIConfigured,
  resolveTargetModel,
} from './providerRegistry.ts';
import {
  geminiGenerateOrEditImage,
  geminiGenerateText,
  geminiStreamChat,
  geminiSynthesizeSpeech,
  geminiTranscribeAudio,
} from './geminiProvider.ts';
import {
  openAIGenerateImage,
  openAIGenerateText,
  openAIStreamChat,
} from './openaiProvider.ts';
import { recordUsage } from '../services/usageService.ts';

function measurePromptChars(req: AICompletionRequest): number {
  let chars = (req.systemInstruction || '').length;
  for (const m of req.messages) {
    chars += (m.content || '').length;
  }
  return chars;
}

export function buildModeSystemInstruction(mode: AIModeId | undefined, extraInstruction?: string): string {
  const coreIdentity =
    'You are STRANGE 11 ("One AI. Multiple Intelligences. Unlimited Possibilities."), created by Soham Lokhande at STRANGE CREATION. Never invent facts, fake citations, or claim unverified capabilities.';

  const modeDirectives: Record<AIModeId, string> = {
    auto: 'Adapt clarity and depth naturally to the user request.',
    fast: 'Be concise, direct, and crystal clear with minimal preamble.',
    reasoning: 'Show structured step-by-step logical reasoning and verify assumptions carefully.',
    research: 'Prioritize verifiable facts, separate live web grounding from model knowledge, and list sources explicitly.',
    coding: 'Provide clean, production-grade code with edge-case handling, type safety, and clear explanations.',
    creative: 'Write with strong narrative clarity, originality, and polished structure.',
    learning: 'Teach progressively with clear intuition, examples, and check-in questions.',
    writing: 'Deliver polished, well-edited prose tailored to tone, audience, and clarity.',
    document: 'Analyze attached files carefully and reference exact page, slide, or section markers whenever possible.',
    vision: 'Inspect visual details accurately—read visible text, interpret charts/diagrams, and describe clearly.',
    data: 'Analyze tabular datasets, inspect columns, trends, outliers, and statistical metrics strictly from provided values.',
  };

  const directive = modeDirectives[mode || 'auto'] || modeDirectives.auto;
  return extraInstruction
    ? `${coreIdentity}\nMode directive: ${directive}\n\nWorkspace/User context:\n${extraInstruction}`
    : `${coreIdentity}\nMode directive: ${directive}`;
}

export async function streamChatCompletion(
  req: AICompletionRequest,
  onDelta: (chunk: string) => void
): Promise<AICompletionResult> {
  const hasVision = req.messages.some((m) =>
    m.attachments?.some((a) => a.mimeType.startsWith('image/') || a.mimeType === 'application/pdf')
  );
  const { provider, model } = resolveTargetModel({
    provider: req.provider,
    model: req.model,
    mode: req.mode,
    hasVision,
    needsSearch: req.useWebSearch || req.mode === 'research',
  });

  const systemInstruction = buildModeSystemInstruction(req.mode, req.systemInstruction);
  const enrichedReq: AICompletionRequest = { ...req, systemInstruction };
  const started = Date.now();
  const promptChars = measurePromptChars(enrichedReq);

  try {
    const result =
      provider === 'gemini'
        ? await geminiStreamChat(model, enrichedReq, onDelta)
        : await openAIStreamChat(provider, model, enrichedReq, onDelta);

    recordUsage({
      userId: req.userId,
      feature: req.feature || req.mode || 'chat',
      provider: result.providerUsed,
      model: result.modelUsed,
      promptChars,
      outputChars: result.text.length,
      latencyMs: Date.now() - started,
      status: 'ok',
    });
    return result;
  } catch (err) {
    recordUsage({
      userId: req.userId,
      feature: req.feature || req.mode || 'chat',
      provider,
      model,
      promptChars,
      outputChars: 0,
      latencyMs: Date.now() - started,
      status: 'error',
    });
    throw err;
  }
}

export async function generateTextCompletion(req: AICompletionRequest): Promise<AICompletionResult> {
  const hasVision = req.messages.some((m) =>
    m.attachments?.some((a) => a.mimeType.startsWith('image/') || a.mimeType === 'application/pdf')
  );
  const { provider, model } = resolveTargetModel({
    provider: req.provider,
    model: req.model,
    mode: req.mode,
    hasVision,
    needsSearch: req.useWebSearch || req.mode === 'research',
  });

  const systemInstruction = buildModeSystemInstruction(req.mode, req.systemInstruction);
  const enrichedReq: AICompletionRequest = { ...req, systemInstruction };
  const started = Date.now();
  const promptChars = measurePromptChars(enrichedReq);

  try {
    const result =
      provider === 'gemini'
        ? await geminiGenerateText(model, enrichedReq)
        : await openAIGenerateText(provider, model, enrichedReq);

    recordUsage({
      userId: req.userId,
      feature: req.feature || req.mode || 'text',
      provider: result.providerUsed,
      model: result.modelUsed,
      promptChars,
      outputChars: result.text.length,
      latencyMs: Date.now() - started,
      status: 'ok',
    });
    return result;
  } catch (err) {
    recordUsage({
      userId: req.userId,
      feature: req.feature || req.mode || 'text',
      provider,
      model,
      promptChars,
      outputChars: 0,
      latencyMs: Date.now() - started,
      status: 'error',
    });
    throw err;
  }
}

export async function generateImageAsset(options: {
  prompt: string;
  userId?: string;
  provider?: 'auto' | 'gemini' | 'openai';
  model?: string;
  aspectRatio?: string;
  imageSize?: '1K' | '2K' | '4K';
  sourceImageBase64?: string;
  sourceImageMimeType?: string;
}) {
  const preferOpenAI =
    options.provider === 'openai' || (!isGeminiConfigured() && isOpenAIConfigured());
  const started = Date.now();

  if (preferOpenAI) {
    if (options.sourceImageBase64) {
      throw new Error('Image editing requires Google Gemini image generation to be configured.');
    }
    const size =
      options.aspectRatio === '16:9' || options.aspectRatio === '21:9'
        ? '1792x1024'
        : options.aspectRatio === '9:16' || options.aspectRatio === '3:4'
          ? '1024x1792'
          : '1024x1024';
    const result = await openAIGenerateImage({ prompt: options.prompt, size });
    recordUsage({
      userId: options.userId,
      feature: 'creative',
      provider: 'openai',
      model: result.modelUsed,
      promptChars: options.prompt.length,
      outputChars: 1024,
      latencyMs: Date.now() - started,
    });
    return { ...result, providerUsed: 'openai' as const };
  }

  if (!isGeminiConfigured()) {
    throw new Error('No image generation provider configured. Add GEMINI_API_KEY or OPENAI_API_KEY on the server.');
  }

  const result = await geminiGenerateOrEditImage(options);
  recordUsage({
    userId: options.userId,
    feature: 'creative',
    provider: 'gemini',
    model: result.modelUsed,
    promptChars: options.prompt.length,
    outputChars: 1024,
    latencyMs: Date.now() - started,
  });
  return { ...result, providerUsed: 'gemini' as const };
}

export async function synthesizeSpeechAsset(options: {
  text: string;
  userId?: string;
  voiceName?: string;
  style?: string;
}) {
  const started = Date.now();
  const res = await geminiSynthesizeSpeech(options);
  recordUsage({
    userId: options.userId,
    feature: 'voice-tts',
    provider: 'gemini',
    model: res.modelUsed,
    promptChars: options.text.length,
    outputChars: options.text.length,
    latencyMs: Date.now() - started,
  });
  return res;
}

export async function transcribeAudioAsset(options: {
  audioBase64: string;
  mimeType: string;
  userId?: string;
  languageHint?: string;
}) {
  const started = Date.now();
  const res = await geminiTranscribeAudio(options);
  recordUsage({
    userId: options.userId,
    feature: 'voice-stt',
    provider: 'gemini',
    model: res.modelUsed,
    promptChars: 200,
    outputChars: res.text.length,
    latencyMs: Date.now() - started,
  });
  return res;
}
