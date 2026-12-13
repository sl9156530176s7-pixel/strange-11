import React, { useEffect, useRef, useState } from 'react';
import {
  Activity,
  DatabaseBackup,
  Download,
  Keyboard,
  KeyRound,
  Lock,
  LogOut,
  Moon,
  RotateCcw,
  Shield,
  SlidersHorizontal,
  Sun,
  Trash2,
  Unlock,
  Upload,
  UserCheck,
} from 'lucide-react';
import type {
  AccentColorId,
  ActiveSessionInfo,
  AIMode,
  AppSettings,
  FontSizeOption,
  LanguageCode,
  LoginHistoryEntry,
  ModelDescriptor,
  ModelPerformanceStat,
  OwnerStatus,
  PersonalityId,
  UserAccount,
} from '../types/strange';
import { apiFetch, apiJson, downloadBlob, setAuthToken } from '../utils/api';
import { ConfirmDialog } from './ConfirmDialog';
import { PWAInstallButton } from './PWAInstallButton';

interface SettingsViewProps {
  settings: AppSettings;
  models: ModelDescriptor[];
  modelStats: ModelPerformanceStat[];
  account: UserAccount | null;
  ownerStatus: OwnerStatus;
  onSettingsChange: (patch: Partial<AppSettings>) => void;
  onAccountChange: (acc: UserAccount | null) => void;
  onRefreshWorkspace: () => Promise<void>;
  onRefreshModels: () => Promise<void>;
  onOpenCustomize: () => void;
  onClaimOwnerPasscode: (passcode: string) => Promise<{ ok: boolean; error?: string }>;
  onUnlockOwner: (passcode: string) => Promise<{ ok: boolean; error?: string }>;
  onLockOwner: () => void;
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  settings,
  models,
  modelStats,
  account,
  ownerStatus,
  onSettingsChange,
  onAccountChange,
  onRefreshWorkspace,
  onRefreshModels,
  onOpenCustomize,
  onClaimOwnerPasscode,
  onUnlockOwner,
  onLockOwner,
}) => {
  const [ownerPasscodeInput, setOwnerPasscodeInput] = useState('');
  const [ownerBusy, setOwnerBusy] = useState(false);
  const [authMessage, setAuthMessage] = useState<string | null>(null);
  const [confirmDeleteAcc, setConfirmDeleteAcc] = useState(false);

  // Profile & Security State
  const [profileName, setProfileName] = useState(account?.name || '');
  const [localOperatorName, setLocalOperatorName] = useState(settings.operatorName || '');
  const [curPwd, setCurPwd] = useState('');
  const [newPwd, setNewPwd] = useState('');
  const [loginHistory, setLoginHistory] = useState<LoginHistoryEntry[]>([]);
  const [sessions, setSessions] = useState<ActiveSessionInfo[]>([]);
  const [backups, setBackups] = useState<Array<{ id: string; createdAt: string; size: number }>>([]);
  const [backupNotice, setBackupNotice] = useState('');

  const avatarInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setLocalOperatorName(settings.operatorName || '');
  }, [settings.operatorName]);

  useEffect(() => {
    setProfileName(account?.name || '');
    if (account) {
      void apiJson<{ loginHistory: LoginHistoryEntry[]; sessions: ActiveSessionInfo[] }>(
        '/api/auth/security'
      )
        .then((res) => {
          setLoginHistory(res.loginHistory || []);
          setSessions(res.sessions || []);
        })
        .catch(() => undefined);
    } else {
      setLoginHistory([]);
      setSessions([]);
    }
  }, [account]);

  const loadBackups = async () => {
    try {
      const res = await apiJson<{
        backups: Array<{ id: string; createdAt: string; size: number }>;
      }>('/api/workspace/backups');
      setBackups(res.backups || []);
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    void loadBackups();
  }, [account]);

  const handleOwnerPasscodeSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = ownerPasscodeInput.trim();
    if (!clean) return;
    setOwnerBusy(true);
    setAuthMessage(null);
    const res = ownerStatus.setupRequired
      ? await onClaimOwnerPasscode(clean)
      : await onUnlockOwner(clean);
    setOwnerBusy(false);
    if (res.ok) {
      setOwnerPasscodeInput('');
      setAuthMessage(
        ownerStatus.setupRequired
          ? 'Owner secret passcode saved and Owner Mode unlocked.'
          : 'Owner Mode unlocked.'
      );
      await onRefreshModels();
    } else {
      setAuthMessage(res.error || 'Invalid passcode.');
    }
  };

  const handleProfileSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!account || !profileName.trim()) return;
    try {
      const res = await apiJson<{ account: UserAccount }>('/api/auth/profile', {
        method: 'PATCH',
        body: JSON.stringify({ name: profileName.trim() }),
      });
      onAccountChange(res.account);
      setAuthMessage('Profile display name updated.');
    } catch (err) {
      setAuthMessage(err instanceof Error ? err.message : 'Update failed');
    }
  };

  const handleAvatarUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !account) return;
    const reader = new FileReader();
    reader.onload = async () => {
      try {
        const res = await apiJson<{ account: UserAccount }>('/api/auth/profile', {
          method: 'PATCH',
          body: JSON.stringify({ avatarDataUrl: String(reader.result || '') }),
        });
        onAccountChange(res.account);
        setAuthMessage('Avatar updated.');
      } catch (err) {
        setAuthMessage(err instanceof Error ? err.message : 'Avatar upload failed');
      }
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const handlePasswordChange = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!curPwd || !newPwd) return;
    try {
      await apiJson<{ ok: boolean }>('/api/auth/password', {
        method: 'POST',
        body: JSON.stringify({ currentPassword: curPwd, newPassword: newPwd }),
      });
      setCurPwd('');
      setNewPwd('');
      setAuthMessage('Password changed cleanly.');
    } catch (err) {
      setAuthMessage(err instanceof Error ? err.message : 'Password change failed');
    }
  };

  const handleRevokeSession = async (sid: string) => {
    try {
      const res = await apiJson<{ sessions: ActiveSessionInfo[] }>(`/api/auth/sessions/${sid}`, {
        method: 'DELETE',
      });
      setSessions(res.sessions);
    } catch (err) {
      setAuthMessage(err instanceof Error ? err.message : 'Session revocation failed');
    }
  };

  const handleSignOut = async () => {
    setAuthToken(null);
    onAccountChange(null);
    setAuthMessage('Switched to local operator workspace.');
    await onRefreshWorkspace();
  };

  const handleDeleteAccount = async () => {
    try {
      await apiJson<{ ok: boolean }>('/api/auth/account', { method: 'DELETE' });
      setAuthToken(null);
      onAccountChange(null);
      setAuthMessage('Account and isolated data deleted.');
      await onRefreshWorkspace();
    } catch (err) {
      setAuthMessage(err instanceof Error ? err.message : 'Account deletion failed');
    } finally {
      setConfirmDeleteAcc(false);
    }
  };

  const handleCreateBackup = async () => {
    try {
      await apiJson('/api/workspace/backup', { method: 'POST' });
      await loadBackups();
      setBackupNotice('Snapshot created.');
    } catch (err) {
      setBackupNotice(err instanceof Error ? err.message : 'Backup failed');
    }
  };

  const handleRestoreBackup = async (backupId: string) => {
    try {
      await apiJson('/api/workspace/restore', {
        method: 'POST',
        body: JSON.stringify({ backupId }),
      });
      await onRefreshWorkspace();
      setBackupNotice('Workspace restored from snapshot.');
    } catch (err) {
      setBackupNotice(err instanceof Error ? err.message : 'Restore failed');
    }
  };

  const handleExportAllData = async () => {
    const resp = await apiFetch('/api/workspace/export');
    if (resp.ok) {
      const text = await resp.text();
      downloadBlob('strange11-full-export.json', text, 'application/json');
    }
  };

  const [sourceDownloading, setSourceDownloading] = useState(false);

  const handleDownloadSourceBundle = async () => {
    setSourceDownloading(true);
    setAuthMessage('');
    try {
      const resp = await apiFetch('/api/owner/source-bundle');
      if (!resp.ok) {
        const err = (await resp.json().catch(() => ({}))) as { error?: string };
        throw new Error(err.error || 'Owner authentication required for source export.');
      }
      const blob = await resp.blob();
      const cd = resp.headers.get('content-disposition') || '';
      const match = cd.match(/filename="([^"]+)"/);
      downloadBlob(match?.[1] || 'strange11-v3-source.zip', blob, 'application/zip');
      setAuthMessage('Full source code archive (.ZIP) downloaded.');
    } catch (err) {
      setAuthMessage(err instanceof Error ? err.message : 'Source archive download failed');
    } finally {
      setSourceDownloading(false);
    }
  };

  const handleToggleNotifications = async (enabled: boolean) => {
    if (enabled && 'Notification' in window && Notification.permission === 'default') {
      await Notification.requestPermission();
    }
    onSettingsChange({ notificationsEnabled: enabled });
  };

  return (
    <div className="flex h-full flex-col gap-6 p-6 overflow-y-auto max-w-5xl">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 dark:border-slate-800/80 pb-4">
        <div>
          <h2 className="font-display text-2xl font-semibold text-slate-900 dark:text-white">
            Settings &amp; Privacy Controls
          </h2>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Customize interface appearance, AI behavior, name-only privacy, and Owner access.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <PWAInstallButton />
          <button
            type="button"
            onClick={onOpenCustomize}
            className="inline-flex items-center gap-2 rounded-lg border border-cyan-500/40 bg-cyan-500/10 px-3.5 py-2 text-xs font-medium text-cyan-300 hover:bg-cyan-500/20 transition-colors"
          >
            <SlidersHorizontal className="h-3.5 w-3.5" />
            <span>Customize STRANGE 11</span>
          </button>
        </div>
      </div>

      {/* Appearance, Startup, Accessibility & Language */}
      <section className="grid grid-cols-1 md:grid-cols-2 gap-5">
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0A0F1A] p-5 space-y-4">
          <h3 className="font-display text-base font-semibold text-slate-900 dark:text-white">
            Appearance &amp; Accessibility
          </h3>

          <div className="flex items-center justify-between">
            <span className="text-sm text-slate-700 dark:text-slate-300">Theme</span>
            <div className="flex items-center gap-1 rounded-lg bg-slate-100 dark:bg-slate-900 p-1">
              <button
                type="button"
                onClick={() => onSettingsChange({ theme: 'dark' })}
                className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium ${
                  settings.theme === 'dark'
                    ? 'bg-blue-600 text-white'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                <Moon className="h-3.5 w-3.5" />
                <span>Dark</span>
              </button>
              <button
                type="button"
                onClick={() => onSettingsChange({ theme: 'light' })}
                className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium ${
                  settings.theme === 'light'
                    ? 'bg-blue-600 text-white'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                <Sun className="h-3.5 w-3.5" />
                <span>Light</span>
              </button>
            </div>
          </div>

          <div className="flex items-center justify-between">
            <span className="text-sm text-slate-700 dark:text-slate-300">Accent Color</span>
            <div className="flex items-center gap-1.5">
              {(['blue', 'cyan', 'indigo', 'emerald'] as AccentColorId[]).map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => onSettingsChange({ accentColor: c })}
                  className={`rounded-md px-2.5 py-1 text-xs capitalize border ${
                    settings.accentColor === c
                      ? 'border-cyan-400 bg-cyan-500/15 text-cyan-400 font-semibold'
                      : 'border-slate-200 dark:border-slate-800 text-slate-500'
                  }`}
                >
                  {c}
                </button>
              ))}
            </div>
          </div>

          <div className="flex items-center justify-between">
            <span className="text-sm text-slate-700 dark:text-slate-300">Font Size</span>
            <div className="flex items-center gap-1.5">
              {(
                [
                  { id: 'sm', label: 'Compact' },
                  { id: 'md', label: 'Default' },
                  { id: 'lg', label: 'Large' },
                ] as Array<{ id: FontSizeOption; label: string }>
              ).map((fs) => (
                <button
                  key={fs.id}
                  type="button"
                  onClick={() => onSettingsChange({ fontSize: fs.id })}
                  className={`rounded-md px-2.5 py-1 text-xs border ${
                    settings.fontSize === fs.id
                      ? 'border-cyan-400 bg-cyan-500/15 text-cyan-400 font-semibold'
                      : 'border-slate-200 dark:border-slate-800 text-slate-500'
                  }`}
                >
                  {fs.label}
                </button>
              ))}
            </div>
          </div>

          <label className="flex items-center justify-between text-sm text-slate-700 dark:text-slate-300 cursor-pointer">
            <span>Show cinematic startup intro</span>
            <input
              type="checkbox"
              checked={settings.showStartupIntro}
              onChange={(e) => onSettingsChange({ showStartupIntro: e.target.checked })}
              className="h-4 w-4 rounded accent-blue-600"
            />
          </label>

          <label className="flex items-center justify-between text-sm text-slate-700 dark:text-slate-300 cursor-pointer">
            <span>Enable interface animations</span>
            <input
              type="checkbox"
              checked={settings.animationsEnabled}
              onChange={(e) => onSettingsChange({ animationsEnabled: e.target.checked })}
              className="h-4 w-4 rounded accent-blue-600"
            />
          </label>

          <label className="flex items-center justify-between text-sm text-slate-700 dark:text-slate-300 cursor-pointer">
            <span>Reduced motion mode (accessibility)</span>
            <input
              type="checkbox"
              checked={settings.reducedMotion}
              onChange={(e) => onSettingsChange({ reducedMotion: e.target.checked })}
              className="h-4 w-4 rounded accent-blue-600"
            />
          </label>
        </div>

        {/* Language, Personality & Voice Settings */}
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0A0F1A] p-5 space-y-4">
          <h3 className="font-display text-base font-semibold text-slate-900 dark:text-white">
            Personality, Language &amp; Voice
          </h3>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                Personality
              </label>
              <select
                value={settings.personality}
                onChange={(e) => onSettingsChange({ personality: e.target.value as PersonalityId })}
                className="w-full rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#060911] px-3 py-2 text-xs text-slate-900 dark:text-slate-100"
              >
                <option value="professional">Professional</option>
                <option value="friendly">Friendly</option>
                <option value="technical">Technical</option>
                <option value="research">Research</option>
                <option value="executive">Executive</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                Language
              </label>
              <select
                value={settings.language}
                onChange={(e) => onSettingsChange({ language: e.target.value as LanguageCode })}
                className="w-full rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#060911] px-3 py-2 text-xs text-slate-900 dark:text-slate-100"
              >
                <option value="en">English</option>
                <option value="hi">Hindi (हिन्दी)</option>
                <option value="mr">Marathi (मराठी)</option>
                <option value="es">Spanish</option>
                <option value="fr">French</option>
                <option value="de">German</option>
                <option value="ja">Japanese</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
              Expandable Custom Language (optional)
            </label>
            <input
              type="text"
              value={settings.customLanguage}
              onChange={(e) => onSettingsChange({ customLanguage: e.target.value })}
              placeholder="e.g. Tamil, Bengali, Arabic..."
              className="w-full rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#060911] px-3 py-1.5 text-xs"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                Voice Persona (Gemini ID)
              </label>
              <select
                value={settings.voiceName}
                onChange={(e) =>
                  onSettingsChange({
                    voiceName: e.target.value as AppSettings['voiceName'],
                  })
                }
                className="w-full rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#060911] px-3 py-2 text-xs"
              >
                <option value="Zephyr">Zephyr (Balanced Executive)</option>
                <option value="Charon">Charon (Man · Deep Baritone)</option>
                <option value="Kore">Kore (Woman · Warm Expressive)</option>
                <option value="Puck">Puck (Bright · Youthful)</option>
                <option value="Fenrir">Fenrir (Man · Direct &amp; Steady)</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                Speaking Style
              </label>
              <select
                value={settings.voiceStyle}
                onChange={(e) =>
                  onSettingsChange({
                    voiceStyle: e.target.value as AppSettings['voiceStyle'],
                  })
                }
                className="w-full rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#060911] px-3 py-2 text-xs"
              >
                <option value="expressive">Expressive (Default)</option>
                <option value="composed">Composed &amp; Calm</option>
                <option value="conversational">Conversational</option>
                <option value="analytical">Analytical &amp; Crisp</option>
                <option value="energetic">Energetic</option>
                <option value="storyteller">Storyteller</option>
                <option value="cinematic">Cinematic</option>
                <option value="whisper_soft">Soft &amp; Gentle</option>
                <option value="cheerful">Cheerful &amp; Bright</option>
                <option value="news_anchor">News Anchor</option>
                <option value="motivational">Motivational</option>
                <option value="poetic">Poetic &amp; Melodic</option>
              </select>
            </div>
            <div>
              <div className="flex justify-between text-xs text-slate-600 dark:text-slate-400 mb-1 tabular-nums">
                <span>Speed</span>
                <span className="font-mono">{settings.voiceSpeed.toFixed(2)}x</span>
              </div>
              <input
                type="range"
                min="0.7"
                max="1.75"
                step="0.05"
                value={settings.voiceSpeed}
                onChange={(e) => onSettingsChange({ voiceSpeed: Number(e.target.value) })}
                className="w-full accent-blue-600 mt-1.5"
              />
            </div>
          </div>

          <div className="space-y-2 pt-1 text-xs">
            <label className="flex items-center justify-between cursor-pointer">
              <span>Auto-speak responses</span>
              <input
                type="checkbox"
                checked={settings.autoSpeakResponses}
                onChange={(e) => onSettingsChange({ autoSpeakResponses: e.target.checked })}
                className="accent-blue-600"
              />
            </label>
            <label className="flex items-center justify-between cursor-pointer">
              <span>Wake word (&ldquo;Hey Strange&rdquo;)</span>
              <input
                type="checkbox"
                checked={settings.wakeWordEnabled}
                onChange={(e) => onSettingsChange({ wakeWordEnabled: e.target.checked })}
                className="accent-blue-600"
              />
            </label>
            <label className="flex items-center justify-between cursor-pointer">
              <span>Reminder browser notifications</span>
              <input
                type="checkbox"
                checked={settings.notificationsEnabled}
                onChange={(e) => handleToggleNotifications(e.target.checked)}
                className="accent-blue-600"
              />
            </label>
          </div>
        </div>
      </section>

      {/* Multi-Model System & Live Performance Monitoring */}
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0A0F1A] p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="font-display text-base font-semibold text-slate-900 dark:text-white flex items-center gap-2">
              <Activity className="h-4 w-4 text-cyan-500" />
              <span>AI Providers, Modes &amp; Performance Monitor</span>
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              API credentials live strictly in server environment secrets. Unconfigured providers remain unavailable until configured on the server.
            </p>
          </div>
          <button
            type="button"
            onClick={onRefreshModels}
            className="rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-xs font-medium hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            Refresh Status
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
              Primary Model
            </label>
            <select
              value={settings.selectedModelId}
              onChange={(e) => onSettingsChange({ selectedModelId: e.target.value })}
              className="w-full rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#060911] px-3 py-2 text-xs"
            >
              {models
                .filter((m) => !m.isLiveVoice && m.connected)
                .map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name}
                  </option>
                ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
              Intelligence Mode
            </label>
            <select
              value={settings.selectedMode}
              onChange={(e) => onSettingsChange({ selectedMode: e.target.value as AIMode })}
              className="w-full rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#060911] px-3 py-2 text-xs"
            >
              <option value="auto">Automatic Best-Model Routing</option>
              <option value="quick">Quick Answer Mode</option>
              <option value="deep_think">Deep Think Mode</option>
              <option value="research">Web Research Mode</option>
              <option value="coding">Coding Mode</option>
              <option value="creative">Creative Mode</option>
              <option value="learning">Learning Mode</option>
              <option value="writing">Professional Writing Mode</option>
              <option value="data_analysis">Data Analysis Mode</option>
            </select>
          </div>

          <div className="flex items-end pb-2">
            <label className="inline-flex items-center gap-2 text-xs font-medium cursor-pointer">
              <input
                type="checkbox"
                checked={settings.autoRoute}
                onChange={(e) => onSettingsChange({ autoRoute: e.target.checked })}
                className="h-4 w-4 rounded accent-blue-600"
              />
              <span>Automatic task routing &amp; fallback</span>
            </label>
          </div>
        </div>

        {ownerStatus.ownerUnlocked ? (
          <div className="overflow-x-auto rounded-lg border border-slate-200 dark:border-slate-800">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/70 text-slate-500">
                  <th className="px-3.5 py-2.5 font-medium">Model</th>
                  <th className="px-3.5 py-2.5 font-medium">Server Status</th>
                  <th className="px-3.5 py-2.5 font-medium text-right">Calls</th>
                  <th className="px-3.5 py-2.5 font-medium text-right">Avg Latency</th>
                  <th className="px-3.5 py-2.5 font-medium text-right">Fallbacks</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
                {models.map((m) => {
                  const st = modelStats.find((s) => s.modelId === m.id);
                  return (
                    <tr key={m.id}>
                      <td className="px-3.5 py-2.5">
                        <p className="font-medium text-slate-900 dark:text-slate-100">{m.name}</p>
                        <p className="text-[11px] text-slate-500">{m.providerLabel}</p>
                      </td>
                      <td className="px-3.5 py-2.5">
                        <span
                          className={`text-xs font-medium ${
                            m.connected
                              ? 'text-emerald-600 dark:text-emerald-400'
                              : 'text-amber-600 dark:text-amber-400'
                          }`}
                        >
                          {m.connected ? 'Connected' : `Requires ${m.requiresEnvKey} in server secrets`}
                        </span>
                      </td>
                      <td className="px-3.5 py-2.5 text-right font-mono tabular-nums">
                        {st?.totalCalls ?? 0}
                      </td>
                      <td className="px-3.5 py-2.5 text-right font-mono tabular-nums">
                        {st && st.avgLatencyMs > 0 ? `${st.avgLatencyMs} ms` : '—'}
                      </td>
                      <td className="px-3.5 py-2.5 text-right font-mono tabular-nums">
                        {st?.fallbackCount ?? 0}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#060911] p-3.5 text-xs text-slate-500 flex items-center justify-between gap-3">
            <span>Detailed engine telemetry and provider diagnostics are protected for Owner access only.</span>
            <Lock className="h-4 w-4 shrink-0 text-amber-400" />
          </div>
        )}
      </section>

      {/* Account Profile, Password, Login History & Active Sessions */}
      <section className="grid grid-cols-1 md:grid-cols-2 gap-5">
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0A0F1A] p-5 space-y-4">
          <h3 className="font-display text-base font-semibold text-slate-900 dark:text-white flex items-center gap-2">
            <Shield className="h-4 w-4 text-cyan-500" />
            <span>User Profile &amp; Account Security</span>
          </h3>

          {account ? (
            <div className="space-y-4">
              <div className="flex items-center gap-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#060911] p-3.5">
                {account.avatarDataUrl ? (
                  <img
                    src={account.avatarDataUrl}
                    alt={account.name}
                    className="h-11 w-11 rounded-full object-cover border border-cyan-500/40"
                  />
                ) : (
                  <div className="flex h-11 w-11 items-center justify-center rounded-full bg-blue-600/20 text-cyan-400 font-semibold">
                    {account.name.slice(0, 2).toUpperCase()}
                  </div>
                )}
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium text-slate-900 dark:text-white flex items-center gap-1.5">
                    <UserCheck className="h-3.5 w-3.5 text-emerald-500" />
                    <span className="truncate">{account.name}</span>
                  </p>
                  <p className="text-xs text-slate-500 truncate">{account.email}</p>
                </div>
                <input
                  ref={avatarInputRef}
                  type="file"
                  accept="image/*"
                  onChange={handleAvatarUpload}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => avatarInputRef.current?.click()}
                  className="inline-flex items-center gap-1 rounded border border-slate-300 dark:border-slate-700 px-2.5 py-1 text-xs"
                >
                  <Upload className="h-3 w-3" />
                  <span>Avatar</span>
                </button>
              </div>

              <form onSubmit={handleProfileSave} className="flex gap-2">
                <input
                  type="text"
                  value={profileName}
                  onChange={(e) => setProfileName(e.target.value)}
                  placeholder="Display name"
                  className="flex-1 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#060911] px-3 py-1.5 text-xs"
                />
                <button
                  type="submit"
                  className="rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-medium text-white"
                >
                  Update Name
                </button>
              </form>

              <form onSubmit={handlePasswordChange} className="space-y-2 border-t border-slate-200 dark:border-slate-800 pt-3">
                <p className="text-xs font-medium flex items-center gap-1.5 text-slate-500">
                  <KeyRound className="h-3.5 w-3.5" />
                  <span>Change Password</span>
                </p>
                <div className="flex flex-wrap gap-2">
                  <input
                    type="password"
                    value={curPwd}
                    onChange={(e) => setCurPwd(e.target.value)}
                    placeholder="Current password"
                    className="flex-1 min-w-[120px] rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#060911] px-2.5 py-1.5 text-xs"
                  />
                  <input
                    type="password"
                    minLength={6}
                    value={newPwd}
                    onChange={(e) => setNewPwd(e.target.value)}
                    placeholder="New password"
                    className="flex-1 min-w-[120px] rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#060911] px-2.5 py-1.5 text-xs"
                  />
                  <button
                    type="submit"
                    className="rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-1.5 text-xs font-medium"
                  >
                    Save
                  </button>
                </div>
              </form>

              {sessions.length > 0 && (
                <div className="space-y-1.5 border-t border-slate-200 dark:border-slate-800 pt-3">
                  <p className="text-xs font-medium text-slate-500">
                    Active Sessions ({sessions.length})
                  </p>
                  {sessions.slice(0, 4).map((s) => (
                    <div
                      key={s.sessionId}
                      className="flex items-center justify-between gap-2 text-[11px] text-slate-500"
                    >
                      <span className="truncate">
                        {s.current ? 'Current Browser · ' : ''}
                        {s.userAgent.slice(0, 40)}
                      </span>
                      {!s.current && (
                        <button
                          type="button"
                          onClick={() => handleRevokeSession(s.sessionId)}
                          className="text-rose-400 hover:underline shrink-0"
                        >
                          Revoke
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              )}

              {loginHistory.length > 0 && (
                <div className="space-y-1 border-t border-slate-200 dark:border-slate-800 pt-3">
                  <p className="text-xs font-medium text-slate-500">Recent Login History</p>
                  {loginHistory.slice(0, 3).map((lh) => (
                    <p key={lh.id} className="text-[11px] text-slate-500 font-mono truncate">
                      {new Date(lh.timestamp).toLocaleString()} · {lh.method} ({lh.ip})
                    </p>
                  ))}
                </div>
              )}

              <div className="flex flex-wrap items-center gap-2 pt-2">
                <button
                  type="button"
                  onClick={handleSignOut}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-2 text-xs font-medium"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  <span>Sign Out</span>
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmDeleteAcc(true)}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-red-600 px-3 py-2 text-xs font-medium text-white hover:bg-red-500"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  <span>Delete Account</span>
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-5">
              <div className="space-y-1.5">
                <p className="text-xs font-medium text-slate-700 dark:text-slate-300">
                  Your Name (Name-Only Privacy Active)
                </p>
                <p className="text-[11px] text-slate-500">
                  STRANGE 11 never asks for email, phone number, or personal account details.
                </p>
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    const cleaned = localOperatorName.trim().slice(0, 60);
                    if (!cleaned) return;
                    try {
                      localStorage.setItem('strange11_operator_name_v1', cleaned);
                    } catch {
                      // ignore
                    }
                    onSettingsChange({ operatorName: cleaned });
                    setAuthMessage('Your name has been updated.');
                  }}
                  className="flex gap-2 pt-1"
                >
                  <input
                    type="text"
                    maxLength={60}
                    value={localOperatorName}
                    onChange={(e) => setLocalOperatorName(e.target.value)}
                    placeholder="Enter your name"
                    className="flex-1 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#060911] px-3 py-1.5 text-xs"
                  />
                  <button
                    type="submit"
                    className="rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-500 transition-colors"
                  >
                    Save Name
                  </button>
                </form>
              </div>

              <div className="space-y-2 border-t border-slate-200 dark:border-slate-800 pt-4">
                <div className="flex items-center justify-between">
                  <p className="text-xs font-medium flex items-center gap-1.5 text-slate-700 dark:text-slate-200">
                    {ownerStatus.ownerUnlocked ? (
                      <Unlock className="h-3.5 w-3.5 text-emerald-400" />
                    ) : (
                      <Lock className="h-3.5 w-3.5 text-amber-400" />
                    )}
                    <span>Owner Access (Source &amp; Core Controls)</span>
                  </p>
                  {ownerStatus.ownerUnlocked && (
                    <button
                      type="button"
                      onClick={() => {
                        onLockOwner();
                        setAuthMessage('Owner Mode locked.');
                      }}
                      className="rounded border border-slate-300 dark:border-slate-700 px-2.5 py-1 text-[11px]"
                    >
                      Lock
                    </button>
                  )}
                </div>

                {!ownerStatus.ownerUnlocked ? (
                  <form onSubmit={handleOwnerPasscodeSubmit} className="flex gap-2">
                    <input
                      type="password"
                      value={ownerPasscodeInput}
                      onChange={(e) => setOwnerPasscodeInput(e.target.value)}
                      placeholder={
                        ownerStatus.setupRequired
                          ? 'Claim secret Owner passcode'
                          : 'Enter secret Owner passcode'
                      }
                      className="flex-1 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#060911] px-3 py-1.5 text-xs"
                    />
                    <button
                      type="submit"
                      disabled={ownerBusy || !ownerPasscodeInput.trim()}
                      className="rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-500 disabled:opacity-40"
                    >
                      {ownerBusy ? '...' : ownerStatus.setupRequired ? 'Claim' : 'Unlock'}
                    </button>
                  </form>
                ) : (
                  <div className="space-y-2.5">
                    <p className="text-[11px] text-emerald-400">
                      Owner session active. Coding Studio, Customize Core Controls, and Exports are unlocked.
                    </p>
                    <button
                      type="button"
                      disabled={sourceDownloading}
                      onClick={() => void handleDownloadSourceBundle()}
                      className="inline-flex items-center gap-2 rounded-lg border border-cyan-500/40 bg-cyan-500/10 px-3.5 py-2 text-xs font-medium text-cyan-600 dark:text-cyan-300 hover:bg-cyan-500/20 disabled:opacity-50"
                    >
                      <Download className="h-3.5 w-3.5" />
                      <span>
                        {sourceDownloading
                          ? 'Preparing Source Archive...'
                          : 'Download Full Source Code (.ZIP)'}
                      </span>
                    </button>
                  </div>
                )}
              </div>
            </div>
          )}
          {authMessage && <p className="text-xs text-cyan-600 dark:text-cyan-400">{authMessage}</p>}
        </div>

        {/* Workspace Backup, Export & Keyboard Shortcuts */}
        <div className="space-y-5">
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0A0F1A] p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-base font-semibold text-slate-900 dark:text-white flex items-center gap-2">
                <DatabaseBackup className="h-4 w-4 text-cyan-500" />
                <span>Backup &amp; Recovery</span>
              </h3>
              <button
                type="button"
                onClick={handleCreateBackup}
                className="rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-500"
              >
                Create Snapshot
              </button>
            </div>

            {backupNotice && <p className="text-xs text-cyan-400">{backupNotice}</p>}

            {backups.length > 0 && (
              <div className="space-y-1.5 max-h-32 overflow-y-auto">
                {backups.map((b) => (
                  <div
                    key={b.id}
                    className="flex items-center justify-between gap-2 rounded border border-slate-100 dark:border-slate-800 px-2.5 py-1.5 text-xs"
                  >
                    <span className="font-mono text-[11px] truncate">{b.id}</span>
                    <button
                      type="button"
                      onClick={() => handleRestoreBackup(b.id)}
                      className="inline-flex items-center gap-1 text-cyan-500 hover:underline shrink-0"
                    >
                      <RotateCcw className="h-3 w-3" />
                      <span>Restore</span>
                    </button>
                  </div>
                ))}
              </div>
            )}

            {ownerStatus.ownerUnlocked && (
              <button
                type="button"
                onClick={handleExportAllData}
                className="inline-flex items-center gap-2 rounded-lg border border-slate-200 dark:border-slate-700 px-4 py-2 text-xs font-medium hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <Download className="h-4 w-4" />
                <span>Export Full Workspace (.JSON)</span>
              </button>
            )}
          </div>

          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0A0F1A] p-5 space-y-2.5">
            <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-2">
              <Keyboard className="h-4 w-4 text-cyan-500" />
              <span>Keyboard Shortcuts</span>
            </h3>
            <div className="space-y-1.5 text-xs text-slate-500">
              <div className="flex justify-between">
                <span>Jump to Home Command Bar</span>
                <kbd className="font-mono text-cyan-400">Ctrl / Cmd + K</kbd>
              </div>
              <div className="flex justify-between">
                <span>Toggle Live Voice Overlay</span>
                <kbd className="font-mono text-cyan-400">Ctrl / Cmd + M</kbd>
              </div>
              <div className="flex justify-between">
                <span>Open Settings</span>
                <kbd className="font-mono text-cyan-400">Ctrl / Cmd + ,</kbd>
              </div>
            </div>
          </div>
        </div>
      </section>

      <ConfirmDialog
        open={confirmDeleteAcc}
        title="Delete Account Permanently"
        description="This will permanently erase your account credentials, conversations, memories, uploaded files, and workspace data. This action cannot be undone."
        confirmLabel="Delete Account"
        onConfirm={handleDeleteAccount}
        onCancel={() => setConfirmDeleteAcc(false)}
      />
    </div>
  );
};
