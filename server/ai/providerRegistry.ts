import { AIModeId, AIProviderId, ModelInfo, ProviderStatus } from './types.ts';

export function isGeminiConfigured(): boolean {
  const key = process.env.GEMINI_API_KEY?.trim() || '';
  return Boolean(key && key !== 'MY_GEMINI_API_KEY' && key.length > 8);
}

export function isOpenAIConfigured(): boolean {
  const key = process.env.OPENAI_API_KEY?.trim() || '';
  return Boolean(key && key.length > 8);
}

export function isCompatConfigured(): boolean {
  return Boolean(
    process.env.COMPAT_AI_BASE_URL?.trim() &&
      process.env.COMPAT_AI_API_KEY?.trim() &&
      process.env.COMPAT_AI_MODEL?.trim()
  );
}

export function isLocalConfigured(): boolean {
  return Boolean(process.env.LOCAL_AI_BASE_URL?.trim() && process.env.LOCAL_AI_MODEL?.trim());
}

export function getProviderStatuses(): ProviderStatus[] {
  return [
    {
      id: 'gemini',
      name: 'Google Gemini',
      configured: isGeminiConfigured(),
      envHint: 'GEMINI_API_KEY',
      description: 'Official Google GenAI SDK with Gemini 4 & 3.x models, Google Search grounding, vision, image studio, and speech.',
      capabilities: ['Streaming Chat', 'Reasoning', 'Web Search Grounding', 'Vision & PDF', 'Image Generation', 'Voice TTS & STT'],
    },
    {
      id: 'openai',
      name: 'OpenAI',
      configured: isOpenAIConfigured(),
      envHint: 'OPENAI_API_KEY',
      description: 'Official OpenAI API for GPT-4o, o3-mini reasoning, vision analysis, and image generation.',
      capabilities: ['Streaming Chat', 'Reasoning', 'Coding', 'Vision', 'Image Generation'],
    },
    {
      id: 'compat',
      name: 'OpenAI-Compatible API',
      configured: isCompatConfigured(),
      envHint: 'COMPAT_AI_BASE_URL + COMPAT_AI_API_KEY + COMPAT_AI_MODEL',
      description: 'Modular endpoint for OpenRouter, Groq, Together, or any OpenAI-compatible provider.',
      capabilities: ['Streaming Chat', 'Custom Model Routing'],
    },
    {
      id: 'local',
      name: 'Local / Ollama Server',
      configured: isLocalConfigured(),
      envHint: 'LOCAL_AI_BASE_URL + LOCAL_AI_MODEL',
      description: 'Self-hosted OpenAI-compatible runtime such as Ollama, LM Studio, or vLLM.',
      capabilities: ['Local Private Inference', 'Offline LAN Models'],
    },
  ];
}

export function getModelCatalog(): ModelInfo[] {
  const geminiOn = isGeminiConfigured();
  const openaiOn = isOpenAIConfigured();
  const compatOn = isCompatConfigured();
  const localOn = isLocalConfigured();

  const list: ModelInfo[] = [
    {
      id: 'gemini-4-hydrogen',
      provider: 'gemini',
      label: 'Gemini 4 Hydrogen',
      category: 'Everyday & General',
      description: 'Fast, balanced Gemini 4 model for daily chat, research grounding, documents, and multimodal tasks.',
      configured: geminiOn,
      supportsStreaming: true,
      supportsVision: true,
      supportsSearchGrounding: true,
      contextWindow: '1M tokens',
    },
    {
      id: 'gemini-3.5-flash-lite',
      provider: 'gemini',
      label: 'Gemini 3.5 Flash Lite',
      category: 'Fast Mode',
      description: 'Ultra-low-latency model designed for rapid replies, instant summaries, and lightweight tasks.',
      configured: geminiOn,
      supportsStreaming: true,
      supportsVision: true,
      supportsSearchGrounding: true,
      contextWindow: '1M tokens',
    },
    {
      id: 'gemini-4-neon',
      provider: 'gemini',
      label: 'Gemini 4 Neon',
      category: 'Reasoning & Coding',
      description: 'High-capability reasoning model for complex software engineering, STEM proofs, and multi-step planning.',
      configured: geminiOn,
      supportsStreaming: true,
      supportsVision: true,
      supportsSearchGrounding: true,
      contextWindow: '1M tokens',
    },
    {
      id: 'gemini-4-carbon',
      provider: 'gemini',
      label: 'Gemini 4 Carbon',
      category: 'Deep Architecture',
      description: 'Maximum reasoning depth model for root-cause debugging, security auditing, and synthesis.',
      configured: geminiOn,
      supportsStreaming: true,
      supportsVision: true,
      supportsSearchGrounding: true,
      contextWindow: '1M tokens',
    },
    {
      id: 'gemini-3.1-flash-lite-image',
      provider: 'gemini',
      label: 'Gemini Flash Image',
      category: 'Image Studio',
      description: 'Fast image generation and natural-language photo editing model.',
      configured: geminiOn,
      supportsStreaming: false,
      supportsVision: true,
      supportsSearchGrounding: false,
      supportsImageGen: true,
      contextWindow: 'Multimodal',
    },
    {
      id: 'gemini-nano-banana-3',
      provider: 'gemini',
      label: 'Nano Banana 3 (HD)',
      category: 'Image Studio Pro',
      description: 'High-resolution 1K/2K/4K image synthesis with search grounding and transparency support.',
      configured: geminiOn,
      supportsStreaming: false,
      supportsVision: true,
      supportsSearchGrounding: true,
      supportsImageGen: true,
      contextWindow: 'Multimodal',
    },
    {
      id: 'gemini-3.8-flash-lite-tts',
      provider: 'gemini',
      label: 'Gemini 3.8 Flash TTS',
      category: 'Voice Synthesis',
      description: 'Natural multi-language neural Text-to-Speech supporting English, Hindi, and Marathi.',
      configured: geminiOn,
      supportsStreaming: true,
      supportsVision: false,
      supportsSearchGrounding: false,
      supportsSpeech: true,
      contextWindow: 'Audio',
    },
    {
      id: 'gpt-4o-mini',
      provider: 'openai',
      label: 'OpenAI GPT-4o mini',
      category: 'Everyday & Vision',
      description: 'Fast, cost-efficient OpenAI multimodal model.',
      configured: openaiOn,
      supportsStreaming: true,
      supportsVision: true,
      supportsSearchGrounding: false,
      contextWindow: '128K tokens',
    },
    {
      id: 'gpt-4o',
      provider: 'openai',
      label: 'OpenAI GPT-4o',
      category: 'Flagship Multimodal',
      description: 'General-purpose OpenAI reasoning, coding, and visual understanding model.',
      configured: openaiOn,
      supportsStreaming: true,
      supportsVision: true,
      supportsSearchGrounding: false,
      contextWindow: '128K tokens',
    },
    {
      id: 'o3-mini',
      provider: 'openai',
      label: 'OpenAI o3-mini',
      category: 'Reasoning',
      description: 'Dedicated OpenAI STEM and coding reasoning model.',
      configured: openaiOn,
      supportsStreaming: true,
      supportsVision: false,
      supportsSearchGrounding: false,
      contextWindow: '200K tokens',
    },
  ];

  if (compatOn && process.env.COMPAT_AI_MODEL) {
    list.push({
      id: process.env.COMPAT_AI_MODEL.trim(),
      provider: 'compat',
      label: `Compatible (${process.env.COMPAT_AI_MODEL.trim()})`,
      category: 'Custom Endpoint',
      description: `Connected via ${process.env.COMPAT_AI_BASE_URL}`,
      configured: true,
      supportsStreaming: true,
      supportsVision: false,
      supportsSearchGrounding: false,
      contextWindow: 'Custom',
    });
  }

  if (localOn && process.env.LOCAL_AI_MODEL) {
    list.push({
      id: process.env.LOCAL_AI_MODEL.trim(),
      provider: 'local',
      label: `Local (${process.env.LOCAL_AI_MODEL.trim()})`,
      category: 'Local Inference',
      description: `Self-hosted model at ${process.env.LOCAL_AI_BASE_URL}`,
      configured: true,
      supportsStreaming: true,
      supportsVision: false,
      supportsSearchGrounding: false,
      contextWindow: 'Local',
    });
  }

  return list;
}

export function resolveTargetModel(options: {
  provider?: AIProviderId | 'auto';
  model?: string;
  mode?: AIModeId;
  hasVision?: boolean;
  needsSearch?: boolean;
}): { provider: AIProviderId; model: string } {
  const catalog = getModelCatalog();
  const configuredModels = catalog.filter((m) => m.configured && !m.supportsImageGen && !m.supportsSpeech);

  if (configuredModels.length === 0) {
    throw new Error(
      'No AI provider API key is configured on the server. Set GEMINI_API_KEY or OPENAI_API_KEY in the server environment.'
    );
  }

  // Explicit model requested
  if (options.model && options.model !== 'auto') {
    const exact = configuredModels.find((m) => m.id === options.model);
    if (exact) {
      return { provider: exact.provider, model: exact.id };
    }
    // Check if the explicit model exists in catalog but is unconfigured
    const unconfigured = catalog.find((m) => m.id === options.model && !m.configured);
    if (unconfigured) {
      throw new Error(
        `Model "${unconfigured.label}" requires ${unconfigured.provider === 'openai' ? 'OPENAI_API_KEY' : 'GEMINI_API_KEY'} on the server.`
      );
    }
  }

  // Explicit provider requested
  if (options.provider && options.provider !== 'auto') {
    const providerModels = configuredModels.filter((m) => m.provider === options.provider);
    if (providerModels.length === 0) {
      throw new Error(`Provider "${options.provider}" is not configured on the server.`);
    }
    if (options.mode === 'fast') {
      const lite = providerModels.find((m) => m.id.includes('lite') || m.id.includes('mini'));
      if (lite) return { provider: lite.provider, model: lite.id };
    }
    return { provider: providerModels[0].provider, model: providerModels[0].id };
  }

  // Automatic intelligent routing based on mode & attachments
  const geminiModels = configuredModels.filter((m) => m.provider === 'gemini');
  const openaiModels = configuredModels.filter((m) => m.provider === 'openai');

  if (options.needsSearch && geminiModels.length > 0) {
    return { provider: 'gemini', model: 'gemini-4-hydrogen' };
  }

  if (options.mode === 'fast') {
    if (geminiModels.some((m) => m.id === 'gemini-3.5-flash-lite')) {
      return { provider: 'gemini', model: 'gemini-3.5-flash-lite' };
    }
    if (openaiModels.some((m) => m.id === 'gpt-4o-mini')) {
      return { provider: 'openai', model: 'gpt-4o-mini' };
    }
  }

  if (options.hasVision) {
    const visionModel = configuredModels.find((m) => m.supportsVision);
    if (visionModel) return { provider: visionModel.provider, model: visionModel.id };
  }

  // Primary reliable default for everyday, reasoning, coding, research, document
  if (geminiModels.some((m) => m.id === 'gemini-4-hydrogen')) {
    return { provider: 'gemini', model: 'gemini-4-hydrogen' };
  }
  if (openaiModels.some((m) => m.id === 'gpt-4o-mini')) {
    return { provider: 'openai', model: 'gpt-4o-mini' };
  }

  return { provider: configuredModels[0].provider, model: configuredModels[0].id };
}
