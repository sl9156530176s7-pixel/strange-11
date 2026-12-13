import { GoogleGenAI, ThinkingLevel, type Content, type Part } from '@google/genai';
import { AICompletionRequest, AICompletionResult, GroundingSource } from './types.ts';
import { isGeminiConfigured } from './providerRegistry.ts';
import { executeWorkspaceToolCall, WORKSPACE_FUNCTION_DECLARATIONS } from './workspaceTools.ts';

let sharedAi: GoogleGenAI | null = null;
let sharedTtsAi: GoogleGenAI | null = null;

function getGeminiClient(): GoogleGenAI {
  if (!isGeminiConfigured()) {
    throw new Error('Google Gemini is not configured. Add GEMINI_API_KEY in server environment secrets.');
  }
  if (!sharedAi) {
    sharedAi = new GoogleGenAI({
      apiKey: process.env.GEMINI_API_KEY,
      httpOptions: {
        headers: { 'User-Agent': 'aistudio-build' },
      },
    });
  }
  return sharedAi;
}

function getTtsGeminiClient(): GoogleGenAI {
  if (!isGeminiConfigured()) {
    throw new Error('Google Gemini is not configured. Add GEMINI_API_KEY in server environment secrets.');
  }
  if (!sharedTtsAi) {
    sharedTtsAi = new GoogleGenAI({
      apiKey: process.env.GEMINI_API_KEY,
      apiVersion: 'v1beta',
      httpOptions: {
        headers: { 'User-Agent': 'aistudio-build' },
      },
    });
  }
  return sharedTtsAi;
}

function buildGeminiContents(req: AICompletionRequest): Content[] {
  const contents: Content[] = [];
  for (const msg of req.messages) {
    const parts: Part[] = [];
    if (msg.attachments && msg.attachments.length > 0) {
      for (const att of msg.attachments) {
        if (
          att.base64Data &&
          (att.mimeType.startsWith('image/') ||
            att.mimeType === 'application/pdf' ||
            att.mimeType.startsWith('audio/'))
        ) {
          parts.push({
            inlineData: {
              mimeType: att.mimeType,
              data: att.base64Data,
            },
          });
        } else if (att.extractedText) {
          parts.push({
            text: `[Attached File: ${att.name}]\n${att.extractedText.slice(0, 24000)}`,
          });
        }
      }
    }
    if (msg.content.trim()) {
      parts.push({ text: msg.content });
    }
    if (parts.length > 0) {
      contents.push({
        role: msg.role === 'assistant' ? 'model' : 'user',
        parts,
      });
    }
  }
  return contents;
}

function buildGeminiConfig(req: AICompletionRequest, model: string) {
  const config: Record<string, unknown> = {};
  if (req.systemInstruction) {
    config.systemInstruction = req.systemInstruction;
  }

  // Thinking configuration per gemini-api skill rules
  if (model === 'gemini-3.5-flash-lite') {
    config.thinkingConfig = { thinkingLevel: ThinkingLevel.MINIMAL };
  } else if (model === 'gemini-4-hydrogen' || model === 'gemini-4-neon') {
    if (req.mode === 'fast') {
      config.thinkingConfig = { thinkingLevel: ThinkingLevel.LOW };
    } else if (req.mode === 'reasoning' || req.mode === 'coding') {
      config.thinkingConfig = { thinkingLevel: ThinkingLevel.HIGH };
    }
  } else if (model === 'gemini-4-carbon' || model === 'gemini-4-argon') {
    config.thinkingConfig = { thinkingLevel: ThinkingLevel.MEDIUM };
  }

  if (req.responseMimeType) {
    config.responseMimeType = req.responseMimeType;
  }
  if (req.responseSchema) {
    config.responseSchema = req.responseSchema;
  }

  const tools: Array<Record<string, unknown>> = [];
  let hasBuiltInTool = false;
  if (req.useWebSearch || req.mode === 'research') {
    tools.push({ googleSearch: {} });
    hasBuiltInTool = true;
  }
  if (req.urlsToRead && req.urlsToRead.length > 0) {
    tools.push({ urlContext: {} });
    hasBuiltInTool = true;
  }

  const allowWorkspaceTools =
    Boolean(req.enableWorkspaceTools && req.userId) && !req.responseMimeType && !req.responseSchema;
  if (allowWorkspaceTools) {
    tools.push({ functionDeclarations: WORKSPACE_FUNCTION_DECLARATIONS });
    if (hasBuiltInTool) {
      config.toolConfig = { includeServerSideToolInvocations: true };
    }
  }

  if (tools.length > 0) {
    config.tools = tools;
  }

  return config;
}

function extractGroundingSources(candidate: unknown): GroundingSource[] {
  const sources: GroundingSource[] = [];
  const seen = new Set<string>();
  const c = candidate as
    | {
        groundingMetadata?: {
          groundingChunks?: Array<{ web?: { uri?: string; title?: string } }>;
        };
      }
    | undefined;
  const chunks = c?.groundingMetadata?.groundingChunks || [];
  for (const chunk of chunks) {
    const uri = chunk.web?.uri;
    if (uri && !seen.has(uri)) {
      seen.add(uri);
      sources.push({
        title: chunk.web?.title || uri,
        uri,
        origin: 'live_web',
      });
    }
  }
  return sources;
}

export function formatGeminiError(err: unknown, model?: string): string {
  const raw = err instanceof Error ? err.message : String(err);
  if (/API_KEY_INVALID|API key not valid/i.test(raw)) {
    return 'Gemini API key is invalid or missing. Check GEMINI_API_KEY in Settings > Secrets.';
  }
  if (/PERMISSION_DENIED|403/i.test(raw)) {
    return `Access denied for model "${model || 'gemini'}". Ensure GEMINI_API_KEY has permission for this model.`;
  }
  if (/RESOURCE_EXHAUSTED|429|quota/i.test(raw)) {
    return `Gemini quota or tier limit reached for "${model || 'selected model'}". Upgrade to a paid API key in Settings > Secrets or switch to Gemini 4 Hydrogen.`;
  }
  if (/NOT_FOUND|404/i.test(raw)) {
    return `Model "${model || 'requested'}" was not found or is unavailable on this key.`;
  }
  return raw;
}

export async function geminiStreamChat(
  model: string,
  req: AICompletionRequest,
  onDelta: (chunkText: string) => void
): Promise<AICompletionResult> {
  const ai = getGeminiClient();
  const contents = buildGeminiContents(req);
  const config = buildGeminiConfig(req, model);

  let fullText = '';
  const sources: GroundingSource[] = [];
  const seenUris = new Set<string>();
  const toolEvents: Array<{ name: string; summary: string }> = [];

  try {
    const maxRounds = req.enableWorkspaceTools && req.userId ? 3 : 1;

    for (let round = 0; round < maxRounds; round++) {
      const stream = await ai.models.generateContentStream({
        model,
        contents,
        config,
      });

      const modelParts: Part[] = [];
      const pendingCalls: Array<{ id?: string; name: string; args: Record<string, unknown> }> = [];

      for await (const chunk of stream) {
        if (req.signal?.aborted) {
          break;
        }
        const delta = chunk.text || '';
        if (delta) {
          fullText += delta;
          onDelta(delta);
        }

        const candidateParts = chunk.candidates?.[0]?.content?.parts;
        if (Array.isArray(candidateParts) && candidateParts.length > 0) {
          for (const part of candidateParts) {
            modelParts.push(part);
            if (part.functionCall?.name) {
              pendingCalls.push({
                id: part.functionCall.id,
                name: part.functionCall.name,
                args: (part.functionCall.args as Record<string, unknown>) || {},
              });
            }
          }
        } else if (Array.isArray(chunk.functionCalls) && chunk.functionCalls.length > 0) {
          for (const fc of chunk.functionCalls) {
            if (fc.name) {
              modelParts.push({ functionCall: fc });
              pendingCalls.push({
                id: fc.id,
                name: fc.name,
                args: (fc.args as Record<string, unknown>) || {},
              });
            }
          }
        }

        const chunkSources = extractGroundingSources(chunk.candidates?.[0]);
        for (const s of chunkSources) {
          if (!seenUris.has(s.uri)) {
            seenUris.add(s.uri);
            sources.push(s);
          }
        }
      }

      if (pendingCalls.length === 0 || !req.userId || !req.enableWorkspaceTools || req.signal?.aborted) {
        break;
      }

      contents.push({
        role: 'model',
        parts: modelParts,
      });

      const responseParts: Part[] = pendingCalls.map((fc) => {
        const executed = executeWorkspaceToolCall(req.userId!, fc.name, fc.args);
        toolEvents.push({ name: fc.name, summary: executed.summary });
        return {
          functionResponse: {
            id: fc.id,
            name: fc.name,
            response: executed.result,
          },
        };
      });

      contents.push({
        role: 'user',
        parts: responseParts,
      });
    }

    return {
      text: fullText,
      modelUsed: model,
      providerUsed: 'gemini',
      sources,
      liveGrounded: sources.length > 0 || Boolean(req.useWebSearch || req.mode === 'research'),
      toolEvents: toolEvents.length > 0 ? toolEvents : undefined,
    };
  } catch (err) {
    throw new Error(formatGeminiError(err, model));
  }
}

export async function geminiGenerateText(
  model: string,
  req: AICompletionRequest
): Promise<AICompletionResult> {
  const ai = getGeminiClient();
  const contents = buildGeminiContents(req);
  const config = buildGeminiConfig(req, model);
  const toolEvents: Array<{ name: string; summary: string }> = [];

  try {
    const maxRounds = req.enableWorkspaceTools && req.userId ? 3 : 1;
    let lastResponse = await ai.models.generateContent({
      model,
      contents,
      config,
    });

    for (let round = 1; round < maxRounds; round++) {
      const fcs = lastResponse.functionCalls;
      const modelContent = lastResponse.candidates?.[0]?.content;
      if (!fcs || fcs.length === 0 || !modelContent || !req.userId || !req.enableWorkspaceTools) {
        break;
      }

      contents.push(modelContent);
      const responseParts: Part[] = fcs.map((fc) => {
        const executed = executeWorkspaceToolCall(
          req.userId!,
          fc.name || '',
          (fc.args as Record<string, unknown>) || {}
        );
        if (fc.name) toolEvents.push({ name: fc.name, summary: executed.summary });
        return {
          functionResponse: {
            id: fc.id,
            name: fc.name,
            response: executed.result,
          },
        };
      });
      contents.push({ role: 'user', parts: responseParts });

      lastResponse = await ai.models.generateContent({
        model,
        contents,
        config,
      });
    }

    const sources = extractGroundingSources(lastResponse.candidates?.[0]);
    return {
      text: lastResponse.text || '',
      modelUsed: model,
      providerUsed: 'gemini',
      sources,
      liveGrounded: sources.length > 0 || Boolean(req.useWebSearch || req.mode === 'research'),
      toolEvents: toolEvents.length > 0 ? toolEvents : undefined,
    };
  } catch (err) {
    throw new Error(formatGeminiError(err, model));
  }
}

export async function geminiGenerateOrEditImage(options: {
  prompt: string;
  model?: string;
  aspectRatio?: string;
  imageSize?: '1K' | '2K' | '4K';
  sourceImageBase64?: string;
  sourceImageMimeType?: string;
}): Promise<{ base64Data: string; mimeType: string; caption: string; modelUsed: string }> {
  const ai = getGeminiClient();
  const model =
    options.model === 'gemini-nano-banana-3' ? 'gemini-nano-banana-3' : 'gemini-3.1-flash-lite-image';

  const parts: Part[] = [];
  if (options.sourceImageBase64 && options.sourceImageMimeType) {
    parts.push({
      inlineData: {
        data: options.sourceImageBase64,
        mimeType: options.sourceImageMimeType,
      },
    });
  }
  parts.push({ text: options.prompt });

  const imageConfig: Record<string, string> = {
    aspectRatio: options.aspectRatio || '1:1',
  };
  if (model === 'gemini-nano-banana-3' && options.imageSize) {
    imageConfig.imageSize = options.imageSize;
  }

  try {
    const response = await ai.models.generateContent({
      model,
      contents: { parts },
      config: { imageConfig },
    });

    let base64Data = '';
    let mimeType = 'image/png';
    let caption = '';

    for (const part of response.candidates?.[0]?.content?.parts ?? []) {
      if (part.thought) continue;
      if (part.inlineData?.data && !base64Data) {
        base64Data = part.inlineData.data;
        mimeType = part.inlineData.mimeType || 'image/png';
      } else if (part.text) {
        caption += part.text;
      }
    }

    if (!base64Data) {
      throw new Error(caption || 'The image model returned text instead of an image. Try adjusting your prompt.');
    }

    return { base64Data, mimeType, caption: caption.trim(), modelUsed: model };
  } catch (err) {
    throw new Error(formatGeminiError(err, model));
  }
}

export async function geminiSynthesizeSpeech(options: {
  text: string;
  voiceName?: string;
  style?: string;
}): Promise<{ audioBase64: string; mimeType: string; modelUsed: string }> {
  const ttsAi = getTtsGeminiClient();
  const model = 'gemini-3.8-flash-lite-tts';
  const validVoices = new Set(['Puck', 'Charon', 'Kore', 'Fenrir', 'Zephyr']);
  const voiceName = options.voiceName && validVoices.has(options.voiceName) ? options.voiceName : 'Kore';

  try {
    const response = await ttsAi.models.generateContent({
      model,
      contents: [
        {
          role: 'user',
          parts: [
            {
              text: options.text.slice(0, 3500),
              speechMetadata: {
                style: options.style || 'Clear, warm, natural assistant voice',
              },
            },
          ],
        },
      ],
      config: {
        responseModalities: ['AUDIO'],
        speechConfig: {
          voiceConfig: {
            prebuiltVoiceConfig: { voiceName },
          },
        },
      },
    });

    const inline = response.candidates?.[0]?.content?.parts?.[0]?.inlineData;
    if (!inline?.data) {
      throw new Error('Speech service returned no audio data.');
    }

    return {
      audioBase64: inline.data,
      mimeType: inline.mimeType || 'audio/wav',
      modelUsed: model,
    };
  } catch (err) {
    throw new Error(formatGeminiError(err, model));
  }
}

export async function geminiTranscribeAudio(options: {
  audioBase64: string;
  mimeType: string;
  languageHint?: string;
}): Promise<{ text: string; modelUsed: string }> {
  const ai = getGeminiClient();
  const model = 'gemini-3.5-transcribe';
  const prompt = options.languageHint
    ? `Transcribe this audio accurately. Language hint: ${options.languageHint}. Output only the spoken transcript.`
    : 'Transcribe this audio accurately. Output only the spoken transcript.';

  try {
    const response = await ai.models.generateContent({
      model,
      contents: {
        parts: [
          {
            inlineData: {
              mimeType: options.mimeType,
              data: options.audioBase64,
            },
          },
          { text: prompt },
        ],
      },
    });

    return {
      text: (response.text || '').trim(),
      modelUsed: model,
    };
  } catch (err) {
    throw new Error(formatGeminiError(err, model));
  }
}
