import React from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Mic, MicOff, PhoneOff, VolumeX, X } from 'lucide-react';
import { StrangeCore } from './StrangeCore';

import type { AccentColorId } from '../types/strange';

interface VoiceOverlayProps {
  open: boolean;
  liveConnected: boolean;
  liveStatus: 'idle' | 'connecting' | 'listening' | 'speaking';
  liveAmplitude: number;
  liveError: string | null;
  voiceName: string;
  accentColor?: AccentColorId;
  reducedMotion?: boolean;
  animationsEnabled?: boolean;
  recentTranscripts: Array<{ id: string; role: 'user' | 'assistant'; content: string }>;
  onStartLive: () => void;
  onStopLive: () => void;
  onInterrupt: () => void;
  onClose: () => void;
}

export const VoiceOverlay: React.FC<VoiceOverlayProps> = ({
  open,
  liveConnected,
  liveStatus,
  liveAmplitude,
  liveError,
  voiceName,
  accentColor,
  reducedMotion = false,
  animationsEnabled = true,
  recentTranscripts,
  onStartLive,
  onStopLive,
  onInterrupt,
  onClose,
}) => {
  const disableMotion = reducedMotion || !animationsEnabled;

  const coreState =
    liveError
      ? 'error'
      : liveStatus === 'speaking'
        ? 'speaking'
        : liveStatus === 'listening'
          ? 'listening'
          : liveStatus === 'connecting'
            ? 'processing'
            : 'idle';

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          key="voice-overlay"
          role="dialog"
          aria-modal="true"
          aria-label="STRANGE 11 Voice Assistant Mode"
          initial={disableMotion ? false : { opacity: 0, scale: 0.97 }}
          animate={{ opacity: 1, scale: 1 }}
          exit={disableMotion ? undefined : { opacity: 0, scale: 0.98 }}
          transition={{ duration: disableMotion ? 0 : 0.22, ease: [0.16, 1, 0.3, 1] }}
          className="fixed inset-0 z-50 flex flex-col justify-between bg-[#03060E]/98 text-slate-100 backdrop-blur-xl"
        >
          {/* Ambient Holographic Grid & Radial Stage Glow */}
          <div aria-hidden="true" className="pointer-events-none absolute inset-0 hud-grid-bg opacity-45" />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_50%_45%,rgba(34,211,238,0.13),transparent_58%)]"
          />

          {/* Top Bar */}
          <div className="relative z-10 flex items-center justify-between border-b border-slate-800/70 px-6 py-4">
            <div className="flex items-center gap-4">
              <span className="font-display text-lg font-semibold tracking-tight text-white">
                STRANGE 11 Voice Interface
              </span>
              <span className="text-xs text-slate-400">
                Voice: {voiceName} · Gemini 4 Live
              </span>
            </div>
            <button
              type="button"
              onClick={() => {
                onStopLive();
                onClose();
              }}
              className="inline-flex items-center gap-2 rounded-lg border border-slate-800 px-3 py-1.5 text-xs font-medium text-slate-300 hover:bg-slate-800 hover:text-white transition-colors"
            >
              <X className="h-4 w-4" />
              <span>Exit Voice Mode</span>
            </button>
          </div>

          {/* Center Core & Live Transcript */}
          <div className="relative z-10 flex flex-1 flex-col items-center justify-center px-6 py-8 overflow-y-auto">
            <div className="relative flex items-center justify-center">
              {!disableMotion && (
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute h-72 w-72 rounded-full border border-cyan-500/15 bg-[radial-gradient(circle,rgba(34,211,238,0.08),transparent_70%)]"
                />
              )}
              <StrangeCore
                state={coreState}
                amplitude={liveAmplitude}
                size="xl"
                accentColor={accentColor}
                reducedMotion={reducedMotion}
                animationsEnabled={animationsEnabled}
                onClick={liveConnected ? onInterrupt : onStartLive}
              />
            </div>

            {/* Reactive Mirrored 32-Bar Harmonic Spectrum */}
            <div aria-hidden="true" className="mt-6 flex h-10 items-center justify-center gap-1">
              {Array.from({ length: 32 }, (_, idx) => {
                const centerDist = Math.abs(idx - 15.5) / 15.5;
                const envelope = 1 - centerDist * 0.62;
                const isActive = liveStatus === 'speaking' || liveStatus === 'listening';
                const scaleY = isActive
                  ? Math.max(
                      0.18,
                      Math.min(
                        1,
                        (0.24 + liveAmplitude * 1.25) *
                          envelope *
                          (0.5 + 0.5 * Math.abs(Math.sin(idx * 1.15 + liveAmplitude * 9.5)))
                      )
                    )
                  : 0.14;
                return (
                  <span
                    key={idx}
                    className={`w-1 h-9 rounded-full transition-transform duration-75 ${
                      isActive
                        ? 'bg-gradient-to-t from-blue-500 via-cyan-400 to-sky-200'
                        : 'bg-slate-800'
                    }`}
                    style={{ transform: `scaleY(${scaleY})` }}
                  />
                );
              })}
            </div>

            <div className="mt-5 text-center">
              <p className="font-display text-xl font-semibold text-white">
                {liveStatus === 'connecting' && 'Establishing live audio channel...'}
                {liveStatus === 'listening' && 'Listening — speak naturally'}
                {liveStatus === 'speaking' && 'STRANGE 11 is speaking'}
                {liveStatus === 'idle' && 'Tap the Core or Start Session to speak'}
              </p>
              <p className="mt-1.5 text-sm text-slate-400">
                Supports real-time interruption in English, Hindi, and Marathi.
              </p>
              {liveError && (
                <p className="mt-3 rounded-lg border border-red-500/40 bg-red-500/10 px-4 py-2 text-xs text-red-300">
                  {liveError}
                </p>
              )}
            </div>

            {/* Live Session Conversation Log */}
            {recentTranscripts.length > 0 && (
              <div className="mt-8 w-full max-w-2xl space-y-2.5 rounded-xl border border-slate-800/80 bg-[#0A0F1A]/80 p-4 max-h-52 overflow-y-auto">
                {recentTranscripts.slice(-6).map((item) => (
                  <div key={item.id} className="text-sm leading-relaxed">
                    <span className="font-medium text-cyan-400 mr-2">
                      {item.role === 'user' ? 'You:' : 'STRANGE 11:'}
                    </span>
                    <span className="text-slate-200">{item.content}</span>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Bottom Controls */}
          <div className="flex flex-wrap items-center justify-center gap-4 border-t border-slate-800/70 px-6 py-5">
            {!liveConnected ? (
              <button
                type="button"
                onClick={onStartLive}
                className="inline-flex items-center gap-2.5 rounded-lg bg-blue-600 px-6 py-3 text-sm font-medium text-white hover:bg-blue-500 transition-colors"
              >
                <Mic className="h-4 w-4" />
                <span>Start Voice Session</span>
              </button>
            ) : (
              <>
                <button
                  type="button"
                  onClick={onInterrupt}
                  className="inline-flex items-center gap-2 rounded-lg border border-cyan-500/40 bg-cyan-500/10 px-5 py-2.5 text-sm font-medium text-cyan-300 hover:bg-cyan-500/20 transition-colors"
                >
                  <VolumeX className="h-4 w-4" />
                  <span>Interrupt Speech</span>
                </button>
                <button
                  type="button"
                  onClick={onStopLive}
                  className="inline-flex items-center gap-2 rounded-lg bg-red-600 px-5 py-2.5 text-sm font-medium text-white hover:bg-red-500 transition-colors"
                >
                  <PhoneOff className="h-4 w-4" />
                  <span>End Voice Session</span>
                </button>
              </>
            )}
            {liveConnected && (
              <div className="flex items-center gap-2 text-xs text-slate-400">
                {liveStatus === 'listening' ? (
                  <Mic className="h-3.5 w-3.5 text-cyan-400" />
                ) : (
                  <MicOff className="h-3.5 w-3.5 text-slate-500" />
                )}
                <span>Microphone active</span>
              </div>
            )}
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
