import React, { useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Mic,
  MicOff,
  Pause,
  PhoneOff,
  Play,
  Radio,
  RefreshCw,
  RotateCcw,
  Save,
  Send,
  ShieldCheck,
  Sliders,
  Square,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type {
  BrowserVoiceOption,
  MicDeviceOption,
  MicPermissionState,
  TtsPlaybackState,
} from '../hooks/useVoiceEngine';
import type {
  AppSettings,
  GeminiVoiceId,
  LanguageCode,
  ServiceCapabilities,
  VoiceCatalogPayload,
  VoiceProfileCategory,
  VoiceProfileDescriptor,
  VoiceProviderId,
  VoiceStyleDescriptor,
  VoiceStyleId,
} from '../types/strange';
import { StrangeCore } from './StrangeCore';

const DEFAULT_PREVIEW_TEXT =
  'Good morning. I am STRANGE 11, your personal AI assistant. All systems are ready. How may I assist you today?';

const FALLBACK_VOICE_STYLES: VoiceStyleDescriptor[] = [
  { id: 'expressive', label: 'Expressive (Executive Default)', description: 'Warm executive delivery' },
  { id: 'composed', label: 'Composed & Calm', description: 'Steady, soothing presence' },
  { id: 'conversational', label: 'Conversational & Friendly', description: 'Relaxed everyday chat flow' },
  { id: 'analytical', label: 'Analytical & Crisp', description: 'Structured technical clarity' },
  { id: 'energetic', label: 'Energetic & Dynamic', description: 'Upbeat, vibrant enthusiasm' },
  { id: 'storyteller', label: 'Storyteller & Narrative', description: 'Captivating vivid narration' },
  { id: 'cinematic', label: 'Cinematic & Dramatic', description: 'Deep dramatic gravitas' },
  { id: 'whisper_soft', label: 'Soft & Gentle', description: 'Quiet, comforting warmth' },
  { id: 'cheerful', label: 'Cheerful & Bright', description: 'Joyful, lighthearted energy' },
  { id: 'news_anchor', label: 'News Anchor & Broadcast', description: 'Crisp studio broadcast poise' },
  { id: 'motivational', label: 'Motivational & Inspiring', description: 'Empowering keynote confidence' },
  { id: 'poetic', label: 'Poetic & Melodic', description: 'Graceful lyrical rhythm' },
];

const CUSTOM_STYLE_PRESETS: ReadonlyArray<{ label: string; value: string }> = [
  { label: 'Warm Girl Storyteller', value: 'Sweet, expressive young girl voice with bright curiosity and gentle smile' },
  { label: 'Confident Man Anchor', value: 'Mature adult man, crisp authoritative baritone broadcast delivery' },
  { label: 'Calm Woman Mentor', value: 'Warm caring adult woman, soothing melodic tone and patient rhythm' },
  { label: 'Dramatic Trailer', value: 'Deep cinematic voice, slow deliberate pauses, dramatic trailer gravitas' },
  { label: 'Soft Whisper', value: 'Very gentle, quiet, comforting close-mic soft voice' },
];

interface VoiceWorkspaceProps {
  settings: AppSettings;
  capabilities: ServiceCapabilities | null;
  voiceCatalog: VoiceCatalogPayload | null;
  browserVoices: BrowserVoiceOption[];
  speechSynthesisSupported: boolean;
  ttsState: TtsPlaybackState;
  ttsError: string | null;
  activeEngineLabel: string;
  waveformBars: number[];
  liveConnected: boolean;
  liveStatus: 'idle' | 'connecting' | 'listening' | 'speaking';
  liveAmplitude: number;
  liveError: string | null;
  dictating: boolean;
  dictationMode: 'gemini' | 'browser' | null;
  dictationError: string | null;
  micPermission: MicPermissionState;
  micDevices: MicDeviceOption[];
  wakeWordSupported: boolean;
  wakeWordListening: boolean;
  voiceHistory: Array<{ id: string; role: 'user' | 'assistant'; content: string; createdAt: string }>;
  onSettingsChange: (patch: Partial<AppSettings>) => void;
  onSaveVoiceDefault: () => void;
  onResetVoiceSettings: () => void;
  onRefreshVoiceCatalog: () => void;
  onClearTtsError: () => void;
  onStartLive: () => void;
  onStopLive: () => void;
  onInterrupt: () => void;
  onSpeakText: (text: string, id?: string, opts?: { allowFallbackOnError?: boolean }) => void;
  onSpeakBrowserFallback: (text: string, id?: string) => void;
  onPauseSpeech: () => void;
  onResumeSpeech: () => void;
  onStopSpeech: () => void;
  onRequestMicPermission: () => Promise<boolean>;
  onStartDictation: (params: {
    engine: 'gemini' | 'browser';
    lang: string;
    onInterim?: (text: string) => void;
    onTranscript: (text: string) => void;
  }) => Promise<void>;
  onStopDictation: () => void;
  onSendTranscriptToChat: (text: string) => void;
}

export const VoiceWorkspace: React.FC<VoiceWorkspaceProps> = ({
  settings,
  capabilities,
  voiceCatalog,
  browserVoices,
  speechSynthesisSupported,
  ttsState,
  ttsError,
  activeEngineLabel,
  waveformBars,
  liveConnected,
  liveStatus,
  liveAmplitude,
  liveError,
  dictating,
  dictationMode,
  dictationError,
  micPermission,
  micDevices,
  wakeWordSupported,
  wakeWordListening,
  voiceHistory,
  onSettingsChange,
  onSaveVoiceDefault,
  onResetVoiceSettings,
  onRefreshVoiceCatalog,
  onClearTtsError,
  onStartLive,
  onStopLive,
  onInterrupt,
  onSpeakText,
  onSpeakBrowserFallback,
  onPauseSpeech,
  onResumeSpeech,
  onStopSpeech,
  onRequestMicPermission,
  onStartDictation,
  onStopDictation,
  onSendTranscriptToChat,
}) => {
  const [previewText, setPreviewText] = useState(DEFAULT_PREVIEW_TEXT);
  const [sttEngine, setSttEngine] = useState<'gemini' | 'browser'>('gemini');
  const [sttLang, setSttLang] = useState<string>(settings.voiceLanguage || 'en-IN');
  const [interimText, setInterimText] = useState('');
  const [draftTranscript, setDraftTranscript] = useState('');
  const [saveFeedback, setSaveFeedback] = useState<string | null>(null);
  const [profileCategory, setProfileCategory] = useState<'all' | VoiceProfileCategory>('all');

  const geminiConfigured = Boolean(
    voiceCatalog?.providerConfigured ?? capabilities?.ttsConfigured ?? capabilities?.geminiConfigured
  );
  const geminiVerified = Boolean(voiceCatalog?.usage?.verifiedConnected);
  const indianBrowserVoices = useMemo(
    () => browserVoices.filter((v) => v.isIndianEnglish),
    [browserVoices]
  );

  const coreState =
    liveError || ttsError
      ? 'error'
      : !geminiConfigured && settings.voiceProvider === 'gemini'
        ? 'offline'
        : liveStatus === 'speaking' || ttsState === 'playing'
          ? 'speaking'
          : liveStatus === 'listening' || dictating
            ? 'listening'
            : liveStatus === 'connecting' || ttsState === 'loading'
              ? 'processing'
              : 'idle';

  const handleSelectProfile = (profile: VoiceProfileDescriptor) => {
    if (settings.voiceProvider === 'gemini' && !geminiConfigured) return;
    onClearTtsError();
    onSettingsChange({
      voiceProfileId: profile.id,
      voiceName: profile.mappedVoiceId,
      voiceAccent: profile.defaultAccent,
      voiceStyle: profile.defaultStyle,
      voicePitch: profile.defaultPitch ?? 1.0,
    });
  };

  const handleSaveDefaultClick = () => {
    onSaveVoiceDefault();
    setSaveFeedback('Executive voice defaults saved.');
    setTimeout(() => setSaveFeedback(null), 2600);
  };

  const handleResetClick = () => {
    onResetVoiceSettings();
    setPreviewText(DEFAULT_PREVIEW_TEXT);
    setSaveFeedback('Voice settings reset to Executive en-IN defaults.');
    setTimeout(() => setSaveFeedback(null), 2600);
  };

  const activeProfile = voiceCatalog?.profiles.find((p) => p.id === settings.voiceProfileId);
  const availableStyles = voiceCatalog?.styles?.length ? voiceCatalog.styles : FALLBACK_VOICE_STYLES;
  const filteredProfiles = useMemo(() => {
    const all = voiceCatalog?.profiles || [];
    if (profileCategory === 'all') return all;
    return all.filter((p) => p.category === profileCategory);
  }, [voiceCatalog?.profiles, profileCategory]);

  const categoryCounts = useMemo(() => {
    const all = voiceCatalog?.profiles || [];
    return {
      all: all.length,
      man: all.filter((p) => p.category === 'man').length,
      woman: all.filter((p) => p.category === 'woman').length,
      girl: all.filter((p) => p.category === 'girl').length,
      executive: all.filter((p) => p.category === 'executive').length,
    };
  }, [voiceCatalog?.profiles]);

  return (
    <div className="h-full overflow-y-auto px-5 sm:px-8 py-6">
      <div className="mx-auto max-w-6xl space-y-6">
        {/* Top Engine & Privacy Telemetry Strip */}
        <div
          className={`flex flex-wrap items-center justify-between gap-3 rounded-xl border px-4 py-3 text-xs ${
            liveConnected || ttsState === 'playing' || dictating
              ? 'border-blue-500/45 bg-blue-500/10 text-cyan-200'
              : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-[#080D18] text-slate-600 dark:text-slate-300'
          }`}
        >
          <div className="flex flex-wrap items-center gap-3">
            {liveConnected || dictating ? (
              <Mic className="h-4 w-4 text-cyan-400" />
            ) : wakeWordListening ? (
              <Radio className="h-4 w-4 text-cyan-400" />
            ) : (
              <ShieldCheck className="h-4 w-4 text-emerald-500" />
            )}
            <span className="font-medium">
              {liveConnected
                ? 'Microphone Active — Live Gemini Voice Session'
                : dictating
                  ? `Recording Audio (${dictationMode === 'gemini' ? 'Gemini Transcribe' : 'Browser Recognition'})`
                  : wakeWordListening
                    ? 'Wake-Word Active ("Hey Strange")'
                    : 'Microphone Standby — Zero background recording'}
            </span>
            <span className="hidden sm:inline text-slate-400">·</span>
            <span className="font-mono text-[11px] text-cyan-500 dark:text-cyan-300">
              Engine: {activeEngineLabel}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-3 font-mono text-[11px]">
            <span>
              Profile:{' '}
              <strong className="text-slate-900 dark:text-white uppercase">
                {activeProfile?.label || settings.voiceProfileId}
              </strong>
            </span>
            <span>·</span>
            <span>{settings.voiceLanguage}</span>
            <span>·</span>
            <span>{settings.voiceSpeed.toFixed(2)}x</span>
          </div>
        </div>

        {/* Provider Status + Setup Banner when Gemini Key Missing */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#080D18] p-4 flex items-start justify-between gap-3">
            <div className="space-y-1 text-xs">
              <div className="flex items-center gap-2">
                {geminiVerified ? (
                  <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0" />
                ) : geminiConfigured ? (
                  <Activity className="h-4 w-4 text-blue-400 shrink-0" />
                ) : (
                  <AlertTriangle className="h-4 w-4 text-amber-400 shrink-0" />
                )}
                <span className="font-semibold text-slate-900 dark:text-white">
                  Gemini TTS Provider
                </span>
              </div>
              <p className="text-slate-500 dark:text-slate-400">
                {!geminiConfigured
                  ? 'Unavailable: GEMINI_API_KEY is not configured in server environment secrets. Add GEMINI_API_KEY on the server or switch to Browser Speech Synthesis below.'
                  : geminiVerified
                    ? `Verified connected via real test · Avg latency ${voiceCatalog?.usage.avgLatencyMs ?? 0} ms (${voiceCatalog?.usage.successCount ?? 0} successful)`
                    : 'Server credentials detected (Untested). Click Preview to verify real speech generation.'}
              </p>
            </div>
            <button
              type="button"
              onClick={onRefreshVoiceCatalog}
              title="Refresh voice diagnostics"
              className="rounded-lg border border-slate-200 dark:border-slate-800 p-1.5 text-slate-400 hover:text-cyan-400"
            >
              <RefreshCw className="h-3.5 w-3.5" />
            </button>
          </div>

          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#080D18] p-4 flex items-start justify-between gap-3">
            <div className="space-y-1 text-xs">
              <div className="flex items-center gap-2">
                {speechSynthesisSupported && browserVoices.length > 0 ? (
                  <CheckCircle2 className="h-4 w-4 text-cyan-400 shrink-0" />
                ) : (
                  <AlertTriangle className="h-4 w-4 text-amber-400 shrink-0" />
                )}
                <span className="font-semibold text-slate-900 dark:text-white">
                  Browser Web Speech Fallback
                </span>
              </div>
              <p className="text-slate-500 dark:text-slate-400">
                {!speechSynthesisSupported
                  ? 'Web Speech API unavailable in this browser.'
                  : `${browserVoices.length} installed OS voices detected · ${indianBrowserVoices.length} English (India) voice${indianBrowserVoices.length === 1 ? '' : 's'} ready.`}
              </p>
            </div>
            {settings.voiceProvider !== 'browser' && speechSynthesisSupported && (
              <button
                type="button"
                onClick={() => onSettingsChange({ voiceProvider: 'browser' })}
                className="shrink-0 rounded-lg border border-cyan-500/40 bg-cyan-500/10 px-2.5 py-1 text-[11px] font-medium text-cyan-500 dark:text-cyan-300 hover:bg-cyan-500/20"
              >
                Use Browser
              </button>
            )}
          </div>
        </div>

        {/* Main Studio Stage: Core + Waveform + Voice Preview Console | Voice Settings */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Left Stage: Core + Real-Time Waveform + Preview Console + Live Audio */}
          <div className="relative overflow-hidden lg:col-span-7 flex flex-col justify-between gap-6 rounded-2xl border border-slate-200 dark:border-slate-800/80 glass-hud p-6">
            <div aria-hidden="true" className="pointer-events-none absolute inset-0 hud-grid-bg opacity-45" />
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-cyan-400/55 to-transparent"
            />
            <div className="relative z-10 flex items-center justify-between text-xs text-slate-500">
              <span className="font-mono uppercase tracking-wider">
                STRANGE 11 Executive Voice Studio
              </span>
              <span className="font-mono uppercase text-cyan-500 dark:text-cyan-300">
                {ttsState !== 'idle'
                  ? `TTS: ${ttsState}`
                  : liveConnected
                    ? `Live: ${liveStatus}`
                    : 'Ready'}
              </span>
            </div>

            {/* Holographic Core & True Acoustic Waveform */}
            <div className="relative z-10 flex flex-col items-center gap-4 py-2">
              <StrangeCore
                state={coreState}
                amplitude={liveAmplitude}
                size="lg"
                accentColor={settings.accentColor}
                reducedMotion={settings.reducedMotion}
                animationsEnabled={settings.animationsEnabled}
                onClick={() =>
                  ttsState === 'playing'
                    ? onStopSpeech()
                    : onSpeakText(previewText, 'studio_preview')
                }
              />

              {/* Real 24-Band Acoustic Waveform Visualizer */}
              <div
                aria-label="Audio output waveform"
                className="flex h-12 w-full max-w-md items-center justify-center gap-1 rounded-xl border border-slate-200/70 dark:border-slate-800/80 bg-white/80 dark:bg-[#040812]/90 px-4 backdrop-blur-md"
              >
                {waveformBars.map((bar, idx) => (
                  <span
                    key={idx}
                    className={`w-1.5 h-8 rounded-full transition-transform duration-75 ${
                      ttsState === 'playing' || liveStatus === 'speaking' || dictating
                        ? 'bg-gradient-to-t from-blue-600 via-cyan-400 to-sky-200'
                        : ttsState === 'paused'
                          ? 'bg-amber-400/70'
                          : 'bg-slate-400/35 dark:bg-slate-700/60'
                    }`}
                    style={{ transform: `scaleY(${Math.max(0.14, Math.min(1, bar))})` }}
                  />
                ))}
              </div>
            </div>

            {/* Real Voice Preview Console */}
            <div className="space-y-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#050912] p-4">
              <div className="flex items-center justify-between">
                <label
                  htmlFor="voice-preview-input"
                  className="text-xs font-semibold text-slate-900 dark:text-white"
                >
                  Real Voice Preview
                </label>
                <button
                  type="button"
                  onClick={() => setPreviewText(DEFAULT_PREVIEW_TEXT)}
                  className="text-[11px] text-cyan-500 hover:underline"
                >
                  Restore Default Greeting
                </button>
              </div>
              <textarea
                id="voice-preview-input"
                rows={2}
                value={previewText}
                onChange={(e) => setPreviewText(e.target.value)}
                className="w-full rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#080D18] p-2.5 text-xs text-slate-900 dark:text-slate-100 focus:border-cyan-500 focus:outline-none"
              />

              {ttsError && (
                <div className="rounded-lg border border-rose-500/40 bg-rose-500/10 p-3 text-xs text-rose-300 space-y-2">
                  <p>{ttsError}</p>
                  {speechSynthesisSupported && (
                    <button
                      type="button"
                      onClick={() => {
                        onClearTtsError();
                        onSettingsChange({ voiceProvider: 'browser' });
                        onSpeakBrowserFallback(previewText, 'studio_fallback_preview');
                      }}
                      className="inline-flex items-center gap-1.5 rounded-md border border-cyan-500/40 bg-cyan-500/15 px-2.5 py-1 text-[11px] font-medium text-cyan-300 hover:bg-cyan-500/25"
                    >
                      <Volume2 className="h-3.5 w-3.5" />
                      <span>Switch &amp; Speak via Browser Speech Fallback</span>
                    </button>
                  )}
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={
                      !previewText.trim() ||
                      ttsState === 'loading' ||
                      (settings.voiceProvider === 'gemini' && !geminiConfigured)
                    }
                    onClick={() => onSpeakText(previewText, 'studio_preview')}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-xs font-medium text-white hover:bg-blue-500 disabled:opacity-40 transition-colors"
                  >
                    <Volume2 className="h-3.5 w-3.5" />
                    <span>{ttsState === 'loading' ? 'Generating Speech...' : 'Preview Voice'}</span>
                  </button>

                  {ttsState === 'playing' && (
                    <button
                      type="button"
                      onClick={onPauseSpeech}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-2 text-xs font-medium hover:bg-slate-200 dark:hover:bg-slate-800"
                    >
                      <Pause className="h-3.5 w-3.5" />
                      <span>Pause</span>
                    </button>
                  )}

                  {ttsState === 'paused' && (
                    <button
                      type="button"
                      onClick={onResumeSpeech}
                      className="inline-flex items-center gap-1 rounded-lg border border-cyan-500/40 bg-cyan-500/10 px-3 py-2 text-xs font-medium text-cyan-500 dark:text-cyan-300"
                    >
                      <Play className="h-3.5 w-3.5" />
                      <span>Resume</span>
                    </button>
                  )}

                  {ttsState !== 'idle' && (
                    <button
                      type="button"
                      onClick={onStopSpeech}
                      className="inline-flex items-center gap-1 rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs font-medium text-rose-400 hover:bg-rose-500/20"
                    >
                      <Square className="h-3.5 w-3.5" />
                      <span>Stop</span>
                    </button>
                  )}
                </div>

                {/* Live Full-Duplex Conversational Session Trigger */}
                <div className="flex items-center gap-2">
                  {!liveConnected ? (
                    <button
                      type="button"
                      disabled={!capabilities?.liveVoiceConfigured}
                      onClick={onStartLive}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-blue-500/40 bg-blue-500/10 px-3.5 py-2 text-xs font-medium text-blue-600 dark:text-cyan-300 hover:bg-blue-500/20 disabled:opacity-40"
                    >
                      <Mic className="h-3.5 w-3.5" />
                      <span>Live Conversation</span>
                    </button>
                  ) : (
                    <>
                      <button
                        type="button"
                        onClick={onInterrupt}
                        className="inline-flex items-center gap-1 rounded-lg border border-cyan-500/40 bg-cyan-500/10 px-3 py-2 text-xs text-cyan-300"
                      >
                        <VolumeX className="h-3.5 w-3.5" />
                        <span>Interrupt</span>
                      </button>
                      <button
                        type="button"
                        onClick={onStopLive}
                        className="inline-flex items-center gap-1 rounded-lg bg-rose-600 px-3 py-2 text-xs text-white"
                      >
                        <PhoneOff className="h-3.5 w-3.5" />
                        <span>End Live</span>
                      </button>
                    </>
                  )}
                </div>
              </div>

              {liveError && (
                <p className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-400">
                  {liveError}
                </p>
              )}
            </div>
          </div>

          {/* Right Panel: Voice Settings & Persistence */}
          <div className="lg:col-span-5 rounded-2xl border border-slate-200 dark:border-slate-800/80 bg-white dark:bg-[#080D18] p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-2">
                <Sliders className="h-4 w-4 text-cyan-400" />
                <span>Voice Settings</span>
              </h3>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={handleSaveDefaultClick}
                  className="inline-flex items-center gap-1 rounded-lg bg-blue-600 px-2.5 py-1 text-[11px] font-medium text-white hover:bg-blue-500"
                >
                  <Save className="h-3 w-3" />
                  <span>Save Default</span>
                </button>
                <button
                  type="button"
                  onClick={handleResetClick}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 px-2.5 py-1 text-[11px] font-medium hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  <RotateCcw className="h-3 w-3" />
                  <span>Reset</span>
                </button>
              </div>
            </div>

            {saveFeedback && (
              <p className="rounded-lg border border-cyan-500/30 bg-cyan-500/10 px-3 py-1.5 text-xs text-cyan-500 dark:text-cyan-300">
                {saveFeedback}
              </p>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div>
                <label className="block text-slate-500 mb-1">Voice Provider</label>
                <select
                  value={settings.voiceProvider}
                  onChange={(e) => {
                    onClearTtsError();
                    onSettingsChange({ voiceProvider: e.target.value as VoiceProviderId });
                  }}
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#050912] px-2.5 py-2 text-slate-900 dark:text-slate-100"
                >
                  <option value="gemini" disabled={!geminiConfigured}>
                    Gemini TTS {!geminiConfigured ? '(Unavailable — Missing Key)' : ''}
                  </option>
                  <option value="browser" disabled={!speechSynthesisSupported}>
                    Browser Speech Synthesis ({browserVoices.length} voices)
                  </option>
                </select>
              </div>

              <div>
                <label className="block text-slate-500 mb-1">
                  {settings.voiceProvider === 'gemini' ? 'Gemini Voice ID' : 'Installed Browser Voice'}
                </label>
                {settings.voiceProvider === 'gemini' ? (
                  <select
                    disabled={!geminiConfigured}
                    value={settings.voiceName}
                    onChange={(e) =>
                      onSettingsChange({ voiceName: e.target.value as GeminiVoiceId })
                    }
                    className="w-full rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#050912] px-2.5 py-2 text-slate-900 dark:text-slate-100 disabled:opacity-50"
                  >
                    {(voiceCatalog?.voices || []).map((v) => (
                      <option key={v.id} value={v.id} disabled={!v.selectable}>
                        {v.name} — {v.genderLabel} {v.verified ? '(Verified)' : ''}
                      </option>
                    ))}
                  </select>
                ) : (
                  <select
                    value={settings.browserVoiceURI}
                    onChange={(e) => onSettingsChange({ browserVoiceURI: e.target.value })}
                    className="w-full rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#050912] px-2.5 py-2 text-slate-900 dark:text-slate-100"
                  >
                    <option value="">Auto-Select Best ({settings.voiceLanguage})</option>
                    {browserVoices.map((v) => (
                      <option key={v.voiceURI} value={v.voiceURI}>
                        [{v.lang}] {v.name} {v.isIndianEnglish ? '★' : ''}
                      </option>
                    ))}
                  </select>
                )}
              </div>

              <div>
                <label className="block text-slate-500 mb-1">Voice Language</label>
                <select
                  value={settings.voiceLanguage}
                  onChange={(e) => {
                    const val = e.target.value;
                    const baseLang: LanguageCode = val.startsWith('hi')
                      ? 'hi'
                      : val.startsWith('mr')
                        ? 'mr'
                        : val.startsWith('es')
                          ? 'es'
                          : val.startsWith('fr')
                            ? 'fr'
                            : val.startsWith('de')
                              ? 'de'
                              : val.startsWith('ja')
                                ? 'ja'
                                : 'en';
                    onSettingsChange({ voiceLanguage: val, language: baseLang });
                  }}
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#050912] px-2.5 py-2 text-slate-900 dark:text-slate-100"
                >
                  <option value="en-IN">English (India) — Default</option>
                  <option value="en-GB">English (UK)</option>
                  <option value="en-US">English (US)</option>
                  <option value="hi-IN">Hindi (हिन्दी)</option>
                  <option value="mr-IN">Marathi (मराठी)</option>
                  <option value="es-ES">Spanish</option>
                  <option value="fr-FR">French</option>
                  <option value="de-DE">German</option>
                  <option value="ja-JP">Japanese</option>
                </select>
              </div>

              <div>
                <label className="block text-slate-500 mb-1">Accent Preference</label>
                <select
                  value={settings.voiceAccent}
                  onChange={(e) => onSettingsChange({ voiceAccent: e.target.value })}
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#050912] px-2.5 py-2 text-slate-900 dark:text-slate-100"
                >
                  <option value="en-IN">Indian English (en-IN)</option>
                  <option value="en-GB">British English (en-GB)</option>
                  <option value="en-US">American English (en-US)</option>
                  <option value="neutral">Neutral Global</option>
                </select>
              </div>

              <div className="sm:col-span-2">
                <label className="block text-slate-500 mb-1">
                  Expressiveness &amp; Speaking Style ({availableStyles.length} Options)
                </label>
                <select
                  value={settings.voiceStyle}
                  onChange={(e) =>
                    onSettingsChange({ voiceStyle: e.target.value as VoiceStyleId })
                  }
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#050912] px-2.5 py-2 text-slate-900 dark:text-slate-100"
                >
                  {availableStyles.map((st) => (
                    <option key={st.id} value={st.id}>
                      {st.label} — {st.description}
                    </option>
                  ))}
                </select>
              </div>

              <div className="sm:col-span-2 space-y-1.5">
                <div className="flex items-center justify-between">
                  <label className="block text-slate-500">
                    Custom Voice Style / Persona Direction (Gemini Flash Voice Design)
                  </label>
                  {settings.voiceCustomStyle && (
                    <button
                      type="button"
                      onClick={() => onSettingsChange({ voiceCustomStyle: '' })}
                      className="text-[10px] text-cyan-500 hover:underline"
                    >
                      Clear
                    </button>
                  )}
                </div>
                <input
                  type="text"
                  value={settings.voiceCustomStyle || ''}
                  onChange={(e) => onSettingsChange({ voiceCustomStyle: e.target.value })}
                  placeholder="e.g. Warm young girl voice, dramatic storyteller, deep calm man..."
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#050912] px-2.5 py-1.5 text-slate-900 dark:text-slate-100"
                />
                <div className="flex flex-wrap gap-1.5 pt-0.5">
                  {CUSTOM_STYLE_PRESETS.map((preset) => (
                    <button
                      key={preset.label}
                      type="button"
                      onClick={() => onSettingsChange({ voiceCustomStyle: preset.value })}
                      className="rounded-md border border-slate-200 dark:border-slate-800 bg-slate-100/70 dark:bg-[#050912] px-2 py-0.5 text-[10px] text-slate-600 dark:text-slate-300 hover:border-cyan-500/45 hover:text-cyan-400 transition-colors"
                    >
                      + {preset.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Sliders: Speed, Pitch, Volume */}
            <div className="space-y-3 text-xs pt-1">
              <div>
                <div className="flex justify-between mb-1">
                  <span className="text-slate-500">Speaking Speed</span>
                  <span className="font-mono text-cyan-500 tabular-nums">
                    {settings.voiceSpeed.toFixed(2)}x
                  </span>
                </div>
                <input
                  type="range"
                  min="0.7"
                  max="1.75"
                  step="0.05"
                  value={settings.voiceSpeed}
                  onChange={(e) => onSettingsChange({ voiceSpeed: Number(e.target.value) })}
                  className="w-full accent-blue-600"
                />
              </div>

              <div>
                <div className="flex justify-between mb-1">
                  <span className="text-slate-500">
                    Pitch <span className="text-[10px]">(Browser native · Gemini vocal cue)</span>
                  </span>
                  <span className="font-mono text-cyan-500 tabular-nums">
                    {settings.voicePitch.toFixed(2)}x
                  </span>
                </div>
                <input
                  type="range"
                  min="0.7"
                  max="1.3"
                  step="0.05"
                  value={settings.voicePitch}
                  onChange={(e) => onSettingsChange({ voicePitch: Number(e.target.value) })}
                  className="w-full accent-blue-600"
                />
              </div>

              <div>
                <div className="flex justify-between mb-1">
                  <span className="text-slate-500">Output Volume</span>
                  <span className="font-mono text-cyan-500 tabular-nums">
                    {Math.round(settings.voiceVolume * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  min="0"
                  max="1"
                  step="0.05"
                  value={settings.voiceVolume}
                  onChange={(e) => onSettingsChange({ voiceVolume: Number(e.target.value) })}
                  className="w-full accent-blue-600"
                />
              </div>
            </div>

            {/* Pronunciation Controls */}
            <div className="text-xs">
              <label className="block text-slate-500 mb-1">
                Pronunciation Controls (term = phonetic cue, semicolon-separated)
              </label>
              <input
                type="text"
                value={settings.voicePronunciationHints}
                onChange={(e) =>
                  onSettingsChange({ voicePronunciationHints: e.target.value })
                }
                placeholder="STRANGE 11 = Strange Eleven; API = A P I"
                className="w-full rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#050912] px-2.5 py-1.5 text-slate-900 dark:text-slate-100"
              />
            </div>

            <div className="space-y-2 border-t border-slate-200 dark:border-slate-800 pt-3 text-xs">
              <label className="flex items-center justify-between cursor-pointer">
                <span>Auto-speak AI chat replies</span>
                <input
                  type="checkbox"
                  checked={settings.autoSpeakResponses}
                  onChange={(e) =>
                    onSettingsChange({ autoSpeakResponses: e.target.checked })
                  }
                  className="accent-blue-600"
                />
              </label>
              <label className="flex items-center justify-between cursor-pointer">
                <span>
                  Wake word (&ldquo;Hey Strange&rdquo;)
                  {!wakeWordSupported ? ' (unsupported)' : ''}
                </span>
                <input
                  type="checkbox"
                  disabled={!wakeWordSupported}
                  checked={settings.wakeWordEnabled}
                  onChange={(e) =>
                    onSettingsChange({ wakeWordEnabled: e.target.checked })
                  }
                  className="accent-blue-600"
                />
              </label>
            </div>
          </div>
        </div>

        {/* Categorized Voice Library: Man, Woman, Girl, Executive & Accents */}
        <section className="relative overflow-hidden rounded-2xl border border-slate-200 dark:border-slate-800/80 glass-hud p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
                Voice Library — Man, Woman, Girl &amp; Executive Personas
              </h3>
              <p className="text-xs text-slate-500">
                Each profile pairs a verified Gemini voice ID with custom Voice Design cadence &amp; pitch directives ({geminiConfigured ? 'ready' : 'unavailable without GEMINI_API_KEY'}).
              </p>
            </div>
            {voiceCatalog?.usage && (
              <div className="font-mono text-[11px] text-slate-500 tabular-nums">
                Usage: {voiceCatalog.usage.totalRequests} calls · {voiceCatalog.usage.successCount} ok ·{' '}
                {voiceCatalog.usage.cancelledCount} cancelled
              </div>
            )}
          </div>

          {/* Voice Persona Category Tabs */}
          <div className="flex flex-wrap items-center gap-2">
            {(
              [
                { id: 'all', label: `All Voices (${categoryCounts.all})` },
                { id: 'man', label: `Man (${categoryCounts.man})` },
                { id: 'woman', label: `Woman (${categoryCounts.woman})` },
                { id: 'girl', label: `Girl (${categoryCounts.girl})` },
                { id: 'executive', label: `Executive & Accents (${categoryCounts.executive})` },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setProfileCategory(tab.id)}
                className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors ${
                  profileCategory === tab.id
                    ? 'border-blue-500 bg-blue-600/15 text-blue-600 dark:text-cyan-300'
                    : 'border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#050912] text-slate-600 dark:text-slate-400 hover:border-cyan-500/40'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {filteredProfiles.map((profile) => {
              const selected = settings.voiceProfileId === profile.id;
              const disabled = settings.voiceProvider === 'gemini' && !geminiConfigured;
              const voiceInfo = voiceCatalog?.voices.find((v) => v.id === profile.mappedVoiceId);
              const verified = Boolean(voiceInfo?.verified);

              return (
                <button
                  key={profile.id}
                  type="button"
                  disabled={disabled}
                  onClick={() => handleSelectProfile(profile)}
                  className={`rounded-xl border p-3.5 text-left transition-all ${
                    selected
                      ? 'border-blue-500 bg-blue-600/10 shadow-[0_0_20px_rgba(37,99,235,0.14)]'
                      : 'border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#050912] hover:border-cyan-500/45'
                  } ${disabled ? 'opacity-45 cursor-not-allowed' : ''}`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-display text-sm font-semibold text-slate-900 dark:text-white">
                      {profile.label}
                    </span>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <span className="font-mono text-[10px] uppercase px-1.5 py-0.5 rounded border border-slate-300/70 dark:border-slate-700 text-slate-600 dark:text-slate-300">
                        {profile.personaTag}
                      </span>
                      <span
                        className={`font-mono text-[10px] uppercase px-1.5 py-0.5 rounded border ${
                          disabled
                            ? 'border-slate-700 text-slate-500'
                            : verified
                              ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-400'
                              : 'border-blue-500/35 bg-blue-500/10 text-cyan-400'
                        }`}
                      >
                        {disabled ? 'Unavailable' : verified ? 'Verified' : profile.mappedVoiceId}
                      </span>
                    </div>
                  </div>
                  <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                    {profile.subtitle}
                  </p>
                  <p className="mt-2 font-mono text-[10px] text-slate-400">
                    Voice: {profile.mappedVoiceId} · Style: {profile.defaultStyle} · {profile.defaultAccent}
                  </p>
                </button>
              );
            })}
          </div>
        </section>

        {/* Microphone, Speech Recognition & Editable Transcript Studio */}
        <section className="rounded-2xl border border-slate-200 dark:border-slate-800/80 bg-white dark:bg-[#080D18] p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
                Microphone &amp; Speech-to-Text Studio
              </h3>
              <p className="text-xs text-slate-500">
                Microphone activates only when you click Record. Audio is processed transiently in memory and never stored.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <span
                className={`font-mono text-[11px] ${
                  micPermission === 'granted'
                    ? 'text-emerald-400'
                    : micPermission === 'denied'
                      ? 'text-rose-400'
                      : 'text-amber-400'
                }`}
              >
                Permission: {micPermission}
              </span>
              {micPermission !== 'granted' && (
                <button
                  type="button"
                  onClick={() => void onRequestMicPermission()}
                  className="rounded-lg border border-cyan-500/40 bg-cyan-500/10 px-3 py-1.5 text-xs font-medium text-cyan-500 dark:text-cyan-300 hover:bg-cyan-500/20"
                >
                  Enable Mic Permission
                </button>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
            <div>
              <label className="block text-slate-500 mb-1">Microphone Device</label>
              <select
                value={settings.micDeviceId}
                onChange={(e) => onSettingsChange({ micDeviceId: e.target.value })}
                className="w-full rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#050912] px-2.5 py-2 text-slate-900 dark:text-slate-100"
              >
                <option value="">System Default Microphone</option>
                {micDevices.map((dev) => (
                  <option key={dev.deviceId} value={dev.deviceId}>
                    {dev.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-slate-500 mb-1">Recognition Language</label>
              <select
                value={sttLang}
                onChange={(e) => setSttLang(e.target.value)}
                className="w-full rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#050912] px-2.5 py-2 text-slate-900 dark:text-slate-100"
              >
                <option value="en-IN">English (India)</option>
                <option value="hi-IN">Hindi (हिन्दी)</option>
                <option value="mr-IN">Marathi (मराठी)</option>
                <option value="en-US">English (US)</option>
                <option value="en-GB">English (UK)</option>
              </select>
            </div>

            <div>
              <label className="block text-slate-500 mb-1">Transcription Engine</label>
              <select
                value={sttEngine}
                onChange={(e) => setSttEngine(e.target.value as 'gemini' | 'browser')}
                className="w-full rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#050912] px-2.5 py-2 text-slate-900 dark:text-slate-100"
              >
                <option value="gemini" disabled={!geminiConfigured}>
                  Gemini Transcribe (Server-side Clip)
                </option>
                <option value="browser" disabled={!wakeWordSupported}>
                  Browser Live Recognition (Interim Stream)
                </option>
              </select>
            </div>
          </div>

          <p className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#050912] px-3 py-2 text-[11px] text-slate-500 dark:text-slate-400">
            {sttEngine === 'gemini'
              ? 'External Service Notice: When you stop recording, your audio clip is sent once to the STRANGE 11 backend and transcribed via Gemini (gemini-3.5-transcribe), then discarded immediately.'
              : 'External Service Notice: Browser SpeechRecognition streams live speech via your browser vendor speech service for real-time interim transcription.'}
          </p>

          {dictationError && (
            <p className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-400">
              {dictationError}
            </p>
          )}

          <div className="flex flex-wrap items-center gap-3">
            {!dictating ? (
              <button
                type="button"
                onClick={() =>
                  void onStartDictation({
                    engine: sttEngine,
                    lang: sttLang,
                    onInterim: (t) => setInterimText(t),
                    onTranscript: (t) => {
                      setInterimText('');
                      setDraftTranscript((prev) => (prev ? `${prev} ${t}` : t));
                    },
                  })
                }
                className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-xs font-medium text-white hover:bg-blue-500"
              >
                <Mic className="h-3.5 w-3.5" />
                <span>Start Recording</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={onStopDictation}
                className="inline-flex items-center gap-2 rounded-lg bg-rose-600 px-4 py-2 text-xs font-medium text-white hover:bg-rose-500"
              >
                <Square className="h-3.5 w-3.5" />
                <span>Stop Recording</span>
              </button>
            )}

            {interimText && (
              <span className="text-xs italic text-cyan-400 truncate max-w-md">
                Live: {interimText}
              </span>
            )}
          </div>

          {/* Editable Transcript Before Sending */}
          <div className="space-y-2">
            <label className="block text-xs font-medium text-slate-500">
              Transcribed Text Draft (edit before sending or speaking)
            </label>
            <textarea
              rows={3}
              value={draftTranscript}
              onChange={(e) => setDraftTranscript(e.target.value)}
              placeholder="Recorded speech will appear here so you can edit it before sending..."
              className="w-full rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#050912] p-3 text-xs text-slate-900 dark:text-slate-100 focus:border-cyan-500 focus:outline-none"
            />
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={!draftTranscript.trim()}
                onClick={() => {
                  const text = draftTranscript.trim();
                  setDraftTranscript('');
                  onSendTranscriptToChat(text);
                }}
                className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-medium text-white hover:bg-blue-500 disabled:opacity-40"
              >
                <Send className="h-3.5 w-3.5" />
                <span>Send to AI Chat</span>
              </button>
              <button
                type="button"
                disabled={!draftTranscript.trim()}
                onClick={() => onSpeakText(draftTranscript, 'studio_draft_speak')}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-2 text-xs font-medium hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40"
              >
                <Volume2 className="h-3.5 w-3.5" />
                <span>Speak Draft</span>
              </button>
              {draftTranscript && (
                <button
                  type="button"
                  onClick={() => setDraftTranscript('')}
                  className="rounded-lg px-2.5 py-2 text-xs text-slate-400 hover:text-slate-200"
                >
                  Clear
                </button>
              )}
            </div>
          </div>
        </section>

        {/* Voice Conversation History */}
        <section className="rounded-2xl border border-slate-200 dark:border-slate-800/80 bg-white dark:bg-[#080D18] p-5">
          <div className="flex items-center justify-between mb-3">
            <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
              Voice Conversation History
            </h3>
            <span className="font-mono text-xs text-slate-500 tabular-nums">
              {voiceHistory.length} turns
            </span>
          </div>
          {voiceHistory.length === 0 ? (
            <div className="flex items-center gap-2 py-4 text-xs text-slate-500">
              <MicOff className="h-4 w-4" />
              <span>No voice session transcripts recorded yet.</span>
            </div>
          ) : (
            <div className="space-y-2.5 max-h-72 overflow-y-auto">
              {voiceHistory.map((turn) => (
                <div
                  key={turn.id}
                  className="flex items-start justify-between gap-3 rounded-lg border border-slate-100 dark:border-slate-800/70 px-3.5 py-2.5 text-xs"
                >
                  <div className="min-w-0 flex-1">
                    <span className="font-semibold text-cyan-500 mr-2">
                      {turn.role === 'user' ? 'You' : 'STRANGE 11'}
                    </span>
                    <span className="text-slate-700 dark:text-slate-200">{turn.content}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => onSpeakText(turn.content, turn.id)}
                    aria-label="Replay voice turn"
                    className="shrink-0 text-slate-400 hover:text-cyan-400"
                  >
                    <Volume2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
};
