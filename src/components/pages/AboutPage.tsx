import React from 'react';
import { Play, ShieldCheck, Smartphone } from 'lucide-react';
import { PWAInstallButton } from '../PWAInstallButton.tsx';
import { APP_ICON_URL } from '../../utils/assets.ts';

interface AboutPageProps {
  onReplayIntro?: () => void;
}

export const AboutPage: React.FC<AboutPageProps> = ({ onReplayIntro }) => {
  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 py-8 space-y-8">
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B111E] p-6 sm:p-8 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <img
              src={APP_ICON_URL}
              alt="STRANGE 11"
              className="w-14 h-14 rounded-xl"
              referrerPolicy="no-referrer"
            />
            <div>
              <h2 className="font-display text-2xl sm:text-3xl font-bold text-slate-900 dark:text-white">
                STRANGE 11
              </h2>
              <p className="text-sm text-sky-600 dark:text-sky-400 font-medium">
                One AI. Multiple Intelligences. Unlimited Possibilities.
              </p>
            </div>
          </div>

          {onReplayIntro && (
            <button
              type="button"
              onClick={onReplayIntro}
              className="inline-flex items-center gap-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#05070B] px-3.5 py-2 text-xs font-medium text-slate-800 dark:text-slate-200 hover:border-sky-500 cursor-pointer whitespace-nowrap shrink-0"
            >
              <Play className="w-3.5 h-3.5 text-sky-400" />
              <span>Replay Introduction</span>
            </button>
          )}
        </div>

        <div className="pt-4 border-t border-slate-200 dark:border-slate-800 grid grid-cols-1 sm:grid-cols-3 gap-4 text-sm">
          <div>
            <div className="text-xs text-slate-500">Created by</div>
            <div className="font-semibold text-slate-900 dark:text-white">STRANGE CREATION</div>
          </div>
          <div>
            <div className="text-xs text-slate-500">Founder &amp; Creator</div>
            <div className="font-semibold text-slate-900 dark:text-white">Soham Lokhande</div>
          </div>
          <div>
            <div className="text-xs text-slate-500">Intelligence Engine</div>
            <div className="font-semibold text-sky-600 dark:text-sky-400">Powered by Google Gemini</div>
          </div>
        </div>

        <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
          STRANGE 11 is an original full-stack AI platform uniting multi-provider conversational intelligence, real-time Gemini Live voice conversations, isolated Python and TypeScript notebooks, live web research, multimodal vision and image generation, deterministic spreadsheet analytics, and task-based agents inside one responsive Progressive Web Application.
        </p>
      </section>

      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B111E] p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <Smartphone className="w-5 h-5 text-sky-400" />
            <h3 className="text-base font-semibold text-slate-900 dark:text-white">
              Download &amp; Run on Any Platform (PWA + On-Device AI)
            </h3>
          </div>
          <PWAInstallButton />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs text-slate-600 dark:text-slate-300">
          <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#05070B] p-4 space-y-1.5">
            <div className="font-semibold text-slate-900 dark:text-white">Android, Windows, macOS &amp; Linux</div>
            <p>Click <strong>Install App</strong> above to download STRANGE 11 with all offline shell files, Python/TypeScript sandbox, and on-device WebGPU/WASM AI directly onto your device.</p>
          </div>
          <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#05070B] p-4 space-y-1.5">
            <div className="font-semibold text-slate-900 dark:text-white">iPhone &amp; iPad (Safari)</div>
            <p>Tap <strong>Share</strong> in Safari and choose <strong>Add to Home Screen</strong>. All personal chats, files, notebooks, and backups stay exclusively on your own device.</p>
          </div>
        </div>
      </section>

      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B111E] p-6 space-y-3">
        <div className="flex items-center gap-2.5">
          <ShieldCheck className="w-5 h-5 text-emerald-500" />
          <h3 className="text-base font-semibold text-slate-900 dark:text-white">
            Safety, Privacy &amp; Personal Data Ownership
          </h3>
        </div>
        <ul className="text-xs text-slate-600 dark:text-slate-300 space-y-2 list-disc pl-5">
          <li>Anyone who installs STRANGE 11 enters with just their name—no email, password, or personal credentials are ever required.</li>
          <li>When installed from the web, every user&apos;s chats, uploaded files, projects, notebooks, and memories remain strictly private inside their own device storage (never shared across users), and can be exported anytime as a complete <code className="font-mono">.ZIP</code> archive in Settings.</li>
          <li>Notebook code and on-device AI execute inside sandboxed browser Web Workers—never touching other users&apos; devices or exposing backend keys.</li>
          <li>Voice conversations request microphone access explicitly before listening and display true connection and speech states.</li>
        </ul>
      </section>
    </div>
  );
};
