import { Pool, neonConfig } from '@neondatabase/serverless';
import ws from 'ws';
import { getDb, nowIso } from './sqlite.ts';

neonConfig.webSocketConstructor = ws;

const EXPECTED_TABLES = [
  'schema_migrations',
  'users',
  'sessions',
  'projects',
  'conversations',
  'messages',
  'notebooks',
  'files',
  'memories',
  'research_runs',
  'creative_assets',
  'agent_runs',
  'usage_records',
  'error_logs',
];

let neonPool: Pool | null = null;
let lastPoolConnString = '';

export function isNeonConfigured(): boolean {
  return Boolean(process.env.DATABASE_URL && process.env.DATABASE_URL.trim());
}

export function getNeonPool(): Pool | null {
  const connStr = process.env.DATABASE_URL?.trim() || '';
  if (!connStr) return null;

  if (!neonPool || lastPoolConnString !== connStr) {
    if (neonPool) {
      void neonPool.end().catch(() => {});
    }
    lastPoolConnString = connStr;
    neonPool = new Pool({
      connectionString: connStr,
      max: 8,
      idleTimeoutMillis: 30_000,
      connectionTimeoutMillis: 10_000,
    });
    neonPool.on('error', (err: unknown) => {
      console.error('Neon PostgreSQL pool idle error:', err instanceof Error ? err.message : String(err));
    });
  }
  return neonPool;
}

const NEON_MIGRATION_ID = '001_initial_strange11_schema';

const NEON_SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS schema_migrations (
  id TEXT PRIMARY KEY,
  applied_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  recovery_code_hash TEXT NOT NULL,
  memory_enabled INTEGER NOT NULL DEFAULT 1,
  preferences_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  user_agent TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  last_seen_at TEXT NOT NULL,
  expires_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_pg_sessions_user ON sessions(user_id);

CREATE TABLE IF NOT EXISTS projects (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  instructions TEXT NOT NULL DEFAULT '',
  saved_outputs_json TEXT NOT NULL DEFAULT '[]',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_pg_projects_user ON projects(user_id, updated_at DESC);

CREATE TABLE IF NOT EXISTS conversations (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  project_id TEXT REFERENCES projects(id) ON DELETE SET NULL,
  title TEXT NOT NULL,
  mode TEXT NOT NULL DEFAULT 'auto',
  provider TEXT NOT NULL DEFAULT 'auto',
  model TEXT NOT NULL DEFAULT 'auto',
  pinned INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_pg_conversations_user ON conversations(user_id, pinned DESC, updated_at DESC);

CREATE TABLE IF NOT EXISTS messages (
  id TEXT PRIMARY KEY,
  conversation_id TEXT NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role TEXT NOT NULL,
  content TEXT NOT NULL,
  model_used TEXT NOT NULL DEFAULT '',
  provider_used TEXT NOT NULL DEFAULT '',
  sources_json TEXT NOT NULL DEFAULT '[]',
  attachments_json TEXT NOT NULL DEFAULT '[]',
  feedback INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_pg_messages_conv ON messages(conversation_id, created_at ASC);

CREATE TABLE IF NOT EXISTS notebooks (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  project_id TEXT REFERENCES projects(id) ON DELETE SET NULL,
  title TEXT NOT NULL,
  language TEXT NOT NULL DEFAULT 'python',
  cells_json TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_pg_notebooks_user ON notebooks(user_id, updated_at DESC);

CREATE TABLE IF NOT EXISTS files (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  project_id TEXT REFERENCES projects(id) ON DELETE SET NULL,
  original_name TEXT NOT NULL,
  mime_type TEXT NOT NULL,
  size_bytes INTEGER NOT NULL,
  storage_rel_path TEXT NOT NULL,
  preview_type TEXT NOT NULL,
  extracted_text TEXT NOT NULL DEFAULT '',
  metadata_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_pg_files_user ON files(user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS memories (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  project_id TEXT REFERENCES projects(id) ON DELETE SET NULL,
  category TEXT NOT NULL DEFAULT 'preference',
  content TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_pg_memories_user ON memories(user_id, updated_at DESC);

CREATE TABLE IF NOT EXISTS research_runs (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  project_id TEXT REFERENCES projects(id) ON DELETE SET NULL,
  query TEXT NOT NULL,
  summary TEXT NOT NULL,
  live_grounded INTEGER NOT NULL DEFAULT 0,
  model_used TEXT NOT NULL DEFAULT '',
  sources_json TEXT NOT NULL DEFAULT '[]',
  saved_reference INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_pg_research_user ON research_runs(user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS creative_assets (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  project_id TEXT REFERENCES projects(id) ON DELETE SET NULL,
  prompt TEXT NOT NULL,
  preset TEXT NOT NULL DEFAULT 'general',
  aspect_ratio TEXT NOT NULL DEFAULT '1:1',
  model_used TEXT NOT NULL DEFAULT '',
  mime_type TEXT NOT NULL,
  storage_rel_path TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_pg_creative_user ON creative_assets(user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS agent_runs (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  project_id TEXT REFERENCES projects(id) ON DELETE SET NULL,
  goal TEXT NOT NULL,
  status TEXT NOT NULL,
  steps_json TEXT NOT NULL,
  awaiting_approval INTEGER NOT NULL DEFAULT 0,
  approval_prompt TEXT NOT NULL DEFAULT '',
  final_output TEXT NOT NULL DEFAULT '',
  error_message TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_pg_agents_user ON agent_runs(user_id, updated_at DESC);

CREATE TABLE IF NOT EXISTS usage_records (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  feature TEXT NOT NULL,
  provider TEXT NOT NULL,
  model TEXT NOT NULL,
  prompt_chars INTEGER NOT NULL DEFAULT 0,
  output_chars INTEGER NOT NULL DEFAULT 0,
  estimated_tokens INTEGER NOT NULL DEFAULT 0,
  latency_ms INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'ok',
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_pg_usage_user ON usage_records(user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS error_logs (
  id TEXT PRIMARY KEY,
  user_id TEXT,
  route TEXT NOT NULL,
  message TEXT NOT NULL,
  created_at TEXT NOT NULL
);
`;

export function getNeonSchemaPreview(): { migrationId: string; tables: string[] } {
  return {
    migrationId: NEON_MIGRATION_ID,
    tables: EXPECTED_TABLES,
  };
}

export async function runNeonMigrations(): Promise<{
  applied: string[];
  migrationId: string;
  tablesVerified: string[];
}> {
  const pool = getNeonPool();
  if (!pool) {
    throw new Error('Neon PostgreSQL DATABASE_URL is not configured on the server.');
  }
  const client = await pool.connect();
  try {
    await client.query(NEON_SCHEMA_SQL);
    await client.query(
      'INSERT INTO schema_migrations (id, applied_at) VALUES ($1, $2) ON CONFLICT (id) DO NOTHING',
      [NEON_MIGRATION_ID, nowIso()]
    );
    const migRes = await client.query<{ id: string }>(
      'SELECT id FROM schema_migrations ORDER BY applied_at ASC'
    );
    const tblRes = await client.query<{ table_name: string }>(
      "SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' ORDER BY table_name ASC"
    );
    return {
      applied: migRes.rows.map((r) => r.id),
      migrationId: NEON_MIGRATION_ID,
      tablesVerified: tblRes.rows.map((r) => r.table_name),
    };
  } finally {
    client.release();
  }
}

export interface NeonDatabaseStatus {
  configured: boolean;
  connected: boolean;
  activeStorage: 'neon-postgresql+sqlite' | 'sqlite-local';
  latencyMs?: number;
  pgVersion?: string;
  dbName?: string;
  migrationsApplied: string[];
  tablesFound: string[];
  expectedTables: string[];
  error?: string;
  setupSteps: string[];
}

const NEON_SETUP_STEPS = [
  'Create a Neon Serverless PostgreSQL project and copy the pooled or direct connection URI.',
  'Set DATABASE_URL in your server environment secrets (never in client VITE_ variables).',
  'Run "Migrate Neon Schema" below or restart the server to initialize all relational tables safely.',
  'Use "Sync Workspace to Neon" to mirror existing local SQLite chats, projects, memories, files metadata, and usage records into Neon PostgreSQL.',
];

export async function getNeonDatabaseStatus(): Promise<NeonDatabaseStatus> {
  if (!isNeonConfigured()) {
    return {
      configured: false,
      connected: false,
      activeStorage: 'sqlite-local',
      migrationsApplied: [],
      tablesFound: [],
      expectedTables: EXPECTED_TABLES,
      setupSteps: NEON_SETUP_STEPS,
    };
  }

  const pool = getNeonPool();
  if (!pool) {
    return {
      configured: false,
      connected: false,
      activeStorage: 'sqlite-local',
      migrationsApplied: [],
      tablesFound: [],
      expectedTables: EXPECTED_TABLES,
      setupSteps: NEON_SETUP_STEPS,
    };
  }

  const started = Date.now();
  try {
    const infoRes = await pool.query<{ pg_version: string; db_name: string }>(
      'SELECT version() AS pg_version, current_database() AS db_name'
    );
    const latencyMs = Date.now() - started;

    const tblRes = await pool.query<{ table_name: string }>(
      "SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' ORDER BY table_name ASC"
    );
    const tablesFound = tblRes.rows.map((r) => r.table_name);

    let migrationsApplied: string[] = [];
    if (tablesFound.includes('schema_migrations')) {
      const migRes = await pool.query<{ id: string }>(
        'SELECT id FROM schema_migrations ORDER BY applied_at ASC'
      );
      migrationsApplied = migRes.rows.map((r) => r.id);
    }

    return {
      configured: true,
      connected: true,
      activeStorage: 'neon-postgresql+sqlite',
      latencyMs,
      pgVersion: infoRes.rows[0]?.pg_version?.split(' ').slice(0, 2).join(' ') || 'PostgreSQL',
      dbName: infoRes.rows[0]?.db_name || 'neondb',
      migrationsApplied,
      tablesFound,
      expectedTables: EXPECTED_TABLES,
      setupSteps: NEON_SETUP_STEPS,
    };
  } catch (err) {
    return {
      configured: true,
      connected: false,
      activeStorage: 'sqlite-local',
      latencyMs: Date.now() - started,
      migrationsApplied: [],
      tablesFound: [],
      expectedTables: EXPECTED_TABLES,
      error: err instanceof Error ? err.message : 'Unable to connect to Neon PostgreSQL.',
      setupSteps: NEON_SETUP_STEPS,
    };
  }
}

export async function recordUsageToNeon(record: {
  id: string;
  userId: string;
  feature: string;
  provider: string;
  model: string;
  promptChars: number;
  outputChars: number;
  estimatedTokens: number;
  latencyMs: number;
  status: string;
  createdAt: string;
}): Promise<void> {
  const pool = getNeonPool();
  if (!pool) return;
  try {
    await pool.query(
      `INSERT INTO usage_records (id, user_id, feature, provider, model, prompt_chars, output_chars, estimated_tokens, latency_ms, status, created_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
       ON CONFLICT (id) DO NOTHING`,
      [
        record.id,
        record.userId,
        record.feature,
        record.provider,
        record.model,
        record.promptChars,
        record.outputChars,
        record.estimatedTokens,
        record.latencyMs,
        record.status,
        record.createdAt,
      ]
    );
  } catch {
    // Non-fatal mirror write if Neon tables are not yet migrated or temporarily unreachable
  }
}

export async function syncSqliteWorkspaceToNeon(userId: string): Promise<{
  synced: Record<string, number>;
}> {
  const pool = getNeonPool();
  if (!pool) {
    throw new Error('Neon PostgreSQL DATABASE_URL is not configured on the server.');
  }

  await runNeonMigrations();
  const db = getDb();
  const client = await pool.connect();

  const counts: Record<string, number> = {
    users: 0,
    projects: 0,
    conversations: 0,
    messages: 0,
    notebooks: 0,
    files: 0,
    memories: 0,
    research_runs: 0,
    creative_assets: 0,
    agent_runs: 0,
    usage_records: 0,
  };

  try {
    await client.query('BEGIN');

    const userRow = db.prepare('SELECT * FROM users WHERE id = ?').get(userId) as
      | Record<string, unknown>
      | undefined;
    if (userRow) {
      await client.query(
        `INSERT INTO users (id, email, name, password_hash, recovery_code_hash, memory_enabled, preferences_json, created_at, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
         ON CONFLICT (id) DO UPDATE SET name = EXCLUDED.name, memory_enabled = EXCLUDED.memory_enabled, preferences_json = EXCLUDED.preferences_json, updated_at = EXCLUDED.updated_at`,
        [
          userRow.id,
          userRow.email,
          userRow.name,
          userRow.password_hash,
          userRow.recovery_code_hash,
          Number(userRow.memory_enabled ?? 1),
          userRow.preferences_json || '{}',
          userRow.created_at,
          userRow.updated_at,
        ]
      );
      counts.users = 1;
    }

    const projects = db.prepare('SELECT * FROM projects WHERE user_id = ?').all(userId) as Array<Record<string, unknown>>;
    for (const p of projects) {
      await client.query(
        `INSERT INTO projects (id, user_id, name, description, instructions, saved_outputs_json, created_at, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
         ON CONFLICT (id) DO UPDATE SET name = EXCLUDED.name, description = EXCLUDED.description, instructions = EXCLUDED.instructions, saved_outputs_json = EXCLUDED.saved_outputs_json, updated_at = EXCLUDED.updated_at`,
        [p.id, p.user_id, p.name, p.description, p.instructions, p.saved_outputs_json, p.created_at, p.updated_at]
      );
      counts.projects++;
    }

    const conversations = db.prepare('SELECT * FROM conversations WHERE user_id = ?').all(userId) as Array<Record<string, unknown>>;
    for (const c of conversations) {
      await client.query(
        `INSERT INTO conversations (id, user_id, project_id, title, mode, provider, model, pinned, created_at, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
         ON CONFLICT (id) DO UPDATE SET title = EXCLUDED.title, mode = EXCLUDED.mode, provider = EXCLUDED.provider, model = EXCLUDED.model, pinned = EXCLUDED.pinned, updated_at = EXCLUDED.updated_at`,
        [c.id, c.user_id, c.project_id ?? null, c.title, c.mode, c.provider, c.model, Number(c.pinned ?? 0), c.created_at, c.updated_at]
      );
      counts.conversations++;
    }

    const messages = db.prepare('SELECT * FROM messages WHERE user_id = ?').all(userId) as Array<Record<string, unknown>>;
    for (const m of messages) {
      await client.query(
        `INSERT INTO messages (id, conversation_id, user_id, role, content, model_used, provider_used, sources_json, attachments_json, feedback, created_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
         ON CONFLICT (id) DO UPDATE SET content = EXCLUDED.content, feedback = EXCLUDED.feedback`,
        [
          m.id,
          m.conversation_id,
          m.user_id,
          m.role,
          m.content,
          m.model_used,
          m.provider_used,
          m.sources_json,
          m.attachments_json,
          Number(m.feedback ?? 0),
          m.created_at,
        ]
      );
      counts.messages++;
    }

    const notebooks = db.prepare('SELECT * FROM notebooks WHERE user_id = ?').all(userId) as Array<Record<string, unknown>>;
    for (const n of notebooks) {
      await client.query(
        `INSERT INTO notebooks (id, user_id, project_id, title, language, cells_json, created_at, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
         ON CONFLICT (id) DO UPDATE SET title = EXCLUDED.title, language = EXCLUDED.language, cells_json = EXCLUDED.cells_json, updated_at = EXCLUDED.updated_at`,
        [n.id, n.user_id, n.project_id ?? null, n.title, n.language, n.cells_json, n.created_at, n.updated_at]
      );
      counts.notebooks++;
    }

    const files = db.prepare('SELECT * FROM files WHERE user_id = ?').all(userId) as Array<Record<string, unknown>>;
    for (const f of files) {
      await client.query(
        `INSERT INTO files (id, user_id, project_id, original_name, mime_type, size_bytes, storage_rel_path, preview_type, extracted_text, metadata_json, created_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
         ON CONFLICT (id) DO NOTHING`,
        [
          f.id,
          f.user_id,
          f.project_id ?? null,
          f.original_name,
          f.mime_type,
          Number(f.size_bytes ?? 0),
          f.storage_rel_path,
          f.preview_type,
          f.extracted_text,
          f.metadata_json,
          f.created_at,
        ]
      );
      counts.files++;
    }

    const memories = db.prepare('SELECT * FROM memories WHERE user_id = ?').all(userId) as Array<Record<string, unknown>>;
    for (const mem of memories) {
      await client.query(
        `INSERT INTO memories (id, user_id, project_id, category, content, created_at, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7)
         ON CONFLICT (id) DO UPDATE SET category = EXCLUDED.category, content = EXCLUDED.content, updated_at = EXCLUDED.updated_at`,
        [mem.id, mem.user_id, mem.project_id ?? null, mem.category, mem.content, mem.created_at, mem.updated_at]
      );
      counts.memories++;
    }

    const research = db.prepare('SELECT * FROM research_runs WHERE user_id = ?').all(userId) as Array<Record<string, unknown>>;
    for (const r of research) {
      await client.query(
        `INSERT INTO research_runs (id, user_id, project_id, query, summary, live_grounded, model_used, sources_json, saved_reference, created_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
         ON CONFLICT (id) DO UPDATE SET saved_reference = EXCLUDED.saved_reference`,
        [
          r.id,
          r.user_id,
          r.project_id ?? null,
          r.query,
          r.summary,
          Number(r.live_grounded ?? 0),
          r.model_used,
          r.sources_json,
          Number(r.saved_reference ?? 0),
          r.created_at,
        ]
      );
      counts.research_runs++;
    }

    const assets = db.prepare('SELECT * FROM creative_assets WHERE user_id = ?').all(userId) as Array<Record<string, unknown>>;
    for (const a of assets) {
      await client.query(
        `INSERT INTO creative_assets (id, user_id, project_id, prompt, preset, aspect_ratio, model_used, mime_type, storage_rel_path, created_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
         ON CONFLICT (id) DO NOTHING`,
        [
          a.id,
          a.user_id,
          a.project_id ?? null,
          a.prompt,
          a.preset,
          a.aspect_ratio,
          a.model_used,
          a.mime_type,
          a.storage_rel_path,
          a.created_at,
        ]
      );
      counts.creative_assets++;
    }

    const agents = db.prepare('SELECT * FROM agent_runs WHERE user_id = ?').all(userId) as Array<Record<string, unknown>>;
    for (const ag of agents) {
      await client.query(
        `INSERT INTO agent_runs (id, user_id, project_id, goal, status, steps_json, awaiting_approval, approval_prompt, final_output, error_message, created_at, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
         ON CONFLICT (id) DO UPDATE SET status = EXCLUDED.status, steps_json = EXCLUDED.steps_json, final_output = EXCLUDED.final_output, updated_at = EXCLUDED.updated_at`,
        [
          ag.id,
          ag.user_id,
          ag.project_id ?? null,
          ag.goal,
          ag.status,
          ag.steps_json,
          Number(ag.awaiting_approval ?? 0),
          ag.approval_prompt,
          ag.final_output,
          ag.error_message,
          ag.created_at,
          ag.updated_at,
        ]
      );
      counts.agent_runs++;
    }

    const usageRows = db.prepare('SELECT * FROM usage_records WHERE user_id = ?').all(userId) as Array<Record<string, unknown>>;
    for (const u of usageRows) {
      await client.query(
        `INSERT INTO usage_records (id, user_id, feature, provider, model, prompt_chars, output_chars, estimated_tokens, latency_ms, status, created_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
         ON CONFLICT (id) DO NOTHING`,
        [
          u.id,
          u.user_id,
          u.feature,
          u.provider,
          u.model,
          Number(u.prompt_chars ?? 0),
          Number(u.output_chars ?? 0),
          Number(u.estimated_tokens ?? 0),
          Number(u.latency_ms ?? 0),
          u.status,
          u.created_at,
        ]
      );
      counts.usage_records++;
    }

    await client.query('COMMIT');
    return { synced: counts };
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

export async function initNeonIfConfigured(): Promise<void> {
  if (!isNeonConfigured()) return;
  try {
    await runNeonMigrations();
    console.log('STRANGE 11: Neon Serverless PostgreSQL schema ready.');
  } catch (err) {
    console.warn(
      'STRANGE 11: Neon PostgreSQL startup check failed (falling back to local SQLite):',
      err instanceof Error ? err.message : String(err)
    );
  }
}
