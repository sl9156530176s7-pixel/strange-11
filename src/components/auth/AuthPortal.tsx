import React, { useState } from 'react';
import { Check, Copy, KeyRound, Lock, Mail, ShieldCheck, User as UserIcon } from 'lucide-react';
import { AuthUser } from '../../types/platform.ts';
import { apiFetch, setMemorySessionToken } from '../../services/apiClient.ts';
import { APP_ICON_URL } from '../../utils/assets.ts';
import { PWAInstallButton } from '../PWAInstallButton.tsx';

interface AuthPortalProps {
  onAuthenticated: (user: AuthUser) => void;
}

export const AuthPortal: React.FC<AuthPortalProps> = ({ onAuthenticated }) => {
  const [tab, setTab] = useState<'login' | 'register' | 'recover'>('login');
  const [email, setEmail] = useState('');
  const [name, setName] = useState('');
  const [password, setPassword] = useState('');
  const [recoveryCode, setRecoveryCode] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [issuedRecovery, setIssuedRecovery] = useState<{ code: string; user: AuthUser } | null>(null);
  const [copiedCode, setCopiedCode] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      if (tab === 'login') {
        const res = await apiFetch<{ user: AuthUser; token: string }>('/api/auth/login', {
          method: 'POST',
          body: JSON.stringify({ email, password }),
        });
        setMemorySessionToken(res.token);
        onAuthenticated(res.user);
      } else if (tab === 'register') {
        const res = await apiFetch<{ user: AuthUser; recoveryCode: string; token: string }>(
          '/api/auth/register',
          {
            method: 'POST',
            body: JSON.stringify({ email, name, password }),
          }
        );
        setMemorySessionToken(res.token);
        setIssuedRecovery({ code: res.recoveryCode, user: res.user });
      } else {
        const res = await apiFetch<{ ok: boolean; newRecoveryCode: string }>('/api/auth/recover', {
          method: 'POST',
          body: JSON.stringify({ email, recoveryCode, newPassword }),
        });
        setTab('login');
        setPassword('');
        setRecoveryCode('');
        setNewPassword('');
        setError('');
        setIssuedRecovery({
          code: res.newRecoveryCode,
          user: null as unknown as AuthUser,
        });
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed.');
    } finally {
      setBusy(false);
    }
  };

  if (issuedRecovery) {
    return (
      <div className="min-h-[100dvh] bg-[#05070B] text-slate-100 flex items-center justify-center p-4">
        <div className="w-full max-w-md rounded-xl border border-slate-800 bg-[#0B111E] p-6 space-y-5">
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-lg bg-sky-500/10 text-sky-400">
              <ShieldCheck className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-lg font-semibold text-white">Save Your Backup Recovery Code</h2>
              <p className="text-xs text-slate-400">Required if you ever need to reset your password.</p>
            </div>
          </div>

          <div className="rounded-lg border border-slate-800 bg-[#05070B] p-4 flex items-center justify-between gap-3">
            <code className="font-mono text-sm tracking-wider text-sky-300 select-all">
              {issuedRecovery.code}
            </code>
            <button
              type="button"
              onClick={async () => {
                await navigator.clipboard.writeText(issuedRecovery.code).catch(() => {});
                setCopiedCode(true);
                setTimeout(() => setCopiedCode(false), 1800);
              }}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-200 hover:border-sky-500"
            >
              {copiedCode ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copiedCode ? 'Copied' : 'Copy'}</span>
            </button>
          </div>

          <button
            type="button"
            onClick={() => {
              if (issuedRecovery.user) {
                onAuthenticated(issuedRecovery.user);
              } else {
                setIssuedRecovery(null);
              }
            }}
            className="w-full rounded-lg bg-blue-600 py-2.5 text-sm font-semibold text-white hover:bg-blue-500 transition-colors"
          >
            {issuedRecovery.user ? 'Enter STRANGE 11 Workspace' : 'Return to Sign In'}
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-[100dvh] bg-[#05070B] text-slate-100 flex flex-col justify-between p-4 sm:p-8">
      <div className="flex items-center justify-between max-w-6xl w-full mx-auto">
        <div className="flex items-center gap-3">
          <img src={APP_ICON_URL} alt="STRANGE 11" className="w-9 h-9 rounded-lg" referrerPolicy="no-referrer" />
          <span className="font-display text-lg font-bold tracking-tight text-white">STRANGE 11</span>
        </div>
        <PWAInstallButton compact />
      </div>

      <div className="max-w-5xl w-full mx-auto grid grid-cols-1 lg:grid-cols-12 gap-8 items-center my-8">
        <div className="lg:col-span-6 space-y-5">
          <p className="text-xs font-medium tracking-wider uppercase text-sky-400">
            STRANGE CREATION
          </p>
          <h1 className="font-display text-3xl sm:text-4xl font-bold text-white leading-tight [text-wrap:balance]">
            One AI. Multiple Intelligences. Unlimited Possibilities.
          </h1>
          <p className="text-sm sm:text-base text-slate-400 leading-relaxed max-w-lg">
            Unified workspace combining multi-model AI chat, a browser-isolated Python & TypeScript notebook lab, live grounded web research, voice assistant, image studio, and autonomous task agents.
          </p>
          <div className="grid grid-cols-2 gap-4 pt-2 text-xs text-slate-400 border-t border-slate-800/80">
            <div>
              <div className="font-semibold text-slate-200">Isolated Workspaces</div>
              <p className="mt-1">Private chats, projects, notebooks, and uploaded files per account.</p>
            </div>
            <div>
              <div className="font-semibold text-slate-200">Installable Everywhere</div>
              <p className="mt-1">Progressive Web App ready for Android, iPhone, Windows, and macOS.</p>
            </div>
          </div>
        </div>

        <div className="lg:col-span-6">
          <div className="rounded-xl border border-slate-800 bg-[#0B111E] p-6 sm:p-7 space-y-5">
            <div className="flex items-center gap-1 p-1 rounded-lg bg-[#05070B] border border-slate-800">
              <button
                type="button"
                onClick={() => { setTab('login'); setError(''); }}
                className={`flex-1 py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  tab === 'login' ? 'bg-[#121D34] text-white' : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                Sign In
              </button>
              <button
                type="button"
                onClick={() => { setTab('register'); setError(''); }}
                className={`flex-1 py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  tab === 'register' ? 'bg-[#121D34] text-white' : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                Create Account
              </button>
              <button
                type="button"
                onClick={() => { setTab('recover'); setError(''); }}
                className={`flex-1 py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  tab === 'recover' ? 'bg-[#121D34] text-white' : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                Recover
              </button>
            </div>

            {error && (
              <div className="rounded-lg border border-red-500/40 bg-red-950/50 px-3.5 py-2.5 text-xs text-red-200">
                {error}
              </div>
            )}

            <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
              {tab === 'register' && (
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1.5">Full Name</label>
                  <div className="relative">
                    <UserIcon className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      required
                      minLength={2}
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="Soham Lokhande"
                      className="w-full rounded-lg border border-slate-800 bg-[#05070B] pl-9 pr-3 py-2.5 text-sm text-white placeholder:text-slate-600 focus:outline-none focus:border-sky-500"
                    />
                  </div>
                </div>
              )}

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">Email Address</label>
                <div className="relative">
                  <Mail className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@domain.com"
                    className="w-full rounded-lg border border-slate-800 bg-[#05070B] pl-9 pr-3 py-2.5 text-sm text-white placeholder:text-slate-600 focus:outline-none focus:border-sky-500"
                  />
                </div>
              </div>

              {tab === 'recover' ? (
                <>
                  <div>
                    <label className="block text-xs font-medium text-slate-300 mb-1.5">Backup Recovery Code</label>
                    <div className="relative">
                      <KeyRound className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        required
                        value={recoveryCode}
                        onChange={(e) => setRecoveryCode(e.target.value)}
                        placeholder="S11-XXXX-XXXX-XXXX"
                        className="w-full rounded-lg border border-slate-800 bg-[#05070B] pl-9 pr-3 py-2.5 text-sm font-mono text-white placeholder:text-slate-600 focus:outline-none focus:border-sky-500"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-300 mb-1.5">New Password (8+ chars)</label>
                    <div className="relative">
                      <Lock className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="password"
                        required
                        minLength={8}
                        value={newPassword}
                        onChange={(e) => setNewPassword(e.target.value)}
                        placeholder="••••••••"
                        className="w-full rounded-lg border border-slate-800 bg-[#05070B] pl-9 pr-3 py-2.5 text-sm text-white placeholder:text-slate-600 focus:outline-none focus:border-sky-500"
                      />
                    </div>
                  </div>
                </>
              ) : (
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1.5">
                    Password {tab === 'register' ? '(minimum 8 characters)' : ''}
                  </label>
                  <div className="relative">
                    <Lock className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="password"
                      required
                      minLength={8}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="••••••••"
                      className="w-full rounded-lg border border-slate-800 bg-[#05070B] pl-9 pr-3 py-2.5 text-sm text-white placeholder:text-slate-600 focus:outline-none focus:border-sky-500"
                    />
                  </div>
                </div>
              )}

              <button
                type="submit"
                disabled={busy}
                className="w-full rounded-lg bg-blue-600 py-2.5 text-sm font-semibold text-white hover:bg-blue-500 disabled:opacity-50 transition-colors cursor-pointer"
              >
                {busy
                  ? 'Processing...'
                  : tab === 'login'
                    ? 'Sign In'
                    : tab === 'register'
                      ? 'Create Account'
                      : 'Reset Password'}
              </button>
            </form>
          </div>
        </div>
      </div>

      <footer className="max-w-6xl w-full mx-auto text-xs text-slate-500 flex flex-wrap items-center justify-between gap-2">
        <span>STRANGE 11 · Created by Soham Lokhande</span>
        <span>STRANGE CREATION</span>
      </footer>
    </div>
  );
};
