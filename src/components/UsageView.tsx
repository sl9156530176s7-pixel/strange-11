import React, { useCallback, useEffect, useState } from 'react';
import { Activity, AlertCircle, Cpu, Database, RefreshCw, Zap } from 'lucide-react';
import type { UsageSummaryPayload } from '../types/strange';
import { apiJson, formatBytes } from '../utils/api';

export const UsageView: React.FC = () => {
  const [summary, setSummary] = useState<UsageSummaryPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadUsage = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await apiJson<UsageSummaryPayload>('/api/usage/summary');
      setSummary(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load usage summary');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadUsage();
  }, [loadUsage]);

  return (
    <div className="h-full overflow-y-auto p-6 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 dark:border-slate-800/80 pb-4">
        <div>
          <h2 className="font-display text-2xl font-semibold text-slate-900 dark:text-white">
            Usage &amp; Quotas
          </h2>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Session token accounting, latency metrics, workspace storage, and indicative API cost telemetry.
          </p>
        </div>

        <button
          type="button"
          onClick={() => void loadUsage()}
          disabled={loading}
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0A0F1A] px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:border-cyan-500/60"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>Refresh Telemetry</span>
        </button>
      </div>

      {error && (
        <div className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-xs text-rose-400">
          {error}
        </div>
      )}

      {summary && (
        <>
          {/* Summary Metric Cards */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#080D18] p-4">
              <div className="flex items-center justify-between text-xs text-slate-500">
                <span>AI Calls (Session)</span>
                <Activity className="h-4 w-4 text-cyan-500" />
              </div>
              <p className="mt-2 font-mono text-2xl font-semibold text-slate-900 dark:text-white tabular-nums">
                {summary.totals.totalCalls.toLocaleString()}
              </p>
            </div>

            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#080D18] p-4">
              <div className="flex items-center justify-between text-xs text-slate-500">
                <span>Tokens Processed</span>
                <Cpu className="h-4 w-4 text-cyan-500" />
              </div>
              <p className="mt-2 font-mono text-2xl font-semibold text-slate-900 dark:text-white tabular-nums">
                {summary.totals.totalTokens.toLocaleString()}
              </p>
            </div>

            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#080D18] p-4">
              <div className="flex items-center justify-between text-xs text-slate-500">
                <span>Indicative Cost (Est.)</span>
                <Zap className="h-4 w-4 text-cyan-500" />
              </div>
              <p className="mt-2 font-mono text-2xl font-semibold text-cyan-500 tabular-nums">
                ${summary.totals.estimatedCostUsd.toFixed(4)}
              </p>
            </div>

            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#080D18] p-4">
              <div className="flex items-center justify-between text-xs text-slate-500">
                <span>Workspace Storage</span>
                <Database className="h-4 w-4 text-cyan-500" />
              </div>
              <p className="mt-2 font-mono text-2xl font-semibold text-slate-900 dark:text-white tabular-nums">
                {formatBytes(summary.totals.storageBytes)}
              </p>
            </div>
          </div>

          {/* Transparent Billing & Rate-Limit Notices */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="rounded-xl border border-cyan-500/25 bg-cyan-500/5 p-4 text-xs text-slate-600 dark:text-slate-300 flex items-start gap-2.5">
              <AlertCircle className="h-4 w-4 text-cyan-500 shrink-0 mt-0.5" />
              <div>
                <p className="font-semibold text-slate-900 dark:text-white">
                  Cost &amp; Token Accounting Notice
                </p>
                <p className="mt-1 leading-relaxed">{summary.costDisclaimer}</p>
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#080D18] p-4 text-xs text-slate-600 dark:text-slate-300">
              <p className="font-semibold text-slate-900 dark:text-white">
                Server Rate Limits &amp; Health
              </p>
              <p className="mt-1 leading-relaxed">{summary.limitsNote}</p>
              <p className="mt-1.5 font-mono text-[11px] text-amber-500 tabular-nums">
                Provider 429 / Rate-limit hits this session: {summary.totals.rateLimitHits}
              </p>
            </div>
          </div>

          {/* Per-Model Breakdown Table */}
          <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#080D18] overflow-hidden">
            <div className="border-b border-slate-200 dark:border-slate-800 px-5 py-3">
              <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
                Model Usage Breakdown
              </h3>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#050912] text-slate-500">
                  <tr>
                    <th className="px-4 py-2.5 font-medium">Model ID</th>
                    <th className="px-4 py-2.5 font-medium">Calls</th>
                    <th className="px-4 py-2.5 font-medium">OK / Fall / Err</th>
                    <th className="px-4 py-2.5 font-medium">Avg Latency</th>
                    <th className="px-4 py-2.5 font-medium">Prompt / Comp Tokens</th>
                    <th className="px-4 py-2.5 font-medium">Est. Cost</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70 font-mono tabular-nums">
                  {summary.stats.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="px-4 py-6 text-center text-slate-500 font-sans">
                        No model requests recorded yet in this server uptime session.
                      </td>
                    </tr>
                  ) : (
                    summary.stats.map((st) => (
                      <tr key={st.modelId} className="hover:bg-slate-50 dark:hover:bg-slate-900/40">
                        <td className="px-4 py-2.5 font-semibold text-slate-900 dark:text-slate-100">
                          {st.modelId}
                        </td>
                        <td className="px-4 py-2.5">{st.totalCalls}</td>
                        <td className="px-4 py-2.5">
                          <span className="text-emerald-500">{st.successCount}</span> /{' '}
                          <span className="text-amber-500">{st.fallbackCount}</span> /{' '}
                          <span className="text-rose-500">{st.errorCount}</span>
                        </td>
                        <td className="px-4 py-2.5">{st.avgLatencyMs} ms</td>
                        <td className="px-4 py-2.5">
                          {(st.promptTokens || 0).toLocaleString()} /{' '}
                          {(st.candidatesTokens || 0).toLocaleString()}
                        </td>
                        <td className="px-4 py-2.5 text-cyan-500">
                          ${(st.estimatedCostUsd || 0).toFixed(4)}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </section>

          {/* Recent Requests Ledger */}
          <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#080D18] overflow-hidden">
            <div className="border-b border-slate-200 dark:border-slate-800 px-5 py-3">
              <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
                Recent Call Ledger (Latest {summary.recentEntries.length})
              </h3>
            </div>
            <div className="overflow-x-auto max-h-80">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#050912] text-slate-500">
                  <tr>
                    <th className="px-4 py-2 font-medium">Time</th>
                    <th className="px-4 py-2 font-medium">Model</th>
                    <th className="px-4 py-2 font-medium">Endpoint</th>
                    <th className="px-4 py-2 font-medium">Status</th>
                    <th className="px-4 py-2 font-medium">Latency</th>
                    <th className="px-4 py-2 font-medium">Tokens</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70 font-mono tabular-nums">
                  {summary.recentEntries.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="px-4 py-6 text-center text-slate-500 font-sans">
                        Send a chat message or run an AI tool to inspect real-time ledger entries.
                      </td>
                    </tr>
                  ) : (
                    summary.recentEntries.map((entry) => (
                      <tr key={entry.id}>
                        <td className="px-4 py-2 text-slate-500">
                          {new Date(entry.timestamp).toLocaleTimeString()}
                        </td>
                        <td className="px-4 py-2 text-slate-900 dark:text-slate-100">
                          {entry.modelId}
                        </td>
                        <td className="px-4 py-2 text-slate-500">{entry.endpoint}</td>
                        <td className="px-4 py-2">
                          <span
                            className={
                              entry.outcome === 'success'
                                ? 'text-emerald-500'
                                : entry.outcome === 'fallback'
                                  ? 'text-amber-500'
                                  : 'text-rose-500'
                            }
                          >
                            {entry.outcome}
                          </span>
                        </td>
                        <td className="px-4 py-2">{entry.latencyMs} ms</td>
                        <td className="px-4 py-2">
                          {entry.totalTokens}{' '}
                          {entry.tokensEstimated ? (
                            <span className="text-[10px] text-slate-500">(est.)</span>
                          ) : null}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}
    </div>
  );
};
