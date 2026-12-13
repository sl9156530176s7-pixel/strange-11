import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

const DATA_ROOT = process.env.STRANGE_TEST_MODE === '1'
  ? path.resolve(process.cwd(), 'data-test')
  : path.resolve(process.cwd(), 'data');

export const UPLOADS_ROOT = path.join(DATA_ROOT, 'uploads');

function resolveDbPath(): string {
  if (process.env.STRANGE_DB_PATH && process.env.STRANGE_DB_PATH.trim()) {
    return path.resolve(process.env.STRANGE_DB_PATH.trim());
  }
  return path.join(DATA_ROOT, 'strange11.db');
}

let dbInstance: DatabaseSync | null = null;

export function getDb(): DatabaseSync {
  if (dbInstance) return dbInstance;
  const dbPath = resolveDbPath();
  fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  fs.mkdirSync(UPLOADS_ROOT, { recursive: true });

  const db = new DatabaseSync(dbPath);
  db.exec('PRAGMA journal_mode = WAL;');
  db.exec('PRAGMA foreign_keys = ON;');

  db.exec(`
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
    CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);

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
    CREATE INDEX IF NOT EXISTS idx_projects_user ON projects(user_id, updated_at DESC);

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
    CREATE INDEX IF NOT EXISTS idx_conversations_user ON conversations(user_id, pinned DESC, updated_at DESC);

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
    CREATE INDEX IF NOT EXISTS idx_messages_conv ON messages(conversation_id, created_at ASC);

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
    CREATE INDEX IF NOT EXISTS idx_notebooks_user ON notebooks(user_id, updated_at DESC);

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
    CREATE INDEX IF NOT EXISTS idx_files_user ON files(user_id, created_at DESC);

    CREATE TABLE IF NOT EXISTS memories (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      project_id TEXT REFERENCES projects(id) ON DELETE SET NULL,
      category TEXT NOT NULL DEFAULT 'preference',
      content TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_memories_user ON memories(user_id, updated_at DESC);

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
    CREATE INDEX IF NOT EXISTS idx_research_user ON research_runs(user_id, created_at DESC);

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
    CREATE INDEX IF NOT EXISTS idx_creative_user ON creative_assets(user_id, created_at DESC);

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
    CREATE INDEX IF NOT EXISTS idx_agents_user ON agent_runs(user_id, updated_at DESC);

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
    CREATE INDEX IF NOT EXISTS idx_usage_user ON usage_records(user_id, created_at DESC);

    CREATE TABLE IF NOT EXISTS error_logs (
      id TEXT PRIMARY KEY,
      user_id TEXT,
      route TEXT NOT NULL,
      message TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
  `);

  try {
    db.exec('ALTER TABLE messages ADD COLUMN feedback INTEGER NOT NULL DEFAULT 0;');
  } catch {
    // Column already exists
  }

  dbInstance = db;
  return db;
}

export function newId(prefix = ''): string {
  const id = crypto.randomUUID().replace(/-/g, '').slice(0, 16);
  return prefix ? `${prefix}_${id}` : id;
}

export function nowIso(): string {
  return new Date().toISOString();
}

export function resolveSafeUploadPath(userId: string, relFile: string): string {
  const safeUser = userId.replace(/[^a-zA-Z0-9_-]/g, '');
  if (!safeUser) {
    throw new Error('Invalid user storage directory');
  }
  const userDir = path.resolve(UPLOADS_ROOT, safeUser);
  fs.mkdirSync(userDir, { recursive: true });
  const cleaned = relFile.replace(/[^a-zA-Z0-9._-]/g, '_');
  const resolved = path.resolve(userDir, cleaned);
  if (!resolved.startsWith(userDir + path.sep)) {
    throw new Error('Path traversal blocked');
  }
  return resolved;
}

export function logServerError(route: string, err: unknown, userId?: string): void {
  try {
    const db = getDb();
    const message = err instanceof Error ? err.message : String(err);
    db.prepare(
      'INSERT INTO error_logs (id, user_id, route, message, created_at) VALUES (?, ?, ?, ?, ?)'
    ).run(newId('err'), userId ?? null, route.slice(0, 160), message.slice(0, 600), nowIso());
  } catch {
    // Never fail request flow due to logging
  }
}

export function clearTestStorage(): void {
  if (process.env.STRANGE_TEST_MODE !== '1') return;
  if (dbInstance) {
    dbInstance.close();
    dbInstance = null;
  }
  fs.rmSync(DATA_ROOT, { recursive: true, force: true });
}
