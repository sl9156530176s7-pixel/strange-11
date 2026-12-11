import React, { useMemo } from 'react';
import { motion } from 'motion/react';
import type { AccentColorId, CoreState } from '../types/strange';

interface StrangeCoreProps {
  state: CoreState;
  amplitude?: number;
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
  accentColor?: AccentColorId;
  reducedMotion?: boolean;
  animationsEnabled?: boolean;
  showLabel?: boolean;
  onClick?: () => void;
}

const ACCENT_HEX: Record<AccentColorId, { primary: string; secondary: string; glow: string }> = {
  blue: { primary: '#2563EB', secondary: '#22D3EE', glow: 'rgba(37,99,235,0.48)' },
  cyan: { primary: '#0891B2', secondary: '#38BDF8', glow: 'rgba(34,211,238,0.48)' },
  indigo: { primary: '#4F46E5', secondary: '#818CF8', glow: 'rgba(99,102,241,0.48)' },
  emerald: { primary: '#059669', secondary: '#34D399', glow: 'rgba(16,185,129,0.48)' },
};

const STATE_META: Record<CoreState, { label: string; overrideColor?: string; glowOverride?: string }> = {
  idle: { label: 'Core Standby' },
  listening: { label: 'Listening' },
  processing: { label: 'Processing' },
  thinking: { label: 'Thinking' },
  speaking: { label: 'Speaking' },
  error: {
    label: 'Attention Required',
    overrideColor: '#F43F5E',
    glowOverride: 'rgba(244,63,94,0.48)',
  },
  offline: {
    label: 'Offline Mode',
    overrideColor: '#64748B',
    glowOverride: 'rgba(100,116,139,0.2)',
  },
};

export const StrangeCore: React.FC<StrangeCoreProps> = ({
  state,
  amplitude = 0,
  size = 'md',
  accentColor = 'blue',
  reducedMotion = false,
  animationsEnabled = true,
  showLabel = true,
  onClick,
}) => {
  const disableMotion = reducedMotion || !animationsEnabled;
  const palette = ACCENT_HEX[accentColor] || ACCENT_HEX.blue;
  const meta = STATE_META[state] || STATE_META.idle;
  const strokePrimary = meta.overrideColor || palette.primary;
  const strokeSecondary = meta.overrideColor || palette.secondary;
  const glowColor = meta.glowOverride || palette.glow;

  const clampedAmp = Math.max(0, Math.min(1, amplitude));
  const isCompact = size === 'xs' || size === 'sm';

  const sizeClass =
    size === 'xs'
      ? 'h-9 w-9'
      : size === 'sm'
        ? 'h-14 w-14'
        : size === 'md'
          ? 'h-28 w-28'
          : size === 'xl'
            ? 'h-56 w-56'
            : 'h-40 w-40';

  const coreScale =
    state === 'speaking' || state === 'listening'
      ? 1 + Math.min(0.24, clampedAmp * 0.34)
      : state === 'thinking' || state === 'processing'
        ? 1.07
        : state === 'offline'
          ? 0.9
          : 1;

  const outerSpinClass =
    disableMotion || state === 'offline'
      ? ''
      : state === 'thinking' || state === 'processing'
        ? 'animate-orbit-fast'
        : state === 'speaking'
          ? 'animate-orbit-med'
          : 'animate-orbit-slow';

  const midSpinClass =
    disableMotion || state === 'offline'
      ? ''
      : state === 'speaking' || state === 'thinking' || state === 'processing'
        ? 'animate-orbit-reverse-fast'
        : 'animate-orbit-reverse';

  // 24 calibrated perimeter tick lines
  const ticks = useMemo(
    () =>
      Array.from({ length: 24 }, (_, idx) => {
        const rad = (idx * 15 * Math.PI) / 180;
        const innerR = idx % 3 === 0 ? 89 : 92;
        const outerR = 96;
        return {
          x1: 100 + Math.cos(rad) * innerR,
          y1: 100 + Math.sin(rad) * innerR,
          x2: 100 + Math.cos(rad) * outerR,
          y2: 100 + Math.sin(rad) * outerR,
          major: idx % 3 === 0,
        };
      }),
    []
  );

  // 24 harmonic equalizer spokes around inner arc for voice activity
  const harmonicSpokes = useMemo(
    () =>
      Array.from({ length: 24 }, (_, idx) => {
        const rad = (idx * 15 * Math.PI) / 180;
        const harmonicBoost =
          0.45 + 0.55 * Math.abs(Math.sin(idx * 1.35 + clampedAmp * 7.5));
        const baseLen =
          state === 'speaking'
            ? 5 + clampedAmp * 17 * harmonicBoost
            : state === 'listening'
              ? 4 + Math.max(0.12, clampedAmp) * 14 * harmonicBoost
              : 3;
        const rStart = 53;
        const rEnd = rStart + baseLen;
        return {
          x1: 100 + Math.cos(rad) * rStart,
          y1: 100 + Math.sin(rad) * rStart,
          x2: 100 + Math.cos(rad) * rEnd,
          y2: 100 + Math.sin(rad) * rEnd,
          opacity: state === 'speaking' || state === 'listening' ? 0.55 + harmonicBoost * 0.45 : 0.25,
        };
      }),
    [clampedAmp, state]
  );

  const gradId = `coreGrad_${accentColor}_${state}_${size}`;
  const sweepId = `coreSweep_${accentColor}_${state}_${size}`;

  return (
    <motion.button
      type="button"
      onClick={onClick}
      whileHover={onClick && !disableMotion ? { scale: 1.045 } : undefined}
      whileTap={onClick && !disableMotion ? { scale: 0.96 } : undefined}
      transition={{ type: 'spring', stiffness: 420, damping: 28 }}
      aria-label={`STRANGE 11 AI Core — ${meta.label}`}
      className={`group relative inline-flex flex-col items-center justify-center focus:outline-none ${
        onClick ? 'cursor-pointer' : 'cursor-default'
      }`}
    >
      <div
        className={`relative flex items-center justify-center ${sizeClass}`}
        style={{
          filter:
            state === 'offline' || size === 'xs'
              ? undefined
              : `drop-shadow(0 0 ${state === 'speaking' ? 24 : 18}px ${glowColor})`,
        }}
      >
        <svg viewBox="0 0 200 200" className="h-full w-full overflow-visible">
          <defs>
            <radialGradient id={gradId} cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor={strokeSecondary} stopOpacity="0.95" />
              <stop offset="55%" stopColor={strokePrimary} stopOpacity="0.42" />
              <stop offset="100%" stopColor={strokePrimary} stopOpacity="0" />
            </radialGradient>
            <linearGradient id={sweepId} x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%" stopColor={strokeSecondary} stopOpacity="0" />
              <stop offset="100%" stopColor={strokeSecondary} stopOpacity="0.55" />
            </linearGradient>
          </defs>

          {/* Acoustic sonar ripples during listening / speaking */}
          {!disableMotion && !isCompact && (state === 'listening' || state === 'speaking') && (
            <>
              <circle
                cx="100"
                cy="100"
                r="76"
                fill="none"
                stroke={strokeSecondary}
                strokeWidth="1.5"
                className="animate-sonar-ripple"
              />
              <circle
                cx="100"
                cy="100"
                r="76"
                fill="none"
                stroke={strokePrimary}
                strokeWidth="1.2"
                className="animate-sonar-ripple-delayed"
              />
            </>
          )}

          {/* Error double strobe ring */}
          {!disableMotion && state === 'error' && (
            <circle
              cx="100"
              cy="100"
              r="88"
              fill="none"
              stroke="#F43F5E"
              strokeWidth="2.5"
              strokeDasharray="16 10"
              className="animate-alert-strobe"
            />
          )}

          {/* Outer calibrated compass ticks */}
          {!isCompact && (
            <g className={outerSpinClass}>
              {ticks.map((t, idx) => (
                <line
                  key={idx}
                  x1={t.x1}
                  y1={t.y1}
                  x2={t.x2}
                  y2={t.y2}
                  stroke={t.major ? strokeSecondary : strokePrimary}
                  strokeWidth={t.major ? 1.8 : 1}
                  strokeOpacity={state === 'offline' ? 0.18 : t.major ? 0.65 : 0.35}
                />
              ))}
            </g>
          )}

          {/* Primary segmented gyroscopic telemetry ring */}
          <circle
            cx="100"
            cy="100"
            r="84"
            fill="none"
            stroke={strokePrimary}
            strokeOpacity={state === 'offline' ? 0.22 : 0.55}
            strokeWidth={isCompact ? '3' : '2'}
            strokeDasharray="28 11 7 11"
            className={outerSpinClass}
          />

          {/* Secondary counter-rotating plasma arc */}
          <g className={midSpinClass}>
            <circle
              cx="100"
              cy="100"
              r="70"
              fill="none"
              stroke={strokeSecondary}
              strokeOpacity={state === 'offline' ? 0.25 : 0.8}
              strokeWidth={state === 'speaking' ? '3.2' : isCompact ? '3' : '2.2'}
              strokeDasharray="40 16 10 16"
            />
            {!isCompact && state !== 'offline' && (
              <>
                <circle cx="170" cy="100" r="3.2" fill={strokeSecondary} />
                <circle cx="30" cy="100" r="2.6" fill={strokePrimary} />
              </>
            )}
          </g>

          {/* Radar sweep wedge when thinking / processing */}
          {!disableMotion && (state === 'thinking' || state === 'processing') && (
            <path
              d="M 100 100 L 100 32 A 68 68 0 0 1 159 66 Z"
              fill={`url(#${sweepId})`}
              opacity={state === 'thinking' ? 0.45 : 0.32}
              className="animate-radar-sweep"
            />
          )}

          {/* Radial harmonic audio visualizer spokes */}
          {!isCompact && (state === 'listening' || state === 'speaking') && (
            <g className={disableMotion ? '' : 'animate-orbit-slow'}>
              {harmonicSpokes.map((s, idx) => (
                <line
                  key={idx}
                  x1={s.x1}
                  y1={s.y1}
                  x2={s.x2}
                  y2={s.y2}
                  stroke={strokeSecondary}
                  strokeWidth="2.2"
                  strokeLinecap="round"
                  strokeOpacity={s.opacity}
                  className="transition-all duration-75"
                />
              ))}
            </g>
          )}

          {/* Reactive energy halo */}
          <circle
            cx="100"
            cy="100"
            r={52 * coreScale}
            fill={`url(#${gradId})`}
            className={`transition-all duration-150 ${
              !disableMotion && state === 'idle' ? 'animate-core-breathe' : ''
            }`}
          />

          {/* Inner structural aperture */}
          <circle
            cx="100"
            cy="100"
            r={30 * coreScale}
            fill="#071022"
            stroke={strokeSecondary}
            strokeWidth={isCompact ? '3.2' : '2.5'}
            className="transition-all duration-150"
          />
          {!isCompact && (
            <circle
              cx="100"
              cy="100"
              r={21 * coreScale}
              fill="none"
              stroke={strokePrimary}
              strokeOpacity="0.6"
              strokeWidth="1.2"
              strokeDasharray="8 6"
              className={disableMotion || state === 'offline' ? '' : 'animate-orbit-reverse'}
            />
          )}
          <circle
            cx="100"
            cy="100"
            r={12 * coreScale}
            fill={strokeSecondary}
            opacity={state === 'offline' ? 0.35 : 0.94}
            className={`transition-all duration-150 ${
              !disableMotion && state !== 'offline' ? 'animate-core-breathe' : ''
            }`}
          />
        </svg>
      </div>

      {showLabel && size !== 'xs' && (
        <span className="mt-2 font-mono text-[11px] tracking-[0.18em] uppercase text-slate-500 dark:text-cyan-300/90">
          {meta.label}
        </span>
      )}
    </motion.button>
  );
};
