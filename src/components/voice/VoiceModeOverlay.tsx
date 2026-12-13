import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Box,
  Mic,
  MicOff,
  Pause,
  PhoneOff,
  Play,
  RefreshCw,
  Shield,
  SlidersHorizontal,
  Volume2,
  VolumeX,
  WifiOff,
  X,
} from 'lucide-react';
import { AuthUser, ChatMessage, UserPreferences } from '../../types/platform.ts';
import {
  apiFetch,
  fileToBase64,
  getMemorySessionToken,
  streamSsePost,
} from '../../services/apiClient.ts';
import { HolographicBrain3D } from './HolographicBrain3D.tsx';

export type VoiceCoreState =
  | 'idle'
  | 'listening'
  | 'thinking'
  | 'speaking'
  | 'error'
  | 'disconnected';

interface VoiceCapabilityEngine {
  id: 'gemini-live' | 'cloud-tts' | 'openai-realtime' | 'browser';
  label: string;
  available: boolean;
  model: string;
  reason: string;
}

interface CloudVoiceOption {
  id: string;
  label: string;
  gender: string;
  tone: string;
}

interface VoiceCapabilitiesResponse {
  engines: VoiceCapabilityEngine[];
  cloudVoices: CloudVoiceOption[];
  styles: string[];
}

interface LiveTranscriptLine {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  timestamp: string;
}

interface VoiceModeOverlayProps {
  isOpen: boolean;
  user: AuthUser;
  conversationId: string | null;
  projectId?: string | null;
  recentMessages: ChatMessage[];
  onClose: () => void;
  onUpdatePreferences: (prefs: Partial<UserPreferences>) => Promise<void>;
  onVoiceTurnLogged: (payload: {
    conversationId: string;
    title?: string;
    userText: string;
    assistantText: string;
    modelUsed: string;
    providerUsed: string;
  }) => void;
}

function pcmFloatToInt16Base64(floatData: Float32Array): string {
  const int16 = new Int16Array(floatData.length);
  for (let i = 0; i < floatData.length; i++) {
    const s = Math.max(-1, Math.min(1, floatData[i]));
    int16[i] = s < 0 ? s * 0x8000 : s * 0x7fff;
  }
  const bytes = new Uint8Array(int16.buffer);
  let binary = '';
  for (let i = 0; i < bytes.byteLength; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function base64ToInt16AudioBuffer(ctx: AudioContext, base64: string): AudioBuffer {
  const binary = atob(base64);
  const len = binary.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  const int16 = new Int16Array(bytes.buffer);
  const float32 = new Float32Array(int16.length);
  for (let i = 0; i < int16.length; i++) {
    float32[i] = int16[i] / 32768;
  }
  const buffer = ctx.createBuffer(1, float32.length, 24000);
  buffer.getChannelData(0).set(float32);
  return buffer;
}

export const VoiceModeOverlay: React.FC<VoiceModeOverlayProps> = ({
  isOpen,
  user,
  conversationId,
  projectId,
  recentMessages,
  onClose,
  onUpdatePreferences,
  onVoiceTurnLogged,
}) => {
  const [capabilities, setCapabilities] = useState<VoiceCapabilitiesResponse | null>(null);
  const [coreState, setCoreState] = useState<VoiceCoreState>('idle');
  const [statusLabel, setStatusLabel] = useState('Initializing microphone...');
  const [errorMsg, setErrorMsg] = useState('');
  const [micMuted, setMicMuted] = useState(false);
  const [paused, setPaused] = useState(false);
  const [speakerMuted, setSpeakerMuted] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [lightweightBrain, setLightweightBrain] = useState(Boolean(user.preferences.reducedMotion));
  const [audioLevel, setAudioLevel] = useState(0);

  // Voice settings synced with user preferences
  const [selectedEngine, setSelectedEngine] = useState<'auto' | 'gemini-live' | 'cloud-tts' | 'browser'>(
    user.preferences.voiceEngine || 'auto'
  );
  const [voiceName, setVoiceName] = useState(user.preferences.voiceName || 'Zephyr');
  const [voiceStyle, setVoiceStyle] = useState(user.preferences.voiceStyle || 'Natural');
  const [voiceLanguage, setVoiceLanguage] = useState<'en-US' | 'hi-IN' | 'mr-IN'>(
    user.preferences.voiceLanguage || 'en-US'
  );
  const [voiceSpeed, setVoiceSpeed] = useState(user.preferences.voiceSpeed || 1);
  const [voiceVolume, setVoiceVolume] = useState(user.preferences.voiceVolume ?? 1);
  const [voiceExpressiveness, setVoiceExpressiveness] = useState<'balanced' | 'calm' | 'expressive'>(
    user.preferences.voiceExpressiveness || 'balanced'
  );
  const [browserVoices, setBrowserVoices] = useState<SpeechSynthesisVoice[]>([]);
  const [selectedBrowserVoice, setSelectedBrowserVoice] = useState<string>('');
  const [testingVoice, setTestingVoice] = useState(false);

  // Live transcripts
  const [liveUserDraft, setLiveUserDraft] = useState('');
  const [liveAssistantDraft, setLiveAssistantDraft] = useState('');
  const [transcriptHistory, setTranscriptHistory] = useState<LiveTranscriptLine[]>([]);

  // Mutable refs for real-time callbacks (avoids stale closures per React & Live API rules)
  const wsRef = useRef<WebSocket | null>(null);
  const micStreamRef = useRef<MediaStream | null>(null);
  const inputCtxRef = useRef<AudioContext | null>(null);
  const outputCtxRef = useRef<AudioContext | null>(null);
  const gainNodeRef = useRef<GainNode | null>(null);
  const processorRef = useRef<ScriptProcessorNode | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const outputAnalyserRef = useRef<AnalyserNode | null>(null);
  const coreStateRef = useRef<VoiceCoreState>('idle');
  coreStateRef.current = coreState;
  const rafRef = useRef<number | null>(null);
  const activeSourcesRef = useRef<Set<AudioBufferSourceNode>>(new Set());
  const nextStartTimeRef = useRef<number>(0);

  const micMutedRef = useRef(micMuted);
  micMutedRef.current = micMuted;
  const pausedRef = useRef(paused);
  pausedRef.current = paused;
  const speakerMutedRef = useRef(speakerMuted);
  speakerMutedRef.current = speakerMuted;
  const voiceVolumeRef = useRef(voiceVolume);
  voiceVolumeRef.current = voiceVolume;
  const activeConvIdRef = useRef<string | null>(conversationId);
  activeConvIdRef.current = conversationId;

  const userTranscriptAccRef = useRef('');
  const assistantTranscriptAccRef = useRef('');
  const recognitionRef = useRef<{ stop: () => void; start: () => void } | null>(null);
  const audioPlayerRef = useRef<HTMLAudioElement | null>(null);
  const closedByUserRef = useRef(false);

  // Resolve effective active engine cleanly
  const resolvedEngine = React.useMemo<'gemini-live' | 'cloud-tts' | 'browser'>(() => {
    const geminiLiveAvail = capabilities?.engines.find((e) => e.id === 'gemini-live')?.available;
    const cloudTtsAvail = capabilities?.engines.find((e) => e.id === 'cloud-tts')?.available;
    if (selectedEngine === 'browser') return 'browser';
    if (selectedEngine === 'cloud-tts') return cloudTtsAvail ? 'cloud-tts' : 'browser';
    if (selectedEngine === 'gemini-live') {
      if (geminiLiveAvail) return 'gemini-live';
      return cloudTtsAvail ? 'cloud-tts' : 'browser';
    }
    if (geminiLiveAvail) return 'gemini-live';
    if (cloudTtsAvail) return 'cloud-tts';
    return 'browser';
  }, [capabilities, selectedEngine]);

  const stopOutputPlayback = () => {
    for (const src of activeSourcesRef.current) {
      try {
        src.stop();
      } catch {
        // Ignore already stopped
      }
    }
    activeSourcesRef.current.clear();
    if (outputCtxRef.current) {
      nextStartTimeRef.current = outputCtxRef.current.currentTime;
    }
    if (audioPlayerRef.current) {
      audioPlayerRef.current.pause();
      audioPlayerRef.current.src = '';
      audioPlayerRef.current = null;
    }
    if ('speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
  };

  const cleanupAllSessions = () => {
    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    stopOutputPlayback();
    if (recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {
        // Ignore
      }
      recognitionRef.current = null;
    }
    if (processorRef.current) {
      try {
        processorRef.current.disconnect();
      } catch {
        // Ignore
      }
      processorRef.current = null;
    }
    if (wsRef.current) {
      try {
        wsRef.current.close();
      } catch {
        // Ignore
      }
      wsRef.current = null;
    }
    if (micStreamRef.current) {
      micStreamRef.current.getTracks().forEach((t) => t.stop());
      micStreamRef.current = null;
    }
    if (inputCtxRef.current) {
      void inputCtxRef.current.close().catch(() => {});
      inputCtxRef.current = null;
    }
    if (outputCtxRef.current) {
      void outputCtxRef.current.close().catch(() => {});
      outputCtxRef.current = null;
    }
    analyserRef.current = null;
    outputAnalyserRef.current = null;
    gainNodeRef.current = null;
  };

  const ensureAudioMetersAndOutput = (stream: MediaStream, sampleRateOutput = 24000) => {
    if (!inputCtxRef.current) {
      const inputCtx = new AudioContext({ sampleRate: 16000 });
      inputCtxRef.current = inputCtx;
      const source = inputCtx.createMediaStreamSource(stream);
      const analyser = inputCtx.createAnalyser();
      analyser.fftSize = 128;
      analyserRef.current = analyser;
      source.connect(analyser);
    }

    if (!outputCtxRef.current) {
      const outputCtx = new AudioContext({ sampleRate: sampleRateOutput });
      outputCtxRef.current = outputCtx;
      const gainNode = outputCtx.createGain();
      gainNode.gain.value = speakerMutedRef.current ? 0 : voiceVolumeRef.current;
      const outAnalyser = outputCtx.createAnalyser();
      outAnalyser.fftSize = 128;
      gainNode.connect(outAnalyser);
      outAnalyser.connect(outputCtx.destination);
      gainNodeRef.current = gainNode;
      outputAnalyserRef.current = outAnalyser;
      nextStartTimeRef.current = outputCtx.currentTime;
    }

    if (!rafRef.current) {
      const micData = new Uint8Array(64);
      const outData = new Uint8Array(64);
      const tickLevel = () => {
        const st = coreStateRef.current;
        if (st === 'speaking' && outputAnalyserRef.current) {
          const len = Math.min(outData.length, outputAnalyserRef.current.frequencyBinCount);
          outputAnalyserRef.current.getByteFrequencyData(outData);
          let sum = 0;
          for (let i = 0; i < len; i++) sum += outData[i];
          const avg = sum / Math.max(1, len) / 255;
          setAudioLevel(speakerMutedRef.current ? 0 : Math.min(1, avg * 1.45));
        } else if (st === 'listening' && analyserRef.current) {
          const len = Math.min(micData.length, analyserRef.current.frequencyBinCount);
          analyserRef.current.getByteFrequencyData(micData);
          let sum = 0;
          for (let i = 0; i < len; i++) sum += micData[i];
          const avg = sum / Math.max(1, len) / 255;
          setAudioLevel(micMutedRef.current || pausedRef.current ? 0 : Math.min(1, avg * 1.45));
        } else {
          setAudioLevel(0);
        }
        rafRef.current = requestAnimationFrame(tickLevel);
      };
      rafRef.current = requestAnimationFrame(tickLevel);
    }
  };

  // Sync volume gain dynamically
  useEffect(() => {
    if (gainNodeRef.current) {
      gainNodeRef.current.gain.value = speakerMuted ? 0 : voiceVolume;
    }
    if (audioPlayerRef.current) {
      audioPlayerRef.current.volume = speakerMuted ? 0 : voiceVolume;
    }
  }, [speakerMuted, voiceVolume]);

  // Load browser SpeechSynthesis voices honestly
  useEffect(() => {
    if (!isOpen || !('speechSynthesis' in window)) return;
    const syncVoices = () => {
      const list = window.speechSynthesis.getVoices();
      setBrowserVoices(list);
      if (list.length > 0 && !selectedBrowserVoice) {
        const match = list.find((v) => v.lang.startsWith(voiceLanguage.slice(0, 2))) || list[0];
        setSelectedBrowserVoice(match.name);
      }
    };
    syncVoices();
    window.speechSynthesis.addEventListener('voiceschanged', syncVoices);
    return () => {
      window.speechSynthesis.removeEventListener('voiceschanged', syncVoices);
    };
  }, [isOpen, voiceLanguage, selectedBrowserVoice]);

  const flushCompletedTurnToChat = async (userText: string, assistantText: string, model: string, provider: string) => {
    const cleanU = userText.trim();
    const cleanA = assistantText.trim();
    if (!cleanU && !cleanA) return;

    const time = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    setTranscriptHistory((prev) => [
      ...prev,
      ...(cleanU ? [{ id: `vu_${Date.now()}`, role: 'user' as const, text: cleanU, timestamp: time }] : []),
      ...(cleanA ? [{ id: `va_${Date.now() + 1}`, role: 'assistant' as const, text: cleanA, timestamp: time }] : []),
    ]);

    try {
      const saved = await apiFetch<{ conversationId: string; title?: string }>('/api/chat/voice-log', {
        method: 'POST',
        body: JSON.stringify({
          conversationId: activeConvIdRef.current,
          projectId: projectId || null,
          userText: cleanU,
          assistantText: cleanA,
          modelUsed: model,
          providerUsed: provider,
        }),
      });
      activeConvIdRef.current = saved.conversationId;
      onVoiceTurnLogged({
        conversationId: saved.conversationId,
        title: saved.title,
        userText: cleanU,
        assistantText: cleanA,
        modelUsed: model,
        providerUsed: provider,
      });
    } catch {
      // Non-fatal if user closes mid-save
    }
  };

  const startLiveWebSocketVoice = async (stream: MediaStream) => {
    setCoreState('thinking');
    setStatusLabel('Connecting to STRANGE 11 Gemini Live...');
    setErrorMsg('');

    ensureAudioMetersAndOutput(stream, 24000);
    const inputCtx = inputCtxRef.current!;
    const source = inputCtx.createMediaStreamSource(stream);
    const processor = inputCtx.createScriptProcessor(4096, 1, 1);
    processorRef.current = processor;
    source.connect(processor);
    processor.connect(inputCtx.destination);

    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const ws = new WebSocket(`${protocol}//${window.location.host}/ws/voice`);
    wsRef.current = ws;

    const contextSummary = recentMessages
      .slice(-6)
      .map((m) => `${m.role === 'user' ? 'User' : 'STRANGE 11'}: ${m.content.slice(0, 300)}`)
      .join('\n');

    ws.onopen = () => {
      ws.send(
        JSON.stringify({
          type: 'start',
          token: getMemorySessionToken(),
          voiceName,
          style: voiceStyle,
          language: voiceLanguage,
          expressiveness: voiceExpressiveness,
          contextSummary,
        })
      );
    };

    processor.onaudioprocess = (ev) => {
      if (ws.readyState !== WebSocket.OPEN) return;
      if (micMutedRef.current || pausedRef.current) return;
      const channel = ev.inputBuffer.getChannelData(0);
      const b64 = pcmFloatToInt16Base64(channel);
      ws.send(JSON.stringify({ type: 'audio', data: b64 }));
    };

    ws.onmessage = (event) => {
      let msg: Record<string, unknown>;
      try {
        msg = JSON.parse(String(event.data)) as Record<string, unknown>;
      } catch {
        return;
      }

      if (msg.type === 'ready') {
        setCoreState('listening');
        setStatusLabel('Listening · Speak naturally');
        return;
      }

      if (msg.type === 'input_transcript' && typeof msg.text === 'string') {
        userTranscriptAccRef.current += msg.text;
        setLiveUserDraft(userTranscriptAccRef.current);
        setCoreState('listening');
        return;
      }

      if (msg.type === 'output_transcript' && typeof msg.text === 'string') {
        assistantTranscriptAccRef.current += msg.text;
        setLiveAssistantDraft(assistantTranscriptAccRef.current);
        return;
      }

      if (msg.type === 'audio' && typeof msg.data === 'string' && outputCtxRef.current && gainNodeRef.current) {
        setCoreState('speaking');
        setStatusLabel('STRANGE 11 speaking · Speak or tap mute to interrupt');
        const ctx = outputCtxRef.current;
        if (ctx.state === 'suspended') {
          void ctx.resume();
        }
        const audioBuffer = base64ToInt16AudioBuffer(ctx, msg.data);
        const bufSrc = ctx.createBufferSource();
        bufSrc.buffer = audioBuffer;
        bufSrc.playbackRate.value = voiceSpeed;
        bufSrc.connect(gainNodeRef.current);

        const startAt = Math.max(ctx.currentTime, nextStartTimeRef.current);
        bufSrc.start(startAt);
        nextStartTimeRef.current = startAt + audioBuffer.duration / Math.max(0.5, voiceSpeed);

        activeSourcesRef.current.add(bufSrc);
        bufSrc.onended = () => {
          activeSourcesRef.current.delete(bufSrc);
          if (activeSourcesRef.current.size === 0 && !pausedRef.current) {
            setCoreState('listening');
            setStatusLabel('Listening · Speak naturally');
          }
        };
        return;
      }

      if (msg.type === 'interrupted') {
        stopOutputPlayback();
        setCoreState('listening');
        setStatusLabel('Listening · Interrupted cleanly');
        return;
      }

      if (msg.type === 'turn_complete') {
        const u = userTranscriptAccRef.current;
        const a = assistantTranscriptAccRef.current;
        userTranscriptAccRef.current = '';
        assistantTranscriptAccRef.current = '';
        setLiveUserDraft('');
        setLiveAssistantDraft('');
        if (u || a) {
          void flushCompletedTurnToChat(u, a, 'gemini-4-live', 'gemini');
        }
        if (activeSourcesRef.current.size === 0 && !pausedRef.current) {
          setCoreState('listening');
          setStatusLabel('Listening · Speak naturally');
        }
        return;
      }

      if (msg.type === 'error') {
        setCoreState('error');
        setErrorMsg(String(msg.error || 'Real-time voice connection failed.'));
        setStatusLabel('Voice connection error');
        return;
      }

      if (msg.type === 'closed' && !closedByUserRef.current) {
        setCoreState('disconnected');
        setStatusLabel('Live session disconnected');
      }
    };

    ws.onerror = () => {
      if (!closedByUserRef.current) {
        setCoreState('error');
        setErrorMsg('WebSocket connection lost. Check internet connection or switch to Turn-Based Fallback.');
      }
    };

    ws.onclose = () => {
      if (!closedByUserRef.current && coreState !== 'error') {
        setCoreState('disconnected');
        setStatusLabel('Voice session disconnected');
      }
    };
  };

  // Continuous turn-based speech loop fallback when Gemini Live is unavailable or user selects Fallback
  const speakFallbackReply = async (text: string, onDone: () => void) => {
    stopOutputPlayback();
    const clean = text.replace(/[#*`>_~]/g, ' ').trim();
    if (!clean) {
      onDone();
      return;
    }
    setCoreState('speaking');
    setStatusLabel('STRANGE 11 speaking...');

    if (resolvedEngine === 'cloud-tts') {
      try {
        const ttsRes = await apiFetch<{ audioBase64: string; mimeType: string }>('/api/voice/synthesize', {
          method: 'POST',
          body: JSON.stringify({
            text: clean,
            voiceName,
            style: `${voiceStyle}, ${voiceExpressiveness} tone in ${
              voiceLanguage === 'hi-IN' ? 'Hindi' : voiceLanguage === 'mr-IN' ? 'Marathi' : 'English'
            }`,
          }),
        });
        const binStr = atob(ttsRes.audioBase64);
        const bytes = new Uint8Array(binStr.length);
        for (let i = 0; i < binStr.length; i++) bytes[i] = binStr.charCodeAt(i);

        if (outputCtxRef.current && gainNodeRef.current) {
          try {
            const ctx = outputCtxRef.current;
            if (ctx.state === 'suspended') await ctx.resume();
            const decoded = await ctx.decodeAudioData(bytes.buffer.slice(0));
            const src = ctx.createBufferSource();
            src.buffer = decoded;
            src.playbackRate.value = voiceSpeed;
            src.connect(gainNodeRef.current);
            activeSourcesRef.current.add(src);
            src.onended = () => {
              activeSourcesRef.current.delete(src);
              onDone();
            };
            src.start(ctx.currentTime);
            return;
          } catch {
            // Fall through to HTMLAudioElement if codec decode requires media element
          }
        }

        const audio = new Audio(`data:${ttsRes.mimeType};base64,${ttsRes.audioBase64}`);
        audio.playbackRate = voiceSpeed;
        audio.volume = speakerMutedRef.current ? 0 : voiceVolumeRef.current;
        audioPlayerRef.current = audio;
        audio.onended = onDone;
        audio.onerror = onDone;
        await audio.play();
        return;
      } catch {
        // Fall through to browser speechSynthesis
      }
    }

    if ('speechSynthesis' in window) {
      const utter = new SpeechSynthesisUtterance(clean);
      utter.lang = voiceLanguage;
      utter.rate = voiceSpeed;
      utter.volume = speakerMutedRef.current ? 0 : voiceVolumeRef.current;
      const match = browserVoices.find((v) => v.name === selectedBrowserVoice);
      if (match) utter.voice = match;
      utter.onend = onDone;
      utter.onerror = onDone;
      window.speechSynthesis.speak(utter);
    } else {
      onDone();
    }
  };

  const runFallbackListeningTurn = async (stream: MediaStream) => {
    if (pausedRef.current || micMutedRef.current || closedByUserRef.current) return;

    const Win = window as unknown as {
      SpeechRecognition?: new () => any;
      webkitSpeechRecognition?: new () => any;
    };
    const SpeechCtor = Win.SpeechRecognition || Win.webkitSpeechRecognition;

    if (!SpeechCtor) {
      // Record short 6-second turn or let user tap "Tap to Send Turn" via MediaRecorder fallback
      setCoreState('listening');
      setStatusLabel('Browser speech unavailable · Listening via audio capture');
      const recorder = new MediaRecorder(stream);
      const chunks: Blob[] = [];
      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunks.push(ev.data);
      };
      recorder.onstop = async () => {
        if (closedByUserRef.current || pausedRef.current) return;
        const blob = new Blob(chunks, { type: recorder.mimeType || 'audio/webm' });
        if (blob.size < 1000) return;
        setCoreState('thinking');
        setStatusLabel('Transcribing speech...');
        try {
          const b64 = await fileToBase64(new File([blob], 'turn.webm', { type: blob.type }));
          const tr = await apiFetch<{ text: string }>('/api/voice/transcribe', {
            method: 'POST',
            body: JSON.stringify({ audioBase64: b64, mimeType: blob.type || 'audio/webm', languageHint: voiceLanguage }),
          });
          if (tr.text.trim()) {
            await processFallbackTranscript(tr.text.trim(), stream);
          } else {
            setCoreState('idle');
            setStatusLabel('Ready · Tap resume to speak');
          }
        } catch (err) {
          setCoreState('error');
          setErrorMsg(err instanceof Error ? err.message : 'Transcription failed.');
        }
      };
      recorder.start();
      window.setTimeout(() => {
        if (recorder.state === 'recording') recorder.stop();
      }, 6000);
      return;
    }

    const rec = new SpeechCtor();
    rec.lang = voiceLanguage;
    rec.interimResults = true;
    rec.continuous = false;
    recognitionRef.current = rec;

    let spokenText = '';
    setCoreState('listening');
    setStatusLabel('Listening · Speak clearly');

    rec.onresult = (event: { results: ArrayLike<{ 0: { transcript: string } }> }) => {
      const parts: string[] = [];
      for (let i = 0; i < event.results.length; i++) parts.push(event.results[i][0].transcript);
      spokenText = parts.join(' ');
      setLiveUserDraft(spokenText);
    };

    rec.onerror = (event: { error: string }) => {
      if (closedByUserRef.current) return;
      if (event.error === 'no-speech' && !pausedRef.current && !micMutedRef.current) {
        void runFallbackListeningTurn(stream);
        return;
      }
      if (event.error !== 'aborted') {
        setCoreState('error');
        setErrorMsg(`Microphone recognition error: ${event.error}`);
      }
    };

    rec.onend = () => {
      if (closedByUserRef.current || pausedRef.current) return;
      if (spokenText.trim()) {
        void processFallbackTranscript(spokenText.trim(), stream);
      } else if (!micMutedRef.current) {
        void runFallbackListeningTurn(stream);
      }
    };

    rec.start();
  };

  const processFallbackTranscript = async (text: string, stream: MediaStream) => {
    setCoreState('thinking');
    setStatusLabel('STRANGE 11 thinking...');
    setLiveUserDraft(text);
    setLiveAssistantDraft('');

    let reply = '';
    let usedModel = 'auto';
    let usedProvider = 'ai';

    try {
      await streamSsePost(
        '/api/chat/stream',
        {
          conversationId: activeConvIdRef.current,
          prompt: text,
          mode: 'auto',
          projectId: projectId || null,
        },
        {
          onMeta: (m) => {
            if (m.conversationId) activeConvIdRef.current = m.conversationId;
          },
          onChunk: (delta) => {
            reply += delta;
            setLiveAssistantDraft(reply);
          },
          onDone: (done) => {
            if (done.conversationId) activeConvIdRef.current = done.conversationId;
            usedModel = done.modelUsed;
            usedProvider = done.providerUsed;
          },
        }
      );

      if (reply.trim()) {
        onVoiceTurnLogged({
          conversationId: activeConvIdRef.current || '',
          userText: text,
          assistantText: reply,
          modelUsed: usedModel,
          providerUsed: usedProvider,
        });
        const time = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
        setTranscriptHistory((prev) => [
          ...prev,
          { id: `u_${Date.now()}`, role: 'user', text, timestamp: time },
          { id: `a_${Date.now() + 1}`, role: 'assistant', text: reply, timestamp: time },
        ]);
        setLiveUserDraft('');
        setLiveAssistantDraft('');

        await speakFallbackReply(reply, () => {
          if (!closedByUserRef.current && !pausedRef.current && !micMutedRef.current) {
            void runFallbackListeningTurn(stream);
          } else {
            setCoreState('idle');
            setStatusLabel(pausedRef.current ? 'Conversation paused' : 'Ready');
          }
        });
      }
    } catch (err) {
      setCoreState('error');
      setErrorMsg(err instanceof Error ? err.message : 'Voice AI request failed.');
    }
  };

  const initializeSession = async () => {
    cleanupAllSessions();
    setErrorMsg('');
    setCoreState('idle');
    setStatusLabel('Checking voice capabilities & microphone permission...');

    let caps: VoiceCapabilitiesResponse | null = capabilities;
    if (!caps) {
      try {
        caps = await apiFetch<VoiceCapabilitiesResponse>('/api/voice/capabilities');
        setCapabilities(caps);
      } catch (err) {
        setCoreState('error');
        setErrorMsg(err instanceof Error ? err.message : 'Unable to reach voice server.');
        return;
      }
    }

    if (!navigator.mediaDevices?.getUserMedia) {
      setCoreState('error');
      setErrorMsg('Microphone capture is not supported in this browser.');
      return;
    }

    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          channelCount: 1,
          sampleRate: 16000,
          echoCancellation: true,
          noiseSuppression: true,
        },
      });
      micStreamRef.current = stream;
    } catch {
      setCoreState('error');
      setErrorMsg('Microphone permission was denied. Allow microphone access in your browser to use Start Voice.');
      setStatusLabel('Microphone permission needed');
      return;
    }

    ensureAudioMetersAndOutput(stream, 24000);

    const liveAvailable = caps.engines.find((e) => e.id === 'gemini-live')?.available;
    const useLive =
      (selectedEngine === 'auto' && liveAvailable) ||
      (selectedEngine === 'gemini-live' && liveAvailable);

    if (useLive) {
      await startLiveWebSocketVoice(stream);
    } else {
      await runFallbackListeningTurn(stream);
    }
  };

  useEffect(() => {
    if (!isOpen) {
      cleanupAllSessions();
      return;
    }
    closedByUserRef.current = false;
    setPaused(false);
    setMicMuted(false);
    void initializeSession();

    return () => {
      closedByUserRef.current = true;
      cleanupAllSessions();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen]);

  const handleEndCall = () => {
    closedByUserRef.current = true;
    cleanupAllSessions();
    onClose();
  };

  const handleTogglePause = () => {
    const next = !paused;
    setPaused(next);
    if (next) {
      stopOutputPlayback();
      recognitionRef.current?.stop();
      setCoreState('idle');
      setStatusLabel('Conversation paused');
    } else {
      if (resolvedEngine === 'gemini-live') {
        setCoreState('listening');
        setStatusLabel('Listening · Speak naturally');
      } else if (micStreamRef.current) {
        void runFallbackListeningTurn(micStreamRef.current);
      }
    }
  };

  const handleToggleMic = () => {
    const nextMuted = !micMuted;
    setMicMuted(nextMuted);
    if (nextMuted) {
      recognitionRef.current?.stop();
      setStatusLabel('Microphone muted');
    } else {
      stopOutputPlayback(); // Barge-in if AI was speaking
      setStatusLabel('Listening · Microphone active');
      if (resolvedEngine !== 'gemini-live' && micStreamRef.current && !paused) {
        void runFallbackListeningTurn(micStreamRef.current);
      }
    }
  };

  const handleTestVoice = async () => {
    setTestingVoice(true);
    try {
      await speakFallbackReply(
        `Hello ${user.name}, I am STRANGE 11, ready to assist you naturally.`,
        () => setTestingVoice(false)
      );
    } catch {
      setTestingVoice(false);
    }
  };

  const saveVoicePrefs = async (patch: Partial<UserPreferences>) => {
    await onUpdatePreferences(patch);
  };

  if (!isOpen) return null;

  const activeEngineMeta = capabilities?.engines.find((e) => e.id === resolvedEngine);

  return (
    <div
      className="fixed inset-0 z-50 flex flex-col bg-[#05070B] text-white overflow-hidden"
      role="dialog"
      aria-modal="true"
      aria-label="STRANGE 11 Voice Mode"
    >
      {/* Atmospheric midnight blue backdrop */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            coreState === 'error'
              ? 'radial-gradient(circle at 50% 42%, rgba(220, 38, 38, 0.16) 0%, rgba(11, 17, 30, 0.65) 42%, rgba(5, 7, 11, 1) 76%)'
              : 'radial-gradient(circle at 50% 42%, rgba(56, 189, 248, 0.16) 0%, rgba(11, 17, 30, 0.7) 42%, rgba(5, 7, 11, 1) 78%)',
        }}
      />

      {/* Top Header */}
      <header className="relative z-10 flex items-center justify-between gap-4 px-4 sm:px-8 py-4 border-b border-slate-800/70">
        <div className="flex items-center gap-3 min-w-0">
          <img
            src="/icon.svg"
            alt="STRANGE 11"
            className="w-8 h-8 rounded-lg shrink-0"
            referrerPolicy="no-referrer"
          />
          <div className="min-w-0">
            <div className="font-display text-sm sm:text-base font-semibold text-white truncate">
              STRANGE 11 Voice
            </div>
            <div className="text-[11px] text-slate-400 truncate">
              {activeEngineMeta?.label || 'Preparing engine...'} · {voiceStyle}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setLightweightBrain((v) => !v)}
            className={`inline-flex items-center gap-1.5 text-xs font-medium px-2.5 py-2 rounded-xl border cursor-pointer min-h-[40px] ${
              lightweightBrain
                ? 'border-slate-700 bg-slate-900/80 text-slate-300'
                : 'border-violet-500/40 bg-violet-500/12 text-violet-200'
            }`}
            title="Switch between 3D Holographic AI Brain and Lightweight 2D Visual"
          >
            <Box className="w-3.5 h-3.5" />
            <span>{lightweightBrain ? '2D Lite' : '3D Brain'}</span>
          </button>

          <span
            className={`inline-flex items-center gap-1.5 text-xs font-medium px-2.5 py-1 rounded-lg border ${
              micMuted
                ? 'border-slate-700 bg-slate-900/70 text-slate-400'
                : 'border-sky-500/40 bg-sky-500/10 text-sky-300'
            }`}
          >
            {micMuted ? <MicOff className="w-3.5 h-3.5" /> : <Mic className="w-3.5 h-3.5" />}
            <span className="hidden sm:inline">{micMuted ? 'Mic Off' : 'Mic Live'}</span>
          </span>

          <button
            type="button"
            onClick={() => setShowSettings((v) => !v)}
            className="p-2.5 rounded-xl border border-slate-800 bg-[#0B111E] text-slate-300 hover:border-sky-400 hover:text-white min-h-[44px] min-w-[44px] flex items-center justify-center cursor-pointer"
            title="Voice Settings"
            aria-label="Open Voice Settings"
          >
            <SlidersHorizontal className="w-4 h-4" />
          </button>
        </div>
      </header>

      {/* Main Content Stage */}
      <div className="relative z-10 flex-1 flex flex-col lg:flex-row min-h-0 overflow-hidden">
        {/* Center Core & Live Transcript */}
        <div className="flex-1 flex flex-col items-center justify-between px-4 sm:px-8 py-6 min-h-0 overflow-y-auto">
          {/* 3D Holographic AI Brain Visual */}
          <div className="flex flex-col items-center my-auto py-2">
            <HolographicBrain3D
              state={coreState}
              audioLevel={audioLevel}
              reducedMotion={user.preferences.reducedMotion}
              forceLightweight={lightweightBrain}
              sizeClassName="w-60 h-60 sm:w-72 sm:h-72"
              ariaLabel={
                coreState === 'speaking'
                  ? 'Tap to interrupt STRANGE 11'
                  : 'STRANGE 11 Holographic AI Brain'
              }
              onClick={() => {
                if (coreState === 'speaking') {
                  stopOutputPlayback();
                  setCoreState('listening');
                  setStatusLabel('Interrupted · Listening');
                }
              }}
            />

            <div className="mt-5 text-center space-y-1.5 max-w-md">
              <div className="text-sm sm:text-base font-medium text-white">{statusLabel}</div>
              {errorMsg && (
                <div className="rounded-xl border border-red-500/40 bg-red-950/60 px-4 py-2.5 text-xs text-red-200">
                  {errorMsg}
                  <div className="mt-2 flex flex-wrap justify-center gap-2">
                    <button
                      type="button"
                      onClick={() => void initializeSession()}
                      className="inline-flex items-center gap-1 rounded-lg bg-red-600 px-3 py-1 text-xs font-medium text-white hover:bg-red-500 cursor-pointer"
                    >
                      <RefreshCw className="w-3 h-3" />
                      <span>Retry</span>
                    </button>
                    {resolvedEngine !== 'browser' && (
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedEngine('browser');
                          window.setTimeout(() => void initializeSession(), 60);
                        }}
                        className="rounded-lg border border-slate-600 px-3 py-1 text-xs text-slate-200 hover:border-sky-400 cursor-pointer"
                      >
                        Use Browser Speech Fallback
                      </button>
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Live Transcript Strip */}
          <div className="w-full max-w-2xl space-y-2.5 max-h-48 overflow-y-auto px-1">
            {transcriptHistory.slice(-4).map((t) => (
              <div
                key={t.id}
                className={`rounded-xl px-4 py-2.5 text-xs sm:text-sm ${
                  t.role === 'user'
                    ? 'bg-[#0D1629] border border-slate-800 text-slate-200 ml-8'
                    : 'bg-[#08101E] border border-sky-500/25 text-slate-100 mr-8'
                }`}
              >
                <span className="font-semibold text-sky-300 mr-2">
                  {t.role === 'user' ? user.name : 'STRANGE 11'}:
                </span>
                <span>{t.text}</span>
              </div>
            ))}
            {liveUserDraft && (
              <div className="rounded-xl px-4 py-2.5 text-xs sm:text-sm bg-[#0D1629] border border-sky-500/30 text-slate-200 ml-8">
                <span className="font-semibold text-sky-300 mr-2">{user.name}:</span>
                <span>{liveUserDraft}</span>
              </div>
            )}
            {liveAssistantDraft && (
              <div className="rounded-xl px-4 py-2.5 text-xs sm:text-sm bg-[#08101E] border border-sky-400/40 text-white mr-8">
                <span className="font-semibold text-sky-300 mr-2">STRANGE 11:</span>
                <span>{liveAssistantDraft}</span>
              </div>
            )}
          </div>

          {/* Privacy explanation */}
          <div className="mt-3 flex items-center gap-2 text-[11px] text-slate-500 text-center max-w-lg">
            <Shield className="w-3.5 h-3.5 text-sky-400 shrink-0" />
            <span>
              {resolvedEngine === 'browser'
                ? 'Browser speech recognition converts speech locally; transcripts are sent to your selected AI model.'
                : 'Audio streams ephemerally to the server AI provider; recordings are never saved, only text transcripts appear in chat.'}
            </span>
          </div>
        </div>

        {/* Voice Studio Settings Drawer */}
        {showSettings && (
          <aside className="w-full lg:w-96 border-t lg:border-t-0 lg:border-l border-slate-800 bg-[#080C16] p-5 overflow-y-auto space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-base font-semibold text-white">Voice Studio Settings</h3>
              <button
                type="button"
                onClick={() => setShowSettings(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-white cursor-pointer"
                aria-label="Close voice settings"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <div>
                <label className="block text-slate-400 mb-1">Voice Engine</label>
                <select
                  value={selectedEngine}
                  onChange={(e) => {
                    const val = e.target.value as 'auto' | 'gemini-live' | 'cloud-tts' | 'browser';
                    setSelectedEngine(val);
                    void saveVoicePrefs({ voiceEngine: val });
                  }}
                  className="w-full rounded-xl border border-slate-700 bg-[#05070B] px-3 py-2.5 text-xs text-white"
                >
                  <option value="auto">Automatic Best Available</option>
                  {capabilities?.engines.map((eng) => (
                    <option key={eng.id} value={eng.id} disabled={!eng.available}>
                      {eng.label} {eng.available ? '' : '(Not Configured)'}
                    </option>
                  ))}
                </select>
                {capabilities?.engines.find((e) => !e.available) && (
                  <p className="mt-1 text-[11px] text-slate-500">
                    Unconfigured engines are disabled honestly until their server API key is set.
                  </p>
                )}
              </div>

              <div>
                <label className="block text-slate-400 mb-1">Language</label>
                <select
                  value={voiceLanguage}
                  onChange={(e) => {
                    const val = e.target.value as 'en-US' | 'hi-IN' | 'mr-IN';
                    setVoiceLanguage(val);
                    void saveVoicePrefs({ voiceLanguage: val });
                  }}
                  className="w-full rounded-xl border border-slate-700 bg-[#05070B] px-3 py-2.5 text-xs text-white"
                >
                  <option value="en-US">English (en-US)</option>
                  <option value="hi-IN">Hindi (hi-IN)</option>
                  <option value="mr-IN">Marathi (mr-IN)</option>
                </select>
              </div>

              <div>
                <label className="block text-slate-400 mb-1">Voice Style</label>
                <select
                  value={voiceStyle}
                  onChange={(e) => {
                    setVoiceStyle(e.target.value);
                    void saveVoicePrefs({ voiceStyle: e.target.value });
                  }}
                  className="w-full rounded-xl border border-slate-700 bg-[#05070B] px-3 py-2.5 text-xs text-white"
                >
                  {(capabilities?.styles || ['Executive', 'Natural', 'Calm', 'Energetic', 'British English', 'Indian English', 'American English', 'Hindi', 'Marathi']).map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-slate-400 mb-1">
                  {resolvedEngine === 'browser' ? 'Device Voice' : 'Cloud Voice'}
                </label>
                {resolvedEngine === 'browser' ? (
                  <select
                    value={selectedBrowserVoice}
                    onChange={(e) => setSelectedBrowserVoice(e.target.value)}
                    className="w-full rounded-xl border border-slate-700 bg-[#05070B] px-3 py-2.5 text-xs text-white"
                  >
                    {browserVoices.length === 0 ? (
                      <option value="">Default System Voice</option>
                    ) : (
                      browserVoices.map((v) => (
                        <option key={v.name} value={v.name}>
                          {v.name} ({v.lang})
                        </option>
                      ))
                    )}
                  </select>
                ) : (
                  <select
                    value={voiceName}
                    onChange={(e) => {
                      setVoiceName(e.target.value);
                      void saveVoicePrefs({ voiceName: e.target.value });
                    }}
                    className="w-full rounded-xl border border-slate-700 bg-[#05070B] px-3 py-2.5 text-xs text-white"
                  >
                    {(capabilities?.cloudVoices || []).map((v) => (
                      <option key={v.id} value={v.id}>
                        {v.label} · {v.gender} ({v.tone})
                      </option>
                    ))}
                  </select>
                )}
              </div>

              {resolvedEngine !== 'browser' && (
                <div>
                  <label className="block text-slate-400 mb-1">Expressiveness</label>
                  <div className="grid grid-cols-3 gap-1.5">
                    {(['calm', 'balanced', 'expressive'] as const).map((lvl) => (
                      <button
                        key={lvl}
                        type="button"
                        onClick={() => {
                          setVoiceExpressiveness(lvl);
                          void saveVoicePrefs({ voiceExpressiveness: lvl });
                        }}
                        className={`rounded-lg border py-2 text-xs font-medium capitalize cursor-pointer ${
                          voiceExpressiveness === lvl
                            ? 'border-sky-400 bg-sky-500/15 text-sky-300'
                            : 'border-slate-700 bg-[#05070B] text-slate-400'
                        }`}
                      >
                        {lvl}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <div>
                <label className="flex justify-between text-slate-400 mb-1">
                  <span>Speaking Speed</span>
                  <span className="font-mono text-sky-300">{voiceSpeed.toFixed(2)}x</span>
                </label>
                <input
                  type="range"
                  min="0.75"
                  max="1.5"
                  step="0.05"
                  value={voiceSpeed}
                  onChange={(e) => {
                    const val = Number(e.target.value);
                    setVoiceSpeed(val);
                    void saveVoicePrefs({ voiceSpeed: val });
                  }}
                  className="w-full accent-sky-400"
                />
              </div>

              <div>
                <label className="flex justify-between text-slate-400 mb-1">
                  <span>Volume</span>
                  <span className="font-mono text-sky-300">{Math.round(voiceVolume * 100)}%</span>
                </label>
                <input
                  type="range"
                  min="0"
                  max="1"
                  step="0.05"
                  value={voiceVolume}
                  onChange={(e) => {
                    const val = Number(e.target.value);
                    setVoiceVolume(val);
                    void saveVoicePrefs({ voiceVolume: val });
                  }}
                  className="w-full accent-sky-400"
                />
              </div>

              <div className="pt-2 flex gap-2">
                <button
                  type="button"
                  onClick={() => void handleTestVoice()}
                  disabled={testingVoice}
                  className="flex-1 rounded-xl border border-sky-500/50 bg-sky-500/10 py-2.5 text-xs font-semibold text-sky-300 hover:bg-sky-500/20 disabled:opacity-50 cursor-pointer"
                >
                  {testingVoice ? 'Playing Sample...' : 'Test Voice'}
                </button>
                <button
                  type="button"
                  onClick={() => void initializeSession()}
                  className="flex-1 rounded-xl bg-blue-600 py-2.5 text-xs font-semibold text-white hover:bg-blue-500 cursor-pointer"
                >
                  Apply &amp; Reconnect
                </button>
              </div>
            </div>
          </aside>
        )}
      </div>

      {/* Bottom Touch-Friendly Control Bar */}
      <footer className="relative z-10 border-t border-slate-800/80 bg-[#080C16]/95 px-4 py-4 sm:py-5">
        <div className="max-w-xl mx-auto flex items-center justify-center gap-3 sm:gap-5">
          <button
            type="button"
            onClick={handleToggleMic}
            className={`min-h-[52px] min-w-[52px] rounded-full border flex items-center justify-center transition-colors cursor-pointer ${
              micMuted
                ? 'border-red-500/60 bg-red-500/15 text-red-300'
                : 'border-slate-700 bg-[#0B111E] text-white hover:border-sky-400'
            }`}
            title={micMuted ? 'Unmute microphone' : 'Mute microphone'}
            aria-label={micMuted ? 'Unmute microphone' : 'Mute microphone'}
          >
            {micMuted ? <MicOff className="w-5 h-5" /> : <Mic className="w-5 h-5" />}
          </button>

          <button
            type="button"
            onClick={handleTogglePause}
            className={`min-h-[52px] min-w-[52px] rounded-full border flex items-center justify-center transition-colors cursor-pointer ${
              paused
                ? 'border-amber-500/60 bg-amber-500/15 text-amber-300'
                : 'border-slate-700 bg-[#0B111E] text-white hover:border-sky-400'
            }`}
            title={paused ? 'Resume conversation' : 'Pause conversation'}
            aria-label={paused ? 'Resume conversation' : 'Pause conversation'}
          >
            {paused ? <Play className="w-5 h-5" /> : <Pause className="w-5 h-5" />}
          </button>

          <button
            type="button"
            onClick={() => setSpeakerMuted((v) => !v)}
            className={`min-h-[52px] min-w-[52px] rounded-full border flex items-center justify-center transition-colors cursor-pointer ${
              speakerMuted
                ? 'border-amber-500/60 bg-amber-500/15 text-amber-300'
                : 'border-slate-700 bg-[#0B111E] text-white hover:border-sky-400'
            }`}
            title={speakerMuted ? 'Unmute speaker' : 'Mute speaker'}
            aria-label={speakerMuted ? 'Unmute speaker' : 'Mute speaker'}
          >
            {speakerMuted ? <VolumeX className="w-5 h-5" /> : <Volume2 className="w-5 h-5" />}
          </button>

          <button
            type="button"
            onClick={handleEndCall}
            className="min-h-[52px] px-6 rounded-full bg-red-600 hover:bg-red-500 text-white font-semibold text-sm inline-flex items-center gap-2 transition-colors cursor-pointer"
          >
            <PhoneOff className="w-4 h-4" />
            <span>End Conversation</span>
          </button>
        </div>
      </footer>
    </div>
  );
};
