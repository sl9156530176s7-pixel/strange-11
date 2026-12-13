import React, { useEffect, useState } from 'react';
import { Bot, CheckCircle2, Pause, Play, ShieldAlert, Trash2, XCircle } from 'lucide-react';
import { AgentRun, ProjectRecord } from '../../types/platform.ts';
import { apiFetch } from '../../services/apiClient.ts';
import { MarkdownRenderer } from '../MarkdownRenderer.tsx';

export const AIAgentsPage: React.FC = () => {
  const [runs, setRuns] = useState<AgentRun[]>([]);
  const [projects, setProjects] = useState<ProjectRecord[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [goal, setGoal] = useState('');
  const [projectId, setProjectId] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const loadAll = async () => {
    const [aRes, pRes] = await Promise.all([
      apiFetch<{ runs: AgentRun[] }>('/api/agents'),
      apiFetch<{ projects: ProjectRecord[] }>('/api/projects'),
    ]);
    setRuns(aRes.runs);
    setProjects(pRes.projects);
    if (!activeId && aRes.runs[0]) setActiveId(aRes.runs[0].id);
  };

  useEffect(() => {
    void loadAll();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const activeRun = runs.find((r) => r.id === activeId) || null;

  // Poll active run while running or planning
  useEffect(() => {
    if (!activeRun || (activeRun.status !== 'running' && activeRun.status !== 'planning')) return;
    const timer = window.setInterval(async () => {
      try {
        const res = await apiFetch<{ run: AgentRun }>(`/api/agents/${activeRun.id}`);
        setRuns((prev) => prev.map((r) => (r.id === res.run.id ? res.run : r)));
      } catch {
        // ignore transient poll
      }
    }, 1500);
    return () => window.clearInterval(timer);
  }, [activeRun]);

  const handleLaunch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!goal.trim() || submitting) return;
    setSubmitting(true);
    setError('');
    try {
      const res = await apiFetch<{ run: AgentRun }>('/api/agents', {
        method: 'POST',
        body: JSON.stringify({ goal: goal.trim(), projectId: projectId || null }),
      });
      setRuns((prev) => [res.run, ...prev]);
      setActiveId(res.run.id);
      setGoal('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to start agent.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleControl = async (
    id: string,
    action: 'pause' | 'resume' | 'cancel' | 'approve'
  ) => {
    const res = await apiFetch<{ run: AgentRun }>(`/api/agents/${id}/control`, {
      method: 'POST',
      body: JSON.stringify({ action }),
    });
    setRuns((prev) => prev.map((r) => (r.id === res.run.id ? res.run : r)));
  };

  const handleDelete = async (id: string) => {
    await apiFetch(`/api/agents/${id}`, { method: 'DELETE' });
    setRuns((prev) => prev.filter((r) => r.id !== id));
    if (activeId === id) setActiveId(null);
  };

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 py-8 space-y-6">
      <div>
        <h2 className="font-display text-2xl font-bold text-slate-900 dark:text-white">
          AI Agents
        </h2>
        <p className="text-sm text-slate-600 dark:text-slate-400">
          Autonomous step-by-step task orchestration with real tool selection, pause/resume/cancel controls, and user approval gates.
        </p>
      </div>

      <form
        onSubmit={(e) => void handleLaunch(e)}
        className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B111E] p-5 space-y-3"
      >
        <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
          <input
            type="text"
            value={goal}
            onChange={(e) => setGoal(e.target.value)}
            placeholder="Describe a multi-step goal (e.g. Research edge AI frameworks and prepare an architecture brief)..."
            className="md:col-span-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#05070B] px-3.5 py-2.5 text-sm"
          />
          <select
            value={projectId}
            onChange={(e) => setProjectId(e.target.value)}
            className="rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#05070B] px-3 py-2.5 text-xs"
          >
            <option value="">No Linked Project</option>
            {projects.map((p) => (
              <option key={p.id} value={p.id}>
                Save to: {p.name}
              </option>
            ))}
          </select>
        </div>

        <button
          type="submit"
          disabled={submitting || !goal.trim()}
          className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-5 py-2.5 text-xs font-semibold text-white hover:bg-blue-500 disabled:opacity-40 cursor-pointer"
        >
          <Bot className="w-4 h-4" />
          <span>{submitting ? 'Creating Execution Plan...' : 'Launch Agent Task'}</span>
        </button>

        {error && (
          <div className="rounded-lg border border-red-500/40 bg-red-950/50 p-3 text-xs text-red-200">
            {error}
          </div>
        )}
      </form>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B111E] p-4 space-y-2">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Agent Runs</h3>
          {runs.length === 0 ? (
            <div className="text-xs text-slate-500 py-8 text-center">No agent tasks launched yet.</div>
          ) : (
            <div className="space-y-1.5 max-h-[500px] overflow-y-auto">
              {runs.map((r) => (
                <div
                  key={r.id}
                  className={`flex items-start justify-between gap-2 rounded-lg p-2.5 text-xs ${
                    activeId === r.id
                      ? 'bg-sky-500/12 text-sky-600 dark:text-sky-300'
                      : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#10182A]'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => setActiveId(r.id)}
                    className="flex-1 text-left cursor-pointer"
                  >
                    <div className="font-medium line-clamp-2">{r.goal}</div>
                    <div className="text-[11px] text-slate-500 mt-1 capitalize">
                      Status: {r.status.replace('_', ' ')}
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleDelete(r.id)}
                    className="p-1 text-slate-400 hover:text-red-400 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="lg:col-span-8 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B111E] p-6 space-y-5">
          {activeRun ? (
            <>
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-200 dark:border-slate-800 pb-4">
                <div>
                  <div className="text-xs font-medium text-sky-500 capitalize">
                    Agent State: {activeRun.status.replace('_', ' ')}
                  </div>
                  <h3 className="text-base font-semibold text-slate-900 dark:text-white mt-1">
                    {activeRun.goal}
                  </h3>
                </div>

                <div className="flex items-center gap-2">
                  {activeRun.status === 'running' && (
                    <button
                      type="button"
                      onClick={() => void handleControl(activeRun.id, 'pause')}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-1.5 text-xs cursor-pointer"
                    >
                      <Pause className="w-3.5 h-3.5" />
                      <span>Pause</span>
                    </button>
                  )}
                  {activeRun.status === 'paused' && (
                    <button
                      type="button"
                      onClick={() => void handleControl(activeRun.id, 'resume')}
                      className="inline-flex items-center gap-1 rounded-lg bg-blue-600 px-3 py-1.5 text-xs text-white cursor-pointer"
                    >
                      <Play className="w-3.5 h-3.5" />
                      <span>Resume</span>
                    </button>
                  )}
                  {(activeRun.status === 'running' ||
                    activeRun.status === 'paused' ||
                    activeRun.status === 'awaiting_approval') && (
                    <button
                      type="button"
                      onClick={() => void handleControl(activeRun.id, 'cancel')}
                      className="inline-flex items-center gap-1 rounded-lg border border-red-500/40 px-3 py-1.5 text-xs text-red-400 cursor-pointer"
                    >
                      <XCircle className="w-3.5 h-3.5" />
                      <span>Cancel</span>
                    </button>
                  )}
                </div>
              </div>

              {activeRun.awaitingApproval && (
                <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-4 flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-start gap-2.5 text-xs text-amber-200">
                    <ShieldAlert className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                    <span>{activeRun.approvalPrompt}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleControl(activeRun.id, 'approve')}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-amber-500 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-amber-400 cursor-pointer"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>Approve & Complete</span>
                  </button>
                </div>
              )}

              {activeRun.errorMessage && (
                <div className="rounded-lg border border-red-500/40 bg-red-950/50 p-3 text-xs text-red-200">
                  {activeRun.errorMessage}
                </div>
              )}

              <div className="space-y-3">
                {activeRun.steps.map((step) => (
                  <div
                    key={step.id}
                    className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#05070B] p-4 space-y-2"
                  >
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-semibold text-slate-900 dark:text-white">
                        {step.index}. {step.title}
                      </span>
                      <span className="font-mono text-[11px] text-slate-500">
                        {step.tool} · {step.status}
                      </span>
                    </div>
                    {step.output && <MarkdownRenderer content={step.output} />}
                  </div>
                ))}
              </div>
            </>
          ) : (
            <div className="py-16 text-center text-sm text-slate-500">
              Launch an AI Agent task to observe live step planning and execution.
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
