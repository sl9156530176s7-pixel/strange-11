import { Type } from '@google/genai';
import { getDb, newId, nowIso } from '../db/sqlite.ts';
import { generateTextCompletion } from '../ai/router.ts';
import { runLiveResearch } from './researchService.ts';

export interface AgentStep {
  id: string;
  index: number;
  title: string;
  tool: 'analyze_goal' | 'web_research' | 'file_inspect' | 'code_synthesis' | 'publish_report';
  status: 'pending' | 'running' | 'awaiting_approval' | 'completed' | 'failed' | 'cancelled';
  requiresApproval: boolean;
  output: string;
}

export interface AgentRunRecord {
  id: string;
  projectId: string | null;
  goal: string;
  status: 'planning' | 'running' | 'paused' | 'awaiting_approval' | 'completed' | 'failed' | 'cancelled';
  steps: AgentStep[];
  awaitingApproval: boolean;
  approvalPrompt: string;
  finalOutput: string;
  errorMessage: string;
  createdAt: string;
  updatedAt: string;
}

function mapAgentRow(row: Record<string, unknown>): AgentRunRecord {
  return {
    id: String(row.id),
    projectId: row.project_id ? String(row.project_id) : null,
    goal: String(row.goal),
    status: String(row.status) as AgentRunRecord['status'],
    steps: JSON.parse(String(row.steps_json || '[]')) as AgentStep[],
    awaitingApproval: Number(row.awaiting_approval || 0) === 1,
    approvalPrompt: String(row.approval_prompt || ''),
    finalOutput: String(row.final_output || ''),
    errorMessage: String(row.error_message || ''),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

export function listAgentRuns(userId: string): AgentRunRecord[] {
  const db = getDb();
  const rows = db.prepare('SELECT * FROM agent_runs WHERE user_id = ? ORDER BY updated_at DESC').all(userId) as Array<Record<string, unknown>>;
  return rows.map(mapAgentRow);
}

export function getAgentRun(userId: string, runId: string): AgentRunRecord | null {
  const db = getDb();
  const row = db.prepare('SELECT * FROM agent_runs WHERE id = ? AND user_id = ?').get(runId, userId) as Record<string, unknown> | undefined;
  return row ? mapAgentRow(row) : null;
}

function saveAgentRunState(userId: string, run: AgentRunRecord): void {
  const db = getDb();
  db.prepare(`
    UPDATE agent_runs
    SET status = ?, steps_json = ?, awaiting_approval = ?, approval_prompt = ?, final_output = ?, error_message = ?, updated_at = ?
    WHERE id = ? AND user_id = ?
  `).run(
    run.status,
    JSON.stringify(run.steps),
    run.awaitingApproval ? 1 : 0,
    run.approvalPrompt,
    run.finalOutput,
    run.errorMessage,
    nowIso(),
    run.id,
    userId
  );
}

export async function createAgentRun(options: {
  userId: string;
  goal: string;
  projectId?: string | null;
}): Promise<AgentRunRecord> {
  const db = getDb();
  const id = newId('agt');
  const now = nowIso();

  // Check available project files to inform planning
  const userFiles = db.prepare('SELECT id, original_name FROM files WHERE user_id = ? ORDER BY created_at DESC LIMIT 8').all(options.userId) as Array<{ id: string; original_name: string }>;
  const fileContext = userFiles.length > 0 ? userFiles.map((f) => f.original_name).join(', ') : 'None uploaded';

  let plannedSteps: Array<{ title: string; tool: AgentStep['tool']; requiresApproval?: boolean }> = [];
  try {
    const planRes = await generateTextCompletion({
      userId: options.userId,
      feature: 'agents',
      mode: 'reasoning',
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.ARRAY,
        items: {
          type: Type.OBJECT,
          properties: {
            title: { type: Type.STRING },
            tool: { type: Type.STRING },
            requiresApproval: { type: Type.BOOLEAN },
          },
          required: ['title', 'tool', 'requiresApproval'],
        },
      },
      messages: [
        {
          role: 'user',
          content: `Break this task into 3 to 4 concrete execution steps as a JSON array of objects with keys "title", "tool" (one of: analyze_goal, web_research, file_inspect, code_synthesis, publish_report), and "requiresApproval".
Mark the final "publish_report" step as requiresApproval: true.
Available uploaded user files: ${fileContext}
Goal: ${options.goal}`,
        },
      ],
    });
    const jsonMatch = planRes.text.match(/\[[\s\S]*\]/);
    if (jsonMatch) {
      const parsed = JSON.parse(jsonMatch[0]) as Array<{ title?: string; tool?: string; requiresApproval?: boolean }>;
      plannedSteps = parsed.slice(0, 5).map((p, idx) => {
        const validTools: AgentStep['tool'][] = ['analyze_goal', 'web_research', 'file_inspect', 'code_synthesis', 'publish_report'];
        const tool = validTools.includes(p.tool as AgentStep['tool']) ? (p.tool as AgentStep['tool']) : 'analyze_goal';
        return {
          title: String(p.title || `Step ${idx + 1}`).slice(0, 120),
          tool,
          requiresApproval: Boolean(p.requiresApproval) || tool === 'publish_report',
        };
      });
    }
  } catch {
    // Fallback deterministic structure if AI plan parsing fails, preserving clear step tools
  }

  if (plannedSteps.length === 0) {
    plannedSteps = [
      { title: 'Analyze objective & constraints', tool: 'analyze_goal', requiresApproval: false },
      { title: 'Gather grounded evidence & context', tool: 'web_research', requiresApproval: false },
      { title: 'Synthesize solution & save final deliverable', tool: 'publish_report', requiresApproval: true },
    ];
  }

  const steps: AgentStep[] = plannedSteps.map((s, idx) => ({
    id: newId('step'),
    index: idx + 1,
    title: s.title,
    tool: s.tool,
    status: 'pending',
    requiresApproval: Boolean(s.requiresApproval),
    output: '',
  }));

  db.prepare(`
    INSERT INTO agent_runs (id, user_id, project_id, goal, status, steps_json, awaiting_approval, approval_prompt, final_output, error_message, created_at, updated_at)
    VALUES (?, ?, ?, ?, 'running', ?, 0, '', '', '', ?, ?)
  `).run(id, options.userId, options.projectId || null, options.goal.trim(), JSON.stringify(steps), now, now);

  const created = getAgentRun(options.userId, id)!;
  void advanceAgentRun(options.userId, id);
  return created;
}

const activeAgentExecutions = new Set<string>();

export async function advanceAgentRun(userId: string, runId: string, approvedStepId?: string): Promise<AgentRunRecord | null> {
  if (activeAgentExecutions.has(runId)) {
    return getAgentRun(userId, runId);
  }
  activeAgentExecutions.add(runId);

  try {
    while (true) {
      const run = getAgentRun(userId, runId);
      if (!run) return null;
      if (run.status === 'paused' || run.status === 'cancelled' || run.status === 'completed' || run.status === 'failed') {
        return run;
      }

      const nextStep = run.steps.find((s) => s.status === 'pending' || s.status === 'awaiting_approval');
      if (!nextStep) {
        run.status = 'completed';
        run.awaitingApproval = false;
        run.approvalPrompt = '';
        saveAgentRunState(userId, run);
        return run;
      }

      if (nextStep.requiresApproval && approvedStepId !== nextStep.id && nextStep.status !== 'running') {
        nextStep.status = 'awaiting_approval';
        run.status = 'awaiting_approval';
        run.awaitingApproval = true;
        run.approvalPrompt = `Approve step "${nextStep.title}" to finalize and save the deliverable to your workspace?`;
        saveAgentRunState(userId, run);
        return run;
      }

      // Clear approval flag if approved
      approvedStepId = undefined;
      nextStep.status = 'running';
      run.status = 'running';
      run.awaitingApproval = false;
      run.approvalPrompt = '';
      saveAgentRunState(userId, run);

      const priorOutputs = run.steps
        .filter((s) => s.status === 'completed' && s.output)
        .map((s) => `## ${s.title}\n${s.output}`)
        .join('\n\n');

      try {
        let stepOutput = '';
        if (nextStep.tool === 'web_research') {
          const research = await runLiveResearch({
            query: `${run.goal} — focus on: ${nextStep.title}`,
            mode: 'standard',
          });
          const links = research.sources.map((s) => `- [${s.title}](${s.uri})`).join('\n');
          stepOutput = `${research.summary}${links ? `\n\nSources:\n${links}` : ''}`;
        } else if (nextStep.tool === 'file_inspect') {
          const db = getDb();
          const files = db.prepare('SELECT original_name, extracted_text FROM files WHERE user_id = ? ORDER BY created_at DESC LIMIT 3').all(userId) as Array<{ original_name: string; extracted_text: string }>;
          const snippet = files.length > 0
            ? files.map((f) => `[File: ${f.original_name}]\n${f.extracted_text.slice(0, 3500)}`).join('\n\n')
            : 'No files uploaded in user workspace.';
          const res = await generateTextCompletion({
            userId,
            feature: 'agents',
            mode: 'document',
            messages: [{ role: 'user', content: `Goal: ${run.goal}\nStep: ${nextStep.title}\n\nWorkspace Files:\n${snippet}` }],
          });
          stepOutput = res.text;
        } else {
          const res = await generateTextCompletion({
            userId,
            feature: 'agents',
            mode: nextStep.tool === 'code_synthesis' ? 'coding' : 'reasoning',
            messages: [
              {
                role: 'user',
                content: `Goal: ${run.goal}\nCurrent Step (${nextStep.tool}): ${nextStep.title}\n\nPrior Completed Steps:\n${priorOutputs || 'None'}\n\nProduce a thorough, real deliverable for this step.`,
              },
            ],
          });
          stepOutput = res.text;
        }

        // Re-check DB in case user paused or cancelled while step was executing
        const latest = getAgentRun(userId, runId);
        if (!latest || latest.status === 'cancelled') return latest;

        const targetStep = latest.steps.find((s) => s.id === nextStep.id);
        if (targetStep) {
          targetStep.status = 'completed';
          targetStep.output = stepOutput;
        }

        if (nextStep.tool === 'publish_report' || !latest.steps.some((s) => s.status === 'pending' || s.status === 'awaiting_approval')) {
          latest.finalOutput = stepOutput;
          if (latest.projectId) {
            const db = getDb();
            const proj = db.prepare('SELECT saved_outputs_json FROM projects WHERE id = ? AND user_id = ?').get(latest.projectId, userId) as { saved_outputs_json?: string } | undefined;
            if (proj) {
              const outputs = JSON.parse(proj.saved_outputs_json || '[]') as Array<Record<string, unknown>>;
              outputs.unshift({
                id: newId('out'),
                title: `Agent Output: ${latest.goal.slice(0, 60)}`,
                content: stepOutput,
                createdAt: nowIso(),
              });
              db.prepare('UPDATE projects SET saved_outputs_json = ?, updated_at = ? WHERE id = ? AND user_id = ?').run(
                JSON.stringify(outputs.slice(0, 30)),
                nowIso(),
                latest.projectId,
                userId
              );
            }
          }
        }

        if (latest.status === 'paused') {
          saveAgentRunState(userId, latest);
          return latest;
        }

        saveAgentRunState(userId, latest);
      } catch (err) {
        const latest = getAgentRun(userId, runId);
        if (latest) {
          const targetStep = latest.steps.find((s) => s.id === nextStep.id);
          if (targetStep) targetStep.status = 'failed';
          latest.status = 'failed';
          latest.errorMessage = err instanceof Error ? err.message : String(err);
          saveAgentRunState(userId, latest);
          return latest;
        }
        return null;
      }
    }
  } finally {
    activeAgentExecutions.delete(runId);
  }
}

export function controlAgentRun(
  userId: string,
  runId: string,
  action: 'pause' | 'resume' | 'cancel' | 'approve'
): AgentRunRecord | null {
  const run = getAgentRun(userId, runId);
  if (!run) return null;

  if (action === 'pause') {
    if (run.status === 'running') {
      run.status = 'paused';
      saveAgentRunState(userId, run);
    }
    return run;
  }

  if (action === 'cancel') {
    run.status = 'cancelled';
    run.awaitingApproval = false;
    run.steps = run.steps.map((s) => (s.status === 'pending' || s.status === 'running' || s.status === 'awaiting_approval' ? { ...s, status: 'cancelled' } : s));
    saveAgentRunState(userId, run);
    return run;
  }

  if (action === 'resume') {
    if (run.status === 'paused') {
      run.status = 'running';
      saveAgentRunState(userId, run);
      void advanceAgentRun(userId, runId);
    }
    return getAgentRun(userId, runId);
  }

  if (action === 'approve') {
    const waiting = run.steps.find((s) => s.status === 'awaiting_approval');
    if (waiting) {
      run.status = 'running';
      run.awaitingApproval = false;
      run.approvalPrompt = '';
      saveAgentRunState(userId, run);
      void advanceAgentRun(userId, runId, waiting.id);
    }
    return getAgentRun(userId, runId);
  }

  return run;
}
