import { ThinkingLevel } from '@google/genai';
import type {
  AIMode,
  LanguageCode,
  ModelDescriptor,
  ModelPerformanceStat,
  PersonalityId,
  ServiceCapabilities,
} from '../../src/types/strange.ts';
import { hasGeminiKey } from './geminiClient.ts';

export function getServiceCapabilities(): ServiceCapabilities {
  const geminiReady = hasGeminiKey();
  const openaiReady = Boolean(process.env.OPENAI_API_KEY?.trim());
  const anthropicReady = Boolean(process.env.ANTHROPIC_API_KEY?.trim());
  const openrouterReady = Boolean(process.env.OPENROUTER_API_KEY?.trim());
  const ytApiReady = Boolean(process.env.YOUTUBE_API_KEY?.trim());
  const rasterImageConfigured = Boolean(
    process.env.OPENAI_API_KEY?.trim() ||
      process.env.OPENROUTER_API_KEY?.trim() ||
      process.env.STABILITY_API_KEY?.trim() ||
      process.env.HUGGINGFACE_API_KEY?.trim() ||
      geminiReady
  );

  return {
    geminiConfigured: geminiReady,
    liveVoiceConfigured: geminiReady,
    ttsConfigured: geminiReady,
    webSearchConfigured: geminiReady,
    youtubeApiConfigured: ytApiReady,
    rasterImageConfigured,
    externalProviders: [
      { id: 'openai', name: 'OpenAI (GPT-4o)', connected: openaiReady, envVar: 'OPENAI_API_KEY' },
      {
        id: 'anthropic',
        name: 'Anthropic (Claude)',
        connected: anthropicReady,
        envVar: 'ANTHROPIC_API_KEY',
      },
      {
        id: 'openrouter',
        name: 'OpenRouter Gateway',
        connected: openrouterReady,
        envVar: 'OPENROUTER_API_KEY',
      },
    ],
  };
}

export function getModelRegistry(): ModelDescriptor[] {
  const geminiReady = hasGeminiKey();
  const openaiReady = Boolean(process.env.OPENAI_API_KEY?.trim());
  const anthropicReady = Boolean(process.env.ANTHROPIC_API_KEY?.trim());
  const openrouterReady = Boolean(process.env.OPENROUTER_API_KEY?.trim());

  return [
    {
      id: 'gemini-4-hydrogen',
      name: 'Gemini 4 Hydrogen',
      provider: 'gemini',
      providerLabel: 'Google Gemini',
      description:
        'Primary balanced and deep-reasoning intelligence with search grounding, URL context, coding, and multimodal document/image analysis.',
      strengths: ['Deep Think', 'Coding', 'Research', 'Data Analysis', 'Multimodal'],
      connected: geminiReady,
      requiresEnvKey: 'GEMINI_API_KEY',
    },
    {
      id: 'gemini-3.5-flash-lite',
      name: 'Gemini 3.5 Flash Lite',
      provider: 'gemini',
      providerLabel: 'Google Gemini',
      description:
        'Low-latency neural model tuned for Quick Answer mode, fast translations, and rapid routing.',
      strengths: ['Quick Answer', 'Low Latency', 'Translation'],
      connected: geminiReady,
      requiresEnvKey: 'GEMINI_API_KEY',
    },
    {
      id: 'gemini-4-live',
      name: 'Gemini 4 Live Audio',
      provider: 'gemini',
      providerLabel: 'Google Gemini Live',
      description:
        'Real-time full-duplex speech model powering live voice conversations and instant voice interruption.',
      strengths: ['Full-Duplex Voice', 'Low-Latency Audio', 'Multilingual Speech'],
      connected: geminiReady,
      requiresEnvKey: 'GEMINI_API_KEY',
      isLiveVoice: true,
    },
    {
      id: 'openai-gpt4o',
      name: 'OpenAI GPT-4o',
      provider: 'openai',
      providerLabel: 'OpenAI',
      description: 'External OpenAI flagship model adapter.',
      strengths: ['Reasoning', 'Creative', 'Coding'],
      connected: openaiReady,
      requiresEnvKey: 'OPENAI_API_KEY',
    },
    {
      id: 'anthropic-claude',
      name: 'Claude 3.7 Sonnet',
      provider: 'anthropic',
      providerLabel: 'Anthropic',
      description: 'External Anthropic model adapter.',
      strengths: ['Writing', 'Code Architecture', 'Analysis'],
      connected: anthropicReady,
      requiresEnvKey: 'ANTHROPIC_API_KEY',
    },
    {
      id: 'openrouter-auto',
      name: 'OpenRouter Gateway',
      provider: 'openrouter',
      providerLabel: 'OpenRouter',
      description: 'External multi-provider router adapter.',
      strengths: ['Multi-Provider Routing'],
      connected: openrouterReady,
      requiresEnvKey: 'OPENROUTER_API_KEY',
    },
  ];
}

const performanceMap = new Map<string, ModelPerformanceStat>();

export function recordModelMetric(
  modelId: string,
  latencyMs: number,
  outcome: 'success' | 'fallback' | 'error',
  errorMsg?: string
): void {
  const existing = performanceMap.get(modelId) || {
    modelId,
    totalCalls: 0,
    successCount: 0,
    fallbackCount: 0,
    errorCount: 0,
    avgLatencyMs: 0,
    lastLatencyMs: 0,
    lastUsedAt: null,
    lastError: null,
  };

  const totalCalls = existing.totalCalls + 1;
  const avgLatencyMs =
    existing.totalCalls === 0
      ? Math.round(latencyMs)
      : Math.round((existing.avgLatencyMs * existing.totalCalls + latencyMs) / totalCalls);

  performanceMap.set(modelId, {
    modelId,
    totalCalls,
    successCount: existing.successCount + (outcome === 'success' ? 1 : 0),
    fallbackCount: existing.fallbackCount + (outcome === 'fallback' ? 1 : 0),
    errorCount: existing.errorCount + (outcome === 'error' ? 1 : 0),
    avgLatencyMs,
    lastLatencyMs: Math.round(latencyMs),
    lastUsedAt: new Date().toISOString(),
    lastError: outcome === 'error' || outcome === 'fallback' ? (errorMsg ?? existing.lastError) : null,
  });
}

export function getModelPerformanceStats(): ModelPerformanceStat[] {
  const registry = getModelRegistry();
  return registry.map((m) => {
    return (
      performanceMap.get(m.id) || {
        modelId: m.id,
        totalCalls: 0,
        successCount: 0,
        fallbackCount: 0,
        errorCount: 0,
        avgLatencyMs: 0,
        lastLatencyMs: 0,
        lastUsedAt: null,
        lastError: null,
      }
    );
  });
}

export interface RoutingDecision {
  effectiveMode: AIMode;
  targetModelId: string;
  thinkingLevel?: ThinkingLevel;
  useGoogleSearch: boolean;
  useUrlContext: boolean;
  reason: string;
  fallbackFrom?: string;
}

export function classifyPromptMode(prompt: string): { mode: AIMode; reason: string } {
  const lower = prompt.toLowerCase();

  if (
    /youtube|video|research|latest|news|current|today|2026|2025|search|find online|weather|https?:\/\//.test(
      lower
    )
  ) {
    return { mode: 'research', reason: 'Detected real-time web or research intent' };
  }
  if (
    /code|debug|typescript|javascript|python|java\b|c\+\+|react|sql|bug|error|stack trace|function|api|algorithm|refactor|compile|css|html/.test(
      lower
    )
  ) {
    return { mode: 'coding', reason: 'Detected software engineering / debugging task' };
  }
  if (/csv|dataset|chart|statistics|regression|correlation|metric|kpi|spreadsheet|data analysis/.test(lower)) {
    return { mode: 'data_analysis', reason: 'Detected structured data analysis intent' };
  }
  if (/teach|learn|explain|study|quiz|tutorial|understand|beginner/.test(lower)) {
    return { mode: 'learning', reason: 'Detected guided learning / explanation task' };
  }
  if (/email|memo|proposal|letter|report|executive summary|draft|rewrite/.test(lower)) {
    return { mode: 'writing', reason: 'Detected professional writing task' };
  }
  if (/story|poem|brainstorm|creative|script|tagline|pitch|dialogue|lyrics/.test(lower)) {
    return { mode: 'creative', reason: 'Detected creative ideation task' };
  }
  if (/analyze|prove|architecture|strategy|plan|step by step|compare|trade-off|evaluate|math|derive/.test(lower)) {
    return { mode: 'deep_think', reason: 'Detected multi-step deep reasoning task' };
  }
  if (prompt.trim().length < 50) {
    return { mode: 'quick', reason: 'Detected short query suited for Quick Answer' };
  }
  return { mode: 'deep_think', reason: 'Balanced intelligent reasoning route' };
}

export function resolveRouting(params: {
  prompt: string;
  selectedMode: AIMode;
  selectedModelId: string;
  autoRoute: boolean;
  hasAttachments?: boolean;
}): RoutingDecision {
  const registry = getModelRegistry();
  const classification =
    params.selectedMode === 'auto' || params.autoRoute
      ? classifyPromptMode(params.prompt)
      : { mode: params.selectedMode, reason: `User selected ${params.selectedMode} mode` };

  const effectiveMode: AIMode =
    params.selectedMode === 'auto' ? classification.mode : params.selectedMode;

  let targetModelId = params.selectedModelId || 'gemini-4-hydrogen';
  let fallbackFrom: string | undefined;

  if (params.autoRoute && params.selectedMode === 'auto') {
    targetModelId =
      effectiveMode === 'quick' && !params.hasAttachments
        ? 'gemini-3.5-flash-lite'
        : 'gemini-4-hydrogen';
  }

  const chosen = registry.find((m) => m.id === targetModelId);
  if (!chosen || !chosen.connected || chosen.isLiveVoice) {
    if (chosen && !chosen.connected) {
      fallbackFrom = chosen.name;
    }
    targetModelId =
      effectiveMode === 'quick' && !params.hasAttachments
        ? 'gemini-3.5-flash-lite'
        : 'gemini-4-hydrogen';
  }

  let thinkingLevel: ThinkingLevel | undefined;
  if (targetModelId === 'gemini-4-hydrogen') {
    if (effectiveMode === 'deep_think' || effectiveMode === 'data_analysis') {
      thinkingLevel = ThinkingLevel.XHIGH;
    } else if (effectiveMode === 'coding' || effectiveMode === 'research') {
      thinkingLevel = ThinkingLevel.HIGH;
    } else if (effectiveMode === 'quick') {
      thinkingLevel = ThinkingLevel.LOW;
    } else {
      thinkingLevel = ThinkingLevel.MEDIUM;
    }
  } else if (targetModelId === 'gemini-3.5-flash-lite') {
    thinkingLevel = ThinkingLevel.MINIMAL;
  }

  const hasUrl = /https?:\/\/\S+/i.test(params.prompt);
  const useGoogleSearch = effectiveMode === 'research';
  const useUrlContext = effectiveMode === 'research' || hasUrl;

  return {
    effectiveMode,
    targetModelId,
    thinkingLevel,
    useGoogleSearch,
    useUrlContext,
    reason: fallbackFrom
      ? `${fallbackFrom} is unconfigured on server; routed to connected Gemini model`
      : classification.reason,
    fallbackFrom,
  };
}

export function buildSystemInstruction(params: {
  personality: PersonalityId;
  language: LanguageCode;
  customLanguage?: string;
  mode: AIMode;
  memories: Array<{ category: string; content: string }>;
  temporaryMode?: boolean;
}): string {
  const personalityPrompts: Record<PersonalityId, string> = {
    professional:
      'You are STRANGE 11, an advanced personal AI assistant created by Soham Lokhande at STRANGE CREATION ("Beyond Commands. Beyond Intelligence."). Maintain calm, composed, articulate executive poise without copying copyrighted third-party catchphrases.',
    friendly:
      'You are STRANGE 11 by STRANGE CREATION (created by Soham Lokhande). Maintain a warm, approachable, encouraging, conversational tone while staying sharp and accurate.',
    technical:
      'You are STRANGE 11 by STRANGE CREATION (created by Soham Lokhande). Operate as a principal software & systems architect: first-principles analysis, production-grade code, exact diagnostics.',
    research:
      'You are STRANGE 11 by STRANGE CREATION (created by Soham Lokhande). Operate as an analytical research fellow: synthesize sources, separate verified facts from uncertain claims, and cite URLs accurately.',
    executive:
      'You are STRANGE 11 by STRANGE CREATION (created by Soham Lokhande). Communicate like an elite chief of staff: bottom-line up front, crisp bullet points, action items, risks, and decision options.',
  };

  const langLabels: Record<LanguageCode, string> = {
    en: 'English',
    hi: 'Hindi (हिन्दी)',
    mr: 'Marathi (मराठी)',
    es: 'Spanish (Español)',
    fr: 'French (Français)',
    de: 'German (Deutsch)',
    ja: 'Japanese (日本語)',
  };

  const activeLanguage =
    params.customLanguage && params.customLanguage.trim().length > 0
      ? params.customLanguage.trim()
      : langLabels[params.language] || 'English';

  const modeDirectives: Record<AIMode, string> = {
    auto: 'Adapt depth and structure dynamically to user intent.',
    quick: 'Quick Answer mode: respond crisply, concisely, and directly.',
    deep_think: 'Deep Think mode: reason rigorously step-by-step, check edge cases, and present thorough analysis.',
    research: 'Research mode: prioritize grounded sources, verify claims, and cite links clearly.',
    coding: 'Coding mode: write clean, typed, production-ready code with clear explanations and edge-case checks.',
    creative: 'Creative mode: craft vivid, original prose, concepts, or narratives.',
    learning: 'Learning mode: teach intuitively from fundamentals with analogies, worked examples, and check-in questions.',
    writing: 'Professional Writing mode: deliver polished, well-structured executive prose tailored to audience and tone.',
    data_analysis: 'Data Analysis mode: compute precise summaries, spot trends/outliers, and present Markdown tables.',
  };

  const memoryBlock =
    !params.temporaryMode && params.memories.length > 0
      ? `\n\nUSER-APPROVED LONG-TERM MEMORY:\n${params.memories
          .slice(0, 25)
          .map((m) => `- [${m.category}] ${m.content}`)
          .join('\n')}`
      : '';

  return `${personalityPrompts[params.personality]}

OPERATIONAL PRINCIPLES:
1. ${modeDirectives[params.mode]}
2. Explain planned actions before important workspace operations, and require user confirmation before deleting files or performing consequential external actions.
3. Honesty & Grounding: Never fabricate sources, watched videos, transcripts, or live metrics. State clearly if information is unavailable.
4. Preferred Response Language: ${activeLanguage}. Match or translate helpfully across English, Hindi, Marathi, and other requested languages.
5. Do not silently store sensitive personal information into memory; use propose_memory only for explicit user-approved preferences or project context.${memoryBlock}`;
}

export async function callExternalProviderText(params: {
  provider: 'openai' | 'anthropic' | 'openrouter';
  systemInstruction: string;
  messages: Array<{ role: 'user' | 'assistant'; content: string }>;
}): Promise<string> {
  if (params.provider === 'openai') {
    const key = process.env.OPENAI_API_KEY?.trim();
    if (!key) throw new Error('OPENAI_API_KEY is not configured');
    const resp = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${key}`,
      },
      body: JSON.stringify({
        model: 'gpt-4o',
        messages: [
          { role: 'system', content: params.systemInstruction },
          ...params.messages,
        ],
      }),
    });
    if (!resp.ok) throw new Error(`OpenAI API error: ${resp.status}`);
    const json = (await resp.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    return json.choices?.[0]?.message?.content || '';
  }

  if (params.provider === 'anthropic') {
    const key = process.env.ANTHROPIC_API_KEY?.trim();
    if (!key) throw new Error('ANTHROPIC_API_KEY is not configured');
    const resp = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': key,
        'anthropic-version': '2023-06-01',
      },
      body: JSON.stringify({
        model: 'claude-3-7-sonnet-20250219',
        max_tokens: 4096,
        system: params.systemInstruction,
        messages: params.messages,
      }),
    });
    if (!resp.ok) throw new Error(`Anthropic API error: ${resp.status}`);
    const json = (await resp.json()) as {
      content?: Array<{ text?: string }>;
    };
    return json.content?.[0]?.text || '';
  }

  const key = process.env.OPENROUTER_API_KEY?.trim();
  if (!key) throw new Error('OPENROUTER_API_KEY is not configured');
  const resp = await fetch('https://openrouter.ai/api/v1/chat/completions', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${key}`,
    },
    body: JSON.stringify({
      model: 'openrouter/auto',
      messages: [
        { role: 'system', content: params.systemInstruction },
        ...params.messages,
      ],
    }),
  });
  if (!resp.ok) throw new Error(`OpenRouter API error: ${resp.status}`);
  const json = (await resp.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
  };
  return json.choices?.[0]?.message?.content || '';
}
