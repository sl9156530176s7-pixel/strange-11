import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Database,
  Download,
  LogOut,
  Play,
  RefreshCw,
  Save,
  Shield,
  Trash2,
  Upload,
  Volume2,
  XCircle,
} from 'lucide-react';
import { AuthUser, ModelInfo, UserPreferences } from '../../types/platform.ts';
import { apiDownloadBlob, apiFetch, isStaticModeWithoutBackend } from '../../services/apiClient.ts';
import {
  downloadPersonalWorkspaceZip,
  importPersonalWorkspaceArchive,
} from '../../services/localVault.ts';
import { PWAInstallButton } from '../PWAInstallButton.tsx';

interface NeonStatusData {
  configured: boolean;
  connected: boolean;
  activeStorage: 'neon-postgresql+sqlite' | 'sqlite-local' | 'on-device-private-vault';
  latencyMs?: number;
  pgVersion?: string;
  dbName?: string;
  migrationsApplied: string[];
  tablesFound: string[];
  expectedTables: string[];
  error?: string;
  setupSteps: string[];
}

interface SessionItem {
  id: string;
  userAgent: string;
  createdAt: string;
  lastSeenAt: string;
  expiresAt: string;
  current: boolean;
}

interface SettingsPageProps {
  user: AuthUser;
  onUserUpdated: (user: AuthUser) => void;
  onAccountDeleted: () => void;
  onReplayIntro: () => void;
}

const AI_MODE_OPTIONS = [
  { id: 'auto', label: 'Auto (Intelligent Routing)' },
  { id: 'fast', label: 'Fast' },
  { id: 'reasoning', label: 'Thinking' },
  { id: 'research', label: 'Research' },
  { id: 'coding', label: 'Coding' },
  { id: 'learning', label: 'Learning' },
  { id: 'creative', label: 'Creative' },
  { id: 'writing', label: 'Writing' },
  { id: 'data', label: 'Data Analysis' },
  { id: 'vision', label: 'Image & Vision' },
];

const VOICE_STYLES = [
  'Executive',
  'Natural',
  'Calm',
  'Energetic',
  'British English',
  'Indian English',
  'American English',
  'Hindi',
  'Marathi',
];

const VOICE_PERSONAS = [
  { id: 'Zephyr', label: 'Zephyr (Clear Female)' },
  { id: 'Kore', label: 'Kore (Balanced Female)' },
  { id: 'Puck', label: 'Puck (Expressive Male)' },
  { id: 'Charon', label: 'Charon (Deep Male)' },
  { id: 'Fenrir', label: 'Fenrir (Bold Male)' },
];

export const SettingsPage: React.FC<SettingsPageProps> = ({
  user,
  onUserUpdated,
  onAccountDeleted,
  onReplayIntro,
}) => {
  const [name, setName] = useState(user.name);
  const [theme, setTheme] = useState<'dark' | 'light'>(user.preferences.theme);
  const [reducedMotion, setReducedMotion] = useState(user.preferences.reducedMotion);
  const [defaultMode, setDefaultMode] = useState(user.preferences.defaultMode || 'auto');
  const [defaultModel, setDefaultModel] = useState(user.preferences.defaultModel || 'auto');
  const [voiceLanguage, setVoiceLanguage] = useState<'en-US' | 'hi-IN' | 'mr-IN'>(
    user.preferences.voiceLanguage || 'en-US'
  );
  const [voiceEngine, setVoiceEngine] = useState<UserPreferences['voiceEngine']>(
    user.preferences.voiceEngine || 'auto'
  );
  const [voiceStyle, setVoiceStyle] = useState(user.preferences.voiceStyle || 'Natural');
  const [voiceName, setVoiceName] = useState(user.preferences.voiceName || 'Zephyr');
  const [voiceSpeed, setVoiceSpeed] = useState(user.preferences.voiceSpeed ?? 1.0);
  const [voiceExpressiveness, setVoiceExpressiveness] = useState<
    UserPreferences['voiceExpressiveness']
  >(user.preferences.voiceExpressiveness || 'balanced');
  const [memoryEnabled, setMemoryEnabled] = useState(user.memoryEnabled);

  const [models, setModels] = useState<ModelInfo[]>([]);
  const [sessions, setSessions] = useState<SessionItem[]>([]);
  const [dbStatus, setDbStatus] = useState<NeonStatusData | null>(null);
  const [dbBusy, setDbBusy] = useState(false);
  const [dbMessage, setDbMessage] = useState('');
  const [saving, setSaving] = useState(false);
  const [savedMsg, setSavedMsg] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [error, setError] = useState('');
  const [archiveBusy, setArchiveBusy] = useState(false);
  const [archiveMsg, setArchiveMsg] = useState('');
  const restoreInputRef = React.useRef<HTMLInputElement | null>(null);

  const showLegacyEmail = Boolean(
    user.email && !user.email.endsWith('@workspace.strange11.local')
  );

  const loadSessions = async () => {
    try {
      const res = await apiFetch<{ sessions: SessionItem[] }>('/api/auth/sessions');
      setSessions(res.sessions);
    } catch {
      // Ignore transient error
    }
  };

  const loadDbStatus = async () => {
    try {
      const status = await apiFetch<NeonStatusData>('/api/system/database');
      setDbStatus(status);
    } catch {
      // Ignore transient error
    }
  };

  useEffect(() => {
    void loadSessions();
    void loadDbStatus();
    apiFetch<{ models: ModelInfo[] }>('/api/models')
      .then((res) => setModels(res.models))
      .catch(() => {});
  }, []);

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedName = name.trim();
    if (trimmedName.length < 2) {
      setError('Display name must be at least 2 characters.');
      return;
    }

    setSaving(true);
    setError('');
    try {
      const res = await apiFetch<{ user: AuthUser }>('/api/auth/profile', {
        method: 'PATCH',
        body: JSON.stringify({
          name: trimmedName,
          memoryEnabled,
          preferences: {
            theme,
            reducedMotion,
            defaultMode,
            defaultModel,
            voiceLanguage,
            voiceEngine,
            voiceStyle,
            voiceName,
            voiceSpeed,
            voiceExpressiveness,
          },
        }),
      });
      onUserUpdated(res.user);
      setSavedMsg('Settings saved');
      window.setTimeout(() => setSavedMsg(''), 2200);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save settings.');
    } finally {
      setSaving(false);
    }
  };

  const handleRevokeOthers = async () => {
    await apiFetch('/api/auth/sessions/revoke-others', { method: 'POST' });
    await loadSessions();
  };

  const handleDeleteAccount = async () => {
    await apiFetch('/api/auth/account', { method: 'DELETE' });
    onAccountDeleted();
  };

  const handleMigrateNeon = async () => {
    setDbBusy(true);
    setDbMessage('');
    setError('');
    try {
      const res = await apiFetch<{
        migration: { migrationId: string; tablesVerified: string[] };
        status: NeonStatusData;
      }>('/api/system/database/migrate', { method: 'POST' });
      setDbStatus(res.status);
      setDbMessage(
        `Applied ${res.migration.migrationId} (${res.migration.tablesVerified.length} tables verified).`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Neon migration failed.');
    } finally {
      setDbBusy(false);
    }
  };

  const handleSyncNeon = async () => {
    setDbBusy(true);
    setDbMessage('');
    setError('');
    try {
      const res = await apiFetch<{
        synced: Record<string, number>;
        status: NeonStatusData;
      }>('/api/system/database/sync', { method: 'POST' });
      setDbStatus(res.status);
      setDbMessage(
        `Synced ${res.synced.conversations || 0} chats, ${res.synced.messages || 0} messages, ${res.synced.projects || 0} projects, and ${res.synced.files || 0} files to Neon.`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Neon workspace sync failed.');
    } finally {
      setDbBusy(false);
    }
  };

  const handleDownloadPersonalZip = async () => {
    setArchiveBusy(true);
    setArchiveMsg('');
    setError('');
    try {
      if (isStaticModeWithoutBackend(user)) {
        await downloadPersonalWorkspaceZip();
      } else {
        const [acct, nbs, files] = await Promise.all([
          apiFetch<{
            user: AuthUser;
            conversations: Array<{ id: string; projectId: string | null; title: string; mode: string; provider: string; model: string; pinned: boolean; createdAt: string; updatedAt: string; messages?: Array<{ id: string; conversationId: string; role: 'user' | 'assistant'; content: string; modelUsed: string; providerUsed: string; sources: []; attachments: []; createdAt: string }> }>;
            projects: Array<{ id: string; name: string; description: string; instructions: string; savedOutputs: Array<{ id: string; title: string; content: string; createdAt: string }>; createdAt: string; updatedAt: string }>;
            memories: Array<{ id: string; projectId: string | null; category: string; content: string; createdAt: string; updatedAt: string }>;
          }>('/api/auth/export-account').catch(() => null),
          apiFetch<{ notebooks: Array<{ id: string; projectId: string | null; title: string; language: 'python' | 'javascript' | 'typescript'; cells: Array<{ id: string; type: 'code' | 'markdown'; source: string; outputs: []; executionCount: number | null; status: 'idle' }>; createdAt: string; updatedAt: string }> }>('/api/notebooks').catch(() => ({ notebooks: [] })),
          apiFetch<{ files: Array<{ id: string; projectId: string | null; originalName: string; mimeType: string; sizeBytes: number; previewType: 'text' | 'table' | 'image' | 'pdf'; extractedText: string; metadata: Record<string, unknown>; createdAt: string }> }>('/api/files').catch(() => ({ files: [] })),
        ]);
        await downloadPersonalWorkspaceZip({
          user: acct?.user ?? user,
          conversations: acct?.conversations || [],
          projects: acct?.projects || [],
          memories: acct?.memories || [],
          notebooks: nbs.notebooks || [],
          files: files.files || [],
        });
      }
      setArchiveMsg('Downloaded complete .ZIP archive of all your files & personal data.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to build .ZIP archive.');
    } finally {
      setArchiveBusy(false);
    }
  };

  const handleRestoreArchive = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setArchiveBusy(true);
    setArchiveMsg('');
    setError('');
    try {
      const stats = await importPersonalWorkspaceArchive(file);
      setArchiveMsg(
        `Restored ${stats.importedChats} chat(s), ${stats.importedNotebooks} notebook(s), ${stats.importedFiles} file(s), and ${stats.importedMemories} memor${stats.importedMemories === 1 ? 'y' : 'ies'} to this device.`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Backup restore failed.');
    } finally {
      setArchiveBusy(false);
      e.target.value = '';
    }
  };

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 py-8 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl font-bold text-slate-900 dark:text-white">
            Settings & Preferences
          </h2>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            Personalize appearance, default AI mode, voice behavior, intro playback, and local workspace data.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={onReplayIntro}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B111E] px-3.5 py-2 text-xs font-medium text-slate-800 dark:text-slate-200 hover:border-sky-500 cursor-pointer whitespace-nowrap shrink-0"
          >
            <Play className="w-3.5 h-3.5 text-sky-400" />
            <span>Replay Intro</span>
          </button>
          <PWAInstallButton />
        </div>
      </div>

      {error && (
        <div className="rounded-lg border border-red-500/40 bg-red-950/50 p-3 text-xs text-red-200">
          {error}
        </div>
      )}

      <form
        onSubmit={(e) => void handleSaveProfile(e)}
        className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B111E] p-6 space-y-6"
      >
        <div className="space-y-4">
          <h3 className="text-base font-semibold text-slate-900 dark:text-white">
            Workspace & Intelligence Defaults
          </h3>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs text-slate-500 mb-1">Your Name</label>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                minLength={2}
                required
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#05070B] px-3 py-2 text-sm"
              />
            </div>

            {showLegacyEmail && (
              <div>
                <label className="block text-xs text-slate-500 mb-1">Account Email</label>
                <input
                  type="text"
                  value={user.email}
                  disabled
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-[#05070B]/60 px-3 py-2 text-sm text-slate-500"
                />
              </div>
            )}

            <div>
              <label className="block text-xs text-slate-500 mb-1">Appearance Theme</label>
              <select
                value={theme}
                onChange={(e) => setTheme(e.target.value as 'dark' | 'light')}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#05070B] px-3 py-2 text-sm"
              >
                <option value="dark">Obsidian Dark</option>
                <option value="light">Clean Light</option>
              </select>
            </div>

            <div>
              <label className="block text-xs text-slate-500 mb-1">Language</label>
              <select
                value={voiceLanguage}
                onChange={(e) => setVoiceLanguage(e.target.value as 'en-US' | 'hi-IN' | 'mr-IN')}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#05070B] px-3 py-2 text-sm"
              >
                <option value="en-US">English (US / Global)</option>
                <option value="hi-IN">Hindi (India)</option>
                <option value="mr-IN">Marathi (India)</option>
              </select>
            </div>

            <div>
              <label className="block text-xs text-slate-500 mb-1">Default AI Mode</label>
              <select
                value={defaultMode}
                onChange={(e) => setDefaultMode(e.target.value)}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#05070B] px-3 py-2 text-sm"
              >
                {AI_MODE_OPTIONS.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs text-slate-500 mb-1">Default AI Model</label>
              <select
                value={defaultModel}
                onChange={(e) => setDefaultModel(e.target.value)}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#05070B] px-3 py-2 text-sm"
              >
                <option value="auto">Auto Select Available Model</option>
                {models.map((m) => (
                  <option key={m.id} value={m.id} disabled={!m.configured}>
                    {m.label} {!m.configured ? '(Unavailable)' : ''}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </div>

        {/* Voice Settings */}
        <div className="pt-5 border-t border-slate-200 dark:border-slate-800 space-y-4">
          <div className="flex items-center gap-2">
            <Volume2 className="w-4 h-4 text-sky-400" />
            <h3 className="text-base font-semibold text-slate-900 dark:text-white">
              Start Voice Settings
            </h3>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div>
              <label className="block text-xs text-slate-500 mb-1">Voice Engine</label>
              <select
                value={voiceEngine}
                onChange={(e) =>
                  setVoiceEngine(e.target.value as UserPreferences['voiceEngine'])
                }
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#05070B] px-3 py-2 text-sm"
              >
                <option value="auto">Auto (Live + Fallback)</option>
                <option value="gemini-live">Gemini Live Real-Time</option>
                <option value="cloud-tts">Cloud Voice Synthesis</option>
                <option value="browser">Browser Speech Only</option>
              </select>
            </div>

            <div>
              <label className="block text-xs text-slate-500 mb-1">Voice Style</label>
              <select
                value={voiceStyle}
                onChange={(e) => setVoiceStyle(e.target.value)}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#05070B] px-3 py-2 text-sm"
              >
                {VOICE_STYLES.map((style) => (
                  <option key={style} value={style}>
                    {style}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs text-slate-500 mb-1">Voice Persona</label>
              <select
                value={voiceName}
                onChange={(e) => setVoiceName(e.target.value)}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#05070B] px-3 py-2 text-sm"
              >
                {VOICE_PERSONAS.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs text-slate-500 mb-1">Expressiveness</label>
              <select
                value={voiceExpressiveness}
                onChange={(e) =>
                  setVoiceExpressiveness(
                    e.target.value as UserPreferences['voiceExpressiveness']
                  )
                }
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#05070B] px-3 py-2 text-sm"
              >
                <option value="balanced">Balanced</option>
                <option value="calm">Calm & Steady</option>
                <option value="expressive">Expressive</option>
              </select>
            </div>
          </div>

          <div className="max-w-sm">
            <div className="flex items-center justify-between text-xs text-slate-500 mb-1">
              <span>Speaking Speed</span>
              <span className="tabular-nums font-medium">{voiceSpeed.toFixed(1)}x</span>
            </div>
            <input
              type="range"
              min="0.7"
              max="1.4"
              step="0.1"
              value={voiceSpeed}
              onChange={(e) => setVoiceSpeed(Number(e.target.value))}
              className="w-full accent-sky-500"
            />
          </div>
        </div>

        {/* Memory & Accessibility */}
        <div className="pt-5 border-t border-slate-200 dark:border-slate-800 space-y-3">
          <label className="flex items-center gap-2.5 text-sm cursor-pointer">
            <input
              type="checkbox"
              checked={memoryEnabled}
              onChange={(e) => setMemoryEnabled(e.target.checked)}
            />
            <span>Remember helpful project notes & preferences across chats</span>
          </label>

          <label className="flex items-center gap-2.5 text-sm cursor-pointer">
            <input
              type="checkbox"
              checked={reducedMotion}
              onChange={(e) => setReducedMotion(e.target.checked)}
            />
            <span>Reduced motion (disables transitions & animations for accessibility)</span>
          </label>
        </div>

        <div className="flex flex-wrap items-center gap-3 pt-2">
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-500 cursor-pointer whitespace-nowrap shrink-0"
          >
            <Save className="w-3.5 h-3.5" />
            <span>{saving ? 'Saving...' : 'Save Preferences'}</span>
          </button>
          <button
            type="button"
            onClick={onReplayIntro}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-300 dark:border-slate-700 px-3.5 py-2 text-xs font-medium hover:border-sky-500 cursor-pointer whitespace-nowrap shrink-0"
          >
            <Play className="w-3.5 h-3.5 text-sky-400" />
            <span>Replay STRANGE 11 Introduction</span>
          </button>
          {savedMsg && <span className="text-xs text-emerald-500">{savedMsg}</span>}
        </div>
      </form>

      {/* Active Sessions */}
      {sessions.length > 0 && (
        <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B111E] p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <Shield className="w-4 h-4 text-sky-400" />
              <h3 className="text-base font-semibold text-slate-900 dark:text-white">
                Active Device Sessions
              </h3>
            </div>
            {sessions.length > 1 && (
              <button
                type="button"
                onClick={() => void handleRevokeOthers()}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-1.5 text-xs hover:border-sky-500 cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Sign Out Other Devices</span>
              </button>
            )}
          </div>

          <div className="divide-y divide-slate-200 dark:divide-slate-800">
            {sessions.map((s) => (
              <div key={s.id} className="py-2.5 flex items-center justify-between gap-4 text-xs">
                <div className="min-w-0">
                  <div className="font-medium text-slate-900 dark:text-white truncate">
                    {s.userAgent} {s.current ? '· Current Browser' : ''}
                  </div>
                  <div className="text-slate-500 tabular-nums">
                    Last active: {new Date(s.lastSeenAt).toLocaleString()}
                  </div>
                </div>
                <span className="font-mono text-[11px] text-slate-500 shrink-0">{s.id}</span>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Neon Serverless PostgreSQL & Storage */}
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B111E] p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Database className="w-4 h-4 text-sky-400" />
            <h3 className="text-base font-semibold text-slate-900 dark:text-white">
              Database Storage &amp; Neon Serverless PostgreSQL
            </h3>
          </div>
          {dbStatus && (
            <span
              className={`inline-flex items-center gap-1.5 text-xs font-medium ${
                dbStatus.connected ? 'text-emerald-500' : 'text-amber-500'
              }`}
            >
              {dbStatus.connected ? (
                <CheckCircle2 className="w-4 h-4" />
              ) : (
                <XCircle className="w-4 h-4" />
              )}
              <span>
                {dbStatus.connected
                  ? `Neon Connected (${dbStatus.latencyMs ?? 0} ms)`
                  : dbStatus.activeStorage === 'on-device-private-vault'
                    ? 'On-Device Private Vault Active (Browser Local)'
                    : dbStatus.configured
                      ? 'Configured (Connection Error)'
                      : 'Local SQLite Active (Neon DATABASE_URL Not Set)'}
              </span>
            </span>
          )}
        </div>

        <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
          {dbStatus?.activeStorage === 'on-device-private-vault'
            ? 'In standalone & downloaded web mode, all conversations, files, notebooks, projects, and memories stay strictly inside your personal browser storage on this device—never mixed with any other user.'
            : 'STRANGE 11 always runs reliably on local persistent SQLite. When server DATABASE_URL points to a Neon Serverless PostgreSQL database, usage records and workspace backups can be migrated and synced securely without exposing credentials to the browser.'}
        </p>

        {dbStatus?.error && (
          <div className="rounded-lg border border-red-500/40 bg-red-950/50 p-3 text-xs text-red-200">
            {dbStatus.error}
          </div>
        )}

        {dbStatus && dbStatus.connected ? (
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
            <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#05070B] p-3">
              <div className="text-slate-500">PostgreSQL Database</div>
              <div className="font-mono font-medium text-slate-900 dark:text-white mt-0.5 truncate">
                {dbStatus.dbName || 'neondb'}
              </div>
            </div>
            <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#05070B] p-3">
              <div className="text-slate-500">Tables Verified</div>
              <div className="font-semibold text-slate-900 dark:text-white mt-0.5 tabular-nums">
                {dbStatus.tablesFound.length} / {dbStatus.expectedTables.length}
              </div>
            </div>
            <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#05070B] p-3">
              <div className="text-slate-500">Applied Migrations</div>
              <div className="font-mono text-slate-900 dark:text-white mt-0.5 truncate">
                {dbStatus.migrationsApplied.join(', ') || 'None yet'}
              </div>
            </div>
          </div>
        ) : dbStatus ? (
          <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#05070B] p-4 space-y-1.5">
            <div className="text-xs font-semibold text-slate-700 dark:text-slate-200">
              Neon Setup Checklist
            </div>
            <ol className="list-decimal list-inside space-y-1 text-xs text-slate-600 dark:text-slate-400">
              {dbStatus.setupSteps.map((step, idx) => (
                <li key={idx}>{step}</li>
              ))}
            </ol>
          </div>
        ) : null}

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            disabled={dbBusy}
            onClick={() => void loadDbStatus()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-2 text-xs font-medium hover:border-sky-500 cursor-pointer whitespace-nowrap"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Check Status</span>
          </button>

          <button
            type="button"
            disabled={dbBusy || !dbStatus?.configured}
            onClick={() => void handleMigrateNeon()}
            className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-500 disabled:opacity-40 cursor-pointer whitespace-nowrap"
          >
            <Database className="w-3.5 h-3.5" />
            <span>Migrate Neon Schema</span>
          </button>

          <button
            type="button"
            disabled={dbBusy || !dbStatus?.configured}
            onClick={() => void handleSyncNeon()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-sky-500/40 bg-sky-500/10 px-3.5 py-2 text-xs font-semibold text-sky-600 dark:text-sky-300 hover:bg-sky-500/20 disabled:opacity-40 cursor-pointer whitespace-nowrap"
          >
            <span>Sync Workspace to Neon</span>
          </button>

          {dbMessage && <span className="text-xs text-emerald-500">{dbMessage}</span>}
        </div>
      </section>

      {/* Export, Archive & Start Fresh */}
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B111E] p-6 space-y-4">
        <div>
          <h3 className="text-base font-semibold text-slate-900 dark:text-white">
            Personal Data Archive &amp; Reset
          </h3>
          <p className="text-xs text-slate-600 dark:text-slate-400 mt-1">
            Download a portable <code className="font-mono">.ZIP</code> bundle containing all your personal chats, files, notebooks, projects, and memories, or restore a saved backup on any device.
          </p>
        </div>

        <input
          ref={restoreInputRef}
          type="file"
          accept=".zip,.json"
          className="hidden"
          onChange={(e) => void handleRestoreArchive(e)}
        />

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            disabled={archiveBusy}
            onClick={() => void handleDownloadPersonalZip()}
            className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-500 disabled:opacity-50 cursor-pointer whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5" />
            <span>{archiveBusy ? 'Packaging...' : 'Download All My Files & Data (.ZIP)'}</span>
          </button>

          {isStaticModeWithoutBackend(user) && (
            <button
              type="button"
              disabled={archiveBusy}
              onClick={() => restoreInputRef.current?.click()}
              className="inline-flex items-center gap-2 rounded-lg border border-slate-300 dark:border-slate-700 px-4 py-2 text-xs font-medium hover:border-sky-500 cursor-pointer whitespace-nowrap shrink-0"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>Restore Backup (.ZIP / .JSON)</span>
            </button>
          )}

          <button
            type="button"
            onClick={() =>
              void apiDownloadBlob('/api/auth/export-account', {}, 'strange11-workspace-export.json')
            }
            className="inline-flex items-center gap-2 rounded-lg border border-slate-300 dark:border-slate-700 px-4 py-2 text-xs font-medium hover:border-sky-500 cursor-pointer whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export JSON Backup</span>
          </button>

          {!confirmDelete ? (
            <button
              type="button"
              onClick={() => setConfirmDelete(true)}
              className="inline-flex items-center gap-2 rounded-lg border border-red-500/40 px-4 py-2 text-xs font-medium text-red-500 hover:bg-red-500/10 cursor-pointer whitespace-nowrap shrink-0"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Start Fresh / Delete Local Workspace</span>
            </button>
          ) : (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => void handleDeleteAccount()}
                className="rounded-lg bg-red-600 px-4 py-2 text-xs font-semibold text-white hover:bg-red-500 cursor-pointer"
              >
                Confirm Workspace Reset
              </button>
              <button
                type="button"
                onClick={() => setConfirmDelete(false)}
                className="rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-2 text-xs cursor-pointer"
              >
                Cancel
              </button>
            </div>
          )}
        </div>
        {archiveMsg && <div className="text-xs text-emerald-500">{archiveMsg}</div>}
      </section>
    </div>
  );
};
