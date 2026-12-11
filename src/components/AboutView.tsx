import React from 'react';
import { ShieldCheck, Sparkles } from 'lucide-react';

export const AboutView: React.FC = () => {
  return (
    <div className="h-full overflow-y-auto px-6 py-8">
      <div className="mx-auto max-w-4xl space-y-8">
        {/* Brand Identity Hero */}
        <section className="flex flex-col items-center rounded-2xl border border-slate-200 dark:border-slate-800/80 bg-white dark:bg-[#080D18] p-8 text-center">
          <svg
            viewBox="0 0 140 140"
            className="h-24 w-24 drop-shadow-[0_0_16px_rgba(34,211,238,0.35)]"
            aria-label="STRANGE CREATION Brand Logo"
          >
            <circle
              cx="70"
              cy="70"
              r="58"
              fill="none"
              stroke="#2563EB"
              strokeWidth="2"
              strokeDasharray="16 8"
            />
            <circle
              cx="70"
              cy="70"
              r="42"
              fill="#060B16"
              stroke="#22D3EE"
              strokeWidth="2"
            />
            <text
              x="70"
              y="77"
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

          <p className="mt-4 font-mono text-xs uppercase tracking-[0.25em] text-cyan-500">
            STRANGE CREATION
          </p>
          <h1 className="mt-1 font-display text-3xl sm:text-4xl font-bold tracking-tight text-slate-900 dark:text-white">
            STRANGE 11
          </h1>
          <p className="mt-2 font-mono text-xs uppercase tracking-[0.2em] text-slate-500 dark:text-slate-300">
            Beyond Commands. Beyond Intelligence.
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
                Advanced Personal AI Assistant
              </p>
            </div>
            <div>
              <p className="text-slate-500">Release Version</p>
              <p className="mt-0.5 font-mono font-semibold text-cyan-500">
                v1.0.0 Production
              </p>
            </div>
          </div>
        </section>

        {/* Release Notes */}
        <section className="rounded-2xl border border-slate-200 dark:border-slate-800/80 bg-white dark:bg-[#080D18] p-6 space-y-3">
          <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-white flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-cyan-500" />
            <span>Release Notes · v1.0.0</span>
          </h2>
          <ul className="space-y-2 text-xs text-slate-600 dark:text-slate-300 leading-relaxed list-disc pl-5">
            <li>
              Cinematic particle-to-core startup sequence with real capability diagnostics, skip preference, and reduced-motion accessibility.
            </li>
            <li>
              7-state animated STRANGE Core integrated with full-duplex Gemini Live Voice, Gemini TTS, Speech-to-Text dictation, and English/Hindi/Marathi multilingual workflows.
            </li>
            <li>
              8 specialized AI reasoning modes with honest server-verified provider status and automatic fallback.
            </li>
            <li>
              Document Intelligence side-by-side workspace, File Manager with tagging and format conversion, YouTube transcript &amp; comparison intelligence, and tiered Web Research.
            </li>
            <li>
              Multi-file Developer Studio with isolated browser sandbox, Creative SVG/Vision Studio, Data Analysis Studio, and Multi-Step AI Task Agent with user approval gates.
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
