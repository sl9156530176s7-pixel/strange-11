import React, { useEffect, useRef } from 'react';
import type { AccentColorId, CoreState } from '../types/strange';

interface NeuralBackdropProps {
  coreState: CoreState;
  accentColor: AccentColorId;
  amplitude?: number;
  theme: 'dark' | 'light';
  reducedMotion?: boolean;
  animationsEnabled?: boolean;
}

const ACCENT_RGB: Record<AccentColorId, { primary: string; secondary: string }> = {
  blue: { primary: '37, 99, 235', secondary: '34, 211, 238' },
  cyan: { primary: '8, 145, 178', secondary: '56, 189, 248' },
  indigo: { primary: '79, 70, 229', secondary: '129, 140, 248' },
  emerald: { primary: '5, 150, 105', secondary: '52, 211, 153' },
};

export const NeuralBackdrop: React.FC<NeuralBackdropProps> = ({
  coreState,
  accentColor,
  amplitude = 0,
  theme,
  reducedMotion = false,
  animationsEnabled = true,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const stateRef = useRef({ coreState, amplitude, theme, accentColor });
  stateRef.current = { coreState, amplitude, theme, accentColor };

  const disableMotion = reducedMotion || !animationsEnabled;

  useEffect(() => {
    if (disableMotion) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId = 0;
    const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    const resize = () => {
      canvas.width = Math.floor(window.innerWidth * dpr);
      canvas.height = Math.floor(window.innerHeight * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    window.addEventListener('resize', resize);

    const nodeCount = window.innerWidth < 768 ? 24 : 44;
    const nodes = Array.from({ length: nodeCount }, () => ({
      x: Math.random() * window.innerWidth,
      y: Math.random() * window.innerHeight,
      vx: (Math.random() - 0.5) * 0.28,
      vy: (Math.random() - 0.5) * 0.28,
      r: 1 + Math.random() * 1.4,
      phase: Math.random() * Math.PI * 2,
    }));

    const render = (now: number) => {
      const w = window.innerWidth;
      const h = window.innerHeight;
      const { coreState: st, amplitude: amp, theme: th, accentColor: acc } = stateRef.current;
      const rgb = ACCENT_RGB[acc] || ACCENT_RGB.blue;
      const isDark = th === 'dark';

      ctx.clearRect(0, 0, w, h);

      const speedBoost =
        st === 'thinking' || st === 'processing'
          ? 2.2
          : st === 'speaking' || st === 'listening'
            ? 1.6 + amp * 1.5
            : st === 'offline'
              ? 0.25
              : 1;

      const nodeAlpha = isDark ? 0.36 : 0.16;
      const lineBaseAlpha = isDark ? 0.13 : 0.06;
      const activeRgb = st === 'error' ? '244, 63, 94' : rgb.secondary;

      // Subtle atmospheric aurora bloom at upper center
      const bloomGrad = ctx.createRadialGradient(
        w * 0.56,
        h * 0.18,
        10,
        w * 0.56,
        h * 0.18,
        Math.max(w, h) * 0.45
      );
      const bloomAlpha =
        (isDark ? 0.09 : 0.04) +
        (st === 'speaking' || st === 'listening' ? Math.min(0.08, amp * 0.12) : 0);
      bloomGrad.addColorStop(0, `rgba(${activeRgb}, ${bloomAlpha})`);
      bloomGrad.addColorStop(0.5, `rgba(${rgb.primary}, ${bloomAlpha * 0.45})`);
      bloomGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = bloomGrad;
      ctx.fillRect(0, 0, w, h);

      for (let i = 0; i < nodes.length; i++) {
        const n = nodes[i];
        n.x = (n.x + n.vx * speedBoost + w) % w;
        n.y = (n.y + n.vy * speedBoost + h) % h;
        const pulse = 0.65 + 0.35 * Math.sin(now * 0.0018 + n.phase);

        ctx.beginPath();
        ctx.arc(n.x, n.y, n.r, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(${activeRgb}, ${nodeAlpha * pulse})`;
        ctx.fill();
      }

      // Connect nearby constellation nodes
      const maxDist = 148;
      ctx.lineWidth = 0.75;
      for (let i = 0; i < nodes.length; i++) {
        const a = nodes[i];
        for (let j = i + 1; j < nodes.length; j++) {
          const b = nodes[j];
          const dx = a.x - b.x;
          const dy = a.y - b.y;
          const dist = Math.hypot(dx, dy);
          if (dist < maxDist) {
            const alpha = lineBaseAlpha * (1 - dist / maxDist);
            ctx.beginPath();
            ctx.moveTo(a.x, a.y);
            ctx.lineTo(b.x, b.y);
            ctx.strokeStyle = `rgba(${activeRgb}, ${alpha})`;
            ctx.stroke();
          }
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

  if (disableMotion) {
    return (
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 z-0 bg-[radial-gradient(ellipse_at_60%_15%,rgba(34,211,238,0.06),transparent_60%)]"
      />
    );
  }

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-0 h-full w-full"
    />
  );
};
