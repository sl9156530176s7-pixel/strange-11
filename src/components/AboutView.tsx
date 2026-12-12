import React from 'react';
import { ShieldCheck, Sparkles } from 'lucide-react';

export const AboutView: React.FC = () => {
  return (
    <div className="h-full overflow-y-auto px-6 py-8">
      <div className="mx-auto max-w-4xl space-y-8">
        {/* Brand Identity Hero */}
        <section className="relative overflow-hidden flex flex-col items-center rounded-2xl border border-slate-200 dark:border-slate-800/80 glass-hud p-8 text-center">
          <div aria-hidden="true" className="pointer-events-none absolute inset-0 hud-grid-bg opacity-45" />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-cyan-400/60 to-transparent"
          />
          <svg
            viewBox="0 0 160 160"
            className="relative z-10 h-28 w-28 drop-shadow-[0_0_24px_rgba(34,211,238,0.45)]"
            aria-label="STRANGE CREATION Brand Logo"
          >
            <defs>
              <radialGradient id="aboutCoreGlow" cx="50%" cy="50%" r="50%">
                <stop offset="0%" stopColor="#22D3EE" stopOpacity="0.4" />
                <stop offset="100%" stopColor="#060B16" stopOpacity="0" />
              </radialGradient>
            </defs>
            <circle cx="80" cy="80" r="72" fill="url(#aboutCoreGlow)" />
            <circle
              cx="80"
              cy="80"
              r="64"
              fill="none"
              stroke="#2563EB"
              strokeWidth="1.8"
              strokeDasharray="24 9 7 9"
              className="animate-orbit-slow"
            />
            <circle
              cx="80"
              cy="80"
              r="51"
              fill="none"
              stroke="#22D3EE"
              strokeOpacity="0.75"
              strokeWidth="2"
              strokeDasharray="34 12"
              className="animate-orbit-reverse"
            />
            <polygon
              points="80,38 116,59 116,101 80,122 44,101 44,59"
              fill="#060E1F"
              stroke="#38BDF8"
              strokeWidth="2"
            />
            <text
              x="80"
              y="87"
              textAnchor="middle"
              fill="#E0F2FE"
              fontSize="22"
              fontWeight="700"
              fontFamily="Outfit, sans-serif"
              letterSpacing="2"
            >
              S11
            </text>
          </svg>

          <p className="relative z-10 mt-4 font-mono text-xs uppercase tracking-[0.25em] text-cyan-500">
            STRANGE CREATION
          </p>
          <h1 className="mt-1 font-display text-3xl sm:text-4xl font-bold tracking-tight text-slate-900 dark:text-white">
            STRANGE 11 V3
          </h1>
          <p className="mt-2 font-mono text-xs uppercase tracking-[0.2em] text-slate-500 dark:text-slate-300">
            One AI. Multiple Intelligences. Unlimited Possibilities.
          </p>

          <div className="mt-6 grid grid-cols-1 sm:grid-cols-3 gap-4 w-full max-w-2xl border-t border-slate-200 dark:border-slate-800 pt-6 text-xs">
            <div>
              <p className="text-slate-500">Founder &amp; Creator</p>
              <p className="mt-0.5 font-semibold text-slate-900 dark:text-white">
                Soham Lokhande
              </p>
            </div>
            <div>
              <p className="text-slate-500">Product Category</p>
              <p className="mt-0.5 font-semibold text-slate-900 dark:text-white">
                Multi-Model AI Platform
              </p>
            </div>
            <div>
              <p className="text-slate-500">Release Version</p>
              <p className="mt-0.5 font-mono font-semibold text-cyan-500">
                v3.0.0 Production
              </p>
            </div>
          </div>
        </section>

        {/* Release Notes */}
        <section className="rounded-2xl border border-slate-200 dark:border-slate-800/80 bg-white dark:bg-[#080D18] p-6 space-y-3">
          <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-white flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-cyan-500" />
            <span>Release Notes · v3.0.0</span>
          </h2>
          <ul className="space-y-2 text-xs text-slate-600 dark:text-slate-300 leading-relaxed list-disc pl-5">
            <li>
              Multi-Model Intelligence Engine with categorized adapters (Gemini, OpenAI, Anthropic, OpenRouter, and optional Local/Ollama), automatic routing, and live side-by-side Model Comparison.
            </li>
            <li>
              Advanced Chat Experience featuring KaTeX mathematical notation, conversation folders, inline rename, message branching, follow-up suggestions, and audio/document attachments.
            </li>
            <li>
              Deep Web Research with subtopic breakdowns, source reliability tier indicators, PDF/DOCX export, and retrieval-based search across workspace files, memories, and PPTX presentations.
            </li>
            <li>
              Dedicated STRANGE Workspace for persistent multi-artifact projects &amp; version snapshots, Data Cleaning utilities, YouTube collections, Usage &amp; Quotas ledger, and Owner-gated Admin Control Center.
            </li>
          </ul>
        </section>

        {/* Privacy Policy, Terms & Copyright */}
        <section className="grid grid-cols-1 md:grid-cols-2 gap-5">
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800/80 bg-white dark:bg-[#080D18] p-6 space-y-2.5">
            <h3 className="font-display text-base font-semibold text-slate-900 dark:text-white flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 text-cyan-500" />
              <span>Privacy Policy</span>
            </h3>
            <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-400">
              API credentials remain isolated on the server environment and are never exposed to client scripts. Uploaded documents, workspace chats, and memories remain segmented per account, memory storage requires explicit user approval, and microphone streaming only occurs when you activate Voice Mode, dictation, or wake-word listening.
            </p>
          </div>

          <div className="rounded-2xl border border-slate-200 dark:border-slate-800/80 bg-white dark:bg-[#080D18] p-6 space-y-2.5">
            <h3 className="font-display text-base font-semibold text-slate-900 dark:text-white">
              Terms of Service &amp; Support
            </h3>
            <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-400">
              STRANGE 11 provides AI-assisted analysis, coding, research, and automation tools. Consequential task steps enforce manual confirmation, and untrusted code execution is confined to isolated browser sandboxes. Verify factual outputs independently against primary sources.
            </p>
            <p className="text-xs text-slate-500 pt-2">
              &copy; {new Date().getFullYear()} STRANGE CREATION · Created by Soham Lokhande. All rights reserved.
            </p>
          </div>
        </section>
      </div>
    </div>
  );
};
