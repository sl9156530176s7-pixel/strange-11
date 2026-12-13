import { Router } from 'express';
import esbuild from 'esbuild';
import { getDb, newId, nowIso } from '../db/sqlite.ts';
import {
  getNeonDatabaseStatus,
  runNeonMigrations,
  syncSqliteWorkspaceToNeon,
} from '../db/neon.ts';
import { getUserUsageSummary } from '../services/usageService.ts';
import { createRateLimiter, requireAuth } from '../middleware/security.ts';
import { getModelCatalog, getProviderStatuses } from '../ai/providerRegistry.ts';
import { generateTextCompletion } from '../ai/router.ts';
import { AIProviderId } from '../ai/types.ts';

export const workspaceRouter = Router();
workspaceRouter.use(requireAuth);

const aiLimiter = createRateLimiter({ windowMs: 60_000, max: 40, keyPrefix: 'workspace-ai' });

// ==================== MODELS & PROVIDERS ====================
workspaceRouter.get('/models', (_req, res) => {
  res.json({
    providers: getProviderStatuses(),
    models: getModelCatalog(),
  });
});

workspaceRouter.post('/models/test', aiLimiter, async (req, res) => {
  try {
    const { provider, model, prompt } = req.body || {};
    const started = Date.now();
    const result = await generateTextCompletion({
      userId: req.authUser!.id,
      feature: 'model-probe',
      provider: (provider as AIProviderId | 'auto') || 'auto',
      model: typeof model === 'string' ? model : 'auto',
      mode: 'fast',
      messages: [
        {
          role: 'user',
          content: typeof prompt === 'string' && prompt.trim() ? prompt.trim() : 'Reply in one concise sentence confirming model readiness.',
        },
      ],
    });
    res.json({
      ok: true,
      latencyMs: Date.now() - started,
      modelUsed: result.modelUsed,
      providerUsed: result.providerUsed,
      text: result.text,
    });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Model probe failed.' });
  }
});

// ==================== USAGE ANALYTICS & NEON POSTGRESQL ====================
workspaceRouter.get('/usage', (req, res) => {
  res.json({ usage: getUserUsageSummary(req.authUser!.id) });
});

workspaceRouter.get('/system/database', async (_req, res) => {
  const status = await getNeonDatabaseStatus();
  res.json(status);
});

workspaceRouter.post('/system/database/migrate', async (_req, res) => {
  try {
    const migration = await runNeonMigrations();
    const status = await getNeonDatabaseStatus();
    res.json({ ok: true, migration, status });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Neon migration failed.' });
  }
});

workspaceRouter.post('/system/database/sync', async (req, res) => {
  try {
    const syncResult = await syncSqliteWorkspaceToNeon(req.authUser!.id);
    const status = await getNeonDatabaseStatus();
    res.json({ ok: true, ...syncResult, status });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Neon workspace sync failed.' });
  }
});

// ==================== COLAB-STYLE NOTEBOOKS ====================
function mapNotebook(row: Record<string, unknown>) {
  return {
    id: String(row.id),
    projectId: row.project_id ? String(row.project_id) : null,
    title: String(row.title),
    language: String(row.language || 'python'),
    cells: JSON.parse(String(row.cells_json || '[]')),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

workspaceRouter.get('/notebooks', (req, res) => {
  const db = getDb();
  const rows = db.prepare('SELECT * FROM notebooks WHERE user_id = ? ORDER BY updated_at DESC').all(
    req.authUser!.id
  ) as Array<Record<string, unknown>>;
  res.json({ notebooks: rows.map(mapNotebook) });
});

workspaceRouter.post('/notebooks', (req, res) => {
  const db = getDb();
  const uid = req.authUser!.id;
  const { title, language, projectId, cells } = req.body || {};
  const id = newId('nb');
  const now = nowIso();
  const lang = language === 'typescript' || language === 'javascript' ? language : 'python';
  const cleanTitle = typeof title === 'string' && title.trim() ? title.trim().slice(0, 120) : 'Untitled Notebook.ipynb';

  const defaultCells = Array.isArray(cells) && cells.length > 0
    ? cells
    : [
        {
          id: newId('cell'),
          type: 'code',
          source:
            lang === 'python'
              ? 'print("Hello from STRANGE 11 isolated Python runtime")'
              : 'console.log("Hello from STRANGE 11 isolated JS/TS runtime");',
          outputs: [],
          executionCount: null,
          status: 'idle',
        },
      ];

  db.prepare(`
    INSERT INTO notebooks (id, user_id, project_id, title, language, cells_json, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `).run(id, uid, projectId || null, cleanTitle, lang, JSON.stringify(defaultCells), now, now);

  const row = db.prepare('SELECT * FROM notebooks WHERE id = ? AND user_id = ?').get(id, uid) as Record<string, unknown>;
  res.status(201).json({ notebook: mapNotebook(row) });
});

workspaceRouter.patch('/notebooks/:id', (req, res) => {
  const db = getDb();
  const uid = req.authUser!.id;
  const existing = db.prepare('SELECT * FROM notebooks WHERE id = ? AND user_id = ?').get(req.params.id, uid) as
    | Record<string, unknown>
    | undefined;
  if (!existing) {
    res.status(404).json({ error: 'Notebook not found.' });
    return;
  }
  const { title, language, cells, projectId } = req.body || {};
  const nextTitle = typeof title === 'string' && title.trim() ? title.trim().slice(0, 120) : String(existing.title);
  const nextLang =
    language === 'python' || language === 'javascript' || language === 'typescript'
      ? language
      : String(existing.language);
  const nextCells = Array.isArray(cells) ? JSON.stringify(cells) : String(existing.cells_json);
  const nextProjectId: string | null =
    projectId !== undefined ? (projectId ? String(projectId) : null) : existing.project_id ? String(existing.project_id) : null;

  db.prepare(`
    UPDATE notebooks SET title = ?, language = ?, cells_json = ?, project_id = ?, updated_at = ?
    WHERE id = ? AND user_id = ?
  `).run(nextTitle, nextLang, nextCells, nextProjectId, nowIso(), req.params.id, uid);

  const updated = db.prepare('SELECT * FROM notebooks WHERE id = ? AND user_id = ?').get(req.params.id, uid) as Record<
    string,
    unknown
  >;
  res.json({ notebook: mapNotebook(updated) });
});

workspaceRouter.delete('/notebooks/:id', (req, res) => {
  const db = getDb();
  const resDel = db.prepare('DELETE FROM notebooks WHERE id = ? AND user_id = ?').run(req.params.id, req.authUser!.id);
  if (Number(resDel.changes || 0) === 0) {
    res.status(404).json({ error: 'Notebook not found.' });
    return;
  }
  res.json({ ok: true });
});

// Pure syntax transpilation (TypeScript -> JavaScript) using esbuild; NEVER executes user code on server.
workspaceRouter.post('/notebooks/transpile', async (req, res) => {
  try {
    const { code, loader } = req.body || {};
    if (typeof code !== 'string') {
      res.status(400).json({ error: 'Source code string is required.' });
      return;
    }
    if (code.length > 200_000) {
      res.status(400).json({ error: 'Cell code exceeds 200 KB limit.' });
      return;
    }
    const result = await esbuild.transform(code, {
      loader: loader === 'js' ? 'js' : 'ts',
      format: 'esm',
      target: 'es2022',
    });
    res.json({ jsCode: result.code });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Syntax error during TypeScript compilation.' });
  }
});

// ==================== AI CODING ASSISTANT ====================
workspaceRouter.post('/coding/assist', aiLimiter, async (req, res) => {
  try {
    const { action, language, targetLanguage, code, errorText, instruction } = req.body || {};
    const validActions = new Set(['explain', 'fix', 'generate', 'convert', 'review']);
    if (!validActions.has(action)) {
      res.status(400).json({ error: 'Unsupported coding action.' });
      return;
    }

    let prompt = '';
    if (action === 'explain') {
      prompt = `Explain the following ${language || 'code'} clearly, highlighting logic flow, complexity, and potential edge cases:\n\n\`\`\`${language || ''}\n${code || ''}\n\`\`\``;
    } else if (action === 'fix') {
      prompt = `Diagnose and fix the error in this ${language || 'code'}. Return the corrected code in a fenced code block plus a brief root-cause explanation.\n\nCode:\n\`\`\`${language || ''}\n${code || ''}\n\`\`\`\n\nObserved Error/Traceback:\n${errorText || 'Please inspect for bugs.'}`;
    } else if (action === 'convert') {
      prompt = `Convert this ${language || 'source'} code accurately into idiomatic ${targetLanguage || 'Python'}. Return the converted code cleanly.\n\n\`\`\`${language || ''}\n${code || ''}\n\`\`\``;
    } else if (action === 'review') {
      prompt = `Perform a thorough engineering code review (correctness, security, performance, maintainability) for this ${language || 'code'}:\n\n\`\`\`${language || ''}\n${code || ''}\n\`\`\``;
    } else {
      prompt = `Generate clean, well-structured ${language || 'Python'} code for the following task. Provide runnable code inside a fenced block:\n\n${instruction || code || ''}`;
    }

    const result = await generateTextCompletion({
      userId: req.authUser!.id,
      feature: 'coding-lab',
      mode: 'coding',
      messages: [{ role: 'user', content: prompt }],
    });
    res.json({
      text: result.text,
      modelUsed: result.modelUsed,
      providerUsed: result.providerUsed,
    });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Coding assistant failed.' });
  }
});

// ==================== PROJECTS ====================
function mapProject(row: Record<string, unknown>) {
  return {
    id: String(row.id),
    name: String(row.name),
    description: String(row.description || ''),
    instructions: String(row.instructions || ''),
    savedOutputs: JSON.parse(String(row.saved_outputs_json || '[]')),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

workspaceRouter.get('/projects', (req, res) => {
  const db = getDb();
  const uid = req.authUser!.id;
  const rows = db.prepare('SELECT * FROM projects WHERE user_id = ? ORDER BY updated_at DESC').all(uid) as Array<
    Record<string, unknown>
  >;

  const projects = rows.map((r) => {
    const pid = String(r.id);
    const convCount = (db.prepare('SELECT COUNT(*) as c FROM conversations WHERE user_id = ? AND project_id = ?').get(uid, pid) as { c: number }).c;
    const fileCount = (db.prepare('SELECT COUNT(*) as c FROM files WHERE user_id = ? AND project_id = ?').get(uid, pid) as { c: number }).c;
    const nbCount = (db.prepare('SELECT COUNT(*) as c FROM notebooks WHERE user_id = ? AND project_id = ?').get(uid, pid) as { c: number }).c;
    const resCount = (db.prepare('SELECT COUNT(*) as c FROM research_runs WHERE user_id = ? AND project_id = ?').get(uid, pid) as { c: number }).c;
    return {
      ...mapProject(r),
      counts: { conversations: convCount, files: fileCount, notebooks: nbCount, research: resCount },
    };
  });
  res.json({ projects });
});

workspaceRouter.post('/projects', (req, res) => {
  const db = getDb();
  const uid = req.authUser!.id;
  const { name, description, instructions } = req.body || {};
  if (typeof name !== 'string' || !name.trim()) {
    res.status(400).json({ error: 'Project name is required.' });
    return;
  }
  const id = newId('prj');
  const now = nowIso();
  db.prepare(`
    INSERT INTO projects (id, user_id, name, description, instructions, saved_outputs_json, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, '[]', ?, ?)
  `).run(
    id,
    uid,
    name.trim().slice(0, 100),
    typeof description === 'string' ? description.trim().slice(0, 500) : '',
    typeof instructions === 'string' ? instructions.trim().slice(0, 4000) : '',
    now,
    now
  );
  const row = db.prepare('SELECT * FROM projects WHERE id = ? AND user_id = ?').get(id, uid) as Record<string, unknown>;
  res.status(201).json({
    project: {
      ...mapProject(row),
      counts: { conversations: 0, files: 0, notebooks: 0, research: 0 },
    },
  });
});

workspaceRouter.get('/projects/:id', (req, res) => {
  const db = getDb();
  const uid = req.authUser!.id;
  const row = db.prepare('SELECT * FROM projects WHERE id = ? AND user_id = ?').get(req.params.id, uid) as
    | Record<string, unknown>
    | undefined;
  if (!row) {
    res.status(404).json({ error: 'Project not found.' });
    return;
  }

  const pid = req.params.id;
  const conversations = db.prepare('SELECT id, title, mode, updated_at FROM conversations WHERE user_id = ? AND project_id = ? ORDER BY updated_at DESC').all(uid, pid);
  const files = db.prepare('SELECT id, original_name, mime_type, size_bytes, created_at FROM files WHERE user_id = ? AND project_id = ? ORDER BY created_at DESC').all(uid, pid);
  const notebooks = db.prepare('SELECT id, title, language, updated_at FROM notebooks WHERE user_id = ? AND project_id = ? ORDER BY updated_at DESC').all(uid, pid);
  const research = db.prepare('SELECT id, query, created_at FROM research_runs WHERE user_id = ? AND project_id = ? ORDER BY created_at DESC').all(uid, pid);

  res.json({
    project: mapProject(row),
    conversations,
    files,
    notebooks,
    research,
  });
});

workspaceRouter.patch('/projects/:id', (req, res) => {
  const db = getDb();
  const uid = req.authUser!.id;
  const row = db.prepare('SELECT * FROM projects WHERE id = ? AND user_id = ?').get(req.params.id, uid) as
    | Record<string, unknown>
    | undefined;
  if (!row) {
    res.status(404).json({ error: 'Project not found.' });
    return;
  }
  const { name, description, instructions, addOutput } = req.body || {};
  const nextName = typeof name === 'string' && name.trim() ? name.trim().slice(0, 100) : String(row.name);
  const nextDesc = typeof description === 'string' ? description.trim().slice(0, 500) : String(row.description || '');
  const nextInst = typeof instructions === 'string' ? instructions.trim().slice(0, 4000) : String(row.instructions || '');
  const outputs = JSON.parse(String(row.saved_outputs_json || '[]')) as Array<Record<string, unknown>>;
  if (addOutput && typeof addOutput.title === 'string' && typeof addOutput.content === 'string') {
    outputs.unshift({
      id: newId('out'),
      title: addOutput.title.slice(0, 120),
      content: addOutput.content.slice(0, 20000),
      createdAt: nowIso(),
    });
  }

  db.prepare(`
    UPDATE projects SET name = ?, description = ?, instructions = ?, saved_outputs_json = ?, updated_at = ?
    WHERE id = ? AND user_id = ?
  `).run(nextName, nextDesc, nextInst, JSON.stringify(outputs.slice(0, 30)), nowIso(), req.params.id, uid);

  const updated = db.prepare('SELECT * FROM projects WHERE id = ? AND user_id = ?').get(req.params.id, uid) as Record<string, unknown>;
  res.json({ project: mapProject(updated) });
});

workspaceRouter.delete('/projects/:id', (req, res) => {
  const db = getDb();
  const resDel = db.prepare('DELETE FROM projects WHERE id = ? AND user_id = ?').run(req.params.id, req.authUser!.id);
  if (Number(resDel.changes || 0) === 0) {
    res.status(404).json({ error: 'Project not found.' });
    return;
  }
  res.json({ ok: true });
});

// ==================== MEMORY CENTER ====================
workspaceRouter.get('/memories', (req, res) => {
  const db = getDb();
  const rows = db.prepare('SELECT * FROM memories WHERE user_id = ? ORDER BY updated_at DESC').all(
    req.authUser!.id
  ) as Array<Record<string, unknown>>;
  res.json({
    memoryEnabled: req.authUser!.memoryEnabled,
    memories: rows.map((r) => ({
      id: String(r.id),
      projectId: r.project_id ? String(r.project_id) : null,
      category: String(r.category),
      content: String(r.content),
      createdAt: String(r.created_at),
      updatedAt: String(r.updated_at),
    })),
  });
});

workspaceRouter.post('/memories', (req, res) => {
  const db = getDb();
  const uid = req.authUser!.id;
  const { category, content, projectId } = req.body || {};
  if (typeof content !== 'string' || !content.trim()) {
    res.status(400).json({ error: 'Memory content is required.' });
    return;
  }
  const id = newId('mem');
  const now = nowIso();
  db.prepare(`
    INSERT INTO memories (id, user_id, project_id, category, content, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `).run(id, uid, projectId || null, String(category || 'preference').slice(0, 40), content.trim().slice(0, 1000), now, now);

  const row = db.prepare('SELECT * FROM memories WHERE id = ? AND user_id = ?').get(id, uid) as Record<string, unknown>;
  res.status(201).json({
    memory: {
      id: String(row.id),
      projectId: row.project_id ? String(row.project_id) : null,
      category: String(row.category),
      content: String(row.content),
      createdAt: String(row.created_at),
      updatedAt: String(row.updated_at),
    },
  });
});

workspaceRouter.patch('/memories/:id', (req, res) => {
  const db = getDb();
  const uid = req.authUser!.id;
  const { content, category } = req.body || {};
  const existing = db.prepare('SELECT * FROM memories WHERE id = ? AND user_id = ?').get(req.params.id, uid) as
    | Record<string, unknown>
    | undefined;
  if (!existing) {
    res.status(404).json({ error: 'Memory not found.' });
    return;
  }
  const nextContent = typeof content === 'string' && content.trim() ? content.trim().slice(0, 1000) : String(existing.content);
  const nextCategory = typeof category === 'string' && category.trim() ? category.trim().slice(0, 40) : String(existing.category);
  db.prepare('UPDATE memories SET content = ?, category = ?, updated_at = ? WHERE id = ? AND user_id = ?').run(
    nextContent,
    nextCategory,
    nowIso(),
    req.params.id,
    uid
  );
  const updated = db.prepare('SELECT * FROM memories WHERE id = ? AND user_id = ?').get(req.params.id, uid) as Record<string, unknown>;
  res.json({
    memory: {
      id: String(updated.id),
      projectId: updated.project_id ? String(updated.project_id) : null,
      category: String(updated.category),
      content: String(updated.content),
      createdAt: String(updated.created_at),
      updatedAt: String(updated.updated_at),
    },
  });
});

workspaceRouter.delete('/memories/:id', (req, res) => {
  const db = getDb();
  const resDel = db.prepare('DELETE FROM memories WHERE id = ? AND user_id = ?').run(req.params.id, req.authUser!.id);
  if (Number(resDel.changes || 0) === 0) {
    res.status(404).json({ error: 'Memory not found.' });
    return;
  }
  res.json({ ok: true });
});
