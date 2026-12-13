import React, { useEffect, useRef, useState } from 'react';
import {
  Box,
  History,
  Mic,
  MicOff,
  Send,
  Sparkles,
  Square,
  Upload,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { AuthUser, Conversation, UserPreferences } from '../../types/platform.ts';
import { apiFetch, fileToBase64, streamSsePost } from '../../services/apiClient.ts';
import { MarkdownRenderer } from '../MarkdownRenderer.tsx';
import { HolographicBrain3D, VoiceBrainState } from '../voice/HolographicBrain3D.tsx';
import { VoiceModeOverlay } from '../voice/VoiceModeOverlay.tsx';

interface VoiceTurn {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  engine?: string;
}

interface VoiceAssistantPageProps {
  user?: AuthUser;
  onUpdatePreferences?: (prefs: Partial<UserPreferences>) => Promise<void>;
  onOpenConversation?: (convId: string) => void;
}

const VOICES = [
  { id: 'Kore', label: 'Kore (Balanced Female)' },
  { id: 'Zephyr', label: 'Zephyr (Clear Female)' },
  { id: 'Puck', label: 'Puck (Expressive Male)' },
  { id: 'Charon', label: 'Charon (Deep Male)' },
  { id: 'Fenrir', label: 'Fenrir (Bold Male)' },
];

const LANGUAGES: Array<{ code: 'en-US' | 'hi-IN' | 'mr-IN'; label: string }> = [
  { code: 'en-US', label: 'English (en-US)' },
  { code: 'hi-IN', label: 'Hindi (hi-IN)' },
  { code: 'mr-IN', label: 'Marathi (mr-IN)' },
];

export const VoiceAssistantPage: React.FC<VoiceAssistantPageProps> = ({
  user,
  onUpdatePreferences,
  onOpenConversation,
}) => {
  const [micPermission, setMicPermission] = useState<
    'checking' | 'granted' | 'prompt' | 'denied' | 'unsupported'
  >('checking');
  const [listening, setListening] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const [thinking, setThinking] = useState(false);
  const [voiceName, setVoiceName] = useState(user?.preferences.voiceName || 'Kore');
  const [language, setLanguage] = useState<'en-US' | 'hi-IN' | 'mr-IN'>(
    user?.preferences.voiceLanguage || 'en-US'
  );
  const [speed, setSpeed] = useState(user?.preferences.voiceSpeed || 1.0);
  const [ttsMode, setTtsMode] = useState<'auto' | 'browser'>('auto');
  const [draftText, setDraftText] = useState('');
  const [turns, setTurns] = useState<VoiceTurn[]>([]);
  const [savedVoiceThreads, setSavedVoiceThreads] = useState<Conversation[]>([]);
  const [statusError, setStatusError] = useState('');
  const [lastEngineNotice, setLastEngineNotice] = useState('');
  const [audioLevel, setAudioLevel] = useState(0);
  const [lightweightBrain, setLightweightBrain] = useState(Boolean(user?.preferences.reducedMotion));
  const [liveOverlayOpen, setLiveOverlayOpen] = useState(false);

  const recognitionRef = useRef<{ stop: () => void; start: () => void } | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioFileRef = useRef<HTMLInputElement | null>(null);
  const meterCtxRef = useRef<AudioContext | null>(null);
  const meterStreamRef = useRef<MediaStream | null>(null);
  const meterRafRef = useRef<number | null>(null);
  const outputCtxRef = useRef<AudioContext | null>(null);
  const outputSourceRef = useRef<AudioBufferSourceNode | null>(null);

  const brainState: VoiceBrainState = statusError
    ? 'error'
    : thinking
      ? 'thinking'
      : speaking
        ? 'speaking'
        : listening
          ? 'listening'
          : 'idle';

  const stopMeter = () => {
    if (meterRafRef.current) {
      cancelAnimationFrame(meterRafRef.current);
      meterRafRef.current = null;
    }
    if (meterStreamRef.current) {
      meterStreamRef.current.getTracks().forEach((t) => t.stop());
      meterStreamRef.current = null;
    }
    if (meterCtxRef.current) {
      void meterCtxRef.current.close().catch(() => {});
      meterCtxRef.current = null;
    }
    setAudioLevel(0);
  };

  const startAnalyserLoop = (analyser: AnalyserNode) => {
    if (meterRafRef.current) cancelAnimationFrame(meterRafRef.current);
    const arr = new Uint8Array(analyser.frequencyBinCount);
    const tick = () => {
      analyser.getByteFrequencyData(arr);
      let sum = 0;
      for (let i = 0; i < arr.length; i++) sum += arr[i];
      setAudioLevel(Math.min(1, (sum / Math.max(1, arr.length) / 255) * 1.5));
      meterRafRef.current = requestAnimationFrame(tick);
    };
    meterRafRef.current = requestAnimationFrame(tick);
  };

  const loadVoiceHistory = async () => {
    try {
      const res = await apiFetch<{ conversations: Conversation[] }>('/api/conversations');
      setSavedVoiceThreads(
        res.conversations.filter(
          (c) => c.model === 'gemini-4-live' || c.provider === 'voice' || c.mode === 'voice'
        ).slice(0, 6)
      );
    } catch {
      // Ignore history load error
    }
  };

  useEffect(() => {
    const checkPermissions = async () => {
      if (!navigator.mediaDevices?.getUserMedia) {
        setMicPermission('unsupported');
        return;
      }
      try {
        if (navigator.permissions?.query) {
          const status = await navigator.permissions.query({ name: 'microphone' as PermissionName });
          setMicPermission(status.state as 'granted' | 'prompt' | 'denied');
          status.onchange = () => {
            setMicPermission(status.state as 'granted' | 'prompt' | 'denied');
          };
          return;
        }
      } catch {
        // Older browsers throw on permissions.query('microphone')
      }
      setMicPermission('prompt');
    };
    void checkPermissions();
    void loadVoiceHistory();

    return () => {
      interruptPlayback();
      stopMeter();
      recognitionRef.current?.stop();
      if (outputCtxRef.current) {
        void outputCtxRef.current.close().catch(() => {});
        outputCtxRef.current = null;
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const interruptPlayback = () => {
    if (outputSourceRef.current) {
      try {
        outputSourceRef.current.stop();
      } catch {
        // Ignore already stopped
      }
      outputSourceRef.current = null;
    }
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.src = '';
      audioRef.current = null;
    }
    if ('speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    if (!listening) stopMeter();
    setSpeaking(false);
  };

  const speakResponse = async (text: string) => {
    interruptPlayback();
    const cleanText = text.replace(/[#*`>_~]/g, ' ').trim();
    if (!cleanText) return;

    if (ttsMode === 'auto') {
      try {
        setSpeaking(true);
        const res = await apiFetch<{ audioBase64: string; mimeType: string; modelUsed: string }>(
          '/api/voice/synthesize',
          {
            method: 'POST',
            body: JSON.stringify({
              text: cleanText,
              voiceName,
              style: `Speak clearly in ${
                language === 'hi-IN' ? 'Hindi' : language === 'mr-IN' ? 'Marathi' : 'English'
              }`,
            }),
          }
        );

        const binStr = atob(res.audioBase64);
        const bytes = new Uint8Array(binStr.length);
        for (let i = 0; i < binStr.length; i++) bytes[i] = binStr.charCodeAt(i);

        try {
          if (!outputCtxRef.current) {
            outputCtxRef.current = new AudioContext();
          }
          const ctx = outputCtxRef.current;
          if (ctx.state === 'suspended') await ctx.resume();
          const decoded = await ctx.decodeAudioData(bytes.buffer.slice(0));
          const src = ctx.createBufferSource();
          const analyser = ctx.createAnalyser();
          analyser.fftSize = 128;
          src.buffer = decoded;
          src.playbackRate.value = speed;
          src.connect(analyser);
          analyser.connect(ctx.destination);
          outputSourceRef.current = src;
          startAnalyserLoop(analyser);
          setLastEngineNotice(`Neural TTS active (${res.modelUsed} · ${voiceName})`);
          src.onended = () => {
            outputSourceRef.current = null;
            stopMeter();
            setSpeaking(false);
          };
          src.start(ctx.currentTime);
          return;
        } catch {
          const audio = new Audio(`data:${res.mimeType};base64,${res.audioBase64}`);
          audio.playbackRate = speed;
          audioRef.current = audio;
          setLastEngineNotice(`Neural TTS active (${res.modelUsed} · ${voiceName})`);
          audio.onended = () => setSpeaking(false);
          audio.onerror = () => setSpeaking(false);
          await audio.play();
          return;
        }
      } catch (err) {
        setSpeaking(false);
        setLastEngineNotice(
          `Cloud TTS unavailable (${err instanceof Error ? err.message : 'error'}); falling back to browser voice.`
        );
      }
    }

    if ('speechSynthesis' in window) {
      const utter = new SpeechSynthesisUtterance(cleanText);
      utter.lang = language;
      utter.rate = speed;
      utter.onstart = () => setSpeaking(true);
      utter.onend = () => setSpeaking(false);
      utter.onerror = () => setSpeaking(false);
      setLastEngineNotice('Browser Web Speech synthesis active');
      window.speechSynthesis.speak(utter);
    } else {
      setStatusError('Neither cloud TTS nor browser SpeechSynthesis is available on this device.');
    }
  };

  const submitVoiceQuery = async (spokenText: string) => {
    const clean = spokenText.trim();
    if (!clean || thinking) return;
    setStatusError('');
    interruptPlayback();

    const userTurn: VoiceTurn = { id: `u_${Date.now()}`, role: 'user', text: clean };
    const nextTurns = [...turns, userTurn];
    setTurns(nextTurns);
    setDraftText('');
    setThinking(true);

    let fullReply = '';
    let usedModel = '';

    try {
      await streamSsePost(
        '/api/chat/stream',
        {
          prompt: clean,
          mode: 'auto',
          temporary: true,
          temporaryMessages: nextTurns.slice(-10).map((t) => ({ role: t.role, content: t.text })),
        },
        {
          onChunk: (d) => {
            fullReply += d;
          },
          onDone: (done) => {
            usedModel = done.modelUsed;
          },
        }
      );

      if (fullReply.trim()) {
        setTurns((prev) => [
          ...prev,
          { id: `a_${Date.now()}`, role: 'assistant', text: fullReply, engine: usedModel },
        ]);
        await speakResponse(fullReply);
      }
    } catch (err) {
      setStatusError(err instanceof Error ? err.message : 'Voice AI request failed.');
    } finally {
      setThinking(false);
    }
  };

  const startSpeechRecognition = async () => {
    setStatusError('');
    interruptPlayback();

    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      setMicPermission('granted');
    } catch {
      setMicPermission('denied');
      setStatusError('Microphone permission denied. Grant microphone access in your browser settings.');
      return;
    }

    // Live mic audio-reactivity for HolographicBrain3D
    stopMeter();
    meterStreamRef.current = stream;
    const mCtx = new AudioContext();
    meterCtxRef.current = mCtx;
    const mSrc = mCtx.createMediaStreamSource(stream);
    const mAnalyser = mCtx.createAnalyser();
    mAnalyser.fftSize = 128;
    mSrc.connect(mAnalyser);
    startAnalyserLoop(mAnalyser);

    const Win = window as unknown as {
      SpeechRecognition?: new () => any;
      webkitSpeechRecognition?: new () => any;
    };

    const SpeechCtor = Win.SpeechRecognition || Win.webkitSpeechRecognition;
    if (SpeechCtor) {
      const rec = new SpeechCtor();
      rec.lang = language;
      rec.interimResults = true;
      rec.continuous = false;

      let latestTranscript = '';
      rec.onresult = (event: { results: ArrayLike<{ 0: { transcript: string } }> }) => {
        const items: string[] = [];
        for (let i = 0; i < event.results.length; i++) {
          items.push(event.results[i][0].transcript);
        }
        latestTranscript = items.join(' ');
        setDraftText(latestTranscript);
      };
      rec.onerror = (event: { error: string }) => {
        setListening(false);
        stopMeter();
        if (event.error !== 'aborted') {
          setStatusError(`Speech recognition error: ${event.error}`);
        }
      };
      rec.onend = () => {
        setListening(false);
        stopMeter();
        if (latestTranscript.trim()) {
          void submitVoiceQuery(latestTranscript);
        }
      };

      recognitionRef.current = rec;
      setListening(true);
      rec.start();
      return;
    }

    try {
      const recorder = new MediaRecorder(stream);
      const chunks: Blob[] = [];
      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunks.push(ev.data);
      };
      recorder.onstop = async () => {
        stopMeter();
        setListening(false);
        const blob = new Blob(chunks, { type: recorder.mimeType || 'audio/webm' });
        const file = new File([blob], 'voice.webm', { type: blob.type });
        const base64 = await fileToBase64(file);
        const res = await apiFetch<{ text: string }>('/api/voice/transcribe', {
          method: 'POST',
          body: JSON.stringify({
            audioBase64: base64,
            mimeType: blob.type || 'audio/webm',
            languageHint: language,
          }),
        });
        if (res.text) await submitVoiceQuery(res.text);
      };
      mediaRecorderRef.current = recorder;
      setListening(true);
      recorder.start();
    } catch (err) {
      stopMeter();
      setListening(false);
      setStatusError(err instanceof Error ? err.message : 'Unable to start audio capture.');
    }
  };

  const stopListening = () => {
    recognitionRef.current?.stop();
    if (mediaRecorderRef.current && mediaRecorderRef.current.state === 'recording') {
      mediaRecorderRef.current.stop();
    }
    stopMeter();
    setListening(false);
  };

  const handleTranscribeUploadedAudio = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setStatusError('');
    setThinking(true);
    try {
      const audioBase64 = await fileToBase64(file);
      const res = await apiFetch<{ text: string }>('/api/voice/transcribe', {
        method: 'POST',
        body: JSON.stringify({
          audioBase64,
          mimeType: file.type || 'audio/mpeg',
          languageHint: language,
        }),
      });
      setDraftText(res.text);
      if (res.text.trim()) {
        await submitVoiceQuery(res.text);
      }
    } catch (err) {
      setStatusError(err instanceof Error ? err.message : 'Audio transcription failed.');
    } finally {
      setThinking(false);
      e.target.value = '';
    }
  };

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 py-8 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl font-bold text-slate-900 dark:text-white">
            Voice Studio &amp; 3D Neural Core
          </h2>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            Real-time speech-to-text, English/Hindi/Marathi neural TTS, audio transcription, and holographic audio-reactive brain visualization.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => setLightweightBrain((v) => !v)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B111E] px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:border-violet-500/50 cursor-pointer"
          >
            <Box className="w-3.5 h-3.5 text-violet-400" />
            <span>{lightweightBrain ? '2D Lightweight Mode' : '3D Holographic Mode'}</span>
          </button>

          {user && (
            <button
              type="button"
              onClick={() => setLiveOverlayOpen(true)}
              className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-500 cursor-pointer"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>Start Real-Time Voice</span>
            </button>
          )}
        </div>
      </div>

      {/* Interactive 3D Holographic Brain Stage */}
      <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-[#05070B] text-white p-6 grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
        <div className="lg:col-span-5 flex flex-col items-center justify-center py-2">
          <HolographicBrain3D
            state={brainState}
            audioLevel={audioLevel}
            reducedMotion={Boolean(user?.preferences.reducedMotion)}
            forceLightweight={lightweightBrain}
            sizeClassName="w-56 h-56 sm:w-64 sm:h-64"
            onClick={() => {
              if (speaking) interruptPlayback();
              else if (listening) stopListening();
              else void startSpeechRecognition();
            }}
          />
          <div className="mt-2 text-xs text-slate-300 font-medium capitalize">
            State: <span className="text-sky-400">{brainState}</span> · Mic: {micPermission}
          </div>
        </div>

        <div className="lg:col-span-7 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs text-slate-400 mb-1">Language</label>
              <select
                value={language}
                onChange={(e) => setLanguage(e.target.value as 'en-US' | 'hi-IN' | 'mr-IN')}
                className="w-full rounded-lg border border-slate-700 bg-[#0B111E] px-3 py-2 text-xs text-white"
              >
                {LANGUAGES.map((l) => (
                  <option key={l.code} value={l.code}>
                    {l.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs text-slate-400 mb-1">Voice Profile</label>
              <select
                value={voiceName}
                onChange={(e) => setVoiceName(e.target.value)}
                className="w-full rounded-lg border border-slate-700 bg-[#0B111E] px-3 py-2 text-xs text-white"
              >
                {VOICES.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs text-slate-400 mb-1">Playback Speed ({speed.toFixed(2)}x)</label>
              <input
                type="range"
                min="0.75"
                max="1.5"
                step="0.05"
                value={speed}
                onChange={(e) => setSpeed(Number(e.target.value))}
                className="w-full mt-2 accent-sky-400"
              />
            </div>

            <div>
              <label className="block text-xs text-slate-400 mb-1">Voice Output Engine</label>
              <select
                value={ttsMode}
                onChange={(e) => setTtsMode(e.target.value as 'auto' | 'browser')}
                className="w-full rounded-lg border border-slate-700 bg-[#0B111E] px-3 py-2 text-xs text-white"
              >
                <option value="auto">Cloud Neural TTS (Browser Fallback)</option>
                <option value="browser">Browser SpeechSynthesis Only</option>
              </select>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 pt-1">
            {listening ? (
              <button
                type="button"
                onClick={stopListening}
                className="inline-flex items-center gap-2 rounded-lg bg-red-600 px-4 py-2.5 text-xs font-semibold text-white hover:bg-red-500 cursor-pointer"
              >
                <MicOff className="w-4 h-4" />
                <span>Stop Listening</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => void startSpeechRecognition()}
                disabled={micPermission === 'unsupported'}
                className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2.5 text-xs font-semibold text-white hover:bg-blue-500 disabled:opacity-40 cursor-pointer"
              >
                <Mic className="w-4 h-4" />
                <span>Start Listening</span>
              </button>
            )}

            <button
              type="button"
              onMouseDown={() => void startSpeechRecognition()}
              onMouseUp={stopListening}
              onTouchStart={() => void startSpeechRecognition()}
              onTouchEnd={stopListening}
              disabled={micPermission === 'unsupported'}
              className="inline-flex items-center gap-2 rounded-lg border border-slate-700 bg-[#0B111E] px-3.5 py-2.5 text-xs font-medium text-slate-200 hover:border-sky-500 disabled:opacity-40 cursor-pointer select-none"
            >
              <Volume2 className="w-4 h-4 text-sky-400" />
              <span>Push-to-Talk</span>
            </button>

            {speaking && (
              <button
                type="button"
                onClick={interruptPlayback}
                className="inline-flex items-center gap-2 rounded-lg border border-amber-500/50 bg-amber-500/10 px-3.5 py-2.5 text-xs font-semibold text-amber-300 hover:bg-amber-500/20 cursor-pointer"
              >
                <VolumeX className="w-4 h-4" />
                <span>Interrupt Speech</span>
              </button>
            )}

            <input
              ref={audioFileRef}
              type="file"
              accept="audio/*"
              onChange={(e) => void handleTranscribeUploadedAudio(e)}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => audioFileRef.current?.click()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-[#0B111E] px-3.5 py-2.5 text-xs text-slate-200 hover:border-sky-500 cursor-pointer"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>Transcribe Audio</span>
            </button>
          </div>

          {lastEngineNotice && <div className="text-xs text-slate-400">{lastEngineNotice}</div>}
          {statusError && (
            <div className="rounded-lg border border-red-500/40 bg-red-950/50 p-3 text-xs text-red-200">
              {statusError}
            </div>
          )}
        </div>
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Transcript & Text Prompt */}
        <div className="lg:col-span-8 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B111E] p-5 space-y-4">
          <div className="flex gap-2">
            <input
              type="text"
              value={draftText}
              onChange={(e) => setDraftText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') void submitVoiceQuery(draftText);
              }}
              placeholder="Transcript appears here (or type a message to hear spoken reply)..."
              className="flex-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#05070B] px-3.5 py-2 text-sm"
            />
            <button
              type="button"
              onClick={() => void submitVoiceQuery(draftText)}
              disabled={thinking || !draftText.trim()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-500 disabled:opacity-40 cursor-pointer"
            >
              <Send className="w-3.5 h-3.5" />
              <span>{thinking ? 'Thinking...' : 'Ask'}</span>
            </button>
          </div>

          <div className="space-y-3 max-h-[380px] overflow-y-auto">
            {turns.length === 0 ? (
              <div className="text-xs text-slate-500 py-8 text-center">
                Tap the 3D Holographic Brain or Start Listening to begin a spoken conversation.
              </div>
            ) : (
              turns.map((turn) => (
                <div
                  key={turn.id}
                  className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#05070B] p-3.5 space-y-1.5"
                >
                  <div className="flex items-center justify-between text-xs text-slate-500">
                    <span className="font-semibold text-slate-900 dark:text-white">
                      {turn.role === 'user' ? user?.name || 'You' : 'STRANGE 11'}
                    </span>
                    {turn.role === 'assistant' && (
                      <button
                        type="button"
                        onClick={() => void speakResponse(turn.text)}
                        className="inline-flex items-center gap-1 text-sky-500 hover:underline cursor-pointer"
                      >
                        {speaking ? <Square className="w-3 h-3" /> : <Volume2 className="w-3 h-3" />}
                        <span>Replay</span>
                      </button>
                    )}
                  </div>
                  <MarkdownRenderer content={turn.text} />
                </div>
              ))
            )}
          </div>
        </div>

        {/* Saved Voice History */}
        <div className="lg:col-span-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B111E] p-5 space-y-3">
          <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white">
            <History className="w-4 h-4 text-violet-400" />
            <span>Saved Voice Sessions</span>
          </div>
          {savedVoiceThreads.length === 0 ? (
            <div className="text-xs text-slate-500 py-6">
              Real-time voice conversations are automatically saved here so you can reopen or export them later.
            </div>
          ) : (
            <div className="divide-y divide-slate-200 dark:divide-slate-800">
              {savedVoiceThreads.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => onOpenConversation?.(c.id)}
                  className="w-full py-2.5 text-left hover:text-sky-500 transition-colors cursor-pointer"
                >
                  <div className="text-xs font-medium text-slate-900 dark:text-slate-100 truncate">
                    {c.title}
                  </div>
                  <div className="text-[11px] text-slate-500 mt-0.5">
                    {c.model} · {new Date(c.updatedAt).toLocaleDateString()}
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      {user && onUpdatePreferences && (
        <VoiceModeOverlay
          isOpen={liveOverlayOpen}
          user={user}
          conversationId={null}
          recentMessages={[]}
          onClose={() => {
            setLiveOverlayOpen(false);
            void loadVoiceHistory();
          }}
          onUpdatePreferences={onUpdatePreferences}
          onVoiceTurnLogged={() => {
            void loadVoiceHistory();
          }}
        />
      )}
    </div>
  );
};
