import React, { useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  Check,
  Eye,
  EyeOff,
  Lock,
  Moon,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Sun,
  Unlock,
  X,
} from 'lucide-react';
import type {
  AccentColorId,
  AIMode,
  AppSettings,
  FontSizeOption,
  OwnerStatus,
  PersonalityId,
  WorkspaceTab,
} from '../types/strange';

interface CustomizeDrawerProps {
  open: boolean;
  settings: AppSettings;
  ownerStatus: OwnerStatus;
  reducedMotion?: boolean;
  animationsEnabled?: boolean;
  onClose: () => void;
  onSettingsChange: (patch: Partial<AppSettings>) => void;
  onClaimOwnerPasscode: (passcode: string) => Promise<{ ok: boolean; error?: string }>;
  onUnlockOwner: (passcode: string) => Promise<{ ok: boolean; error?: string }>;
  onLockOwner: () => void;
}

const MODULE_TOGGLE_LIST: Array<{ id: WorkspaceTab; label: string }> = [
  { id: 'chat', label: 'AI Chat' },
  { id: 'voice', label: 'Voice Assistant' },
  { id: 'image_studio', label: 'AI Image Studio' },
  { id: 'research', label: 'AI Research' },
  { id: 'youtube', label: 'YouTube Intelligence' },
  { id: 'files', label: 'File Manager' },
  { id: 'documents', label: 'Document Intelligence' },
  { id: 'projects', label: 'STRANGE Workspace' },
  { id: 'creative', label: 'Creative Studio' },
  { id: 'data', label: 'Data Analysis' },
  { id: 'memory', label: 'Memory Center' },
  { id: 'tasks', label: 'Tasks & Automation' },
  { id: 'usage', label: 'Usage & Quotas' },
];

export const CustomizeDrawer: React.FC<CustomizeDrawerProps> = ({
  open,
  settings,
  ownerStatus,
  reducedMotion = false,
  animationsEnabled = true,
  onClose,
  onSettingsChange,
  onClaimOwnerPasscode,
  onUnlockOwner,
  onLockOwner,
}) => {
  const [passcodeInput, setPasscodeInput] = useState('');
  const [showCode, setShowCode] = useState(false);
  const [ownerBusy, setOwnerBusy] = useState(false);
  const [ownerMsg, setOwnerMsg] = useState<{ text: string; isError?: boolean } | null>(null);
  const [titleInput, setTitleInput] = useState(settings.assistantTitle || 'STRANGE 11');
  const [customRulesInput, setCustomRulesInput] = useState(
    settings.customOwnerInstructions || ''
  );

  const disableMotion = reducedMotion || !animationsEnabled;
  const hiddenSet = new Set(settings.hiddenModules || []);

  const handleOwnerSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = passcodeInput.trim();
    if (!clean) return;
    setOwnerBusy(true);
    setOwnerMsg(null);
    const res = ownerStatus.setupRequired
      ? await onClaimOwnerPasscode(clean)
      : await onUnlockOwner(clean);
    setOwnerBusy(false);
    if (res.ok) {
      setPasscodeInput('');
      setOwnerMsg({
        text: ownerStatus.setupRequired
          ? 'Owner secret passcode claimed and unlocked.'
          : 'Owner Mode unlocked.',
      });
    } else {
      setOwnerMsg({ text: res.error || 'Verification failed.', isError: true });
    }
  };

  const toggleModuleVisibility = (tab: WorkspaceTab) => {
    const next = new Set(settings.hiddenModules || []);
    if (next.has(tab)) next.delete(tab);
    else next.add(tab);
    onSettingsChange({ hiddenModules: Array.from(next) });
  };

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          key="customize-backdrop"
          initial={disableMotion ? false : { opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={disableMotion ? undefined : { opacity: 0 }}
          transition={{ duration: disableMotion ? 0 : 0.18 }}
          className="fixed inset-0 z-50 flex justify-end bg-black/70 backdrop-blur-sm"
          onClick={onClose}
        >
          <motion.aside
            key="customize-panel"
            initial={disableMotion ? false : { x: 380 }}
            animate={{ x: 0 }}
            exit={disableMotion ? undefined : { x: 380 }}
            transition={{ duration: disableMotion ? 0 : 0.24, ease: [0.16, 1, 0.3, 1] }}
            onClick={(e) => e.stopPropagation()}
            className="flex h-full w-full max-w-md flex-col border-l border-zinc-800 bg-[#050608] text-slate-100 shadow-2xl"
          >
            {/* Header */}
            <div className="flex items-center justify-between border-b border-zinc-800/80 px-5 py-4">
              <div className="flex items-center gap-2.5">
                <div className="flex h-8 w-8 items-center justify-center rounded-lg border border-zinc-800 bg-zinc-900">
                  <SlidersHorizontal className="h-4 w-4 text-cyan-400" />
                </div>
                <div>
                  <h2 className="font-display text-sm font-semibold text-white">
                    Customize STRANGE 11
                  </h2>
                  <p className="text-[11px] text-zinc-400">
                    Appearance, AI behavior &amp; Owner security controls
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close customize panel"
                className="rounded-lg p-1.5 text-zinc-400 hover:bg-zinc-900 hover:text-white transition-colors"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Body */}
            <div className="flex-1 overflow-y-auto p-5 space-y-6">
              {/* Active Privacy Guard Banner */}
              <div className="rounded-xl border border-emerald-500/25 bg-emerald-500/5 p-3.5 text-xs space-y-1">
                <div className="flex items-center gap-2 font-medium text-emerald-300">
                  <ShieldCheck className="h-4 w-4 shrink-0" />
                  <span>Name-Only Privacy &amp; Source Protection Active</span>
                </div>
                <p className="text-[11px] text-zinc-400 leading-relaxed">
                  Only your name is requested. Internal source code, architecture, and core controls
                  stay private unless unlocked with your Owner passcode.
                </p>
              </div>

              {/* Interface & Theme */}
              <section className="space-y-3.5">
                <h3 className="text-[11px] font-semibold uppercase tracking-[0.18em] text-zinc-400">
                  Interface &amp; Visual Style
                </h3>

                <div className="flex items-center justify-between">
                  <span className="text-xs text-zinc-200">Display Theme</span>
                  <div className="flex items-center gap-1 rounded-lg border border-zinc-800 bg-[#0A0B0E] p-1">
                    <button
                      type="button"
                      onClick={() => onSettingsChange({ theme: 'dark' })}
                      className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium ${
                        settings.theme === 'dark' ? 'bg-blue-600 text-white' : 'text-zinc-400'
                      }`}
                    >
                      <Moon className="h-3 w-3" />
                      <span>Dark</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onSettingsChange({ theme: 'light' })}
                      className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium ${
                        settings.theme === 'light' ? 'bg-blue-600 text-white' : 'text-zinc-400'
                      }`}
                    >
                      <Sun className="h-3 w-3" />
                      <span>Light</span>
                    </button>
                  </div>
                </div>

                <div className="flex items-center justify-between">
                  <span className="text-xs text-zinc-200">Core Accent</span>
                  <div className="flex items-center gap-1.5">
                    {(['blue', 'cyan', 'indigo', 'emerald'] as AccentColorId[]).map((c) => (
                      <button
                        key={c}
                        type="button"
                        onClick={() => onSettingsChange({ accentColor: c })}
                        className={`rounded-md border px-2.5 py-1 text-[11px] capitalize ${
                          settings.accentColor === c
                            ? 'border-cyan-400 bg-cyan-500/15 text-cyan-300 font-semibold'
                            : 'border-zinc-800 bg-[#0A0B0E] text-zinc-400'
                        }`}
                      >
                        {c}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="flex items-center justify-between">
                  <span className="text-xs text-zinc-200">Text Scale</span>
                  <div className="flex items-center gap-1.5">
                    {(
                      [
                        { id: 'sm', label: 'Compact' },
                        { id: 'md', label: 'Default' },
                        { id: 'lg', label: 'Large' },
                      ] as Array<{ id: FontSizeOption; label: string }>
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => onSettingsChange({ fontSize: opt.id })}
                        className={`rounded-md border px-2.5 py-1 text-[11px] ${
                          settings.fontSize === opt.id
                            ? 'border-cyan-400 bg-cyan-500/15 text-cyan-300 font-semibold'
                            : 'border-zinc-800 bg-[#0A0B0E] text-zinc-400'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                <label className="flex items-center justify-between text-xs text-zinc-200 cursor-pointer">
                  <span>Cinematic startup animation</span>
                  <input
                    type="checkbox"
                    checked={settings.showStartupIntro}
                    onChange={(e) => onSettingsChange({ showStartupIntro: e.target.checked })}
                    className="rounded border-zinc-700 bg-zinc-900 accent-cyan-400"
                  />
                </label>

                <label className="flex items-center justify-between text-xs text-zinc-200 cursor-pointer">
                  <span>Smooth UI motion &amp; core glow</span>
                  <input
                    type="checkbox"
                    checked={settings.animationsEnabled}
                    onChange={(e) => onSettingsChange({ animationsEnabled: e.target.checked })}
                    className="rounded border-zinc-700 bg-zinc-900 accent-cyan-400"
                  />
                </label>
              </section>

              {/* AI Personality & Mode */}
              <section className="space-y-3 border-t border-zinc-800/80 pt-5">
                <h3 className="text-[11px] font-semibold uppercase tracking-[0.18em] text-zinc-400">
                  Assistant Tone &amp; Mode
                </h3>
                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-[11px] text-zinc-400 mb-1">Personality</label>
                    <select
                      value={settings.personality}
                      onChange={(e) =>
                        onSettingsChange({ personality: e.target.value as PersonalityId })
                      }
                      className="w-full rounded-lg border border-zinc-800 bg-[#0A0B0E] px-2.5 py-1.5 text-xs text-white"
                    >
                      <option value="executive">Executive</option>
                      <option value="professional">Professional</option>
                      <option value="friendly">Friendly</option>
                      <option value="technical">Technical</option>
                      <option value="research">Research</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] text-zinc-400 mb-1">Response Mode</label>
                    <select
                      value={settings.selectedMode}
                      onChange={(e) =>
                        onSettingsChange({ selectedMode: e.target.value as AIMode })
                      }
                      className="w-full rounded-lg border border-zinc-800 bg-[#0A0B0E] px-2.5 py-1.5 text-xs text-white"
                    >
                      <option value="auto">Auto Smart</option>
                      <option value="quick">Quick Answer</option>
                      <option value="deep_think">Deep Think</option>
                      <option value="research">Research</option>
                      <option value="creative">Creative</option>
                      <option value="writing">Writing</option>
                    </select>
                  </div>
                </div>
              </section>

              {/* Owner Secret Access & Core Customization */}
              <section className="space-y-3.5 border-t border-zinc-800/80 pt-5">
                <div className="flex items-center justify-between">
                  <h3 className="text-[11px] font-semibold uppercase tracking-[0.18em] text-zinc-400 flex items-center gap-1.5">
                    {ownerStatus.ownerUnlocked ? (
                      <Unlock className="h-3.5 w-3.5 text-emerald-400" />
                    ) : (
                      <Lock className="h-3.5 w-3.5 text-amber-400" />
                    )}
                    <span>Owner Core Controls</span>
                  </h3>
                  {ownerStatus.ownerUnlocked && (
                    <button
                      type="button"
                      onClick={() => {
                        onLockOwner();
                        setOwnerMsg({ text: 'Owner Mode locked.' });
                      }}
                      className="rounded-md border border-zinc-700 px-2.5 py-1 text-[11px] text-zinc-300 hover:bg-zinc-900"
                    >
                      Lock
                    </button>
                  )}
                </div>

                {!ownerStatus.ownerUnlocked ? (
                  <form onSubmit={handleOwnerSubmit} className="space-y-2.5">
                    <p className="text-[11px] text-zinc-400">
                      {ownerStatus.setupRequired
                        ? 'First-run setup: set your private Owner passcode on the server to claim Coding Studio, Source Tools, and Core Customization.'
                        : 'Enter your secret Owner passcode to unlock Coding Studio, source tools, and full core customization.'}
                    </p>
                    <div className="relative flex gap-2">
                      <div className="relative flex-1">
                        <input
                          type={showCode ? 'text' : 'password'}
                          value={passcodeInput}
                          onChange={(e) => setPasscodeInput(e.target.value)}
                          placeholder={
                            ownerStatus.setupRequired
                              ? 'Create secret Owner passcode'
                              : 'Enter secret Owner passcode'
                          }
                          className="w-full rounded-lg border border-zinc-800 bg-[#0A0B0E] pl-3 pr-9 py-2 text-xs text-white placeholder:text-zinc-500 focus:border-cyan-400 focus:outline-none"
                        />
                        <button
                          type="button"
                          onClick={() => setShowCode((v) => !v)}
                          aria-label={showCode ? 'Hide passcode' : 'Show passcode'}
                          className="absolute right-2.5 top-1/2 -translate-y-1/2 text-zinc-500 hover:text-zinc-300"
                        >
                          {showCode ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                        </button>
                      </div>
                      <button
                        type="submit"
                        disabled={ownerBusy || !passcodeInput.trim()}
                        className="rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-medium text-white hover:bg-blue-500 disabled:opacity-40 transition-colors"
                      >
                        {ownerBusy ? '...' : ownerStatus.setupRequired ? 'Claim' : 'Unlock'}
                      </button>
                    </div>
                  </form>
                ) : (
                  <div className="space-y-4">
                    <div className="space-y-1.5">
                      <label className="block text-[11px] text-zinc-400">
                        Workspace Brand Title
                      </label>
                      <div className="flex gap-2">
                        <input
                          type="text"
                          maxLength={40}
                          value={titleInput}
                          onChange={(e) => setTitleInput(e.target.value)}
                          className="flex-1 rounded-lg border border-zinc-800 bg-[#0A0B0E] px-3 py-1.5 text-xs text-white"
                        />
                        <button
                          type="button"
                          onClick={() => {
                            onSettingsChange({
                              assistantTitle: titleInput.trim() || 'STRANGE 11',
                            });
                            setOwnerMsg({ text: 'Brand title updated.' });
                          }}
                          className="inline-flex items-center gap-1 rounded-lg border border-zinc-700 px-2.5 py-1.5 text-xs text-zinc-200 hover:bg-zinc-900"
                        >
                          <Check className="h-3 w-3" />
                          <span>Apply</span>
                        </button>
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <label className="block text-[11px] text-zinc-400">
                        Owner Custom AI Instructions
                      </label>
                      <textarea
                        rows={3}
                        maxLength={1200}
                        value={customRulesInput}
                        onChange={(e) => setCustomRulesInput(e.target.value)}
                        placeholder="Private instructions applied when Owner session is unlocked..."
                        className="w-full rounded-lg border border-zinc-800 bg-[#0A0B0E] p-2.5 text-xs text-white placeholder:text-zinc-600"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          onSettingsChange({ customOwnerInstructions: customRulesInput.trim() });
                          setOwnerMsg({ text: 'Owner AI instructions saved.' });
                        }}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-500"
                      >
                        <Sparkles className="h-3 w-3" />
                        <span>Save Custom Rules</span>
                      </button>
                    </div>

                    <div className="space-y-2">
                      <p className="text-[11px] text-zinc-400">Visible Workspace Modules</p>
                      <div className="grid grid-cols-2 gap-1.5">
                        {MODULE_TOGGLE_LIST.map((mod) => {
                          const visible = !hiddenSet.has(mod.id);
                          return (
                            <button
                              key={mod.id}
                              type="button"
                              onClick={() => toggleModuleVisibility(mod.id)}
                              className={`flex items-center justify-between rounded-lg border px-2.5 py-1.5 text-[11px] transition-colors ${
                                visible
                                  ? 'border-cyan-500/40 bg-cyan-500/10 text-cyan-200'
                                  : 'border-zinc-800 bg-[#0A0B0E] text-zinc-500'
                              }`}
                            >
                              <span className="truncate">{mod.label}</span>
                              <span>{visible ? 'On' : 'Off'}</span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                )}

                {ownerMsg && (
                  <p
                    className={`text-xs ${
                      ownerMsg.isError ? 'text-rose-400' : 'text-cyan-400'
                    }`}
                  >
                    {ownerMsg.text}
                  </p>
                )}
              </section>
            </div>
          </motion.aside>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
