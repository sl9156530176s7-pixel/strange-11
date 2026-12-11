import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { AlertTriangle, CheckCircle2, Loader2, SkipForward, XCircle } from 'lucide-react';
import type { ModelDescriptor, ServiceCapabilities } from '../types/strange';

interface StartupCheckItem {
  id: string;
  label: string;
  status: 'pending' | 'checking' | 'ready' | 'limited' | 'unavailable';
  detail: string;
}

interface StartupIntroProps {
  reducedMotion: boolean;
  animationsEnabled?: boolean;
  capabilities: ServiceCapabilities | null;
  models: ModelDescriptor[];
  workspaceReady: boolean;
  healthStatus: { geminiConfigured: boolean; status: string } | null;
  onComplete: () => void;
  onDisableIntroFuture: () => void;
}

const easeOutExpo = (t: number) => (t >= 1 ? 1 : 1 - Math.pow(2, -10 * t));

export const StartupIntro: React.FC<StartupIntroProps> = ({
  reducedMotion,
  animationsEnabled = true,
  capabilities,
  models,
  workspaceReady,
  healthStatus,
  onComplete,
  onDisableIntroFuture,
}) => {
  const disableMotion = reducedMotion || !animationsEnabled;
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const emblemRef = useRef<HTMLDivElement | null>(null);

  const [phase, setPhase] = useState<'particles' | 'core' | 'checks' | 'reveal' | 'exiting'>(
    disableMotion ? 'checks' : 'particles'
  );
  const phaseRef = useRef(phase);
  phaseRef.current = phase;

  const [dontShowAgain, setDontShowAgain] = useState(false);

  const [checks, setChecks] = useState<StartupCheckItem[]>([
    { id: 'engine', label: 'Initializing AI Engine', status: 'checking', detail: 'Probing backend' },
    { id: 'models', label: 'Connecting Available AI Models', status: 'pending', detail: 'Queued' },
    { id: 'voice', label: 'Loading Voice Systems', status: 'pending', detail: 'Queued' },
    { id: 'memory', label: 'Preparing Memory', status: 'pending', detail: 'Queued' },
    { id: 'services', label: 'Checking Application Services', status: 'pending', detail: 'Queued' },
    { id: 'workspace', label: 'Loading Workspace', status: 'pending', detail: 'Queued' },
  ]);

  // Calibrated tick coordinates for outer compass ring
  const compassTicks = useMemo(
    () =>
      Array.from({ length: 24 }, (_, idx) => {
        const rad = (idx * 15 * Math.PI) / 180;
        const rInner = idx % 2 === 0 ? 67 : 70;
        const rOuter = 74;
        return {
          x1: 80 + Math.cos(rad) * rInner,
          y1: 80 + Math.sin(rad) * rInner,
          x2: 80 + Math.cos(rad) * rOuter,
          y2: 80 + Math.sin(rad) * rOuter,
          major: idx % 2 === 0,
        };
      }),
    []
  );

  // Swirling particle vortex convergence + shockwave burst locked onto emblem coordinates
  useEffect(() => {
    if (disableMotion) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId = 0;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const resize = () => {
      canvas.width = window.innerWidth * dpr;
      canvas.height = window.innerHeight * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    window.addEventListener('resize', resize);

    const particleCount = 135;
    const particles = Array.from({ length: particleCount }, (_, i) => {
      const baseAngle = (i / particleCount) * Math.PI * 2 + (Math.random() - 0.5) * 0.35;
      const startDist =
        Math.max(window.innerWidth, window.innerHeight) * (0.36 + Math.random() * 0.42);
      const orbitLayer = i % 3;
      return {
        angle: baseAngle,
        swirlTurns: (orbitLayer % 2 === 0 ? 1 : -1) * (1.2 + Math.random() * 1.1),
        dist: startDist,
        targetRadius: 68 + orbitLayer * 16 + (Math.random() - 0.5) * 5,
        angularVel: (orbitLayer === 1 ? -1 : 1) * (0.007 + (i % 5) * 0.0022),
        size: 1.1 + Math.random() * 1.9,
        alpha: 0.45 + Math.random() * 0.55,
        color: i % 4 === 0 ? '#67E8F9' : i % 2 === 0 ? '#22D3EE' : '#3B82F6',
        prevX: null as number | null,
        prevY: null as number | null,
      };
    });

    // Subtle deep-field ambient dust particles
    const ambientDust = Array.from({ length: 42 }, () => ({
      x: Math.random() * window.innerWidth,
      y: Math.random() * window.innerHeight,
      vx: (Math.random() - 0.5) * 0.3,
      vy: (Math.random() - 0.5) * 0.3,
      r: 0.6 + Math.random() * 1.2,
      a: 0.15 + Math.random() * 0.35,
    }));

    const startAt = performance.now();
    let shockwaveStart: number | null = null;
    let revealBurstStart: number | null = null;

    const render = (now: number) => {
      const elapsed = now - startAt;
      const w = window.innerWidth;
      const h = window.innerHeight;

      // Measure emblem center so particles converge straight onto the S11 crest
      let cx = w / 2;
      let cy = h / 2 - 75;
      if (emblemRef.current) {
        const rect = emblemRef.current.getBoundingClientRect();
        if (rect.width > 0) {
          cx = rect.left + rect.width / 2;
          cy = rect.top + rect.height / 2;
        }
      }

      // Soft motion-blur trail clear
      ctx.fillStyle = 'rgba(3, 6, 12, 0.24)';
      ctx.fillRect(0, 0, w, h);

      // Draw drifting background dust
      for (const d of ambientDust) {
        d.x = (d.x + d.vx + w) % w;
        d.y = (d.y + d.vy + h) % h;
        ctx.beginPath();
        ctx.arc(d.x, d.y, d.r, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(56, 189, 248, ${d.a})`;
        ctx.fill();
      }

      const rawConverge = Math.min(1, elapsed / 1050);
      const easedConverge = easeOutExpo(rawConverge);

      if (rawConverge >= 0.9 && shockwaveStart === null) {
        shockwaveStart = now;
      }
      if (phaseRef.current === 'reveal' && revealBurstStart === null) {
        revealBurstStart = now;
      }

      const ringPoints: Array<{ x: number; y: number; color: string }> = [];

      // Swirling convergence & glowing streak trails
      for (let i = 0; i < particles.length; i++) {
        const p = particles[i];
        p.angle += p.angularVel;
        const swirlOffset = p.swirlTurns * Math.PI * (1 - easedConverge);
        const theta = p.angle + swirlOffset;
        const breath = Math.sin(now * 0.003 + i) * (rawConverge >= 1 ? 2.5 : 0);
        const currR = p.dist * (1 - easedConverge) + (p.targetRadius + breath) * easedConverge;

        const x = cx + Math.cos(theta) * currR;
        const y = cy + Math.sin(theta) * currR;

        if (p.prevX !== null && p.prevY !== null) {
          ctx.beginPath();
          ctx.moveTo(p.prevX, p.prevY);
          ctx.lineTo(x, y);
          ctx.strokeStyle =
            p.color === '#67E8F9'
              ? `rgba(103, 232, 249, ${p.alpha * 0.55})`
              : `rgba(59, 130, 246, ${p.alpha * 0.45})`;
          ctx.lineWidth = p.size * 0.9;
          ctx.stroke();
        }

        ctx.beginPath();
        ctx.arc(x, y, p.size, 0, Math.PI * 2);
        ctx.fillStyle = p.color;
        ctx.globalAlpha = p.alpha;
        ctx.fill();
        ctx.globalAlpha = 1;

        p.prevX = x;
        p.prevY = y;

        if (easedConverge > 0.72 && i % 3 === 0) {
          ringPoints.push({ x, y, color: p.color });
        }
      }

      // Delicate holographic lattice links between inner orbital nodes
      if (ringPoints.length > 2) {
        ctx.lineWidth = 0.75;
        for (let i = 0; i < ringPoints.length; i++) {
          const a = ringPoints[i];
          const b = ringPoints[(i + 1) % ringPoints.length];
          const dist = Math.hypot(a.x - b.x, a.y - b.y);
          if (dist < 64) {
            ctx.beginPath();
            ctx.moveTo(a.x, a.y);
            ctx.lineTo(b.x, b.y);
            ctx.strokeStyle = `rgba(34, 211, 238, ${0.22 * (1 - dist / 64)})`;
            ctx.stroke();
          }
        }
      }

      // Energy lock-in shockwave ring
      if (shockwaveStart !== null) {
        const swAge = (now - shockwaveStart) / 900;
        if (swAge < 1) {
          const swEased = easeOutExpo(swAge);
          const radius = 58 + swEased * 220;
          ctx.beginPath();
          ctx.arc(cx, cy, radius, 0, Math.PI * 2);
          ctx.strokeStyle = `rgba(34, 211, 238, ${(1 - swAge) * 0.55})`;
          ctx.lineWidth = 2.2 * (1 - swAge * 0.7);
          ctx.stroke();
        }
      }

      // Final brand reveal radiance shockwave
      if (revealBurstStart !== null) {
        const rbAge = (now - revealBurstStart) / 1100;
        if (rbAge < 1) {
          const rbEased = easeOutExpo(rbAge);
          ctx.beginPath();
          ctx.arc(cx, cy, 70 + rbEased * 340, 0, Math.PI * 2);
          ctx.strokeStyle = `rgba(56, 189, 248, ${(1 - rbAge) * 0.45})`;
          ctx.lineWidth = 1.8;
          ctx.stroke();
        }
      }

      rafId = requestAnimationFrame(render);
    };

    rafId = requestAnimationFrame(render);

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resize);
    };
  }, [disableMotion]);

  // Choreographed early phases without blocking real check progress
  useEffect(() => {
    if (disableMotion) return;
    const t1 = setTimeout(() => setPhase('core'), 480);
    const t2 = setTimeout(() => setPhase('checks'), 920);
    return () => {
      clearTimeout(t1);
      clearTimeout(t2);
    };
  }, [disableMotion]);

  // Evaluate real system statuses sequentially
  const stepDelay = disableMotion ? 40 : 185;
  const connectedCount = useMemo(() => models.filter((m) => m.connected).length, [models]);

  useEffect(() => {
    let cancelled = false;
    const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

    const runChecks = async () => {
      // 1. AI Engine
      await wait(stepDelay);
      if (cancelled) return;
      const engineOk = Boolean(healthStatus?.geminiConfigured || capabilities?.geminiConfigured);
      setChecks((prev) =>
        prev.map((c) =>
          c.id === 'engine'
            ? {
                ...c,
                status: engineOk ? 'ready' : 'unavailable',
                detail: engineOk ? 'Gemini API core online' : 'GEMINI_API_KEY not detected',
              }
            : c.id === 'models'
              ? { ...c, status: 'checking', detail: 'Inspecting adapters' }
              : c
        )
      );

      // 2. Models
      await wait(stepDelay);
      if (cancelled) return;
      const unconfigured = models.filter((m) => !m.connected).length;
      setChecks((prev) =>
        prev.map((c) =>
          c.id === 'models'
            ? {
                ...c,
                status:
                  connectedCount > 0 ? (unconfigured > 0 ? 'limited' : 'ready') : 'unavailable',
                detail:
                  connectedCount > 0
                    ? `${connectedCount} connected · ${unconfigured} optional unconfigured`
                    : 'No model providers configured',
              }
            : c.id === 'voice'
              ? { ...c, status: 'checking', detail: 'Probing AudioContext & Live API' }
              : c
        )
      );

      // 3. Voice Systems
      await wait(stepDelay);
      if (cancelled) return;
      const hasMedia =
        typeof navigator !== 'undefined' && Boolean(navigator.mediaDevices?.getUserMedia);
      const voiceOk = Boolean(capabilities?.liveVoiceConfigured && capabilities?.ttsConfigured);
      setChecks((prev) =>
        prev.map((c) =>
          c.id === 'voice'
            ? {
                ...c,
                status: voiceOk && hasMedia ? 'ready' : hasMedia ? 'limited' : 'unavailable',
                detail:
                  voiceOk && hasMedia
                    ? 'Live Voice, TTS & Transcribe ready'
                    : hasMedia
                      ? 'Mic available · AI voice offline'
                      : 'Microphone API unavailable in context',
              }
            : c.id === 'memory'
              ? { ...c, status: 'checking', detail: 'Verifying vault' }
              : c
        )
      );

      // 4. Memory
      await wait(stepDelay);
      if (cancelled) return;
      setChecks((prev) =>
        prev.map((c) =>
          c.id === 'memory'
            ? { ...c, status: 'ready', detail: 'User-controlled Memory Vault active' }
            : c.id === 'services'
              ? { ...c, status: 'checking', detail: 'Checking Search, YouTube & Image services' }
              : c
        )
      );

      // 5. Application Services
      await wait(stepDelay);
      if (cancelled) return;
      const svcParts: string[] = [];
      if (capabilities?.webSearchConfigured) svcParts.push('Web Grounding');
      if (capabilities?.youtubeApiConfigured) svcParts.push('YouTube API');
      else svcParts.push('YouTube Search Grounding');
      if (!capabilities?.rasterImageConfigured) svcParts.push('Raster Image unconfigured');
      setChecks((prev) =>
        prev.map((c) =>
          c.id === 'services'
            ? {
                ...c,
                status: capabilities?.rasterImageConfigured ? 'ready' : 'limited',
                detail: svcParts.join(' · '),
              }
            : c.id === 'workspace'
              ? { ...c, status: 'checking', detail: 'Syncing state' }
              : c
        )
      );

      // 6. Workspace
      await wait(stepDelay);
      if (cancelled) return;
      setChecks((prev) =>
        prev.map((c) =>
          c.id === 'workspace'
            ? {
                ...c,
                status: workspaceReady ? 'ready' : 'limited',
                detail: workspaceReady ? 'Workspace synchronized' : 'Local workspace initialized',
              }
            : c
        )
      );

      await wait(disableMotion ? 100 : 280);
      if (cancelled) return;
      setPhase('reveal');

      await wait(disableMotion ? 420 : 1200);
      if (cancelled) return;
      setPhase('exiting');
      await wait(disableMotion ? 60 : 340);
      if (!cancelled) {
        if (dontShowAgain) onDisableIntroFuture();
        onComplete();
      }
    };

    void runChecks();
    return () => {
      cancelled = true;
    };
  }, [
    capabilities,
    connectedCount,
    disableMotion,
    dontShowAgain,
    healthStatus,
    models,
    onComplete,
    onDisableIntroFuture,
    stepDelay,
    workspaceReady,
  ]);

  const completedSteps = checks.filter(
    (c) => c.status !== 'pending' && c.status !== 'checking'
  ).length;
  const progressRatio = completedSteps / checks.length;

  const handleSkip = () => {
    if (dontShowAgain) onDisableIntroFuture();
    onComplete();
  };

  return (
    <motion.div
      initial={{ opacity: 1 }}
      animate={{
        opacity: phase === 'exiting' ? 0 : 1,
        scale: phase === 'exiting' && !disableMotion ? 1.03 : 1,
      }}
      transition={{ duration: disableMotion ? 0.05 : 0.34, ease: [0.16, 1, 0.3, 1] }}
      className={`fixed inset-0 z-50 flex flex-col items-center justify-center overflow-hidden bg-[#03060C] text-slate-100 ${
        phase === 'exiting' ? 'pointer-events-none' : ''
      }`}
    >
      {/* Subtle radial depth backdrop */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_50%_40%,rgba(14,116,144,0.16),rgba(3,6,12,0.95)_62%)]"
      />

      {!disableMotion && (
        <canvas
          ref={canvasRef}
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 h-full w-full"
        />
      )}

      {/* Top Skip & Preference Controls */}
      <div className="absolute top-5 right-5 z-20 flex items-center gap-4">
        <label className="flex items-center gap-2 text-xs text-slate-400 cursor-pointer select-none">
          <input
            type="checkbox"
            checked={dontShowAgain}
            onChange={(e) => setDontShowAgain(e.target.checked)}
            className="rounded border-slate-700 bg-slate-900 accent-cyan-400"
          />
          <span>Remember skip preference</span>
        </label>
        <button
          type="button"
          onClick={handleSkip}
          className="inline-flex items-center gap-1.5 rounded-lg border border-cyan-500/35 bg-slate-950/85 px-3 py-1.5 text-xs font-medium text-cyan-300 hover:bg-cyan-500/15 hover:border-cyan-400/60 transition-colors"
        >
          <SkipForward className="h-3.5 w-3.5" />
          <span>Skip Intro</span>
        </button>
      </div>

      {/* Central Holographic Crest & Sequence */}
      <div className="relative z-10 flex w-full max-w-xl flex-col items-center px-6 text-center">
        {/* STRANGE CREATION Glowing Logo Emblem */}
        <motion.div
          ref={emblemRef}
          initial={disableMotion ? { opacity: 1, scale: 1 } : { opacity: 0.2, scale: 0.72 }}
          animate={{
            opacity: phase === 'particles' && !disableMotion ? 0.45 : 1,
            scale: phase === 'reveal' && !disableMotion ? 1.08 : 1,
          }}
          transition={{ duration: disableMotion ? 0 : 0.65, ease: [0.16, 1, 0.3, 1] }}
          className="relative flex h-40 w-40 items-center justify-center"
        >
          {!disableMotion && (
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-2 rounded-full border border-cyan-400/35 animate-sonar-ripple"
            />
          )}

          <svg
            viewBox="0 0 160 160"
            className={`h-40 w-40 overflow-visible ${
              disableMotion ? '' : 'drop-shadow-[0_0_28px_rgba(34,211,238,0.45)]'
            }`}
            aria-label="STRANGE CREATION Core Emblem"
          >
            <defs>
              <radialGradient id="scCoreGlow" cx="50%" cy="50%" r="50%">
                <stop offset="0%" stopColor="#22D3EE" stopOpacity="0.92" />
                <stop offset="55%" stopColor="#2563EB" stopOpacity="0.38" />
                <stop offset="100%" stopColor="#03060C" stopOpacity="0" />
              </radialGradient>
              <linearGradient id="scSweepGrad" x1="0%" y1="0%" x2="100%" y2="0%">
                <stop offset="0%" stopColor="#22D3EE" stopOpacity="0" />
                <stop offset="100%" stopColor="#22D3EE" stopOpacity="0.65" />
              </linearGradient>
            </defs>

            <circle cx="80" cy="80" r="74" fill="url(#scCoreGlow)" opacity="0.55" />

            {/* Outer calibrated degree ticks */}
            <g className={disableMotion ? '' : 'animate-orbit-slow'}>
              {compassTicks.map((t, idx) => (
                <line
                  key={idx}
                  x1={t.x1}
                  y1={t.y1}
                  x2={t.x2}
                  y2={t.y2}
                  stroke={t.major ? '#38BDF8' : '#1D4ED8'}
                  strokeWidth={t.major ? 1.5 : 1}
                  strokeOpacity={t.major ? 0.75 : 0.4}
                />
              ))}
            </g>

            {/* Primary gyroscopic ring */}
            <circle
              cx="80"
              cy="80"
              r="60"
              fill="none"
              stroke="#2563EB"
              strokeWidth="1.6"
              strokeDasharray="22 9 6 9"
              className={disableMotion ? '' : 'animate-orbit-med'}
            />

            {/* Counter-rotating cyan plasma ring */}
            <circle
              cx="80"
              cy="80"
              r="47"
              fill="none"
              stroke="#22D3EE"
              strokeWidth="2.2"
              strokeDasharray="30 10 8 10"
              className={disableMotion ? '' : 'animate-orbit-reverse'}
            />

            {/* Scanner sweep arc */}
            {!disableMotion && (
              <path
                d="M 80 80 L 80 34 A 46 46 0 0 1 120 57 Z"
                fill="url(#scSweepGrad)"
                opacity="0.35"
                className="animate-radar-sweep"
              />
            )}

            {/* Inner precision hex shield */}
            <polygon
              points="80,44 111,62 111,98 80,116 49,98 49,62"
              fill="rgba(7, 15, 32, 0.92)"
              stroke="#38BDF8"
              strokeWidth="1.6"
              className={disableMotion ? '' : 'animate-core-breathe'}
            />
            <polygon
              points="80,50 106,65 106,95 80,110 54,95 54,65"
              fill="none"
              stroke="#22D3EE"
              strokeOpacity="0.35"
              strokeWidth="1"
            />
            <text
              x="80"
              y="86"
              textAnchor="middle"
              fill="#E0F2FE"
              fontSize="20"
              fontWeight="700"
              fontFamily="Outfit, sans-serif"
              letterSpacing="2"
            >
              S11
            </text>
          </svg>
        </motion.div>

        <motion.p
          initial={disableMotion ? false : { opacity: 0, letterSpacing: '0.4em' }}
          animate={{ opacity: 1, letterSpacing: '0.28em' }}
          transition={{ duration: 0.55, ease: [0.16, 1, 0.3, 1] }}
          className="mt-3 font-mono text-xs text-cyan-400 uppercase"
        >
          STRANGE CREATION
        </motion.p>

        <AnimatePresence mode="wait">
          {phase !== 'reveal' ? (
            <motion.div
              key="diagnostics-panel"
              initial={disableMotion ? false : { opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              exit={disableMotion ? undefined : { opacity: 0, y: -10, scale: 0.98 }}
              transition={{ duration: disableMotion ? 0 : 0.28, ease: [0.16, 1, 0.3, 1] }}
              className="w-full"
            >
              <h1 className="mt-2 font-display text-lg sm:text-xl font-semibold tracking-[0.16em] text-white">
                INITIALIZING STRANGE SYSTEMS...
              </h1>

              {/* Real Diagnostic Progress Rail */}
              <div className="mx-auto mt-3 h-1 w-48 overflow-hidden rounded-full bg-slate-800/90">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-blue-500 to-cyan-300 transition-transform duration-300 ease-out origin-left"
                  style={{ transform: `scaleX(${Math.max(0.08, progressRatio)})` }}
                />
              </div>

              {/* Sequential Real Status Checks */}
              <div className="relative mt-5 w-full overflow-hidden rounded-xl border border-slate-800/90 bg-[#060B16]/90 p-4 text-left backdrop-blur-md">
                {!disableMotion && (
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-y-0 left-0 w-1/3 bg-gradient-to-r from-transparent via-cyan-400/10 to-transparent animate-scanline-glide"
                  />
                )}
                <div className="relative space-y-2.5">
                  {checks.map((item) => (
                    <motion.div
                      key={item.id}
                      animate={{
                        opacity: item.status === 'pending' ? 0.52 : 1,
                        x: item.status === 'checking' && !disableMotion ? 3 : 0,
                      }}
                      transition={{ duration: 0.18 }}
                      className="flex items-center justify-between gap-3 text-xs"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        {item.status === 'ready' && (
                          <CheckCircle2 className="h-4 w-4 shrink-0 text-cyan-400" />
                        )}
                        {item.status === 'limited' && (
                          <AlertTriangle className="h-4 w-4 shrink-0 text-amber-400" />
                        )}
                        {item.status === 'unavailable' && (
                          <XCircle className="h-4 w-4 shrink-0 text-rose-400" />
                        )}
                        {item.status === 'checking' && (
                          <Loader2 className="h-4 w-4 shrink-0 text-blue-400 animate-spin" />
                        )}
                        {item.status === 'pending' && (
                          <span className="h-2 w-2 mx-1 shrink-0 rounded-full bg-slate-700" />
                        )}
                        <span
                          className={`truncate font-medium ${
                            item.status === 'pending'
                              ? 'text-slate-500'
                              : item.status === 'checking'
                                ? 'text-cyan-200'
                                : 'text-slate-200'
                          }`}
                        >
                          {item.label}
                        </span>
                      </div>
                      <span className="shrink-0 font-mono text-[11px] text-slate-400 tabular-nums">
                        {item.detail}
                      </span>
                    </motion.div>
                  ))}
                </div>
              </div>
            </motion.div>
          ) : (
            <motion.div
              key="brand-reveal"
              initial={disableMotion ? false : { opacity: 0, scale: 0.94, y: 12 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              transition={{ duration: disableMotion ? 0 : 0.45, ease: [0.16, 1, 0.3, 1] }}
              className="mt-5 space-y-2.5"
            >
              <motion.h1
                initial={disableMotion ? false : { letterSpacing: '0.32em', opacity: 0 }}
                animate={{ letterSpacing: '0.14em', opacity: 1 }}
                transition={{ duration: disableMotion ? 0 : 0.5, ease: [0.16, 1, 0.3, 1] }}
                className="font-display text-4xl sm:text-5xl font-bold text-white drop-shadow-[0_0_24px_rgba(34,211,238,0.35)]"
              >
                STRANGE 11
              </motion.h1>
              <motion.p
                initial={disableMotion ? false : { opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.35, delay: disableMotion ? 0 : 0.12 }}
                className="font-mono text-xs sm:text-sm tracking-[0.22em] text-cyan-300 uppercase"
              >
                BEYOND COMMANDS. BEYOND INTELLIGENCE.
              </motion.p>
              <motion.div
                initial={disableMotion ? false : { opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.35, delay: disableMotion ? 0 : 0.24 }}
                className="pt-4 space-y-1 text-xs tracking-[0.2em] text-slate-400 uppercase"
              >
                <p>DEVELOPED BY STRANGE CREATION</p>
                <p className="text-slate-200 font-medium">CREATED BY SOHAM LOKHANDE</p>
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </motion.div>
  );
};
