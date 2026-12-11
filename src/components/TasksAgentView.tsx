import React, { useRef, useState } from 'react';
import {
  BookmarkPlus,
  Bot,
  Calendar,
  Check,
  CheckSquare,
  Pause,
  Play,
  RefreshCw,
  ShieldCheck,
  Square,
  Trash2,
  Wrench,
  XCircle,
} from 'lucide-react';
import type {
  AgentTask,
  AgentTaskStep,
  LanguageCode,
  NoteItem,
  ReminderItem,
  TodoItem,
} from '../types/strange';
import { apiJson } from '../utils/api';
import { ConfirmDialog } from './ConfirmDialog';
import { MarkdownRenderer } from './MarkdownRenderer';
import { ToolsHubView } from './ToolsHubView';

interface TasksAgentViewProps {
  language: LanguageCode;
  agentTasks: AgentTask[];
  notes: NoteItem[];
  todos: TodoItem[];
  reminders: ReminderItem[];
  onAgentTasksChange: (next: AgentTask[]) => void;
  onNotesChange: (next: NoteItem[]) => void;
  onTodosChange: (next: TodoItem[]) => void;
  onRemindersChange: (next: ReminderItem[]) => void;
}

export const TasksAgentView: React.FC<TasksAgentViewProps> = ({
  language,
  agentTasks,
  notes,
  todos,
  reminders,
  onAgentTasksChange,
  onNotesChange,
  onTodosChange,
  onRemindersChange,
}) => {
  const [subTab, setSubTab] = useState<'agent' | 'todos' | 'utilities'>('agent');
  const [goalInput, setGoalInput] = useState('');
  const [planning, setPlanning] = useState(false);
  const [runningTaskId, setRunningTaskId] = useState<string | null>(null);
  const [activeTaskId, setActiveTaskId] = useState<string | null>(agentTasks[0]?.id || null);
  const [error, setError] = useState<string | null>(null);
  const [todoTitle, setTodoTitle] = useState('');
  const [todoPriority, setTodoPriority] = useState<TodoItem['priority']>('medium');
  const [remTitle, setRemTitle] = useState('');
  const [remTime, setRemTime] = useState('');
  const [deleteTaskTarget, setDeleteTaskTarget] = useState<AgentTask | null>(null);

  const pauseFlagRef = useRef<Record<string, boolean>>({});
  const cancelFlagRef = useRef<Record<string, boolean>>({});

  const activeTask = agentTasks.find((t) => t.id === activeTaskId) || agentTasks[0] || null;

  const updateTask = (taskId: string, updater: (t: AgentTask) => AgentTask) => {
    onAgentTasksChange(agentTasks.map((t) => (t.id === taskId ? updater(t) : t)));
  };

  const handlePlanTask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!goalInput.trim()) return;
    setPlanning(true);
    setError(null);
    try {
      const res = await apiJson<{ steps: AgentTaskStep[] }>('/api/agent/plan', {
        method: 'POST',
        body: JSON.stringify({ goal: goalInput.trim() }),
      });
      const now = new Date().toISOString();
      const hasApprovalStep = res.steps.some((s) => s.requiresApproval && !s.approved);
      const task: AgentTask = {
        id: `agt_${Date.now()}`,
        goal: goalInput.trim(),
        status: hasApprovalStep ? 'awaiting_approval' : 'planned',
        createdAt: now,
        updatedAt: now,
        steps: res.steps,
        logs: [`[${new Date().toLocaleTimeString()}] Planned ${res.steps.length} execution steps.`],
      };
      onAgentTasksChange([task, ...agentTasks]);
      setActiveTaskId(task.id);
      setGoalInput('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Agent planning failed');
    } finally {
      setPlanning(false);
    }
  };

  const executeTaskSequence = async (taskSnapshot: AgentTask) => {
    const taskId = taskSnapshot.id;
    pauseFlagRef.current[taskId] = false;
    cancelFlagRef.current[taskId] = false;
    setRunningTaskId(taskId);
    setError(null);

    let workingSteps = [...taskSnapshot.steps];
    let workingLogs = [...taskSnapshot.logs, `[${new Date().toLocaleTimeString()}] Execution started.`];
    const priorOutputs: string[] = workingSteps
      .filter((s) => s.status === 'completed' && s.output)
      .map((s) => s.output || '');

    const syncState = (status: AgentTask['status'], finalOutput?: string) => {
      onAgentTasksChange(
        agentTasks.map((t) =>
          t.id === taskId
            ? {
                ...t,
                status,
                steps: workingSteps,
                logs: workingLogs,
                finalOutput: finalOutput ?? t.finalOutput,
                updatedAt: new Date().toISOString(),
              }
            : t
        )
      );
    };

    syncState('running');

    for (let i = 0; i < workingSteps.length; i++) {
      if (cancelFlagRef.current[taskId]) {
        workingSteps[i] = { ...workingSteps[i], status: 'cancelled' };
        workingLogs.push(`[${new Date().toLocaleTimeString()}] Task cancelled by operator.`);
        syncState('cancelled');
        setRunningTaskId(null);
        return;
      }

      if (pauseFlagRef.current[taskId]) {
        workingLogs.push(`[${new Date().toLocaleTimeString()}] Task paused at step ${i + 1}.`);
        syncState('paused');
        setRunningTaskId(null);
        return;
      }

      const step = workingSteps[i];
      if (step.status === 'completed') continue;

      if (step.requiresApproval && !step.approved) {
        workingSteps[i] = { ...step, status: 'awaiting_approval' };
        workingLogs.push(
          `[${new Date().toLocaleTimeString()}] Paused for approval before: ${step.title}`
        );
        syncState('awaiting_approval');
        setRunningTaskId(null);
        return;
      }

      workingSteps[i] = { ...step, status: 'running', error: undefined };
      workingLogs.push(`[${new Date().toLocaleTimeString()}] Running step ${i + 1}: ${step.title}`);
      syncState('running');

      try {
        const res = await apiJson<{ output: string }>('/api/agent/execute-step', {
          method: 'POST',
          body: JSON.stringify({
            goal: taskSnapshot.goal,
            step: {
              title: step.title,
              tool: step.tool,
              description: step.description,
            },
            priorOutputs,
          }),
        });
        priorOutputs.push(res.output);
        workingSteps[i] = { ...workingSteps[i], status: 'completed', output: res.output };
        workingLogs.push(`[${new Date().toLocaleTimeString()}] Completed step ${i + 1}.`);
      } catch (err) {
        const errMsg = err instanceof Error ? err.message : 'Step execution error';
        workingSteps[i] = { ...workingSteps[i], status: 'failed', error: errMsg };
        workingLogs.push(`[${new Date().toLocaleTimeString()}] Step ${i + 1} failed: ${errMsg}`);
        syncState('failed');
        setRunningTaskId(null);
        return;
      }
    }

    const compiled = workingSteps
      .map((s, idx) => `## Step ${idx + 1}: ${s.title}\n\n${s.output || ''}`)
      .join('\n\n---\n\n');
    workingLogs.push(`[${new Date().toLocaleTimeString()}] All steps completed.`);
    syncState('completed', compiled);
    setRunningTaskId(null);
  };

  return (
    <div className="flex h-full flex-col gap-4 p-5 overflow-hidden">
      {/* Sub-navigation */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 dark:border-slate-800/80 pb-3">
        <div>
          <h2 className="font-display text-xl font-semibold text-slate-900 dark:text-white">
            Tasks &amp; Automation Center
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Autonomous multi-step agent planning with approval gates, to-do scheduling, reminders, and utility tools.
          </p>
        </div>

        <div className="flex items-center gap-1.5">
          {[
            { id: 'agent', label: 'AI Multi-Step Agent', icon: <Bot className="h-3.5 w-3.5" /> },
            { id: 'todos', label: 'To-Do & Reminders', icon: <CheckSquare className="h-3.5 w-3.5" /> },
            { id: 'utilities', label: 'Notes & Smart Tools', icon: <Wrench className="h-3.5 w-3.5" /> },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setSubTab(tab.id as 'agent' | 'todos' | 'utilities')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
                subTab === tab.id
                  ? 'bg-blue-600 text-white'
                  : 'border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300'
              }`}
            >
              {tab.icon}
              <span>{tab.label}</span>
            </button>
          ))}
        </div>
      </div>

      {error && (
        <div className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-4 py-2 text-xs text-rose-400">
          {error}
        </div>
      )}

      {subTab === 'agent' && (
        <div className="flex flex-1 flex-col gap-4 min-h-0 overflow-hidden">
          <form onSubmit={handlePlanTask} className="flex flex-wrap items-center gap-2">
            <input
              type="text"
              value={goalInput}
              onChange={(e) => setGoalInput(e.target.value)}
              placeholder='e.g. "Research top game engines, compare their rendering pipelines, and prepare a report"'
              className="flex-1 min-w-[260px] rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0A0F1A] px-4 py-2.5 text-sm focus:border-cyan-500 focus:outline-none"
            />
            <button
              type="submit"
              disabled={planning || !goalInput.trim()}
              className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-5 py-2.5 text-sm font-medium text-white hover:bg-blue-500 disabled:opacity-50"
            >
              <Bot className="h-4 w-4" />
              <span>{planning ? 'Planning...' : 'Plan Task'}</span>
            </button>
          </form>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 flex-1 min-h-0">
            {/* Task History Rail */}
            <aside className="lg:col-span-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#080D18] overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800/60">
              {agentTasks.length === 0 ? (
                <p className="p-6 text-xs text-slate-500 text-center">
                  Enter a complex goal above to build an execution plan with approval controls.
                </p>
              ) : (
                agentTasks.map((t) => (
                  <div
                    key={t.id}
                    onClick={() => setActiveTaskId(t.id)}
                    className={`flex items-start justify-between gap-2 p-3.5 cursor-pointer ${
                      activeTask?.id === t.id
                        ? 'bg-blue-50 dark:bg-blue-950/35'
                        : 'hover:bg-slate-50 dark:hover:bg-slate-900/50'
                    }`}
                  >
                    <div className="min-w-0 flex-1">
                      <p className="line-clamp-2 text-xs font-medium text-slate-900 dark:text-slate-100">
                        {t.goal}
                      </p>
                      <p className="mt-1 text-[11px] text-cyan-500 capitalize">
                        {t.status.replace('_', ' ')} · {t.steps.filter((s) => s.status === 'completed').length}/{t.steps.length} steps
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setDeleteTaskTarget(t);
                      }}
                      aria-label="Delete task"
                      className="text-slate-400 hover:text-rose-500"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))
              )}
            </aside>

            {/* Active Agent Execution & Logs */}
            <div className="lg:col-span-8 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#080D18] p-5 overflow-y-auto space-y-4">
              {!activeTask ? (
                <p className="py-12 text-center text-xs text-slate-500">
                  Select a planned task to execute, pause, approve steps, or inspect logs.
                </p>
              ) : (
                <>
                  <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 dark:border-slate-800 pb-3">
                    <div className="min-w-0">
                      <h3 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                        {activeTask.goal}
                      </h3>
                      <p className="text-xs text-slate-500 capitalize mt-0.5">
                        Status: {activeTask.status.replace('_', ' ')}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {runningTaskId === activeTask.id ? (
                        <>
                          <button
                            type="button"
                            onClick={() => {
                              pauseFlagRef.current[activeTask.id] = true;
                            }}
                            className="inline-flex items-center gap-1 rounded-lg border border-amber-500/40 px-3 py-1.5 text-xs text-amber-400"
                          >
                            <Pause className="h-3.5 w-3.5" />
                            <span>Pause</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              cancelFlagRef.current[activeTask.id] = true;
                            }}
                            className="inline-flex items-center gap-1 rounded-lg bg-rose-600 px-3 py-1.5 text-xs text-white"
                          >
                            <Square className="h-3.5 w-3.5" />
                            <span>Cancel</span>
                          </button>
                        </>
                      ) : (
                        activeTask.status !== 'completed' && (
                          <button
                            type="button"
                            onClick={() => executeTaskSequence(activeTask)}
                            className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-blue-500"
                          >
                            {activeTask.status === 'failed' ? (
                              <RefreshCw className="h-3.5 w-3.5" />
                            ) : (
                              <Play className="h-3.5 w-3.5" />
                            )}
                            <span>
                              {activeTask.status === 'paused'
                                ? 'Resume Execution'
                                : activeTask.status === 'failed'
                                  ? 'Retry Failed Step'
                                  : 'Execute Plan'}
                            </span>
                          </button>
                        )
                      )}

                      {activeTask.finalOutput && (
                        <button
                          type="button"
                          onClick={() =>
                            onNotesChange([
                              {
                                id: `note_${Date.now()}`,
                                title: `Agent Report: ${activeTask.goal.slice(0, 50)}`,
                                content: activeTask.finalOutput || '',
                                tags: ['agent', 'automation'],
                                updatedAt: new Date().toISOString(),
                              },
                              ...notes,
                            ])
                          }
                          className="inline-flex items-center gap-1 rounded-lg bg-cyan-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-cyan-500"
                        >
                          <BookmarkPlus className="h-3.5 w-3.5" />
                          <span>Save Final Output</span>
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Step Checklist + Approval Gates */}
                  <div className="space-y-2.5">
                    {activeTask.steps.map((step, idx) => (
                      <div
                        key={step.id}
                        className="rounded-lg border border-slate-200 dark:border-slate-800 p-3 space-y-2"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <span className="font-mono text-xs text-slate-500">
                              #{idx + 1}
                            </span>
                            <span className="text-xs font-semibold text-slate-900 dark:text-white">
                              {step.title}
                            </span>
                            <span className="font-mono text-[11px] text-cyan-500">
                              [{step.tool}]
                            </span>
                          </div>

                          <div className="flex items-center gap-2">
                            {step.requiresApproval && !step.approved && (
                              <button
                                type="button"
                                onClick={() =>
                                  updateTask(activeTask.id, (t) => ({
                                    ...t,
                                    steps: t.steps.map((s) =>
                                      s.id === step.id
                                        ? { ...s, approved: true, status: 'pending' }
                                        : s
                                    ),
                                  }))
                                }
                                className="inline-flex items-center gap-1 rounded bg-emerald-600 px-2.5 py-1 text-[11px] font-medium text-white hover:bg-emerald-500"
                              >
                                <ShieldCheck className="h-3 w-3" />
                                <span>Approve Step</span>
                              </button>
                            )}
                            <span className="text-[11px] capitalize text-slate-500">
                              {step.status.replace('_', ' ')}
                            </span>
                          </div>
                        </div>

                        <p className="text-xs text-slate-500">{step.description}</p>

                        {step.error && (
                          <p className="flex items-center gap-1 text-xs text-rose-400">
                            <XCircle className="h-3.5 w-3.5" />
                            <span>{step.error}</span>
                          </p>
                        )}

                        {step.output && (
                          <div className="rounded bg-slate-50 dark:bg-[#050912] p-3 text-xs">
                            <MarkdownRenderer content={step.output} />
                          </div>
                        )}
                      </div>
                    ))}
                  </div>

                  {/* Execution Logs */}
                  <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-[#04070E] p-3 font-mono text-[11px] text-slate-400 space-y-1 max-h-36 overflow-y-auto">
                    {activeTask.logs.map((line, i) => (
                      <div key={i}>{line}</div>
                    ))}
                  </div>
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {subTab === 'todos' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 flex-1 overflow-y-auto">
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#080D18] p-5 space-y-4">
            <h3 className="font-display text-base font-semibold">To-Do Manager</h3>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!todoTitle.trim()) return;
                onTodosChange([
                  {
                    id: `todo_${Date.now()}`,
                    title: todoTitle.trim(),
                    priority: todoPriority,
                    completed: false,
                    createdAt: new Date().toISOString(),
                  },
                  ...todos,
                ]);
                setTodoTitle('');
              }}
              className="flex gap-2"
            >
              <input
                type="text"
                value={todoTitle}
                onChange={(e) => setTodoTitle(e.target.value)}
                placeholder="Add task..."
                className="flex-1 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#050912] px-3 py-2 text-xs"
              />
              <select
                value={todoPriority}
                onChange={(e) => setTodoPriority(e.target.value as TodoItem['priority'])}
                className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#050912] px-2 text-xs"
              >
                <option value="low">Low</option>
                <option value="medium">Medium</option>
                <option value="high">High</option>
              </select>
              <button
                type="submit"
                className="rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-medium text-white"
              >
                Add
              </button>
            </form>

            <div className="space-y-2">
              {todos.map((t) => (
                <div
                  key={t.id}
                  className="flex items-center justify-between gap-2 rounded-lg border border-slate-100 dark:border-slate-800 px-3 py-2 text-xs"
                >
                  <button
                    type="button"
                    onClick={() =>
                      onTodosChange(
                        todos.map((x) => (x.id === t.id ? { ...x, completed: !x.completed } : x))
                      )
                    }
                    className="flex items-center gap-2 text-left flex-1 min-w-0"
                  >
                    <Check
                      className={`h-3.5 w-3.5 ${
                        t.completed ? 'text-emerald-500' : 'text-slate-500'
                      }`}
                    />
                    <span className={t.completed ? 'line-through text-slate-500' : ''}>
                      {t.title}
                    </span>
                  </button>
                  <span className="uppercase text-[11px] text-slate-500">{t.priority}</span>
                  <button
                    type="button"
                    onClick={() => onTodosChange(todos.filter((x) => x.id !== t.id))}
                    className="text-slate-400 hover:text-rose-500"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#080D18] p-5 space-y-4">
            <h3 className="font-display text-base font-semibold">Reminders</h3>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!remTitle.trim() || !remTime) return;
                onRemindersChange([
                  {
                    id: `rem_${Date.now()}`,
                    title: remTitle.trim(),
                    datetime: new Date(remTime).toISOString(),
                    notified: false,
                  },
                  ...reminders,
                ]);
                setRemTitle('');
                setRemTime('');
              }}
              className="flex flex-wrap gap-2"
            >
              <input
                type="text"
                value={remTitle}
                onChange={(e) => setRemTitle(e.target.value)}
                placeholder="Reminder title..."
                className="flex-1 min-w-[140px] rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#050912] px-3 py-2 text-xs"
              />
              <input
                type="datetime-local"
                value={remTime}
                onChange={(e) => setRemTime(e.target.value)}
                className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#050912] px-2.5 py-2 text-xs"
              />
              <button
                type="submit"
                className="rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-medium text-white"
              >
                Schedule
              </button>
            </form>

            <div className="space-y-2">
              {reminders.map((r) => (
                <div
                  key={r.id}
                  className="flex items-center justify-between gap-2 rounded-lg border border-slate-100 dark:border-slate-800 px-3 py-2 text-xs"
                >
                  <div className="flex items-center gap-2">
                    <Calendar className="h-3.5 w-3.5 text-cyan-500" />
                    <span>{r.title}</span>
                  </div>
                  <span className="font-mono text-[11px] text-slate-500 tabular-nums">
                    {new Date(r.datetime).toLocaleString()}
                  </span>
                  <button
                    type="button"
                    onClick={() => onRemindersChange(reminders.filter((x) => x.id !== r.id))}
                    className="text-slate-400 hover:text-rose-500"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {subTab === 'utilities' && (
        <div className="flex-1 min-h-0 overflow-hidden rounded-xl border border-slate-200 dark:border-slate-800">
          <ToolsHubView
            language={language}
            notes={notes}
            todos={todos}
            reminders={reminders}
            onNotesChange={onNotesChange}
            onTodosChange={onTodosChange}
            onRemindersChange={onRemindersChange}
          />
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deleteTaskTarget)}
        title="Delete Agent Task"
        description={`Delete task "${deleteTaskTarget?.goal}" and its logs?`}
        confirmLabel="Delete Task"
        onConfirm={() => {
          if (deleteTaskTarget) {
            onAgentTasksChange(agentTasks.filter((t) => t.id !== deleteTaskTarget.id));
          }
          setDeleteTaskTarget(null);
        }}
        onCancel={() => setDeleteTaskTarget(null)}
      />
    </div>
  );
};
