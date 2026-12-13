import { useCallback, useEffect, useRef, useState } from 'react';
import type {
  GeminiVoiceId,
  LanguageCode,
  PersonalityId,
  VoiceCatalogPayload,
  VoiceProfileId,
  VoiceProviderId,
  VoiceStyleId,
} from '../types/strange';
import {
  apiFetch,
  apiJson,
  float32ToPcm16Base64,
  pcm16Base64ToFloat32,
} from '../utils/api';

interface UseVoiceEngineOptions {
  voiceProvider: VoiceProviderId;
  voiceProfileId: VoiceProfileId;
  voiceName: GeminiVoiceId;
  voiceLanguage: string;
  voiceAccent: string;
  voiceStyle: VoiceStyleId;
  voiceCustomStyle?: string;
  voiceSpeed: number;
  voicePitch: number;
  voiceVolume: number;
  voicePronunciationHints: string;
  browserVoiceURI: string;
  micDeviceId: string;
  language: LanguageCode;
  personality: PersonalityId;
  wakeWordEnabled: boolean;
  onWakeWordDetected: () => void;
  onLiveTranscript?: (role: 'user' | 'assistant', text: string) => void;
}

export type TtsPlaybackState = 'idle' | 'loading' | 'playing' | 'paused';
export type MicPermissionState = 'prompt' | 'granted' | 'denied' | 'unsupported';

export interface MicDeviceOption {
  deviceId: string;
  label: string;
}

export interface BrowserVoiceOption {
  voiceURI: string;
  name: string;
  lang: string;
  localService: boolean;
  isIndianEnglish: boolean;
}

const ZERO_BARS = Array.from({ length: 24 }, () => 0.12);

function createSafeAudioContext(preferredSampleRate?: number): AudioContext {
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) {
    throw new Error('Audio playback is not supported in this mobile browser.');
  }
  if (preferredSampleRate) {
    try {
      return new AudioCtx({ sampleRate: preferredSampleRate });
    } catch {
      return new AudioCtx();
    }
  }
  return new AudioCtx();
}

export function useVoiceEngine(options: UseVoiceEngineOptions) {
  const [ttsState, setTtsState] = useState<TtsPlaybackState>('idle');
  const [speakingMessageId, setSpeakingMessageId] = useState<string | null>(null);
  const [ttsError, setTtsError] = useState<string | null>(null);
  const [activeEngineLabel, setActiveEngineLabel] = useState<string>('Standby');
  const [waveformBars, setWaveformBars] = useState<number[]>(ZERO_BARS);
  const [voiceCatalog, setVoiceCatalog] = useState<VoiceCatalogPayload | null>(null);

  // Browser Web Speech API Voices
  const [browserVoices, setBrowserVoices] = useState<BrowserVoiceOption[]>([]);
  const [speechSynthesisSupported, setSpeechSynthesisSupported] = useState(false);

  // Live Full-Duplex Audio
  const [liveConnected, setLiveConnected] = useState(false);
  const [liveStatus, setLiveStatus] = useState<'idle' | 'connecting' | 'listening' | 'speaking'>('idle');
  const [liveAmplitude, setLiveAmplitude] = useState(0);
  const [liveError, setLiveError] = useState<string | null>(null);

  // Wake-word & Dictation / Microphone
  const [wakeWordSupported, setWakeWordSupported] = useState(false);
  const [wakeWordListening, setWakeWordListening] = useState(false);
  const [dictating, setDictating] = useState(false);
  const [dictationMode, setDictationMode] = useState<'gemini' | 'browser' | null>(null);
  const [dictationError, setDictationError] = useState<string | null>(null);
  const [micPermission, setMicPermission] = useState<MicPermissionState>('prompt');
  const [micDevices, setMicDevices] = useState<MicDeviceOption[]>([]);

  const optionsRef = useRef(options);
  optionsRef.current = options;

  // TTS WebAudio Playback Refs
  const ttsAbortRef = useRef<AbortController | null>(null);
  const ttsCtxRef = useRef<AudioContext | null>(null);
  const ttsAnalyserRef = useRef<AnalyserNode | null>(null);
  const ttsGainRef = useRef<GainNode | null>(null);
  const ttsNextStartRef = useRef<number>(0);
  const ttsSourcesRef = useRef<Set<AudioBufferSourceNode>>(new Set());
  const ttsStreamDoneRef = useRef<boolean>(true);
  const ttsRafRef = useRef<number>(0);
  const synthWaveIntervalRef = useRef<number | null>(null);

  // Live API Refs
  const wsRef = useRef<WebSocket | null>(null);
  const inputCtxRef = useRef<AudioContext | null>(null);
  const outputCtxRef = useRef<AudioContext | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const processorRef = useRef<ScriptProcessorNode | null>(null);
  const nextStartTimeRef = useRef<number>(0);
  const activeSourcesRef = useRef<Set<AudioBufferSourceNode>>(new Set());

  // Dictation Refs (held in RAM only, cleared immediately on completion)
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const dictationStreamRef = useRef<MediaStream | null>(null);
  const dictationCtxRef = useRef<AudioContext | null>(null);
  const dictationRafRef = useRef<number>(0);
  const recordedChunksRef = useRef<Blob[]>([]);
  const browserSpeechRecRef = useRef<{ stop: () => void } | null>(null);

  // Wake Word Ref
  const wakeRecRef = useRef<{ stop: () => void } | null>(null);

  const refreshVoiceCatalog = useCallback(async () => {
    try {
      const cat = await apiJson<VoiceCatalogPayload>('/api/ai/voice/catalog');
      setVoiceCatalog(cat);
      return cat;
    } catch {
      return null;
    }
  }, []);

  useEffect(() => {
    void refreshVoiceCatalog();
  }, [refreshVoiceCatalog]);

  // Detect SpeechRecognition support
  useEffect(() => {
    const SpeechRec =
      (window as unknown as { SpeechRecognition?: unknown; webkitSpeechRecognition?: unknown })
        .SpeechRecognition ||
      (window as unknown as { webkitSpeechRecognition?: unknown }).webkitSpeechRecognition;
    setWakeWordSupported(Boolean(SpeechRec));
  }, []);

  // Load real Browser Web Speech API voices via getVoices() + voiceschanged
  useEffect(() => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
      setSpeechSynthesisSupported(false);
      return;
    }
    setSpeechSynthesisSupported(true);

    const loadVoices = () => {
      const raw = window.speechSynthesis.getVoices();
      const mapped: BrowserVoiceOption[] = raw.map((v) => {
        const l = v.lang.toLowerCase();
        const n = v.name.toLowerCase();
        const isIndianEnglish =
          l.startsWith('en-in') ||
          n.includes('india') ||
          n.includes('rishi') ||
          n.includes('veena') ||
          n.includes('heera') ||
          n.includes('neerja') ||
          n.includes('prabhat');
        return {
          voiceURI: v.voiceURI,
          name: v.name,
          lang: v.lang,
          localService: v.localService,
          isIndianEnglish,
        };
      });
      // Prioritize English (India) voices first
      mapped.sort((a, b) => Number(b.isIndianEnglish) - Number(a.isIndianEnglish));
      setBrowserVoices(mapped);
    };

    loadVoices();
    window.speechSynthesis.addEventListener('voiceschanged', loadVoices);
    return () => {
      window.speechSynthesis.removeEventListener('voiceschanged', loadVoices);
    };
  }, []);

  // Enumerate Microphone devices safely without triggering audio recording
  const refreshMicDevices = useCallback(async () => {
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.enumerateDevices) {
      setMicPermission('unsupported');
      return;
    }
    try {
      const devices = await navigator.mediaDevices.enumerateDevices();
      const inputs = devices
        .filter((d) => d.kind === 'audioinput')
        .map((d, idx) => ({
          deviceId: d.deviceId,
          label: d.label || `Microphone ${idx + 1} (Grant access to view name)`,
        }));
      setMicDevices(inputs);
      if (devices.some((d) => d.kind === 'audioinput' && Boolean(d.label))) {
        setMicPermission('granted');
      }
    } catch {
      // ignore enumeration failures on restricted contexts
    }
  }, []);

  useEffect(() => {
    void refreshMicDevices();
    if (typeof navigator !== 'undefined' && navigator.mediaDevices?.addEventListener) {
      const handler = () => void refreshMicDevices();
      navigator.mediaDevices.addEventListener('devicechange', handler);
      return () => navigator.mediaDevices.removeEventListener('devicechange', handler);
    }
    return undefined;
  }, [refreshMicDevices]);

  const requestMicPermission = useCallback(async (): Promise<boolean> => {
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      setMicPermission('unsupported');
      setDictationError('Microphone access is not supported in this browser context.');
      return false;
    }
    try {
      setDictationError(null);
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      stream.getTracks().forEach((t) => t.stop());
      setMicPermission('granted');
      await refreshMicDevices();
      return true;
    } catch (err) {
      setMicPermission('denied');
      setDictationError(
        err instanceof Error ? err.message : 'Microphone permission denied by browser/user.'
      );
      return false;
    }
  }, [refreshMicDevices]);

  const stopWaveformLoops = useCallback(() => {
    if (ttsRafRef.current) {
      cancelAnimationFrame(ttsRafRef.current);
      ttsRafRef.current = 0;
    }
    if (synthWaveIntervalRef.current !== null) {
      window.clearInterval(synthWaveIntervalRef.current);
      synthWaveIntervalRef.current = null;
    }
    setWaveformBars(ZERO_BARS);
    setLiveAmplitude(0);
  }, []);

  const stopSpeech = useCallback(() => {
    ttsAbortRef.current?.abort();
    ttsAbortRef.current = null;
    ttsStreamDoneRef.current = true;
    stopWaveformLoops();

    for (const src of ttsSourcesRef.current) {
      try {
        src.onended = null;
        src.stop();
      } catch {
        // ignore stopped buffer
      }
    }
    ttsSourcesRef.current.clear();

    if (ttsCtxRef.current) {
      void ttsCtxRef.current.close().catch(() => undefined);
      ttsCtxRef.current = null;
      ttsAnalyserRef.current = null;
      ttsGainRef.current = null;
    }

    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }

    setTtsState('idle');
    setSpeakingMessageId(null);
    setActiveEngineLabel('Standby');
  }, [stopWaveformLoops]);

  const startAnalyserMeterLoop = useCallback(() => {
    if (ttsRafRef.current) cancelAnimationFrame(ttsRafRef.current);
    const analyser = ttsAnalyserRef.current;
    if (!analyser) return;
    const bins = new Uint8Array(analyser.frequencyBinCount);

    const tick = () => {
      if (!ttsAnalyserRef.current) return;
      ttsAnalyserRef.current.getByteFrequencyData(bins);
      const bars: number[] = [];
      const stride = Math.max(1, Math.floor(bins.length / 24));
      let energySum = 0;
      for (let i = 0; i < 24; i++) {
        const val = bins[Math.min(bins.length - 1, i * stride)] / 255;
        energySum += val;
        bars.push(Math.max(0.12, Math.min(1, val * 1.35)));
      }
      setWaveformBars(bars);
      setLiveAmplitude(Math.min(1, (energySum / 24) * 1.8));
      ttsRafRef.current = requestAnimationFrame(tick);
    };
    ttsRafRef.current = requestAnimationFrame(tick);
  }, []);

  const pauseSpeech = useCallback(async () => {
    if (ttsCtxRef.current && ttsCtxRef.current.state === 'running') {
      await ttsCtxRef.current.suspend();
      if (ttsRafRef.current) {
        cancelAnimationFrame(ttsRafRef.current);
        ttsRafRef.current = 0;
      }
      setTtsState('paused');
    } else if (typeof window !== 'undefined' && 'speechSynthesis' in window && window.speechSynthesis.speaking) {
      window.speechSynthesis.pause();
      if (synthWaveIntervalRef.current !== null) {
        window.clearInterval(synthWaveIntervalRef.current);
        synthWaveIntervalRef.current = null;
      }
      setTtsState('paused');
    }
  }, []);

  const resumeSpeech = useCallback(async () => {
    if (ttsCtxRef.current && ttsCtxRef.current.state === 'suspended') {
      await ttsCtxRef.current.resume();
      startAnalyserMeterLoop();
      setTtsState('playing');
    } else if (typeof window !== 'undefined' && 'speechSynthesis' in window && window.speechSynthesis.paused) {
      window.speechSynthesis.resume();
      if (synthWaveIntervalRef.current === null) {
        let pulseTick = 0;
        synthWaveIntervalRef.current = window.setInterval(() => {
          pulseTick += 0.45;
          const nextBars = Array.from({ length: 24 }, (_, idx) => {
            const env = 1 - Math.abs(idx - 11.5) / 14;
            return Math.max(
              0.15,
              Math.min(0.95, 0.25 + env * 0.55 * Math.abs(Math.sin(pulseTick + idx * 0.6)))
            );
          });
          setWaveformBars(nextBars);
          setLiveAmplitude(0.45 + 0.3 * Math.abs(Math.sin(pulseTick)));
        }, 90);
      }
      setTtsState('playing');
    }
  }, [startAnalyserMeterLoop]);

  const speakWithBrowserFallback = useCallback(
    (text: string, messageId?: string) => {
      if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
        setTtsError('Browser Speech Synthesis API is unavailable in this browser.');
        setTtsState('idle');
        return;
      }

      window.speechSynthesis.cancel();
      const cleaned = text
        .replace(/```[\s\S]*?```/g, 'Code block omitted.')
        .replace(/\bSTRANGE\s+11\b/g, 'STRANGE Eleven')
        .slice(0, 2800)
        .trim();

      if (!cleaned) {
        setTtsState('idle');
        return;
      }

      const utter = new SpeechSynthesisUtterance(cleaned);
      const allVoices = window.speechSynthesis.getVoices();
      const targetLang = optionsRef.current.voiceLanguage || 'en-IN';

      let chosenVoice =
        allVoices.find((v) => v.voiceURI === optionsRef.current.browserVoiceURI) ||
        allVoices.find((v) => v.lang.toLowerCase() === targetLang.toLowerCase()) ||
        allVoices.find(
          (v) =>
            v.lang.toLowerCase().startsWith('en-in') ||
            v.name.toLowerCase().includes('india')
        ) ||
        allVoices.find((v) =>
          v.lang.toLowerCase().startsWith(targetLang.split('-')[0].toLowerCase())
        ) ||
        allVoices[0];

      if (chosenVoice) {
        utter.voice = chosenVoice;
        utter.lang = chosenVoice.lang;
      } else {
        utter.lang = targetLang;
      }

      utter.rate = Math.max(0.5, Math.min(2, optionsRef.current.voiceSpeed));
      utter.pitch = Math.max(0.5, Math.min(2, optionsRef.current.voicePitch));
      utter.volume = Math.max(0, Math.min(1, optionsRef.current.voiceVolume));

      const voiceDisplay = chosenVoice ? `${chosenVoice.name} (${chosenVoice.lang})` : targetLang;
      setActiveEngineLabel(`Browser Web Speech · ${voiceDisplay}`);
      setSpeakingMessageId(messageId || null);
      setTtsState('playing');

      let pulseTick = 0;
      synthWaveIntervalRef.current = window.setInterval(() => {
        pulseTick += 0.45;
        const nextBars = Array.from({ length: 24 }, (_, idx) => {
          const env = 1 - Math.abs(idx - 11.5) / 14;
          return Math.max(
            0.15,
            Math.min(0.95, 0.25 + env * 0.55 * Math.abs(Math.sin(pulseTick + idx * 0.6)))
          );
        });
        setWaveformBars(nextBars);
        setLiveAmplitude(0.45 + 0.3 * Math.abs(Math.sin(pulseTick)));
      }, 90);

      utter.onboundary = () => {
        pulseTick += 0.9;
      };

      utter.onend = () => {
        stopWaveformLoops();
        setTtsState('idle');
        setSpeakingMessageId(null);
        setActiveEngineLabel('Standby');
      };

      utter.onerror = (ev) => {
        stopWaveformLoops();
        setTtsError(`Browser speech failed: ${ev.error || 'unknown error'}`);
        setTtsState('idle');
        setSpeakingMessageId(null);
        setActiveEngineLabel('Standby');
      };

      window.speechSynthesis.speak(utter);
    },
    [stopWaveformLoops]
  );

  const speakText = useCallback(
    async (
      text: string,
      messageId?: string,
      opts?: { allowFallbackOnError?: boolean; preferStreaming?: boolean }
    ): Promise<boolean> => {
      stopSpeech();
      setTtsError(null);
      if (!text.trim()) return false;

      const cur = optionsRef.current;

      // Explicit Browser Speech provider selection
      if (cur.voiceProvider === 'browser') {
        speakWithBrowserFallback(text, messageId);
        return true;
      }

      setTtsState('loading');
      setSpeakingMessageId(messageId || null);
      setActiveEngineLabel(`Synthesizing via Gemini TTS (${cur.voiceName})...`);

      const controller = new AbortController();
      ttsAbortRef.current = controller;

      try {
        const audioCtx = createSafeAudioContext(24000);
        if (audioCtx.state === 'suspended') {
          await audioCtx.resume();
        }
        const analyser = audioCtx.createAnalyser();
        analyser.fftSize = 128;
        analyser.smoothingTimeConstant = 0.72;

        const gainNode = audioCtx.createGain();
        gainNode.gain.value = Math.max(0, Math.min(1, cur.voiceVolume));
        analyser.connect(gainNode);
        gainNode.connect(audioCtx.destination);

        ttsCtxRef.current = audioCtx;
        ttsAnalyserRef.current = analyser;
        ttsGainRef.current = gainNode;
        ttsNextStartRef.current = audioCtx.currentTime;
        ttsStreamDoneRef.current = false;

        const useStream = opts?.preferStreaming !== false;

        if (useStream) {
          const resp = await apiFetch('/api/ai/tts/stream', {
            method: 'POST',
            body: JSON.stringify({
              text,
              voiceName: cur.voiceName,
              profileId: cur.voiceProfileId,
              language: cur.voiceLanguage,
              accent: cur.voiceAccent,
              style: cur.voiceStyle,
              customStyle: cur.voiceCustomStyle,
              speed: cur.voiceSpeed,
              pitch: cur.voicePitch,
              pronunciationHints: cur.voicePronunciationHints,
            }),
            signal: controller.signal,
          });

          if (!resp.ok || !resp.body) {
            const errJson = (await resp.json().catch(() => ({}))) as { error?: string };
            throw new Error(errJson.error || `Gemini TTS failed (${resp.status})`);
          }

          startAnalyserMeterLoop();
          const reader = resp.body.getReader();
          const decoder = new TextDecoder();
          let sseBuffer = '';
          let activeModelName = 'gemini-3.8-flash-lite-tts';
          let receivedAudio = false;

          while (true) {
            const { done, value } = await reader.read();
            if (done) break;
            if (controller.signal.aborted) return false;

            sseBuffer += decoder.decode(value, { stream: true });
            const blocks = sseBuffer.split('\n\n');
            sseBuffer = blocks.pop() || '';

            for (const block of blocks) {
              const lines = block.split('\n');
              let ev = 'message';
              let dataStr = '';
              for (const l of lines) {
                if (l.startsWith('event:')) ev = l.slice(6).trim();
                if (l.startsWith('data:')) dataStr += l.slice(5).trim();
              }
              if (!dataStr) continue;
              const parsed = JSON.parse(dataStr) as Record<string, any>;

              if (ev === 'meta') {
                activeModelName = parsed.model || activeModelName;
                setActiveEngineLabel(
                  `Gemini TTS · ${activeModelName} · ${parsed.voiceName || cur.voiceName}`
                );
              } else if (ev === 'chunk' && parsed.pcmBase64 && ttsCtxRef.current && ttsAnalyserRef.current) {
                const float32 = pcm16Base64ToFloat32(parsed.pcmBase64);
                const audioBuf = ttsCtxRef.current.createBuffer(1, float32.length, 24000);
                audioBuf.getChannelData(0).set(float32);

                const src = ttsCtxRef.current.createBufferSource();
                src.buffer = audioBuf;
                src.playbackRate.value = Math.max(0.65, Math.min(1.75, optionsRef.current.voiceSpeed));
                src.connect(ttsAnalyserRef.current);

                const startAt = Math.max(ttsCtxRef.current.currentTime, ttsNextStartRef.current);
                src.start(startAt);
                ttsNextStartRef.current = startAt + audioBuf.duration / src.playbackRate.value;

                ttsSourcesRef.current.add(src);
                if (!receivedAudio) {
                  receivedAudio = true;
                  setTtsState('playing');
                }
                src.onended = () => {
                  ttsSourcesRef.current.delete(src);
                  if (ttsStreamDoneRef.current && ttsSourcesRef.current.size === 0) {
                    stopWaveformLoops();
                    setTtsState('idle');
                    setSpeakingMessageId(null);
                    setActiveEngineLabel('Standby');
                  }
                };
              } else if (ev === 'done') {
                ttsStreamDoneRef.current = true;
                if (parsed.usage) {
                  setVoiceCatalog((prev) => (prev ? { ...prev, usage: parsed.usage } : prev));
                }
                void refreshVoiceCatalog();
                if (ttsSourcesRef.current.size === 0) {
                  stopWaveformLoops();
                  setTtsState('idle');
                  setSpeakingMessageId(null);
                  setActiveEngineLabel('Standby');
                }
              } else if (ev === 'error') {
                throw new Error(parsed.error || 'Gemini streaming TTS error');
              }
            }
          }

          ttsStreamDoneRef.current = true;
          if (!receivedAudio) {
            throw new Error('Gemini TTS stream closed without producing audio.');
          }
          return true;
        } else {
          // Unary WAV TTS fallback
          const res = await apiJson<{
            audioBase64: string;
            mimeType: string;
            model: string;
            voiceName: string;
            usage?: VoiceCatalogPayload['usage'];
          }>('/api/ai/tts', {
            method: 'POST',
            body: JSON.stringify({
              text,
              voiceName: cur.voiceName,
              profileId: cur.voiceProfileId,
              language: cur.voiceLanguage,
              accent: cur.voiceAccent,
              style: cur.voiceStyle,
              customStyle: cur.voiceCustomStyle,
              speed: cur.voiceSpeed,
              pitch: cur.voicePitch,
              pronunciationHints: cur.voicePronunciationHints,
            }),
            signal: controller.signal,
          });
          if (controller.signal.aborted) return false;

          const binStr = atob(res.audioBase64);
          const bytes = new Uint8Array(binStr.length);
          for (let i = 0; i < binStr.length; i++) bytes[i] = binStr.charCodeAt(i);
          const audioBuf = await audioCtx.decodeAudioData(bytes.buffer);

          const src = audioCtx.createBufferSource();
          src.buffer = audioBuf;
          src.playbackRate.value = Math.max(0.65, Math.min(1.75, optionsRef.current.voiceSpeed));
          src.connect(analyser);

          ttsSourcesRef.current.add(src);
          ttsStreamDoneRef.current = true;
          setActiveEngineLabel(`Gemini TTS · ${res.model} · ${res.voiceName}`);
          setTtsState('playing');
          startAnalyserMeterLoop();

          src.onended = () => {
            ttsSourcesRef.current.delete(src);
            stopWaveformLoops();
            setTtsState('idle');
            setSpeakingMessageId(null);
            setActiveEngineLabel('Standby');
          };
          src.start();
          void refreshVoiceCatalog();
          return true;
        }
      } catch (err) {
        if (controller.signal.aborted) return false;
        const errMsg = err instanceof Error ? err.message : 'Gemini TTS generation failed';
        stopSpeech();
        setTtsError(errMsg);
        void refreshVoiceCatalog();

        if (opts?.allowFallbackOnError) {
          speakWithBrowserFallback(text, messageId);
          return true;
        }
        return false;
      }
    },
    [
      refreshVoiceCatalog,
      speakWithBrowserFallback,
      startAnalyserMeterLoop,
      stopSpeech,
      stopWaveformLoops,
    ]
  );

  // Dynamically apply volume & playback speed mid-playback
  useEffect(() => {
    if (ttsGainRef.current) {
      ttsGainRef.current.gain.value = Math.max(0, Math.min(1, options.voiceVolume));
    }
  }, [options.voiceVolume]);

  useEffect(() => {
    for (const src of ttsSourcesRef.current) {
      try {
        src.playbackRate.value = Math.max(0.65, Math.min(1.75, options.voiceSpeed));
      } catch {
        // ignore
      }
    }
  }, [options.voiceSpeed]);

  // Live API WebSocket helpers
  const clearLivePlayback = useCallback(() => {
    for (const src of activeSourcesRef.current) {
      try {
        src.stop();
      } catch {
        // ignore
      }
    }
    activeSourcesRef.current.clear();
    if (outputCtxRef.current) {
      nextStartTimeRef.current = outputCtxRef.current.currentTime;
    }
  }, []);

  const stopLiveSession = useCallback(() => {
    clearLivePlayback();
    try {
      processorRef.current?.disconnect();
    } catch {
      // ignore
    }
    processorRef.current = null;
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    if (inputCtxRef.current) {
      void inputCtxRef.current.close();
      inputCtxRef.current = null;
    }
    if (outputCtxRef.current) {
      void outputCtxRef.current.close();
      outputCtxRef.current = null;
    }
    if (wsRef.current) {
      wsRef.current.close();
      wsRef.current = null;
    }
    setLiveConnected(false);
    setLiveStatus('idle');
    setLiveAmplitude(0);
    setActiveEngineLabel('Standby');
  }, [clearLivePlayback]);

  const startLiveSession = useCallback(async () => {
    stopSpeech();
    stopLiveSession();
    setLiveError(null);
    setLiveStatus('connecting');
    setActiveEngineLabel(`Connecting Gemini Live (${optionsRef.current.voiceName})...`);

    try {
      const audioConstraints: MediaTrackConstraints = {
        channelCount: 1,
        sampleRate: 16000,
        echoCancellation: true,
        noiseSuppression: true,
        ...(optionsRef.current.micDeviceId
          ? { deviceId: { exact: optionsRef.current.micDeviceId } }
          : {}),
      };
      const stream = await navigator.mediaDevices.getUserMedia({ audio: audioConstraints });
      streamRef.current = stream;
      setMicPermission('granted');
      void refreshMicDevices();

      const inputCtx = createSafeAudioContext(16000);
      const outputCtx = createSafeAudioContext(24000);
      inputCtxRef.current = inputCtx;
      outputCtxRef.current = outputCtx;
      nextStartTimeRef.current = outputCtx.currentTime;

      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const qs = new URLSearchParams({
        voice: optionsRef.current.voiceName,
        personality: optionsRef.current.personality,
        language: optionsRef.current.language,
      });
      const ws = new WebSocket(`${proto}//${window.location.host}/api/live?${qs.toString()}`);
      wsRef.current = ws;

      const source = inputCtx.createMediaStreamSource(stream);
      const processor = inputCtx.createScriptProcessor(4096, 1, 1);
      processorRef.current = processor;

      processor.onaudioprocess = (e) => {
        const channel = e.inputBuffer.getChannelData(0);
        let sum = 0;
        for (let i = 0; i < channel.length; i++) {
          sum += channel[i] * channel[i];
        }
        const rms = Math.sqrt(sum / channel.length);
        setLiveAmplitude(Math.min(1, rms * 6));

        if (ws.readyState === WebSocket.OPEN) {
          const b64 = float32ToPcm16Base64(channel);
          ws.send(JSON.stringify({ audio: b64 }));
        }
      };

      source.connect(processor);
      processor.connect(inputCtx.destination);

      let inputBufferText = '';
      let outputBufferText = '';

      ws.onmessage = (event) => {
        const msg = JSON.parse(event.data) as {
          ready?: boolean;
          audio?: string;
          inputTranscript?: string;
          outputTranscript?: string;
          interrupted?: boolean;
          turnComplete?: boolean;
          error?: string;
        };

        if (msg.error) {
          setLiveError(msg.error);
          stopLiveSession();
          return;
        }
        if (msg.ready) {
          setLiveConnected(true);
          setLiveStatus('listening');
          setActiveEngineLabel(`Gemini Live · ${optionsRef.current.voiceName}`);
        }
        if (msg.inputTranscript) {
          inputBufferText += msg.inputTranscript;
        }
        if (msg.outputTranscript) {
          if (inputBufferText.trim()) {
            optionsRef.current.onLiveTranscript?.('user', inputBufferText.trim());
            inputBufferText = '';
          }
          outputBufferText += msg.outputTranscript;
        }
        if (msg.interrupted) {
          clearLivePlayback();
          setLiveStatus('listening');
        }
        if (msg.audio && outputCtxRef.current) {
          setLiveStatus('speaking');
          const float32 = pcm16Base64ToFloat32(msg.audio);
          const buf = outputCtxRef.current.createBuffer(1, float32.length, 24000);
          buf.getChannelData(0).set(float32);

          const bufSrc = outputCtxRef.current.createBufferSource();
          bufSrc.buffer = buf;
          bufSrc.connect(outputCtxRef.current.destination);

          const startAt = Math.max(outputCtxRef.current.currentTime, nextStartTimeRef.current);
          bufSrc.start(startAt);
          nextStartTimeRef.current = startAt + buf.duration;

          activeSourcesRef.current.add(bufSrc);
          bufSrc.onended = () => {
            activeSourcesRef.current.delete(bufSrc);
            if (activeSourcesRef.current.size === 0) {
              setLiveStatus('listening');
            }
          };
        }
        if (msg.turnComplete) {
          if (inputBufferText.trim()) {
            optionsRef.current.onLiveTranscript?.('user', inputBufferText.trim());
            inputBufferText = '';
          }
          if (outputBufferText.trim()) {
            optionsRef.current.onLiveTranscript?.('assistant', outputBufferText.trim());
            outputBufferText = '';
          }
        }
      };

      ws.onerror = () => {
        setLiveError('Live voice WebSocket connection failed.');
        stopLiveSession();
      };

      ws.onclose = () => {
        setLiveConnected(false);
        setLiveStatus('idle');
        setActiveEngineLabel('Standby');
      };
    } catch (err) {
      setLiveError(
        err instanceof Error ? err.message : 'Microphone access denied or unavailable.'
      );
      stopLiveSession();
    }
  }, [clearLivePlayback, refreshMicDevices, stopLiveSession, stopSpeech]);

  const interruptLiveAssistant = useCallback(() => {
    clearLivePlayback();
    setLiveStatus('listening');
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ text: ' ' }));
    }
  }, [clearLivePlayback]);

  const stopDictationCleanup = useCallback(() => {
    if (dictationRafRef.current) {
      cancelAnimationFrame(dictationRafRef.current);
      dictationRafRef.current = 0;
    }
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      try {
        mediaRecorderRef.current.stop();
      } catch {
        // ignore
      }
    }
    if (browserSpeechRecRef.current) {
      try {
        browserSpeechRecRef.current.stop();
      } catch {
        // ignore
      }
      browserSpeechRecRef.current = null;
    }
    dictationStreamRef.current?.getTracks().forEach((t) => t.stop());
    dictationStreamRef.current = null;
    if (dictationCtxRef.current) {
      void dictationCtxRef.current.close().catch(() => undefined);
      dictationCtxRef.current = null;
    }
    setDictating(false);
    setDictationMode(null);
    setWaveformBars(ZERO_BARS);
    setLiveAmplitude(0);
  }, []);

  // Studio Speech Recognition & Gemini Audio Transcription (never saves mic recordings)
  const startStudioDictation = useCallback(
    async (params: {
      engine: 'gemini' | 'browser';
      lang?: string;
      onInterim?: (text: string) => void;
      onTranscript: (text: string) => void;
    }) => {
      stopDictationCleanup();
      setDictationError(null);

      const activeLang = params.lang || optionsRef.current.voiceLanguage || 'en-IN';

      if (params.engine === 'browser') {
        const SpeechRecCtor =
          (window as unknown as {
            SpeechRecognition?: new () => any;
            webkitSpeechRecognition?: new () => any;
          }).SpeechRecognition ||
          (window as unknown as { webkitSpeechRecognition?: new () => any })
            .webkitSpeechRecognition;

        if (!SpeechRecCtor) {
          setDictationError(
            'Browser live SpeechRecognition is unsupported here. Use Gemini Transcription mode instead.'
          );
          return;
        }

        const rec = new SpeechRecCtor();
        rec.continuous = true;
        rec.interimResults = true;
        rec.lang = activeLang;

        rec.onresult = (ev: {
          resultIndex: number;
          results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }>;
        }) => {
          let interim = '';
          let finals = '';
          for (let i = ev.resultIndex; i < ev.results.length; i++) {
            const chunk = ev.results[i][0].transcript;
            if (ev.results[i].isFinal) finals += chunk;
            else interim += chunk;
          }
          if (interim && params.onInterim) params.onInterim(interim.trim());
          if (finals.trim()) params.onTranscript(finals.trim());
        };

        rec.onerror = (ev: { error?: string }) => {
          if (ev.error === 'not-allowed') {
            setMicPermission('denied');
          }
          if (ev.error !== 'aborted') {
            setDictationError(`Browser recognition error: ${ev.error || 'unknown'}`);
          }
          stopDictationCleanup();
        };

        rec.onend = () => {
          setDictating(false);
          setDictationMode(null);
        };

        try {
          rec.start();
          browserSpeechRecRef.current = rec;
          setDictating(true);
          setDictationMode('browser');
        } catch (err) {
          setDictationError(
            err instanceof Error ? err.message : 'Unable to start browser speech recognition.'
          );
        }
        return;
      }

      // Gemini Speech-to-Text Recording (in-memory only, zero saved audio files)
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: {
            channelCount: 1,
            echoCancellation: true,
            noiseSuppression: true,
            ...(optionsRef.current.micDeviceId
              ? { deviceId: { exact: optionsRef.current.micDeviceId } }
              : {}),
          },
        });
        dictationStreamRef.current = stream;
        setMicPermission('granted');
        void refreshMicDevices();

        // Live microphone meter loop while recording
        const micCtx = createSafeAudioContext();
        const micSrc = micCtx.createMediaStreamSource(stream);
        const micAnalyser = micCtx.createAnalyser();
        micAnalyser.fftSize = 64;
        micSrc.connect(micAnalyser);
        dictationCtxRef.current = micCtx;
        const bins = new Uint8Array(micAnalyser.frequencyBinCount);

        const updateMicMeter = () => {
          micAnalyser.getByteFrequencyData(bins);
          let sum = 0;
          const nextBars = Array.from({ length: 24 }, (_, idx) => {
            const val = bins[idx % bins.length] / 255;
            sum += val;
            return Math.max(0.12, Math.min(1, val * 1.4));
          });
          setWaveformBars(nextBars);
          setLiveAmplitude(Math.min(1, (sum / 24) * 2.2));
          dictationRafRef.current = requestAnimationFrame(updateMicMeter);
        };
        dictationRafRef.current = requestAnimationFrame(updateMicMeter);

        const recorder = new MediaRecorder(stream);
        recordedChunksRef.current = [];
        mediaRecorderRef.current = recorder;

        recorder.ondataavailable = (e) => {
          if (e.data.size > 0) recordedChunksRef.current.push(e.data);
        };

        recorder.onstop = () => {
          stream.getTracks().forEach((t) => t.stop());
          const blob = new Blob(recordedChunksRef.current, {
            type: recorder.mimeType || 'audio/webm',
          });
          // Wipe audio buffer immediately from memory array after Blob capture
          recordedChunksRef.current = [];

          const reader = new FileReader();
          reader.onloadend = async () => {
            const dataUrl = String(reader.result || '');
            const base64 = dataUrl.includes(',') ? dataUrl.split(',')[1] : dataUrl;
            try {
              const resp = await apiJson<{ transcript: string }>('/api/ai/transcribe', {
                method: 'POST',
                body: JSON.stringify({
                  audioBase64: base64,
                  mimeType: blob.type || 'audio/webm',
                  languageHint: activeLang,
                }),
              });
              if (resp.transcript) params.onTranscript(resp.transcript);
            } catch (err) {
              setDictationError(
                err instanceof Error ? err.message : 'Gemini audio transcription failed.'
              );
            }
          };
          reader.readAsDataURL(blob);
        };

        recorder.start();
        setDictating(true);
        setDictationMode('gemini');
      } catch (err) {
        setMicPermission('denied');
        setDictationError(
          err instanceof Error ? err.message : 'Microphone permission denied or unavailable.'
        );
        stopDictationCleanup();
      }
    },
    [refreshMicDevices, stopDictationCleanup]
  );

  // Legacy quick dictation toggle for Chat & Home command bars
  const toggleDictation = useCallback(
    async (onResult: (transcript: string) => void) => {
      if (dictating) {
        stopDictationCleanup();
        return;
      }
      await startStudioDictation({
        engine: 'gemini',
        lang: optionsRef.current.voiceLanguage,
        onTranscript: onResult,
      });
    },
    [dictating, startStudioDictation, stopDictationCleanup]
  );

  // Wake-Word "Hey Strange" listener when explicitly enabled
  useEffect(() => {
    if (!options.wakeWordEnabled || liveConnected) {
      wakeRecRef.current?.stop();
      wakeRecRef.current = null;
      setWakeWordListening(false);
      return;
    }

    const SpeechRecCtor =
      (window as unknown as {
        SpeechRecognition?: new () => any;
        webkitSpeechRecognition?: new () => any;
      }).SpeechRecognition ||
      (window as unknown as { webkitSpeechRecognition?: new () => any }).webkitSpeechRecognition;

    if (!SpeechRecCtor) return;

    let active = true;
    const rec = new SpeechRecCtor();
    rec.continuous = true;
    rec.interimResults = true;
    rec.lang =
      options.voiceLanguage ||
      (options.language === 'hi' ? 'hi-IN' : options.language === 'mr' ? 'mr-IN' : 'en-IN');

    rec.onresult = (event: { results: ArrayLike<{ 0: { transcript: string } }> }) => {
      for (let i = 0; i < event.results.length; i++) {
        const transcript = event.results[i][0].transcript.toLowerCase();
        if (transcript.includes('hey strange') || transcript.includes('ok strange')) {
          rec.stop();
          optionsRef.current.onWakeWordDetected();
          break;
        }
      }
    };

    rec.onend = () => {
      if (active && optionsRef.current.wakeWordEnabled) {
        try {
          rec.start();
        } catch {
          // ignore
        }
      }
    };

    try {
      rec.start();
      wakeRecRef.current = rec;
      setWakeWordListening(true);
    } catch {
      setWakeWordListening(false);
    }

    return () => {
      active = false;
      try {
        rec.stop();
      } catch {
        // ignore
      }
      setWakeWordListening(false);
    };
  }, [options.wakeWordEnabled, options.voiceLanguage, options.language, liveConnected]);

  useEffect(() => {
    return () => {
      stopSpeech();
      stopLiveSession();
      stopDictationCleanup();
    };
  }, [stopDictationCleanup, stopLiveSession, stopSpeech]);

  return {
    ttsState,
    speakingMessageId,
    ttsError,
    clearTtsError: () => setTtsError(null),
    activeEngineLabel,
    waveformBars,
    voiceCatalog,
    refreshVoiceCatalog,
    browserVoices,
    speechSynthesisSupported,
    speakText,
    speakWithBrowserFallback,
    stopSpeech,
    pauseSpeech,
    resumeSpeech,
    liveConnected,
    liveStatus,
    liveAmplitude,
    liveError,
    startLiveSession,
    stopLiveSession,
    interruptLiveAssistant,
    dictating,
    dictationMode,
    dictationError,
    micPermission,
    micDevices,
    requestMicPermission,
    refreshMicDevices,
    startStudioDictation,
    stopDictation: stopDictationCleanup,
    toggleDictation,
    wakeWordSupported,
    wakeWordListening,
  };
}
