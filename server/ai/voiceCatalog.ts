import type {
  GeminiVoiceId,
  VoiceCatalogPayload,
  VoiceDescriptor,
  VoiceProfileDescriptor,
  VoiceProfileId,
  VoiceStyleDescriptor,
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
    genderLabel: 'Balanced / Adaptable',
    toneSummary: 'Composed, warm, executive-assistant poise and articulate cadence',
  },
  {
    id: 'Charon',
    name: 'Charon',
    genderLabel: 'Man · Deep Baritone',
    toneSummary: 'Authoritative, grounded, mature male boardroom & documentary clarity',
  },
  {
    id: 'Kore',
    name: 'Kore',
    genderLabel: 'Woman · Warm & Expressive',
    toneSummary: 'Graceful, natural feminine warmth with crisp syllable articulation',
  },
  {
    id: 'Puck',
    name: 'Puck',
    genderLabel: 'Bright / Youthful',
    toneSummary: 'Upbeat, crisp, dynamic delivery suited for energetic and youthful personas',
  },
  {
    id: 'Fenrir',
    name: 'Fenrir',
    genderLabel: 'Man · Direct & Focused',
    toneSummary: 'Clean, technical, steady male conversational & analytical focus',
  },
];

export const VOICE_STYLES: VoiceStyleDescriptor[] = [
  {
    id: 'expressive',
    label: 'Expressive (Executive Default)',
    description: 'Warm, expressive, articulate executive delivery with natural emphasis',
  },
  {
    id: 'composed',
    label: 'Composed & Calm',
    description: 'Steady, soothing, measured and unhurried presence',
  },
  {
    id: 'conversational',
    label: 'Conversational & Friendly',
    description: 'Natural everyday chat flow with relaxed, human inflection',
  },
  {
    id: 'analytical',
    label: 'Analytical & Crisp',
    description: 'Sharp, structured, precise articulation for technical briefings',
  },
  {
    id: 'energetic',
    label: 'Energetic & Dynamic',
    description: 'Upbeat, vibrant, enthusiastic delivery with lively pacing',
  },
  {
    id: 'storyteller',
    label: 'Storyteller & Narrative',
    description: 'Captivating, expressive narrative pacing with vivid tonal shifts',
  },
  {
    id: 'cinematic',
    label: 'Cinematic & Dramatic',
    description: 'Deep dramatic gravitas and resonant trailer-grade emphasis',
  },
  {
    id: 'whisper_soft',
    label: 'Soft & Gentle',
    description: 'Quiet, intimate, breathy-soft comforting voice delivery',
  },
  {
    id: 'cheerful',
    label: 'Cheerful & Bright',
    description: 'Smiling, joyful, lighthearted warmth and uplifting energy',
  },
  {
    id: 'news_anchor',
    label: 'News Anchor & Broadcast',
    description: 'Studio-grade broadcast precision, balanced stress, crisp diction',
  },
  {
    id: 'motivational',
    label: 'Motivational & Inspiring',
    description: 'Uplifting, empowering confidence and inspiring keynote cadence',
  },
  {
    id: 'poetic',
    label: 'Poetic & Melodic',
    description: 'Lyrical, graceful rhythm with gentle melodic flow',
  },
];

export const VOICE_PROFILES: VoiceProfileDescriptor[] = [
  // Executive & Accent Profiles (Original 9 preserved)
  {
    id: 'executive',
    label: 'Executive',
    subtitle: 'Indian English · Expressive & Composed',
    category: 'executive',
    personaTag: 'Executive',
    mappedVoiceId: 'Zephyr',
    defaultAccent: 'en-IN',
    defaultStyle: 'expressive',
    defaultPitch: 1.0,
    recommendedModel: 'gemini-3.8-flash-lite-tts',
    instruction: DEFAULT_EXECUTIVE_INSTRUCTION,
  },
  {
    id: 'professional',
    label: 'Professional',
    subtitle: 'Crisp corporate clarity & poise',
    category: 'executive',
    personaTag: 'Corporate',
    mappedVoiceId: 'Charon',
    defaultAccent: 'en-IN',
    defaultStyle: 'composed',
    defaultPitch: 0.98,
    recommendedModel: 'gemini-3.8-flash-lite-tts',
    instruction:
      'Speak with polished professional poise, steady pacing, clear emphasis on key terms, and respectful authority.',
  },
  {
    id: 'british',
    label: 'British English',
    subtitle: 'Refined UK articulation preference',
    category: 'executive',
    personaTag: 'UK Accent',
    mappedVoiceId: 'Zephyr',
    defaultAccent: 'en-GB',
    defaultStyle: 'composed',
    defaultPitch: 1.0,
    recommendedModel: 'gemini-3.8-flash-lite-tts',
    instruction:
      'Speak in natural, refined British English with crisp consonant precision, poised cadence, and understated elegance.',
  },
  {
    id: 'american',
    label: 'American English',
    subtitle: 'Warm General US conversational tone',
    category: 'executive',
    personaTag: 'US Accent',
    mappedVoiceId: 'Kore',
    defaultAccent: 'en-US',
    defaultStyle: 'conversational',
    defaultPitch: 1.0,
    recommendedModel: 'gemini-3.8-flash-lite-tts',
    instruction:
      'Speak in natural General American English with warm, clear, approachable conversational flow.',
  },
  {
    id: 'indian',
    label: 'Indian English',
    subtitle: 'Natural en-IN cadence & articulation',
    category: 'executive',
    personaTag: 'IN Accent',
    mappedVoiceId: 'Kore',
    defaultAccent: 'en-IN',
    defaultStyle: 'expressive',
    defaultPitch: 1.0,
    recommendedModel: 'gemini-3.8-flash-lite-tts',
    instruction:
      'Speak in natural, warm Indian English with authentic regional rhythm, clear syllable enunciation, and poised intelligence.',
  },
  {
    id: 'calm',
    label: 'Calm',
    subtitle: 'Unhurried, reassuring & steady',
    category: 'executive',
    personaTag: 'Calm',
    mappedVoiceId: 'Zephyr',
    defaultAccent: 'en-IN',
    defaultStyle: 'composed',
    defaultPitch: 1.0,
    recommendedModel: 'gemini-3.8-flash-lite-tts',
    instruction:
      'Speak gently and calmly with unhurried phrasing, smooth natural pauses, and steady reassuring warmth.',
  },
  {
    id: 'deep',
    label: 'Deep',
    subtitle: 'Grounded resonant baritone presence',
    category: 'man',
    personaTag: 'Man · Deep',
    mappedVoiceId: 'Charon',
    defaultAccent: 'en-IN',
    defaultStyle: 'analytical',
    defaultPitch: 0.9,
    recommendedModel: 'gemini-3.8-flash-lite-tts',
    instruction:
      'Speak with a deep, rich, measured male baritone presence, deliberate pacing, and commanding clarity.',
  },
  {
    id: 'energetic',
    label: 'Energetic',
    subtitle: 'Upbeat, crisp & engaging',
    category: 'executive',
    personaTag: 'Upbeat',
    mappedVoiceId: 'Puck',
    defaultAccent: 'en-IN',
    defaultStyle: 'energetic',
    defaultPitch: 1.05,
    recommendedModel: 'gemini-3.8-flash-tts',
    instruction:
      'Speak with lively, bright, engaging enthusiasm and crisp clarity while staying articulate and intelligent.',
  },
  {
    id: 'neutral',
    label: 'Neutral',
    subtitle: 'Balanced, factual & direct',
    category: 'executive',
    personaTag: 'Neutral',
    mappedVoiceId: 'Fenrir',
    defaultAccent: 'neutral',
    defaultStyle: 'analytical',
    defaultPitch: 1.0,
    recommendedModel: 'gemini-3.8-flash-lite-tts',
    instruction:
      'Speak in a clean, neutral, balanced informational voice without vocal dramatization.',
  },

  // Dedicated Man Voices (Gemini Flash TTS Voice Design + Verified Prebuilt Anchors)
  {
    id: 'man_executive',
    label: 'Gentleman Executive',
    subtitle: 'Mature, confident male executive delivery',
    category: 'man',
    personaTag: 'Man',
    mappedVoiceId: 'Charon',
    defaultAccent: 'en-IN',
    defaultStyle: 'expressive',
    defaultPitch: 0.92,
    recommendedModel: 'gemini-3.8-flash-tts',
    instruction:
      'Voice Design: Adult man, warm low-baritone register, confident Indian-English executive tone, poised, clear, calm authority and natural human pacing.',
  },
  {
    id: 'man_warm',
    label: 'Warm Male Companion',
    subtitle: 'Friendly, relaxed male conversationalist',
    category: 'man',
    personaTag: 'Man',
    mappedVoiceId: 'Fenrir',
    defaultAccent: 'en-IN',
    defaultStyle: 'conversational',
    defaultPitch: 0.96,
    recommendedModel: 'gemini-3.8-flash-tts',
    instruction:
      'Voice Design: Adult man in his late twenties, warm friendly tenor-baritone voice, relaxed natural smile in speech, helpful conversational companion.',
  },
  {
    id: 'man_cinematic',
    label: 'Cinematic Male Narrator',
    subtitle: 'Dramatic bass-baritone documentary voice',
    category: 'man',
    personaTag: 'Man · Bass',
    mappedVoiceId: 'Charon',
    defaultAccent: 'en-US',
    defaultStyle: 'cinematic',
    defaultPitch: 0.85,
    recommendedModel: 'gemini-3.8-flash-tts',
    instruction:
      'Voice Design: Deep resonant adult male voice, rich bass-baritone timbre, cinematic documentary narrator pacing, commanding gravitas and crisp pauses.',
  },

  // Dedicated Woman Voices
  {
    id: 'woman_graceful',
    label: 'Graceful Woman',
    subtitle: 'Poised, articulate feminine executive voice',
    category: 'woman',
    personaTag: 'Woman',
    mappedVoiceId: 'Kore',
    defaultAccent: 'en-IN',
    defaultStyle: 'expressive',
    defaultPitch: 1.04,
    recommendedModel: 'gemini-3.8-flash-tts',
    instruction:
      'Voice Design: Adult woman, graceful warm mezzo-soprano register, articulate Indian-English executive warmth, confident, empathetic and refined.',
  },
  {
    id: 'woman_warm',
    label: 'Warm Female Mentor',
    subtitle: 'Soothing, caring, gentle feminine tone',
    category: 'woman',
    personaTag: 'Woman',
    mappedVoiceId: 'Zephyr',
    defaultAccent: 'en-IN',
    defaultStyle: 'whisper_soft',
    defaultPitch: 1.06,
    recommendedModel: 'gemini-3.8-flash-tts',
    instruction:
      'Voice Design: Caring adult woman, soft gentle melodic voice, unhurried reassuring tone, warm breath control and natural emotional warmth.',
  },
  {
    id: 'woman_anchor',
    label: 'Studio Woman Anchor',
    subtitle: 'Crisp, intelligent broadcast presenter',
    category: 'woman',
    personaTag: 'Woman · Pro',
    mappedVoiceId: 'Kore',
    defaultAccent: 'en-GB',
    defaultStyle: 'news_anchor',
    defaultPitch: 1.02,
    recommendedModel: 'gemini-3.8-flash-tts',
    instruction:
      'Voice Design: Confident adult woman broadcast journalist, clear crisp studio articulation, sharp rhythm, authoritative and polished delivery.',
  },

  // Dedicated Girl / Youthful Voices
  {
    id: 'girl_bright',
    label: 'Bright Young Girl',
    subtitle: 'Cheerful, lively & expressive youthful voice',
    category: 'girl',
    personaTag: 'Girl',
    mappedVoiceId: 'Kore',
    defaultAccent: 'en-IN',
    defaultStyle: 'cheerful',
    defaultPitch: 1.15,
    recommendedModel: 'gemini-3.8-flash-tts',
    instruction:
      'Voice Design: Youthful young woman / teenage girl timbre, bright cheerful clear soprano pitch, curious, lively smile and upbeat expressive energy.',
  },
  {
    id: 'girl_sweet',
    label: 'Soft Sweet Girl',
    subtitle: 'Gentle, airy & melodic youthful voice',
    category: 'girl',
    personaTag: 'Girl · Soft',
    mappedVoiceId: 'Zephyr',
    defaultAccent: 'en-IN',
    defaultStyle: 'poetic',
    defaultPitch: 1.18,
    recommendedModel: 'gemini-3.8-flash-tts',
    instruction:
      'Voice Design: Soft-spoken young girl voice, light sweet delicate higher-register timbre, gentle melodic phrasing and warm friendliness.',
  },
  {
    id: 'girl_storyteller',
    label: 'Anime / Story Girl',
    subtitle: 'Dynamic, animated & vivid character voice',
    category: 'girl',
    personaTag: 'Girl · Story',
    mappedVoiceId: 'Puck',
    defaultAccent: 'en-US',
    defaultStyle: 'storyteller',
    defaultPitch: 1.16,
    recommendedModel: 'gemini-3.8-flash-tts',
    instruction:
      'Voice Design: Expressive youthful girl narrator, animated dynamic pitch contours, enthusiastic character storytelling warmth and crisp diction.',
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
}): {
  styleMetadata: string;
  normalizedTextPrefix?: string;
  modelId: 'gemini-3.8-flash-lite-tts' | 'gemini-3.8-flash-tts';
} {
  const profile =
    VOICE_PROFILES.find((p) => p.id === params.profileId) || VOICE_PROFILES[0];

  const accentLabels: Record<string, string> = {
    'en-IN': 'professional Indian English',
    'en-GB': 'refined British English',
    'en-US': 'natural General American English',
    'hi-IN': 'natural Hindi',
    'mr-IN': 'natural Marathi',
    'es-ES': 'natural Spanish',
    'fr-FR': 'natural French',
    'de-DE': 'natural German',
    'ja-JP': 'natural Japanese',
    neutral: 'clear international English',
  };

  const styleLabels: Record<VoiceStyleId, string> = {
    expressive: 'warm, expressive, articulate executive delivery with natural emphasis',
    composed: 'calm, composed, measured and steady delivery',
    conversational: 'friendly, natural conversational cadence',
    analytical: 'crisp, precise, structured informational articulation',
    energetic: 'upbeat, vibrant, dynamic and engaging delivery',
    storyteller: 'vivid, captivating narrative storytelling cadence with rich expression',
    cinematic: 'deep dramatic cinematic gravity with deliberate impactful pauses',
    whisper_soft: 'soft, gentle, comforting intimate vocal texture',
    cheerful: 'bright, joyful, smiling upbeat lighthearted inflection',
    news_anchor: 'crisp broadcast news presenter clarity and balanced studio projection',
    motivational: 'inspiring, uplifting, confident keynote energy',
    poetic: 'graceful, lyrical, melodic cadence with smooth flow',
  };

  const langLabel =
    accentLabels[params.accent || params.language || 'en-IN'] ||
    accentLabels[params.language || 'en-IN'] ||
    'professional Indian English';

  const activeStyle = params.style || profile.defaultStyle;
  const styleCue = styleLabels[activeStyle] || styleLabels.expressive;
  const speed = typeof params.speed === 'number' ? params.speed : 1.0;
  const paceCue =
    speed <= 0.85
      ? 'deliberate unhurried pace'
      : speed >= 1.2
        ? 'brisk crisp pace'
        : 'moderate conversational pacing';

  const pitch = typeof params.pitch === 'number' ? params.pitch : (profile.defaultPitch ?? 1.0);
  const pitchCue =
    pitch <= 0.88
      ? 'deep rich lower vocal register'
      : pitch <= 0.95
        ? 'slightly deeper warm register'
        : pitch >= 1.12
          ? 'bright youthful higher vocal register'
          : pitch >= 1.04
            ? 'lightly lifted clear register'
            : '';

  const parts = [profile.instruction];
  if (params.customStyle?.trim()) {
    parts.push(`Custom direction: ${params.customStyle.trim().slice(0, 260)}.`);
  }
  parts.push(`Target delivery: ${langLabel}, ${styleCue}, ${paceCue}.`);
  if (pitchCue) parts.push(`Vocal register preference: ${pitchCue}.`);
  if (params.pronunciationHints?.trim()) {
    parts.push(`Pronunciation guidance: ${params.pronunciationHints.trim().slice(0, 300)}.`);
  }

  const needsFlashVoiceDesign =
    profile.recommendedModel === 'gemini-3.8-flash-tts' ||
    Boolean(params.customStyle?.trim()) ||
    [
      'expressive',
      'energetic',
      'storyteller',
      'cinematic',
      'whisper_soft',
      'cheerful',
      'news_anchor',
      'motivational',
      'poetic',
    ].includes(activeStyle);

  return {
    styleMetadata: parts.join(' '),
    modelId: needsFlashVoiceDesign
      ? profile.recommendedModel === 'gemini-3.8-flash-lite-tts' && !params.customStyle?.trim() && activeStyle === 'expressive'
        ? 'gemini-3.8-flash-lite-tts'
        : 'gemini-3.8-flash-tts'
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
        'Verified Gemini prebuilt voice; Man/Woman/Girl personas & accents are guided via Flash TTS Voice Design directives',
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
    styles: VOICE_STYLES,
    usage: {
      ...usageStats,
      verifiedConnected: configured && usageStats.verifiedConnected,
    },
  };
}
