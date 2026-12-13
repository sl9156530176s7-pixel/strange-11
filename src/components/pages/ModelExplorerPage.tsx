import React, { useEffect, useState } from 'react';
import { Activity, CheckCircle2, Play, XCircle } from 'lucide-react';
import { ModelInfo, ProviderStatus } from '../../types/platform.ts';
import { apiFetch } from '../../services/apiClient.ts';

interface UsageSummaryData {
  totalRequests: number;
  totalEstimatedTokens: number;
  avgLatencyMs: number;
  byModel: Array<{ model: string; provider: string; requests: number; estimatedTokens: number }>;
  byFeature: Array<{ feature: string; requests: number; estimatedTokens: number }>;
}

export const ModelExplorerPage: React.FC = () => {
  const [providers, setProviders] = useState<ProviderStatus[]>([]);
  const [models, setModels] = useState<ModelInfo[]>([]);
  const [usage, setUsage] = useState<UsageSummaryData | null>(null);
  const [selectedModel, setSelectedModel] = useState('gemini-4-hydrogen');
  const [testPrompt, setTestPrompt] = useState('Explain the difference between threads and async event loops in two sentences.');
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<{
    modelUsed: string;
    providerUsed: string;
    latencyMs: number;
    text: string;
  } | null>(null);
  const [testError, setTestError] = useState('');

  const loadData = async () => {
    const [mRes, uRes] = await Promise.all([
      apiFetch<{ providers: ProviderStatus[]; models: ModelInfo[] }>('/api/models'),
      apiFetch<{ usage: UsageSummaryData }>('/api/usage').catch(() => ({ usage: null })),
    ]);
    setProviders(mRes.providers);
    setModels(mRes.models);
    if (uRes.usage) setUsage(uRes.usage);
    const firstConfigured = mRes.models.find((m) => m.configured && !m.supportsImageGen && !m.supportsSpeech);
    if (firstConfigured) setSelectedModel(firstConfigured.id);
  };

  useEffect(() => {
    void loadData();
  }, []);

  const handleRunProbe = async (e: React.FormEvent) => {
    e.preventDefault();
    setTesting(true);
    setTestError('');
    setTestResult(null);
    try {
      const res = await apiFetch<{
        modelUsed: string;
        providerUsed: string;
        latencyMs: number;
        text: string;
      }>('/api/models/test', {
        method: 'POST',
        body: JSON.stringify({ model: selectedModel, prompt: testPrompt }),
      });
      setTestResult(res);
      const uRes = await apiFetch<{ usage: UsageSummaryData }>('/api/usage').catch(() => null);
      if (uRes?.usage) setUsage(uRes.usage);
    } catch (err) {
      setTestError(err instanceof Error ? err.message : 'Model test failed.');
    } finally {
      setTesting(false);
    }
  };

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 py-8 space-y-8">
      <div>
        <h2 className="font-display text-2xl font-bold text-slate-900 dark:text-white">
          Multi-Provider AI Engine
        </h2>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
          Real connection status of server-configured AI providers, live verification, and workspace token/latency telemetry.
        </p>
      </div>

      {/* Providers */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {providers.map((p) => (
          <div
            key={p.id}
            className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B111E] p-5 space-y-3"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold text-slate-900 dark:text-white">{p.name}</h3>
              <span
                className={`inline-flex items-center gap-1.5 text-xs font-medium ${
                  p.configured ? 'text-emerald-500' : 'text-slate-500'
                }`}
              >
                {p.configured ? <CheckCircle2 className="w-4 h-4" /> : <XCircle className="w-4 h-4" />}
                <span>{p.configured ? 'Connected' : 'Setup Required'}</span>
              </span>
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">{p.description}</p>
            <div className="text-[11px] font-mono text-slate-500">
              Server Env: {p.envHint}
            </div>
          </div>
        ))}
      </div>

      {/* Usage & Token Telemetry */}
      {usage && (
        <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B111E] p-5 space-y-4">
          <div className="flex items-center gap-2">
            <Activity className="w-4 h-4 text-sky-400" />
            <h3 className="text-base font-semibold text-slate-900 dark:text-white">
              Workspace Usage &amp; Latency Telemetry
            </h3>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#05070B] p-4">
              <div className="text-xs text-slate-500">Total AI Requests</div>
              <div className="mt-1 text-2xl font-bold text-slate-900 dark:text-white tabular-nums">
                {usage.totalRequests}
              </div>
            </div>
            <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#05070B] p-4">
              <div className="text-xs text-slate-500">Estimated Tokens Processed</div>
              <div className="mt-1 text-2xl font-bold text-slate-900 dark:text-white tabular-nums">
                {usage.totalEstimatedTokens.toLocaleString()}
              </div>
            </div>
            <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#05070B] p-4">
              <div className="text-xs text-slate-500">Average Latency</div>
              <div className="mt-1 text-2xl font-bold text-slate-900 dark:text-white tabular-nums">
                {usage.avgLatencyMs} ms
              </div>
            </div>
          </div>

          {(usage.byModel.length > 0 || usage.byFeature.length > 0) && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2">
              <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#05070B] p-4 space-y-2">
                <div className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                  Requests by Model
                </div>
                <div className="divide-y divide-slate-200 dark:divide-slate-800/80">
                  {usage.byModel.map((row) => (
                    <div key={`${row.provider}:${row.model}`} className="py-1.5 flex items-center justify-between text-xs">
                      <span className="font-mono text-slate-700 dark:text-slate-300 truncate">{row.model}</span>
                      <span className="text-slate-500 tabular-nums shrink-0">
                        {row.requests} req · {row.estimatedTokens.toLocaleString()} tok
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#05070B] p-4 space-y-2">
                <div className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                  Requests by Feature
                </div>
                <div className="divide-y divide-slate-200 dark:divide-slate-800/80">
                  {usage.byFeature.map((row) => (
                    <div key={row.feature} className="py-1.5 flex items-center justify-between text-xs">
                      <span className="text-slate-700 dark:text-slate-300 truncate">{row.feature}</span>
                      <span className="text-slate-500 tabular-nums shrink-0">
                        {row.requests} req · {row.estimatedTokens.toLocaleString()} tok
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}
        </section>
      )}

      {/* Live Model Probe */}
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B111E] p-5 space-y-4">
        <h3 className="text-base font-semibold text-slate-900 dark:text-white">
          Live Model Verification Bench
        </h3>
        <form onSubmit={(e) => void handleRunProbe(e)} className="space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <select
              value={selectedModel}
              onChange={(e) => setSelectedModel(e.target.value)}
              className="rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#05070B] px-3 py-2 text-xs text-slate-900 dark:text-white"
            >
              {models
                .filter((m) => !m.supportsImageGen && !m.supportsSpeech)
                .map((m) => (
                  <option key={m.id} value={m.id} disabled={!m.configured}>
                    {m.label} ({m.provider}) {m.configured ? '' : '— Unconfigured'}
                  </option>
                ))}
            </select>
            <input
              type="text"
              value={testPrompt}
              onChange={(e) => setTestPrompt(e.target.value)}
              className="sm:col-span-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#05070B] px-3 py-2 text-xs text-slate-900 dark:text-white"
            />
          </div>
          <button
            type="submit"
            disabled={testing}
            className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-500 disabled:opacity-50 cursor-pointer"
          >
            <Play className="w-3.5 h-3.5" />
            <span>{testing ? 'Testing...' : 'Run Live Model Check'}</span>
          </button>
        </form>

        {testError && (
          <div className="rounded-lg border border-red-500/40 bg-red-950/50 p-3 text-xs text-red-200">
            {testError}
          </div>
        )}

        {testResult && (
          <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#05070B] p-4 space-y-2">
            <div className="text-xs text-slate-500 tabular-nums">
              Model: <span className="font-mono text-sky-500">{testResult.modelUsed}</span> · Provider:{' '}
              {testResult.providerUsed} · Latency: {testResult.latencyMs} ms
            </div>
            <p className="text-sm text-slate-800 dark:text-slate-200">{testResult.text}</p>
          </div>
        )}
      </section>

      {/* Catalog Table */}
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B111E] overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800">
          <h3 className="text-base font-semibold text-slate-900 dark:text-white">Registered Models</h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-100 dark:bg-[#080C16] text-slate-500">
              <tr>
                <th className="px-4 py-3 font-medium">Model</th>
                <th className="px-4 py-3 font-medium">Provider</th>
                <th className="px-4 py-3 font-medium">Category</th>
                <th className="px-4 py-3 font-medium">Context</th>
                <th className="px-4 py-3 font-medium">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              {models.map((m) => (
                <tr key={m.id}>
                  <td className="px-4 py-3">
                    <div className="font-medium text-slate-900 dark:text-white">{m.label}</div>
                    <div className="text-[11px] font-mono text-slate-500">{m.id}</div>
                  </td>
                  <td className="px-4 py-3 uppercase text-slate-600 dark:text-slate-300">{m.provider}</td>
                  <td className="px-4 py-3 text-slate-600 dark:text-slate-300">{m.category}</td>
                  <td className="px-4 py-3 tabular-nums text-slate-600 dark:text-slate-300">{m.contextWindow}</td>
                  <td className="px-4 py-3">
                    <span className={m.configured ? 'text-emerald-500 font-medium' : 'text-slate-500'}>
                      {m.configured ? 'Available' : 'Key Required'}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
};

