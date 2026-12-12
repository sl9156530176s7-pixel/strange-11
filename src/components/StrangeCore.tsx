import React, { useId, useMemo } from 'react';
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

const ACCENT_HEX: Record<
  AccentColorId,
  { primary: string; secondary: string; highlight: string; glow: string }
> = {
  blue: {
    primary: '#2563EB',
    secondary: '#22D3EE',
    highlight: '#BAE6FD',
    glow: 'rgba(37,99,235,0.52)',
  },
  cyan: {
    primary: '#0891B2',
    secondary: '#38BDF8',
    highlight: '#E0F2FE',
    glow: 'rgba(34,211,238,0.52)',
  },
  indigo: {
    primary: '#4F46E5',
    secondary: '#818CF8',
    highlight: '#E0E7FF',
    glow: 'rgba(99,102,241,0.52)',
  },
  emerald: {
    primary: '#059669',
    secondary: '#34D399',
    highlight: '#D1FAE5',
    glow: 'rgba(16,185,129,0.52)',
  },
};

const STATE_META: Record<
  CoreState,
  { label: string; overrideColor?: string; overrideHighlight?: string; glowOverride?: string }
> = {
  idle: { label: 'Core Standby' },
  listening: { label: 'Listening' },
  processing: { label: 'Processing' },
  thinking: { label: 'Thinking' },
  speaking: { label: 'Speaking' },
  error: {
    label: 'Attention Required',
    overrideColor: '#F43F5E',
    overrideHighlight: '#FECDD3',
    glowOverride: 'rgba(244,63,94,0.52)',
  },
  offline: {
    label: 'Offline Mode',
    overrideColor: '#64748B',
    overrideHighlight: '#CBD5E1',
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
  const uid = useId().replace(/:/g, '');
  const disableMotion = reducedMotion || !animationsEnabled;
  const palette = ACCENT_HEX[accentColor] || ACCENT_HEX.blue;
  const meta = STATE_META[state] || STATE_META.idle;
  const strokePrimary = meta.overrideColor || palette.primary;
  const strokeSecondary = meta.overrideColor || palette.secondary;
  const strokeHighlight = meta.overrideHighlight || palette.highlight;
  const glowColor = meta.glowOverride || palette.glow;

  const clampedAmp = Math.max(0, Math.min(1, amplitude));
  const isCompact = size === 'xs' || size === 'sm';

  const sizeClass =
    size === 'xs'
      ? 'h-9 w-9'
      : size === 'sm'
        ? 'h-14 w-14'
        : size === 'md'
          ? 'h-32 w-32'
          : size === 'xl'
            ? 'h-60 w-60'
            : 'h-44 w-44';

  const coreScale =
    state === 'speaking' || state === 'listening'
      ? 1 + Math.min(0.24, clampedAmp * 0.36)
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

  // 36 calibrated azimuth ticks (every 10 deg)
  const ticks = useMemo(
    () =>
      Array.from({ length: 36 }, (_, idx) => {
        const rad = (idx * 10 * Math.PI) / 180;
        const major = idx % 3 === 0;
        const innerR = major ? 88 : 92.5;
        const outerR = 96.5;
        return {
          x1: 100 + Math.cos(rad) * innerR,
          y1: 100 + Math.sin(rad) * innerR,
          x2: 100 + Math.cos(rad) * outerR,
          y2: 100 + Math.sin(rad) * outerR,
          major,
          cardinal: idx % 9 === 0,
        };
      }),
    []
  );

  // 32 harmonic equalizer spokes around inner aperture for live audio/voice feedback
  const harmonicSpokes = useMemo(
    () =>
      Array.from({ length: 32 }, (_, idx) => {
        const rad = (idx * 11.25 * Math.PI) / 180;
        const harmonicBoost =
          0.42 + 0.58 * Math.abs(Math.sin(idx * 1.45 + clampedAmp * 8.2));
        const baseLen =
          state === 'speaking'
            ? 5 + clampedAmp * 18 * harmonicBoost
            : state === 'listening'
              ? 4 + Math.max(0.14, clampedAmp) * 15 * harmonicBoost
              : 3;
        const rStart = 51;
        const rEnd = rStart + baseLen;
        return {
          x1: 100 + Math.cos(rad) * rStart,
          y1: 100 + Math.sin(rad) * rStart,
          x2: 100 + Math.cos(rad) * rEnd,
          y2: 100 + Math.sin(rad) * rEnd,
          opacity:
            state === 'speaking' || state === 'listening' ? 0.55 + harmonicBoost * 0.45 : 0.25,
        };
      }),
    [clampedAmp, state]
  );

  const gradId = `coreGrad_${uid}`;
  const nucleusGradId = `coreNucleus_${uid}`;
  const sweepId = `coreSweep_${uid}`;

  return (
    <motion.button
      type="button"
      onClick={onClick}
      whileHover={onClick && !disableMotion ? { scale: 1.05 } : undefined}
      whileTap={onClick && !disableMotion ? { scale: 0.96 } : undefined}
      transition={{ type: 'spring', stiffness: 420, damping: 28 }}
      aria-label={`STRANGE 11 AI Core — ${meta.label}`}
      className={`group relative inline-flex flex-col items-center justify-center focus:outline-none ${
        onClick ? 'cursor-pointer' : 'cursor-default'
      }`}
    >
      <div
        className={`relative flex items-center justify-center perspective-stage ${sizeClass}`}
        style={{
          filter:
            state === 'offline' || size === 'xs'
              ? undefined
              : `drop-shadow(0 0 ${state === 'speaking' ? 28 : 20}px ${glowColor})`,
        }}
      >
        {/* 3D Tilted Holographic Orbital Rings */}
        {!isCompact && !disableMotion && state !== 'offline' && (
          <>
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-[-10%] rounded-full border border-dashed animate-orbit-3d-a"
              style={{ borderColor: `${strokeSecondary}55` }}
            />
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-[-4%] rounded-full border animate-orbit-3d-b"
              style={{ borderColor: `${strokePrimary}44` }}
            />
          </>
        )}

        <svg viewBox="0 0 200 200" className="relative z-10 h-full w-full overflow-visible">
          <defs>
            <radialGradient id={gradId} cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor={strokeHighlight} stopOpacity="0.95" />
              <stop offset="40%" stopColor={strokeSecondary} stopOpacity="0.62" />
              <stop offset="75%" stopColor={strokePrimary} stopOpacity="0.22" />
              <stop offset="100%" stopColor={strokePrimary} stopOpacity="0" />
            </radialGradient>
            <radialGradient id={nucleusGradId} cx="38%" cy="34%" r="65%">
              <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.96" />
              <stop offset="45%" stopColor={strokeSecondary} stopOpacity="0.95" />
              <stop offset="100%" stopColor={strokePrimary} stopOpacity="0.95" />
            </radialGradient>
            <linearGradient id={sweepId} x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%" stopColor={strokeSecondary} stopOpacity="0" />
              <stop offset="100%" stopColor={strokeHighlight} stopOpacity="0.6" />
            </linearGradient>
          </defs>

          {/* Acoustic sonar ripples during listening / speaking */}
          {!disableMotion && !isCompact && (state === 'listening' || state === 'speaking') && (
            <>
              <circle
                cx="100"
                cy="100"
                r="78"
                fill="none"
                stroke={strokeSecondary}
                strokeWidth="1.5"
                className="animate-sonar-ripple"
              />
              <circle
                cx="100"
                cy="100"
                r="78"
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
              r="89"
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
                  stroke={t.cardinal ? strokeHighlight : t.major ? strokeSecondary : strokePrimary}
                  strokeWidth={t.cardinal ? 2.2 : t.major ? 1.5 : 0.9}
                  strokeOpacity={
                    state === 'offline' ? 0.18 : t.cardinal ? 0.85 : t.major ? 0.6 : 0.3
                  }
                />
              ))}
            </g>
          )}

          {/* Primary segmented gyroscopic telemetry ring */}
          <circle
            cx="100"
            cy="100"
            r="83"
            fill="none"
            stroke={strokePrimary}
            strokeOpacity={state === 'offline' ? 0.22 : 0.62}
            strokeWidth={isCompact ? '3' : '2'}
            strokeDasharray="34 10 8 10"
            className={outerSpinClass}
          />

          {/* Secondary counter-rotating plasma arc + glowing orbital nodes */}
          <g className={midSpinClass}>
            <circle
              cx="100"
              cy="100"
              r="70"
              fill="none"
              stroke={strokeSecondary}
              strokeOpacity={state === 'offline' ? 0.25 : 0.86}
              strokeWidth={state === 'speaking' ? '3.4' : isCompact ? '3' : '2.2'}
              strokeDasharray="44 14 12 14"
            />
            {!isCompact && state !== 'offline' && (
              <>
                <circle cx="170" cy="100" r="3.6" fill={strokeHighlight} />
                <circle cx="30" cy="100" r="2.8" fill={strokeSecondary} />
                <circle cx="100" cy="30" r="2.2" fill={strokePrimary} />
              </>
            )}
          </g>

          {/* Radar sweep wedge when thinking / processing */}
          {!disableMotion && (state === 'thinking' || state === 'processing') && (
            <path
              d="M 100 100 L 100 30 A 70 70 0 0 1 161 65 Z"
              fill={`url(#${sweepId})`}
              opacity={state === 'thinking' ? 0.52 : 0.36}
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
                  strokeWidth="2.1"
                  strokeLinecap="round"
                  strokeOpacity={s.opacity}
                  className="transition-all duration-75"
                />
              ))}
            </g>
          )}

          {/* Volumetric energy halo */}
          <circle
            cx="100"
            cy="100"
            r={54 * coreScale}
            fill={`url(#${gradId})`}
            className={`transition-all duration-150 ${
              !disableMotion && state === 'idle' ? 'animate-core-breathe' : ''
            }`}
          />

          {/* Inner structural aperture */}
          <circle
            cx="100"
            cy="100"
            r={31 * coreScale}
            fill="#060E1F"
            stroke={strokeSecondary}
            strokeWidth={isCompact ? '3.2' : '2.4'}
            className="transition-all duration-150"
          />

          {/* Hexagonal inner iris lattice */}
          {!isCompact && (
            <g className={disableMotion || state === 'offline' ? '' : 'animate-orbit-med'}>
              <polygon
                points="100,74 122.5,87 122.5,113 100,126 77.5,113 77.5,87"
                fill="none"
                stroke={strokeSecondary}
                strokeOpacity={state === 'offline' ? 0.18 : 0.55}
                strokeWidth="1.2"
              />
              <polygon
                points="100,79 118,110 82,110"
                fill="none"
                stroke={strokeHighlight}
                strokeOpacity={state === 'offline' ? 0.12 : 0.35}
                strokeWidth="1"
              />
            </g>
          )}

          {!isCompact && (
            <circle
              cx="100"
              cy="100"
              r={20 * coreScale}
              fill="none"
              stroke={strokePrimary}
              strokeOpacity="0.6"
              strokeWidth="1.2"
              strokeDasharray="8 6"
              className={disableMotion || state === 'offline' ? '' : 'animate-orbit-reverse'}
            />
          )}

          {/* Luminous Core Nucleus */}
          <circle
            cx="100"
            cy="100"
            r={12.5 * coreScale}
            fill={state === 'offline' ? strokeSecondary : `url(#${nucleusGradId})`}
            opacity={state === 'offline' ? 0.35 : 0.96}
            className={`transition-all duration-150 ${
              !disableMotion && state !== 'offline' ? 'animate-core-breathe' : ''
            }`}
          />

          {/* Glass specular lens crescent */}
          {!isCompact && state !== 'offline' && (
            <path
              d="M 80 86 A 24 24 0 0 1 114 78"
              fill="none"
              stroke="#FFFFFF"
              strokeOpacity="0.45"
              strokeWidth="1.6"
              strokeLinecap="round"
            />
          )}
        </svg>
      </div>

      {showLabel && size !== 'xs' && (
        <span className="mt-3 font-mono text-[11px] tracking-[0.2em] uppercase text-slate-500 dark:text-cyan-300/90">
          {meta.label}
        </span>
      )}
    </motion.button>
  );
};
