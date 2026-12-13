import React, { useEffect, useRef, useState } from 'react';
import { ArrowRight } from 'lucide-react';
import { motion } from 'motion/react';

interface CinematicIntroProps {
  onComplete: () => void;
}

interface StarParticle {
  angle: number;
  radius: number;
  speed: number;
  size: number;
  alpha: number;
  hue: 'blue' | 'cyan' | 'violet';
}

export const CinematicIntro: React.FC<CinematicIntroProps> = ({ onComplete }) => {
  const [phase, setPhase] = useState<1 | 2 | 3 | 4>(1);
  const [exiting, setExiting] = useState(false);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const finishedRef = useRef(false);

  const finish = () => {
    if (finishedRef.current) return;
    finishedRef.current = true;
    setExiting(true);
    try {
      localStorage.setItem('strange11_intro_seen', '1');
    } catch {
      // Ignore storage failures
    }
    window.setTimeout(() => {
      onComplete();
    }, 450);
  };

  useEffect(() => {
    const t1 = window.setTimeout(() => setPhase(2), 750);
    const t2 = window.setTimeout(() => setPhase(3), 1650);
    const t3 = window.setTimeout(() => setPhase(4), 2550);
    const t4 = window.setTimeout(() => finish(), 6200);

    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
      window.clearTimeout(t3);
      window.clearTimeout(t4);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Converging electric-blue & ice-cyan starfield canvas
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const reduced = document.documentElement.classList.contains('reduced-motion');
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId = 0;
    let width = 0;
    let height = 0;

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      width = window.innerWidth;
      height = window.innerHeight;
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    window.addEventListener('resize', resize);

    const count = Math.min(84, Math.max(40, Math.floor((width * height) / 18000)));
    const maxR = Math.hypot(width, height) * 0.56;
    const particles: StarParticle[] = Array.from({ length: count }, (_, idx) => ({
      angle: (idx / count) * Math.PI * 2 + Math.random() * 0.4,
      radius: 48 + Math.random() * maxR,
      speed: 0.0014 + Math.random() * 0.0024,
      size: 1 + Math.random() * 1.9,
      alpha: 0.22 + Math.random() * 0.55,
      hue: idx % 5 === 0 ? 'violet' : idx % 2 === 0 ? 'cyan' : 'blue',
    }));

    const colorMap: Record<StarParticle['hue'], string> = {
      blue: '59, 130, 246',
      cyan: '56, 189, 248',
      violet: '139, 92, 246',
    };

    const drawFrame = (animate: boolean) => {
      ctx.clearRect(0, 0, width, height);
      const cx = width * 0.5;
      const cy = height * 0.43;

      for (let i = 0; i < particles.length; i++) {
        const p = particles[i];
        if (animate) {
          p.angle += p.speed;
          p.radius -= 0.45;
          if (p.radius < 36) {
            p.radius = maxR * (0.65 + Math.random() * 0.35);
          }
        }
        const x = cx + Math.cos(p.angle) * p.radius;
        const y = cy + Math.sin(p.angle) * p.radius * 0.82;
        const distFade = Math.min(1, (p.radius - 28) / 90);
        const a = p.alpha * distFade;
        const rgb = colorMap[p.hue];

        ctx.beginPath();
        ctx.arc(x, y, p.size, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(${rgb}, ${a.toFixed(3)})`;
        ctx.fill();

        // Subtle filament toward core for closer particles
        if (p.radius < 220 && i % 2 === 0) {
          ctx.beginPath();
          ctx.moveTo(x, y);
          ctx.lineTo(cx + Math.cos(p.angle) * (p.radius * 0.72), cy + Math.sin(p.angle) * (p.radius * 0.82 * 0.72));
          ctx.strokeStyle = `rgba(${rgb}, ${(a * 0.25).toFixed(3)})`;
          ctx.lineWidth = 0.8;
          ctx.stroke();
        }
      }

      if (animate) {
        rafId = window.requestAnimationFrame(() => drawFrame(true));
      }
    };

    if (reduced) {
      drawFrame(false);
    } else {
      rafId = window.requestAnimationFrame(() => drawFrame(true));
    }

    return () => {
      window.removeEventListener('resize', resize);
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, []);

  return (
    <div
      className={`fixed inset-0 z-[100] flex flex-col items-center justify-center overflow-hidden bg-[#04060A] text-white px-6 transition-all duration-500 ${
        exiting ? 'opacity-0 scale-[1.03] pointer-events-none' : 'opacity-100 scale-100'
      }`}
      role="dialog"
      aria-modal="true"
      aria-label="STRANGE 11 Official Introduction"
    >
      {/* Atmospheric Obsidian / Midnight Blue / Subtle Violet Halo */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            'radial-gradient(circle at 50% 42%, rgba(37, 99, 235, 0.28) 0%, rgba(56, 189, 248, 0.1) 24%, rgba(15, 23, 42, 0.55) 48%, rgba(4, 6, 10, 1) 76%)',
        }}
      />

      {/* Starfield & Converging Neural Filaments */}
      <canvas
        ref={canvasRef}
        aria-hidden="true"
        className="pointer-events-none absolute inset-0"
      />

      {/* Top right Skip Intro action */}
      <div className="absolute top-5 right-5 sm:top-8 sm:right-8 z-20">
        <button
          type="button"
          onClick={finish}
          className="inline-flex items-center gap-2 rounded-xl border border-slate-700/80 bg-[#0B111E]/90 backdrop-blur-md px-4 py-2 text-xs font-medium text-slate-200 hover:border-sky-400 hover:text-white transition-colors min-h-[40px] cursor-pointer"
        >
          <span>Skip Intro</span>
          <ArrowRight className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Center Stage */}
      <div className="relative z-10 flex flex-col items-center text-center max-w-2xl w-full">
        {/* Precision Orbital Emblem */}
        <motion.div
          initial={{ opacity: 0, scale: 0.78 }}
          animate={{ opacity: 1, scale: phase >= 2 ? 1 : 1.06 }}
          transition={{ duration: 0.85, ease: [0.16, 1, 0.3, 1] }}
          className="relative flex items-center justify-center w-36 h-36 sm:w-40 sm:h-40 mb-7"
        >
          <div
            aria-hidden="true"
            className="absolute inset-2 rounded-full bg-sky-500/20 blur-2xl s11-core-breathe"
          />

          {/* Outer Counter-Rotating Precision Orbital Ring */}
          <svg
            viewBox="0 0 160 160"
            className="absolute inset-0 w-full h-full s11-ring-spin opacity-65"
            fill="none"
            aria-hidden="true"
          >
            <circle
              cx="80"
              cy="80"
              r="74"
              stroke="url(#s11OrbitGrad)"
              strokeWidth="1.2"
              strokeDasharray="18 10 4 10"
            />
            <defs>
              <linearGradient id="s11OrbitGrad" x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor="#38BDF8" />
                <stop offset="50%" stopColor="#2563EB" />
                <stop offset="100%" stopColor="#8B5CF6" />
              </linearGradient>
            </defs>
          </svg>

          {/* Inner Counter-Rotating Arc */}
          <svg
            viewBox="0 0 160 160"
            className="absolute inset-0 w-full h-full s11-ring-counter opacity-55"
            fill="none"
            aria-hidden="true"
          >
            <circle
              cx="80"
              cy="80"
              r="62"
              stroke="#38BDF8"
              strokeWidth="1"
              strokeDasharray="36 42"
            />
          </svg>

          {/* Core Hex Shield + Twin '11' Emblem */}
          <svg
            viewBox="0 0 120 120"
            className="relative w-24 h-24 sm:w-28 sm:h-28 drop-shadow-[0_0_22px_rgba(56,189,248,0.4)]"
            fill="none"
            aria-hidden="true"
          >
            <path
              d="M60 10 L102 34 V86 L60 110 L18 86 V34 Z"
              stroke="#2563EB"
              strokeWidth="2.6"
              strokeLinecap="round"
              strokeLinejoin="round"
              className="s11-symbol-stroke"
            />
            <path
              d="M60 22 L92 40 V80 L60 98 L28 80 V40 Z"
              stroke="#38BDF8"
              strokeWidth="1.8"
              strokeLinecap="round"
              strokeLinejoin="round"
              className="s11-symbol-stroke"
              style={{ animationDelay: '0.16s' }}
            />
            <path
              d="M47 78 V44 L41 49"
              stroke="#F8FAFC"
              strokeWidth="4.4"
              strokeLinecap="round"
              strokeLinejoin="round"
              className="s11-symbol-stroke"
              style={{ animationDelay: '0.32s' }}
            />
            <path
              d="M73 78 V44 L67 49"
              stroke="#38BDF8"
              strokeWidth="4.4"
              strokeLinecap="round"
              strokeLinejoin="round"
              className="s11-symbol-stroke"
              style={{ animationDelay: '0.46s' }}
            />
          </svg>
        </motion.div>

        {/* Brand Title with Metallic Gradient */}
        <motion.div
          initial={{ opacity: 0, y: 16, letterSpacing: '0.18em' }}
          animate={
            phase >= 2
              ? { opacity: 1, y: 0, letterSpacing: '0.02em' }
              : { opacity: 0, y: 16, letterSpacing: '0.18em' }
          }
          transition={{ duration: 0.8, ease: [0.16, 1, 0.3, 1] }}
        >
          <h1 className="font-display text-4xl sm:text-6xl font-bold bg-gradient-to-b from-white via-slate-100 to-sky-300 bg-clip-text text-transparent">
            STRANGE 11
          </h1>
        </motion.div>

        {/* Tagline + Light Sweep Divider */}
        <motion.div
          initial={{ opacity: 0, y: 14 }}
          animate={phase >= 3 ? { opacity: 1, y: 0 } : { opacity: 0, y: 14 }}
          transition={{ duration: 0.75, ease: [0.16, 1, 0.3, 1] }}
          className="mt-4 space-y-4 w-full max-w-lg"
        >
          <p className="text-base sm:text-xl font-medium text-sky-300 text-balance">
            One AI. Multiple Intelligences. Unlimited Possibilities.
          </p>
          <div className="relative h-px w-full overflow-hidden bg-slate-800/80">
            {phase >= 3 && (
              <div
                aria-hidden="true"
                className="s11-light-sweep absolute inset-y-0 w-1/2 bg-gradient-to-r from-transparent via-sky-400 to-transparent"
              />
            )}
          </div>
        </motion.div>

        {/* Official Credits & Launch Action */}
        <motion.div
          initial={{ opacity: 0, y: 14 }}
          animate={phase >= 4 ? { opacity: 1, y: 0 } : { opacity: 0, y: 14 }}
          transition={{ duration: 0.75, ease: [0.16, 1, 0.3, 1] }}
          className="mt-7 space-y-2.5"
        >
          <p className="text-xs sm:text-sm font-medium text-slate-300">
            Created by <span className="text-white font-semibold">STRANGE CREATION</span>
          </p>
          <p className="text-xs sm:text-sm text-slate-400">
            Founder &amp; Creator: <span className="text-sky-300 font-medium">Soham Lokhande</span>
          </p>
          <p className="text-[11px] sm:text-xs text-slate-400 pt-0.5">
            Powered by <span className="text-white font-medium">Google Gemini</span> · Multi-Model AI, 3D Voice &amp; Colab-Style Notebooks
          </p>

          <div className="pt-4">
            <button
              type="button"
              onClick={finish}
              className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-5 py-2.5 text-xs font-semibold text-white hover:bg-blue-500 shadow-[0_0_24px_rgba(37,99,235,0.4)] transition-colors cursor-pointer"
            >
              <span>Enter STRANGE 11</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </motion.div>
      </div>

      {/* Subtle Bottom Timeline Progress Bar */}
      <div className="absolute bottom-6 left-1/2 -translate-x-1/2 w-48 h-0.5 rounded-full bg-slate-800/80 overflow-hidden">
        <motion.div
          initial={{ width: '0%' }}
          animate={{ width: '100%' }}
          transition={{ duration: 6.1, ease: 'linear' }}
          className="h-full bg-gradient-to-r from-blue-500 via-sky-400 to-violet-400"
        />
      </div>
    </div>
  );
};

