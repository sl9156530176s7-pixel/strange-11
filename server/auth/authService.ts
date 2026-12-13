import crypto from 'node:crypto';
import type { Request, Response } from 'express';
import { getDb, newId, nowIso, UPLOADS_ROOT } from '../db/sqlite.ts';
import fs from 'node:fs';
import path from 'node:path';

export const SESSION_COOKIE_NAME = 's11_session';
const SESSION_TTL_MS = 14 * 24 * 60 * 60 * 1000;

export interface UserPreferences {
  theme: 'dark' | 'light';
  reducedMotion: boolean;
  defaultMode: string;
  defaultProvider: string;
  defaultModel: string;
  voiceName: string;
  voiceSpeed: number;
  voiceLanguage: 'en-US' | 'hi-IN' | 'mr-IN';
  voiceStyle: string;
  voiceVolume: number;
  voiceExpressiveness: 'balanced' | 'calm' | 'expressive';
  voiceEngine: 'auto' | 'gemini-live' | 'cloud-tts' | 'browser';
}

export const DEFAULT_PREFERENCES: UserPreferences = {
  theme: 'dark',
  reducedMotion: false,
  defaultMode: 'auto',
  defaultProvider: 'auto',
  defaultModel: 'auto',
  voiceName: 'Zephyr',
  voiceSpeed: 1,
  voiceLanguage: 'en-US',
  voiceStyle: 'Natural',
  voiceVolume: 1,
  voiceExpressiveness: 'balanced',
  voiceEngine: 'auto',
};

export interface AuthUser {
  id: string;
  email: string;
  name: string;
  memoryEnabled: boolean;
  preferences: UserPreferences;
  createdAt: string;
}

function hashSecretScrypt(secret: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(secret, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

function verifySecretScrypt(secret: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  const expected = Buffer.from(keyHex, 'hex');
  const actual = crypto.scryptSync(secret, salt, 64);
  if (expected.length !== actual.length) return false;
  return crypto.timingSafeEqual(expected, actual);
}

export function hashSessionToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

function parsePreferences(raw: string | undefined): UserPreferences {
  if (!raw) return { ...DEFAULT_PREFERENCES };
  try {
    const parsed = JSON.parse(raw) as Partial<UserPreferences>;
    return {
      theme: parsed.theme === 'light' ? 'light' : 'dark',
      reducedMotion: Boolean(parsed.reducedMotion),
      defaultMode: typeof parsed.defaultMode === 'string' ? parsed.defaultMode : 'auto',
      defaultProvider: typeof parsed.defaultProvider === 'string' ? parsed.defaultProvider : 'auto',
      defaultModel: typeof parsed.defaultModel === 'string' ? parsed.defaultModel : 'auto',
      voiceName: typeof parsed.voiceName === 'string' ? parsed.voiceName : 'Zephyr',
      voiceSpeed: typeof parsed.voiceSpeed === 'number' && parsed.voiceSpeed >= 0.7 && parsed.voiceSpeed <= 1.6 ? parsed.voiceSpeed : 1,
      voiceLanguage: parsed.voiceLanguage === 'hi-IN' || parsed.voiceLanguage === 'mr-IN' ? parsed.voiceLanguage : 'en-US',
      voiceStyle: typeof parsed.voiceStyle === 'string' ? parsed.voiceStyle : 'Natural',
      voiceVolume: typeof parsed.voiceVolume === 'number' && parsed.voiceVolume >= 0 && parsed.voiceVolume <= 1 ? parsed.voiceVolume : 1,
      voiceExpressiveness:
        parsed.voiceExpressiveness === 'calm' || parsed.voiceExpressiveness === 'expressive'
          ? parsed.voiceExpressiveness
          : 'balanced',
      voiceEngine:
        parsed.voiceEngine === 'gemini-live' || parsed.voiceEngine === 'cloud-tts' || parsed.voiceEngine === 'browser'
          ? parsed.voiceEngine
          : 'auto',
    };
  } catch {
    return { ...DEFAULT_PREFERENCES };
  }
}

function mapUserRow(row: Record<string, unknown>): AuthUser {
  return {
    id: String(row.id),
    email: String(row.email),
    name: String(row.name),
    memoryEnabled: Number(row.memory_enabled ?? 1) === 1,
    preferences: parsePreferences(typeof row.preferences_json === 'string' ? row.preferences_json : undefined),
    createdAt: String(row.created_at),
  };
}

function generateRecoveryCode(): string {
  const bytes = crypto.randomBytes(6).toString('hex').toUpperCase();
  return `S11-${bytes.slice(0, 4)}-${bytes.slice(4, 8)}-${bytes.slice(8, 12)}`;
}

export function registerUser(input: {
  email: string;
  name: string;
  password: string;
}): { user: AuthUser; recoveryCode: string } {
  const db = getDb();
  const email = input.email.trim().toLowerCase();
  const name = input.name.trim();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new Error('Please enter a valid email address.');
  }
  if (name.length < 2 || name.length > 60) {
    throw new Error('Name must be between 2 and 60 characters.');
  }
  if (input.password.length < 8 || input.password.length > 128) {
    throw new Error('Password must be between 8 and 128 characters.');
  }

  const existing = db.prepare('SELECT id FROM users WHERE email = ?').get(email);
  if (existing) {
    throw new Error('An account with this email already exists.');
  }

  const userId = newId('usr');
  const recoveryCode = generateRecoveryCode();
  const now = nowIso();

  db.prepare(`
    INSERT INTO users (id, email, name, password_hash, recovery_code_hash, memory_enabled, preferences_json, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, 1, ?, ?, ?)
  `).run(
    userId,
    email,
    name,
    hashSecretScrypt(input.password),
    hashSecretScrypt(recoveryCode),
    JSON.stringify(DEFAULT_PREFERENCES),
    now,
    now
  );

  // Provision starter notebook and project so workspace opens ready to work
  const starterProjectId = newId('prj');
  db.prepare(`
    INSERT INTO projects (id, user_id, name, description, instructions, saved_outputs_json, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, '[]', ?, ?)
  `).run(
    starterProjectId,
    userId,
    'General Workspace',
    'Default STRANGE 11 workspace for conversations, notebooks, files, and research.',
    'Provide accurate, structured, and verifiable engineering and research assistance.',
    now,
    now
  );

  const starterCells = [
    {
      id: newId('cell'),
      type: 'markdown',
      source: '# Welcome to STRANGE 11 Coding Lab\nIsolated execution kernel running strictly inside your browser sandbox.',
      outputs: [],
      executionCount: null,
      status: 'idle',
    },
    {
      id: newId('cell'),
      type: 'code',
      source: 'import math\nvalues = [2, 4, 8, 16, 32]\nmean = sum(values) / len(values)\nprint(f"STRANGE 11 Python Kernel Ready · Mean = {mean:.2f}, sqrt(144) = {math.sqrt(144)}")',
      outputs: [],
      executionCount: null,
      status: 'idle',
    },
  ];
  db.prepare(`
    INSERT INTO notebooks (id, user_id, project_id, title, language, cells_json, created_at, updated_at)
    VALUES (?, ?, ?, ?, 'python', ?, ?, ?)
  `).run(
    newId('nb'),
    userId,
    starterProjectId,
    'Getting Started Notebook.ipynb',
    JSON.stringify(starterCells),
    now,
    now
  );

  const row = db.prepare('SELECT * FROM users WHERE id = ?').get(userId) as Record<string, unknown>;
  return { user: mapUserRow(row), recoveryCode };
}

export function quickStartUser(nameInput: string): { user: AuthUser } {
  const db = getDb();
  const name = nameInput.trim();
  if (name.length < 2 || name.length > 60) {
    throw new Error('Please enter your name (2 to 60 characters).');
  }

  const userId = newId('usr');
  const syntheticEmail = `${userId}_${crypto.randomBytes(4).toString('hex')}@workspace.strange11.local`;
  const lockedSecret = crypto.randomBytes(32).toString('hex');
  const now = nowIso();

  db.prepare(`
    INSERT INTO users (id, email, name, password_hash, recovery_code_hash, memory_enabled, preferences_json, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, 1, ?, ?, ?)
  `).run(
    userId,
    syntheticEmail,
    name,
    hashSecretScrypt(lockedSecret),
    hashSecretScrypt(crypto.randomBytes(16).toString('hex')),
    JSON.stringify(DEFAULT_PREFERENCES),
    now,
    now
  );

  const starterProjectId = newId('prj');
  db.prepare(`
    INSERT INTO projects (id, user_id, name, description, instructions, saved_outputs_json, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, '[]', ?, ?)
  `).run(
    starterProjectId,
    userId,
    'General Workspace',
    'Default STRANGE 11 workspace for conversations, notebooks, files, and research.',
    'Provide accurate, structured, and verifiable engineering and research assistance.',
    now,
    now
  );

  const starterCells = [
    {
      id: newId('cell'),
      type: 'markdown',
      source: '# Welcome to STRANGE 11 Coding Lab\nIsolated execution kernel running strictly inside your browser sandbox.',
      outputs: [],
      executionCount: null,
      status: 'idle',
    },
    {
      id: newId('cell'),
      type: 'code',
      source: 'import math\nvalues = [2, 4, 8, 16, 32]\nmean = sum(values) / len(values)\nprint(f"STRANGE 11 Python Kernel Ready · Mean = {mean:.2f}, sqrt(144) = {math.sqrt(144)}")',
      outputs: [],
      executionCount: null,
      status: 'idle',
    },
  ];
  db.prepare(`
    INSERT INTO notebooks (id, user_id, project_id, title, language, cells_json, created_at, updated_at)
    VALUES (?, ?, ?, ?, 'python', ?, ?, ?)
  `).run(
    newId('nb'),
    userId,
    starterProjectId,
    'Getting Started Notebook.ipynb',
    JSON.stringify(starterCells),
    now,
    now
  );

  const row = db.prepare('SELECT * FROM users WHERE id = ?').get(userId) as Record<string, unknown>;
  return { user: mapUserRow(row) };
}

export function loginUser(input: { email: string; password: string }): AuthUser {
  const db = getDb();
  const email = input.email.trim().toLowerCase();
  const row = db.prepare('SELECT * FROM users WHERE email = ?').get(email) as Record<string, unknown> | undefined;
  if (!row || !verifySecretScrypt(input.password, String(row.password_hash))) {
    throw new Error('Invalid email or password.');
  }
  return mapUserRow(row);
}

export function recoverUserPassword(input: {
  email: string;
  recoveryCode: string;
  newPassword: string;
}): { newRecoveryCode: string } {
  const db = getDb();
  const email = input.email.trim().toLowerCase();
  if (input.newPassword.length < 8 || input.newPassword.length > 128) {
    throw new Error('New password must be between 8 and 128 characters.');
  }
  const row = db.prepare('SELECT * FROM users WHERE email = ?').get(email) as Record<string, unknown> | undefined;
  if (!row || !verifySecretScrypt(input.recoveryCode.trim().toUpperCase(), String(row.recovery_code_hash))) {
    throw new Error('Invalid email or backup recovery code.');
  }
  const newRecoveryCode = generateRecoveryCode();
  const userId = String(row.id);

  db.prepare(`
    UPDATE users SET password_hash = ?, recovery_code_hash = ?, updated_at = ? WHERE id = ?
  `).run(
    hashSecretScrypt(input.newPassword),
    hashSecretScrypt(newRecoveryCode),
    nowIso(),
    userId
  );

  // Invalidate existing sessions after password reset
  db.prepare('DELETE FROM sessions WHERE user_id = ?').run(userId);
  return { newRecoveryCode };
}

export function createSession(userId: string, userAgent: string): { token: string; expiresAt: string } {
  const db = getDb();
  const token = crypto.randomBytes(32).toString('base64url');
  const tokenHash = hashSessionToken(token);
  const now = nowIso();
  const expiresAt = new Date(Date.now() + SESSION_TTL_MS).toISOString();

  db.prepare(`
    INSERT INTO sessions (token_hash, user_id, user_agent, created_at, last_seen_at, expires_at)
    VALUES (?, ?, ?, ?, ?, ?)
  `).run(tokenHash, userId, userAgent.slice(0, 220), now, now, expiresAt);

  return { token, expiresAt };
}

export function extractSessionToken(req: Request): string | null {
  const authHeader = req.headers.authorization;
  if (typeof authHeader === 'string' && authHeader.startsWith('Bearer ')) {
    const token = authHeader.slice(7).trim();
    if (token) return token;
  }

  const cookieHeader = req.headers.cookie;
  if (typeof cookieHeader === 'string') {
    const pairs = cookieHeader.split(';');
    for (const pair of pairs) {
      const idx = pair.indexOf('=');
      if (idx === -1) continue;
      const key = pair.slice(0, idx).trim();
      if (key === SESSION_COOKIE_NAME) {
        return decodeURIComponent(pair.slice(idx + 1).trim());
      }
    }
  }

  return null;
}

export function verifySession(token: string): AuthUser | null {
  if (!token || token.length < 20) return null;
  const db = getDb();
  const tokenHash = hashSessionToken(token);
  const row = db.prepare(`
    SELECT s.expires_at, u.*
    FROM sessions s
    JOIN users u ON u.id = s.user_id
    WHERE s.token_hash = ?
  `).get(tokenHash) as Record<string, unknown> | undefined;

  if (!row) return null;
  if (new Date(String(row.expires_at)).getTime() <= Date.now()) {
    db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(tokenHash);
    return null;
  }

  db.prepare('UPDATE sessions SET last_seen_at = ? WHERE token_hash = ?').run(nowIso(), tokenHash);
  return mapUserRow(row);
}

export function revokeSession(token: string): void {
  if (!token) return;
  const db = getDb();
  db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(hashSessionToken(token));
}

export function listUserSessions(userId: string, currentToken: string | null) {
  const db = getDb();
  const currentHash = currentToken ? hashSessionToken(currentToken) : '';
  const rows = db.prepare(`
    SELECT token_hash, user_agent, created_at, last_seen_at, expires_at
    FROM sessions
    WHERE user_id = ?
    ORDER BY last_seen_at DESC
  `).all(userId) as Array<Record<string, unknown>>;

  return rows.map((r) => ({
    id: String(r.token_hash).slice(0, 12),
    userAgent: String(r.user_agent || 'Browser session'),
    createdAt: String(r.created_at),
    lastSeenAt: String(r.last_seen_at),
    expiresAt: String(r.expires_at),
    current: String(r.token_hash) === currentHash,
  }));
}

export function revokeAllOtherSessions(userId: string, currentToken: string | null): number {
  const db = getDb();
  if (currentToken) {
    const res = db.prepare('DELETE FROM sessions WHERE user_id = ? AND token_hash != ?').run(
      userId,
      hashSessionToken(currentToken)
    );
    return Number(res.changes || 0);
  }
  const res = db.prepare('DELETE FROM sessions WHERE user_id = ?').run(userId);
  return Number(res.changes || 0);
}

export function updateUserProfile(
  userId: string,
  patch: {
    name?: string;
    memoryEnabled?: boolean;
    preferences?: Partial<UserPreferences>;
  }
): AuthUser {
  const db = getDb();
  const existing = db.prepare('SELECT * FROM users WHERE id = ?').get(userId) as Record<string, unknown> | undefined;
  if (!existing) throw new Error('Account not found');

  const currentUser = mapUserRow(existing);
  const nextName = patch.name !== undefined ? patch.name.trim() : currentUser.name;
  if (nextName.length < 2 || nextName.length > 60) {
    throw new Error('Name must be between 2 and 60 characters.');
  }
  const nextMemoryEnabled = patch.memoryEnabled !== undefined ? patch.memoryEnabled : currentUser.memoryEnabled;
  const nextPrefs = parsePreferences(JSON.stringify({ ...currentUser.preferences, ...(patch.preferences || {}) }));

  db.prepare(`
    UPDATE users SET name = ?, memory_enabled = ?, preferences_json = ?, updated_at = ? WHERE id = ?
  `).run(nextName, nextMemoryEnabled ? 1 : 0, JSON.stringify(nextPrefs), nowIso(), userId);

  const updated = db.prepare('SELECT * FROM users WHERE id = ?').get(userId) as Record<string, unknown>;
  return mapUserRow(updated);
}

export function deleteUserAccount(userId: string): void {
  const db = getDb();
  db.prepare('DELETE FROM users WHERE id = ?').run(userId);
  const safeUser = userId.replace(/[^a-zA-Z0-9_-]/g, '');
  if (safeUser) {
    const userDir = path.resolve(UPLOADS_ROOT, safeUser);
    if (userDir.startsWith(UPLOADS_ROOT + path.sep)) {
      fs.rmSync(userDir, { recursive: true, force: true });
    }
  }
}

export function setSessionCookie(req: Request, res: Response, token: string): void {
  const isHttps =
    req.secure ||
    req.headers['x-forwarded-proto'] === 'https' ||
    process.env.NODE_ENV === 'production';

  const parts = [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}`,
    'Path=/',
    'HttpOnly',
    `Max-Age=${Math.floor(SESSION_TTL_MS / 1000)}`,
  ];

  if (isHttps) {
    parts.push('Secure', 'SameSite=None', 'Partitioned');
  } else {
    parts.push('SameSite=Lax');
  }

  res.setHeader('Set-Cookie', parts.join('; '));
}

export function clearSessionCookie(req: Request, res: Response): void {
  const isHttps =
    req.secure ||
    req.headers['x-forwarded-proto'] === 'https' ||
    process.env.NODE_ENV === 'production';

  const parts = [
    `${SESSION_COOKIE_NAME}=`,
    'Path=/',
    'HttpOnly',
    'Max-Age=0',
  ];

  if (isHttps) {
    parts.push('Secure', 'SameSite=None', 'Partitioned');
  } else {
    parts.push('SameSite=Lax');
  }

  res.setHeader('Set-Cookie', parts.join('; '));
}
