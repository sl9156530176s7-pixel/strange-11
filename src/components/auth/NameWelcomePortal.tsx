import React, { useState } from 'react';
import { ArrowRight, Play, ShieldCheck } from 'lucide-react';
import { AuthUser } from '../../types/platform.ts';
import { API_BASE_URL, apiFetch, setMemorySessionToken } from '../../services/apiClient.ts';
import { APP_ICON_URL } from '../../utils/assets.ts';
import { PWAInstallButton } from '../PWAInstallButton.tsx';

interface NameWelcomePortalProps {
  onReady: (user: AuthUser) => void;
  onReplayIntro: () => void;
}

export const NameWelcomePortal: React.FC<NameWelcomePortalProps> = ({
  onReady,
  onReplayIntro,
}) => {
  const [name, setName] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = name.trim();
    if (clean.length < 2) {
      setError('Please enter your name (at least 2 characters).');
      return;
    }
    setError('');
    setLoading(true);
    try {
      const res = await apiFetch<{ user: AuthUser; token: string }>('/api/auth/quick-start', {
        method: 'POST',
        body: JSON.stringify({ name: clean }),
      });
      setMemorySessionToken(res.token);
      try {
        localStorage.removeItem('strange11_static_user');
      } catch {
        // ignore storage errors
      }
      onReady(res.user);
    } catch (err) {
      // On static hosting (e.g. GitHub Pages without VITE_API_BASE_URL), allow browser-local workspace entry
      const errMsg = err instanceof Error ? err.message : '';
      const looksStaticMissingApi =
        !API_BASE_URL &&
        (errMsg.includes('404') || errMsg.includes('405') || errMsg.includes('Failed to fetch'));
      if (looksStaticMissingApi) {
        const staticUser: AuthUser = {
          id: 'static-browser-user',
          email: 'local@strange11.browser',
          name: clean,
          memoryEnabled: false,
          createdAt: new Date().toISOString(),
          preferences: {
            theme: 'dark',
            reducedMotion: false,
            defaultMode: 'auto',
            defaultProvider: 'gemini',
            defaultModel: 'gemini-2.5-flash',
            voiceName: 'Zephyr',
            voiceSpeed: 1,
            voiceLanguage: 'en-US',
            voiceStyle: 'Natural',
            voiceVolume: 0.9,
            voiceExpressiveness: 'balanced',
            voiceEngine: 'browser',
          },
        };
        try {
          localStorage.setItem('strange11_static_user', JSON.stringify(staticUser));
        } catch {
          // ignore storage errors
        }
        onReady(staticUser);
        return;
      }
      setError(errMsg || 'Could not initialize workspace.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-[100dvh] bg-[#05070B] text-slate-100 flex flex-col justify-between px-4 py-6 sm:px-8">
      <div className="max-w-5xl w-full mx-auto flex items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <img
            src={APP_ICON_URL}
            alt="STRANGE 11"
            className="w-9 h-9 rounded-xl"
            referrerPolicy="no-referrer"
          />
          <span className="font-display text-lg font-bold tracking-tight text-white whitespace-nowrap">
            STRANGE 11
          </span>
        </div>

        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onReplayIntro}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-400 hover:text-sky-300 transition-colors cursor-pointer whitespace-nowrap"
          >
            <Play className="w-3.5 h-3.5" />
            <span>Replay Intro</span>
          </button>
          <PWAInstallButton compact />
        </div>
      </div>

      <main className="w-full max-w-md mx-auto my-auto py-10">
        <div className="rounded-2xl border border-slate-800/90 bg-[#0B111E]/95 p-6 sm:p-8 shadow-2xl space-y-6">
          <div className="space-y-2 text-center">
            <h1 className="font-display text-2xl sm:text-3xl font-bold text-white text-balance">
              What should I call you?
            </h1>
            <p className="text-sm text-slate-400 leading-relaxed">
              Enter your name to launch your private STRANGE 11 AI workspace. No login, email, or password required.
            </p>
          </div>

          {error && (
            <div className="rounded-xl border border-red-500/40 bg-red-950/50 px-3.5 py-2.5 text-xs text-red-200">
              {error}
            </div>
          )}

          <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
            <div>
              <label htmlFor="s11-name" className="block text-xs font-medium text-slate-300 mb-1.5">
                Your Name
              </label>
              <input
                id="s11-name"
                type="text"
                required
                autoFocus
                maxLength={60}
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Soham Lokhande"
                className="w-full rounded-xl border border-slate-700/90 bg-[#05070B] px-4 py-3 text-sm text-white placeholder:text-slate-500 focus:border-sky-400 focus:outline-none min-h-[46px]"
              />
            </div>

            <button
              type="submit"
              disabled={loading || name.trim().length < 2}
              className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-blue-600 px-5 py-3 text-sm font-semibold text-white hover:bg-blue-500 disabled:opacity-45 transition-colors min-h-[46px] cursor-pointer"
            >
              <span>{loading ? 'Preparing Workspace...' : 'Enter STRANGE 11'}</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </form>

          <div className="pt-4 border-t border-slate-800/80 flex items-start gap-2.5 text-xs text-slate-400">
            <ShieldCheck className="w-4 h-4 text-sky-400 shrink-0 mt-0.5" />
            <span>
              Safe for all downloaders: each device gets its own isolated workspace session. Server API keys are never shared with browsers or downloads.
            </span>
          </div>
        </div>
      </main>

      <footer className="text-center text-xs text-slate-500">
        Created by STRANGE CREATION · Founder &amp; Creator: Soham Lokhande · Powered by Google Gemini
      </footer>
    </div>
  );
};
