import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Cpu,
  Download,
  Lock,
  RefreshCw,
  Server,
  ShieldCheck,
  Sliders,
} from 'lucide-react';
import type {
  AdminFeatureConfig,
  AuditLogEntry,
  ModelDescriptor,
  ServiceCapabilities,
  UsageSummaryPayload,
  WorkspaceTab,
} from '../types/strange';
import { apiFetch, apiJson, downloadBlob } from '../utils/api';

interface AdminOverviewResponse {
  version: string;
  product: string;
  creator: string;
  company: string;
  health: {
    ok: boolean;
    uptimeSec: number;
    memoryMb: number;
    nodeVersion: string;
    timestamp: string;
  };
  capabilities: ServiceCapabilities;
  models: ModelDescriptor[];
  usage: UsageSummaryPayload;
  workspaceTotals: {
    conversations: number;
    files: number;
    projects: number;
    knowledgeCollections: number;
  };
  recentErrors: Array<{ id: string; timestamp: string; source: string; message: string }>;
  auditLogs: AuditLogEntry[];
  adminConfig: AdminFeatureConfig;
}

interface AdminControlViewProps {
  onAdminConfigUpdated?: (next: AdminFeatureConfig) => void;
}

const TOGGLEABLE_TABS: Array<{ id: WorkspaceTab; label: string }> = [
  { id: 'voice', label: 'Voice Assistant' },
  { id: 'image_studio', label: 'AI Image Studio' },
  { id: 'research', label: 'AI Research' },
  { id: 'youtube', label: 'YouTube Intel' },
  { id: 'files', label: 'File Manager' },
  { id: 'documents', label: 'Document Intel' },
  { id: 'projects', label: 'STRANGE Workspace' },
  { id: 'creative', label: 'Creative Studio' },
  { id: 'data', label: 'Data Analysis' },
  { id: 'tasks', label: 'Tasks & Agent' },
];

export const AdminControlView: React.FC<AdminControlViewProps> = ({
  onAdminConfigUpdated,
}) => {
  const [data, setData] = useState<AdminOverviewResponse | null>(null);
  const [bannerInput, setBannerInput] = useState('');
  const [disabledTabs, setDisabledTabs] = useState<WorkspaceTab[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [downloadingSource, setDownloadingSource] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savedNotice, setSavedNotice] = useState('');

  const loadOverview = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiJson<AdminOverviewResponse>('/api/admin/overview');
      setData(res);
      setBannerInput(res.adminConfig.maintenanceBanner || '');
      setDisabledTabs(res.adminConfig.disabledTabs || []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Admin telemetry requires Owner unlock');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadOverview();
  }, [loadOverview]);

  const handleSaveConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setSavedNotice('');
    setError(null);
    try {
      const res = await apiJson<{ adminConfig: AdminFeatureConfig }>('/api/admin/config', {
        method: 'PATCH',
        body: JSON.stringify({
          maintenanceBanner: bannerInput.trim(),
          disabledTabs,
        }),
      });
      setSavedNotice('Platform configuration updated.');
      onAdminConfigUpdated?.(res.adminConfig);
      await loadOverview();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save admin configuration');
    } finally {
      setSaving(false);
    }
  };

  if (loading && !data) {
    return (
      <div className="p-8 text-xs text-cyan-400">Loading Owner Admin Control telemetry...</div>
    );
  }

  if (error && !data) {
    return (
      <div className="p-8">
        <div className="max-w-lg rounded-xl border border-amber-500/40 bg-amber-500/10 p-5 text-xs text-amber-300 flex items-start gap-3">
          <Lock className="h-4 w-4 shrink-0 mt-0.5" />
          <div>
            <p className="font-semibold text-white">Owner Authorization Required</p>
            <p className="mt-1">{error}</p>
          </div>
        </div>
      </div>
    );
  }

  if (!data) return null;

  return (
    <div className="h-full overflow-y-auto p-6 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 dark:border-slate-800/80 pb-4">
        <div>
          <p className="font-mono text-[11px] uppercase tracking-[0.2em] text-cyan-500">
            {data.company} · Owner-Only Admin Control
          </p>
          <h2 className="mt-1 font-display text-2xl font-semibold text-slate-900 dark:text-white">
            {data.product} Control Center
          </h2>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            Release v{data.version} · Founder &amp; Creator: {data.creator} · Aggregate diagnostics only (private user chats remain hidden)
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={downloadingSource}
            onClick={async () => {
              setDownloadingSource(true);
              setError(null);
              try {
                const resp = await apiFetch('/api/owner/source-bundle');
                if (!resp.ok) throw new Error('Unable to export source archive');
                const blob = await resp.blob();
                const cd = resp.headers.get('content-disposition') || '';
                const match = cd.match(/filename="([^"]+)"/);
                downloadBlob(match?.[1] || 'strange11-v3-source.zip', blob, 'application/zip');
              } catch (err) {
                setError(err instanceof Error ? err.message : 'Source archive download failed');
              } finally {
                setDownloadingSource(false);
              }
            }}
            className="inline-flex items-center gap-1.5 rounded-lg border border-cyan-500/40 bg-cyan-500/10 px-3.5 py-2 text-xs font-medium text-cyan-600 dark:text-cyan-300 hover:bg-cyan-500/20 disabled:opacity-50"
          >
            <Download className="h-3.5 w-3.5" />
            <span>{downloadingSource ? 'Packing...' : 'Export Source (.ZIP)'}</span>
          </button>

          <button
            type="button"
            onClick={() => void loadOverview()}
            disabled={loading}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0A0F1A] px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:border-cyan-500"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {/* System Health + Aggregate Workspace Counts */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#080D18] p-4">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Server Uptime</span>
            <Server className="h-4 w-4 text-emerald-500" />
          </div>
          <p className="mt-2 font-mono text-xl font-semibold text-slate-900 dark:text-white tabular-nums">
            {data.health.uptimeSec}s
          </p>
          <p className="mt-0.5 font-mono text-[11px] text-slate-500">
            {data.health.memoryMb} MB RSS · {data.health.nodeVersion}
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#080D18] p-4">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>AI Providers Ready</span>
            <Cpu className="h-4 w-4 text-cyan-500" />
          </div>
          <p className="mt-2 font-mono text-xl font-semibold text-slate-900 dark:text-white tabular-nums">
            {data.models.filter((m) => m.connected).length} / {data.models.length}
          </p>
          <p className="mt-0.5 text-[11px] text-slate-500">
            Gemini {data.capabilities.geminiConfigured ? 'Online' : 'Offline'}
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#080D18] p-4">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Workspace Counts</span>
            <CheckCircle2 className="h-4 w-4 text-cyan-500" />
          </div>
          <p className="mt-2 font-mono text-xl font-semibold text-slate-900 dark:text-white tabular-nums">
            {data.workspaceTotals.conversations} chats · {data.workspaceTotals.files} files
          </p>
          <p className="mt-0.5 font-mono text-[11px] text-slate-500 tabular-nums">
            {data.workspaceTotals.projects} projects · {data.workspaceTotals.knowledgeCollections} collections
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#080D18] p-4">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Error Buffer</span>
            <AlertTriangle className="h-4 w-4 text-amber-500" />
          </div>
          <p className="mt-2 font-mono text-xl font-semibold text-slate-900 dark:text-white tabular-nums">
            {data.recentErrors.length}
          </p>
          <p className="mt-0.5 text-[11px] text-slate-500">Recent runtime warnings</p>
        </div>
      </div>

      {/* Feature Controls & Provider Matrix */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <form
          onSubmit={handleSaveConfig}
          className="lg:col-span-6 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#080D18] p-5 space-y-4"
        >
          <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-2">
            <Sliders className="h-4 w-4 text-cyan-500" />
            <span>Platform Feature Controls</span>
          </h3>

          <div>
            <label className="block text-xs text-slate-500 mb-1.5">
              Global Maintenance / Status Banner (leave empty to hide)
            </label>
            <input
              type="text"
              maxLength={240}
              value={bannerInput}
              onChange={(e) => setBannerInput(e.target.value)}
              placeholder="e.g. Scheduled voice maintenance at 23:00 IST..."
              className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#050912] px-3 py-2 text-xs text-slate-900 dark:text-white focus:border-cyan-500 focus:outline-none"
            />
          </div>

          <div>
            <p className="text-xs text-slate-500 mb-2">Module Availability (uncheck to disable globally)</p>
            <div className="grid grid-cols-2 gap-1.5">
              {TOGGLEABLE_TABS.map((t) => {
                const enabled = !disabledTabs.includes(t.id);
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() =>
                      setDisabledTabs((prev) =>
                        enabled ? [...prev, t.id] : prev.filter((x) => x !== t.id)
                      )
                    }
                    className={`flex items-center justify-between rounded-lg border px-2.5 py-1.5 text-xs ${
                      enabled
                        ? 'border-cyan-500/40 bg-cyan-500/10 text-cyan-400'
                        : 'border-slate-200 dark:border-slate-800 text-slate-500'
                    }`}
                  >
                    <span className="truncate">{t.label}</span>
                    <span>{enabled ? 'Enabled' : 'Disabled'}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex items-center justify-between gap-2 pt-1">
            {savedNotice ? (
              <span className="text-xs text-emerald-500">{savedNotice}</span>
            ) : (
              <span />
            )}
            <button
              type="submit"
              disabled={saving}
              className="rounded-lg bg-blue-600 px-4 py-2 text-xs font-medium text-white hover:bg-blue-500 disabled:opacity-50"
            >
              {saving ? 'Saving...' : 'Apply Platform Config'}
            </button>
          </div>
        </form>

        <div className="lg:col-span-6 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#080D18] p-5 space-y-3">
          <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
            Provider &amp; Model Status Matrix
          </h3>
          <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
            {data.models.map((m) => (
              <div
                key={m.id}
                className="flex items-center justify-between gap-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#050912] px-3 py-2 text-xs"
              >
                <div className="min-w-0">
                  <p className="font-semibold text-slate-900 dark:text-slate-100 truncate">
                    {m.name}
                  </p>
                  <p className="text-[11px] text-slate-500">
                    {m.providerLabel} · {m.category} · {m.requiresEnvKey}
                  </p>
                </div>
                <span
                  className={`font-mono text-[11px] shrink-0 ${
                    m.connected ? 'text-emerald-500' : 'text-slate-500'
                  }`}
                >
                  {m.connected ? 'Connected' : 'Unconfigured'}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Audit Log & Error Logs */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#080D18] p-5 space-y-3">
          <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 text-cyan-500" />
            <span>Security &amp; Owner Audit Trail</span>
          </h3>
          <div className="space-y-2 max-h-64 overflow-y-auto text-xs">
            {data.auditLogs.length === 0 ? (
              <p className="text-slate-500">No security events logged yet.</p>
            ) : (
              data.auditLogs.map((log) => (
                <div
                  key={log.id}
                  className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#050912] p-2.5"
                >
                  <div className="flex items-center justify-between font-mono text-[11px] text-cyan-500">
                    <span>{log.action}</span>
                    <span className="text-slate-500">
                      {new Date(log.timestamp).toLocaleString()}
                    </span>
                  </div>
                  <p className="mt-1 text-slate-700 dark:text-slate-300">{log.detail}</p>
                </div>
              ))
            )}
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#080D18] p-5 space-y-3">
          <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 text-amber-500" />
            <span>Recent Server Errors</span>
          </h3>
          <div className="space-y-2 max-h-64 overflow-y-auto text-xs">
            {data.recentErrors.length === 0 ? (
              <p className="text-emerald-500">Zero runtime errors recorded in current buffer.</p>
            ) : (
              data.recentErrors.map((er) => (
                <div
                  key={er.id}
                  className="rounded-lg border border-rose-500/30 bg-rose-500/5 p-2.5"
                >
                  <div className="flex items-center justify-between font-mono text-[11px] text-rose-400">
                    <span>{er.source}</span>
                    <span>{new Date(er.timestamp).toLocaleTimeString()}</span>
                  </div>
                  <p className="mt-1 text-slate-700 dark:text-slate-300">{er.message}</p>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
