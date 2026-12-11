import type {
  GeminiVoiceId,
  VoiceCatalogPayload,
  VoiceDescriptor,
  VoiceProfileDescriptor,
  VoiceProfileId,
  VoiceStyleId,
  VoiceUsageStats,
} from '../../src/types/strange.ts';
import { hasGeminiKey } from './geminiClient.ts';

export const DEFAULT_EXECUTIVE_INSTRUCTION =
  'Speak in professional Indian English with a confident, intelligent, warm and expressive executive-assistant delivery. Use natural pronunciation, clear articulation, moderate conversational pacing and appropriate emphasis. Sound composed, helpful and sophisticated. Avoid exaggerated emotion and robotic delivery.';

export const DEFAULT_VOICE_PREVIEW_TEXT =
  'Good morning. I am STRANGE 11, your personal AI assistant. All systems are ready. How may I assist you today?';

export const SUPPORTED_GEMINI_VOICES: ReadonlyArray<{
  id: GeminiVoiceId;
  name: string;
  genderLabel: string;
  toneSummary: string;
}> = [
  {
    id: 'Zephyr',
    name: 'Zephyr',
    genderLabel: 'Balanced Mid-Range',
    toneSummary: 'Composed, warm, executive-assistant poise and articulate cadence',
  },
  {
    id: 'Charon',
    name: 'Charon',
    genderLabel: 'Deep Baritone',
    toneSummary: 'Authoritative, grounded, resonant boardroom clarity',
  },
  {
    id: 'Kore',
    name: 'Kore',
    genderLabel: 'Warm & Expressive',
    toneSummary: 'Natural conversational warmth with crisp syllable articulation',
  },
  {
    id: 'Puck',
    name: 'Puck',
    genderLabel: 'Bright & Energetic',
    toneSummary: 'Upbeat, crisp, dynamic delivery suited for active briefings',
  },
  {
    id: 'Fenrir',
    name: 'Fenrir',
    genderLabel: 'Direct & Neutral',
    toneSummary: 'Clean, technical, concise informational focus',
  },
];

export const VOICE_PROFILES: VoiceProfileDescriptor[] = [
  {
    id: 'executive',
    label: 'Executive',
    subtitle: 'Indian English · Expressive & Composed',
    mappedVoiceId: 'Zephyr',
    defaultAccent: 'en-IN',
    defaultStyle: 'expressive',
    recommendedModel: 'gemini-3.8-flash-lite-tts',
    instruction: DEFAULT_EXECUTIVE_INSTRUCTION,
  },
  {
    id: 'professional',
    label: 'Professional',
    subtitle: 'Crisp corporate clarity & poise',
    mappedVoiceId: 'Charon',
    defaultAccent: 'en-IN',
    defaultStyle: 'composed',
    recommendedModel: 'gemini-3.8-flash-lite-tts',
    instruction:
      'Speak with polished professional poise, steady pacing, clear emphasis on key terms, and respectful authority.',
  },
  {
    id: 'british',
    label: 'British English',
    subtitle: 'Refined UK articulation preference',
    mappedVoiceId: 'Zephyr',
    defaultAccent: 'en-GB',
    defaultStyle: 'composed',
    recommendedModel: 'gemini-3.8-flash-lite-tts',
    instruction:
      'Speak in natural, refined British English with crisp consonant precision, poised cadence, and understated elegance.',
  },
  {
    id: 'american',
    label: 'American English',
    subtitle: 'Warm General US conversational tone',
    mappedVoiceId: 'Kore',
    defaultAccent: 'en-US',
    defaultStyle: 'conversational',
    recommendedModel: 'gemini-3.8-flash-lite-tts',
    instruction:
      'Speak in natural General American English with warm, clear, approachable conversational flow.',
  },
  {
    id: 'indian',
    label: 'Indian English',
    subtitle: 'Natural en-IN cadence & articulation',
    mappedVoiceId: 'Kore',
    defaultAccent: 'en-IN',
    defaultStyle: 'expressive',
    recommendedModel: 'gemini-3.8-flash-lite-tts',
    instruction:
      'Speak in natural, warm Indian English with authentic regional rhythm, clear syllable enunciation, and poised intelligence.',
  },
  {
    id: 'calm',
    label: 'Calm',
    subtitle: 'Unhurried, reassuring & steady',
    mappedVoiceId: 'Zephyr',
    defaultAccent: 'en-IN',
    defaultStyle: 'composed',
    recommendedModel: 'gemini-3.8-flash-lite-tts',
    instruction:
      'Speak gently and calmly with unhurried phrasing, smooth natural pauses, and steady reassuring warmth.',
  },
  {
    id: 'deep',
    label: 'Deep',
    subtitle: 'Grounded resonant baritone presence',
    mappedVoiceId: 'Charon',
    defaultAccent: 'en-IN',
    defaultStyle: 'analytical',
    recommendedModel: 'gemini-3.8-flash-lite-tts',
    instruction:
      'Speak with a deep, rich, measured baritone presence, deliberate pacing, and commanding clarity.',
  },
  {
    id: 'energetic',
    label: 'Energetic',
    subtitle: 'Upbeat, crisp & engaging',
    mappedVoiceId: 'Puck',
    defaultAccent: 'en-IN',
    defaultStyle: 'energetic',
    recommendedModel: 'gemini-3.8-flash-tts',
    instruction:
      'Speak with lively, bright, engaging enthusiasm and crisp clarity while staying articulate and intelligent.',
  },
  {
    id: 'neutral',
    label: 'Neutral',
    subtitle: 'Balanced, factual & direct',
    mappedVoiceId: 'Fenrir',
    defaultAccent: 'neutral',
    defaultStyle: 'analytical',
    recommendedModel: 'gemini-3.8-flash-lite-tts',
    instruction:
      'Speak in a clean, neutral, balanced informational voice without vocal dramatization.',
  },
];

const voiceVerificationState = new Map<
  GeminiVoiceId,
  { verified: boolean; lastTestedAt: string | null; lastLatencyMs: number | null; lastError: string | null }
>();

const usageStats: VoiceUsageStats = {
  totalRequests: 0,
  successCount: 0,
  errorCount: 0,
  cancelledCount: 0,
  avgLatencyMs: 0,
  lastLatencyMs: null,
  lastUsedAt: null,
  lastError: null,
  verifiedConnected: false,
};

export function isSupportedGeminiVoice(voice: string): voice is GeminiVoiceId {
  return SUPPORTED_GEMINI_VOICES.some((v) => v.id === voice);
}

export function recordVoiceMetric(params: {
  voiceId: GeminiVoiceId;
  outcome: 'success' | 'error' | 'cancelled';
  latencyMs: number;
  errorMsg?: string;
}): void {
  const now = new Date().toISOString();
  usageStats.totalRequests += 1;
  usageStats.lastUsedAt = now;

  if (params.outcome === 'success') {
    const prevTotalSuccess = usageStats.successCount;
    usageStats.successCount += 1;
    usageStats.lastLatencyMs = Math.round(params.latencyMs);
    usageStats.avgLatencyMs =
      prevTotalSuccess === 0
        ? Math.round(params.latencyMs)
        : Math.round((usageStats.avgLatencyMs * prevTotalSuccess + params.latencyMs) / usageStats.successCount);
    usageStats.lastError = null;
    usageStats.verifiedConnected = true;

    voiceVerificationState.set(params.voiceId, {
      verified: true,
      lastTestedAt: now,
      lastLatencyMs: Math.round(params.latencyMs),
      lastError: null,
    });
  } else if (params.outcome === 'cancelled') {
    usageStats.cancelledCount += 1;
  } else {
    usageStats.errorCount += 1;
    usageStats.lastError = params.errorMsg || 'TTS generation failed';
    const prev = voiceVerificationState.get(params.voiceId);
    voiceVerificationState.set(params.voiceId, {
      verified: prev?.verified || false,
      lastTestedAt: now,
      lastLatencyMs: prev?.lastLatencyMs ?? null,
      lastError: params.errorMsg || 'TTS generation failed',
    });
  }
}

export function buildSpeechStyleDirective(params: {
  profileId?: VoiceProfileId;
  language?: string;
  accent?: string;
  style?: VoiceStyleId;
  speed?: number;
  pitch?: number;
  pronunciationHints?: string;
  customStyle?: string;
}): { styleMetadata: string; normalizedTextPrefix?: string; modelId: 'gemini-3.8-flash-lite-tts' | 'gemini-3.8-flash-tts' } {
  const profile =
    VOICE_PROFILES.find((p) => p.id === params.profileId) || VOICE_PROFILES[0];

  const accentLabels: Record<string, string> = {
    'en-IN': 'professional Indian English',
    'en-GB': 'refined British English',
    'en-US': 'natural General American English',
    'hi-IN': 'natural Hindi',
    'mr-IN': 'natural Marathi',
    neutral: 'clear international English',
  };

  const styleLabels: Record<VoiceStyleId, string> = {
    expressive: 'warm, expressive, articulate executive delivery with natural emphasis',
    composed: 'calm, composed, measured and steady delivery',
    conversational: 'friendly, natural conversational cadence',
    analytical: 'crisp, precise, structured informational articulation',
    energetic: 'upbeat, vibrant, dynamic and engaging delivery',
  };

  const langLabel =
    accentLabels[params.accent || params.language || 'en-IN'] ||
    accentLabels[params.language || 'en-IN'] ||
    'professional Indian English';

  const styleCue = styleLabels[params.style || profile.defaultStyle] || styleLabels.expressive;
  const speed = typeof params.speed === 'number' ? params.speed : 1.0;
  const paceCue =
    speed <= 0.85
      ? 'deliberate unhurried pace'
      : speed >= 1.2
        ? 'brisk crisp pace'
        : 'moderate conversational pacing';

  const pitch = typeof params.pitch === 'number' ? params.pitch : 1.0;
  const pitchCue =
    pitch <= 0.9
      ? 'slightly deeper resonant register'
      : pitch >= 1.1
        ? 'slightly brighter clear register'
        : '';

  const parts = [
    params.customStyle?.trim() || profile.instruction,
    `Target delivery: ${langLabel}, ${styleCue}, ${paceCue}.`,
  ];
  if (pitchCue) parts.push(`Vocal register preference: ${pitchCue}.`);
  if (params.pronunciationHints?.trim()) {
    parts.push(`Pronunciation guidance: ${params.pronunciationHints.trim().slice(0, 300)}.`);
  }

  return {
    styleMetadata: parts.join(' '),
    modelId:
      params.style === 'expressive' || params.style === 'energetic'
        ? profile.recommendedModel
        : 'gemini-3.8-flash-lite-tts',
  };
}

export function applyPronunciationNormalization(text: string, hints?: string): string {
  let out = text
    .replace(/```[\s\S]*?```/g, 'Code block omitted.')
    .replace(/\bSTRANGE\s+11\b/g, 'STRANGE Eleven')
    .trim();

  if (hints && hints.trim()) {
    // Support simple "term = spoken" pairs separated by ; or newlines
    const pairs = hints
      .split(/[;\n]+/)
      .map((line) => line.trim())
      .filter(Boolean)
      .slice(0, 12);
    for (const pair of pairs) {
      const eqIdx = pair.indexOf('=');
      if (eqIdx > 0) {
        const term = pair.slice(0, eqIdx).trim();
        const spoken = pair.slice(eqIdx + 1).trim();
        if (term && spoken && term.length <= 40 && spoken.length <= 60) {
          const escaped = term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
          out = out.replace(new RegExp(`\\b${escaped}\\b`, 'gi'), spoken);
        }
      }
    }
  }

  return out;
}

export function getVoiceCatalog(): VoiceCatalogPayload {
  const configured = hasGeminiKey();
  const voices: VoiceDescriptor[] = SUPPORTED_GEMINI_VOICES.map((v) => {
    const state = voiceVerificationState.get(v.id);
    return {
      ...v,
      accentSupportNote:
        'Prebuilt Gemini voice; Indian/British/American accent nuance is guided via speech-style directives',
      selectable: configured,
      verified: configured && Boolean(state?.verified),
      lastTestedAt: state?.lastTestedAt ?? null,
      lastLatencyMs: state?.lastLatencyMs ?? null,
      lastError: configured ? (state?.lastError ?? null) : 'Requires GEMINI_API_KEY in server secrets',
    };
  });

  return {
    providerConfigured: configured,
    defaultModel: 'gemini-3.8-flash-lite-tts',
    expressiveModel: 'gemini-3.8-flash-tts',
    defaultInstruction: DEFAULT_EXECUTIVE_INSTRUCTION,
    previewText: DEFAULT_VOICE_PREVIEW_TEXT,
    voices,
    profiles: VOICE_PROFILES,
    usage: {
      ...usageStats,
      verifiedConnected: configured && usageStats.verifiedConnected,
    },
  };
}
