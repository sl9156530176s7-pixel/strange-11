import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import type {
  ActiveSessionInfo,
  AppSettings,
  LoginHistoryEntry,
  UserAccount,
  WorkspaceFile,
  WorkspaceSnapshot,
} from '../../src/types/strange.ts';

const CURRENT_SCHEMA_VERSION = 2;

const DATA_ROOT = path.resolve(process.cwd(), 'data');
const USERS_DIR = path.resolve(DATA_ROOT, 'users');
const UPLOADS_DIR = path.resolve(DATA_ROOT, 'uploads');
const BACKUPS_DIR = path.resolve(DATA_ROOT, 'backups');
const AUTH_FILE = path.resolve(DATA_ROOT, 'auth.json');

const SESSION_SECRET =
  process.env.SESSION_SECRET?.trim() || crypto.randomBytes(32).toString('hex');

function ensureDirs(): void {
  fs.mkdirSync(DATA_ROOT, { recursive: true });
  fs.mkdirSync(USERS_DIR, { recursive: true });
  fs.mkdirSync(UPLOADS_DIR, { recursive: true });
  fs.mkdirSync(BACKUPS_DIR, { recursive: true });
}

ensureDirs();

export function safeId(raw: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '');
  if (!cleaned || cleaned.length > 64) {
    throw new Error('Invalid identifier');
  }
  return cleaned;
}

export function resolveConfinedPath(baseDir: string, ...segments: string[]): string {
  const target = path.resolve(baseDir, ...segments);
  const normalizedBase = path.resolve(baseDir) + path.sep;
  if (!target.startsWith(normalizedBase)) {
    throw new Error('Access denied: path outside confined workspace');
  }
  return target;
}

function atomicWriteJson(filePath: string, data: unknown): void {
  const tmpPath = `${filePath}.${crypto.randomBytes(4).toString('hex')}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(data, null, 2), 'utf8');
  fs.renameSync(tmpPath, filePath);
}

interface StoredUserRecord {
  id: string;
  name: string;
  email: string;
  avatarDataUrl?: string;
  passwordHash: string;
  salt: string;
  createdAt: string;
  loginHistory: LoginHistoryEntry[];
  sessions: ActiveSessionInfo[];
}

function readAuthRecords(): StoredUserRecord[] {
  if (!fs.existsSync(AUTH_FILE)) return [];
  try {
    const raw = fs.readFileSync(AUTH_FILE, 'utf8');
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.map((r) => ({
      ...r,
      loginHistory: Array.isArray(r.loginHistory) ? r.loginHistory : [],
      sessions: Array.isArray(r.sessions) ? r.sessions : [],
    }));
  } catch {
    return [];
  }
}

function writeAuthRecords(records: StoredUserRecord[]): void {
  ensureDirs();
  atomicWriteJson(AUTH_FILE, records);
}

function hashPassword(password: string, salt: string): string {
  return crypto.scryptSync(password, salt, 64).toString('hex');
}

export function createSessionToken(user: UserAccount, sessionId: string): string {
  const payload = Buffer.from(
    JSON.stringify({
      id: user.id,
      email: user.email,
      name: user.name,
      sid: sessionId,
      exp: Date.now() + 7 * 24 * 60 * 60 * 1000,
    })
  ).toString('base64url');
  const sig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(payload)
    .digest('base64url');
  return `${payload}.${sig}`;
}

export function createGuestSessionToken(): { token: string; sessionId: string; user: UserAccount } {
  const sessionId = `gst_${crypto.randomBytes(8).toString('hex')}`;
  const createdAt = new Date().toISOString();
  const user: UserAccount = {
    id: 'local-operator',
    email: 'local@operator',
    name: 'Local Operator',
    createdAt,
    isGuest: true,
  };
  const payload = Buffer.from(
    JSON.stringify({
      id: user.id,
      email: user.email,
      name: user.name,
      isGuest: true,
      sid: sessionId,
      exp: Date.now() + 24 * 60 * 60 * 1000,
    })
  ).toString('base64url');
  const sig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(payload)
    .digest('base64url');
  return { token: `${payload}.${sig}`, sessionId, user };
}

export function verifySessionToken(
  token: string
): { account: UserAccount; sessionId: string } | null {
  try {
    const parts = token.split('.');
    if (parts.length !== 2) return null;
    const [payload, sig] = parts;
    const expectedSig = crypto
      .createHmac('sha256', SESSION_SECRET)
      .update(payload)
      .digest('base64url');
    const sigBuf = Buffer.from(sig);
    const expBuf = Buffer.from(expectedSig);
    if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
      return null;
    }
    const decoded = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as {
      id: string;
      email: string;
      name: string;
      isGuest?: boolean;
      sid?: string;
      exp: number;
    };
    if (!decoded.id || decoded.exp < Date.now()) return null;

    const sid = decoded.sid || '';
    if (decoded.isGuest && decoded.id === 'local-operator') {
      return {
        sessionId: sid,
        account: {
          id: 'local-operator',
          email: decoded.email || 'local@operator',
          name: decoded.name || 'Local Operator',
          createdAt: new Date().toISOString(),
          isGuest: true,
        },
      };
    }

    const records = readAuthRecords();
    const record = records.find((r) => r.id === decoded.id);
    if (!record) return null;

    if (record.sessions.length > 0 && sid) {
      const active = record.sessions.find((s) => s.sessionId === sid);
      if (!active) return null;
    }

    return {
      sessionId: sid,
      account: {
        id: record.id,
        email: record.email,
        name: record.name,
        avatarDataUrl: record.avatarDataUrl,
        createdAt: record.createdAt,
      },
    };
  } catch {
    return null;
  }
}

export function registerUser(
  name: string,
  email: string,
  password: string,
  meta?: { ip?: string; userAgent?: string }
): { user: UserAccount; token: string; sessionId: string } {
  const normalizedEmail = email.trim().toLowerCase();
  if (!normalizedEmail || !password || password.length < 6) {
    throw new Error('Valid email and password (minimum 6 characters) are required');
  }
  const records = readAuthRecords();
  if (records.some((r) => r.email === normalizedEmail)) {
    throw new Error('An account with this email already exists');
  }
  const id = `usr_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`;
  const salt = crypto.randomBytes(16).toString('hex');
  const passwordHash = hashPassword(password, salt);
  const createdAt = new Date().toISOString();
  const sessionId = `ses_${crypto.randomBytes(8).toString('hex')}`;

  const record: StoredUserRecord = {
    id,
    name: name.trim() || normalizedEmail.split('@')[0],
    email: normalizedEmail,
    passwordHash,
    salt,
    createdAt,
    loginHistory: [
      {
        id: `log_${Date.now()}`,
        timestamp: createdAt,
        ip: meta?.ip || 'unknown',
        userAgent: (meta?.userAgent || 'Browser').slice(0, 140),
        method: 'register',
      },
    ],
    sessions: [
      {
        sessionId,
        createdAt,
        lastSeenAt: createdAt,
        userAgent: (meta?.userAgent || 'Browser').slice(0, 140),
      },
    ],
  };
  records.push(record);
  writeAuthRecords(records);

  const user: UserAccount = {
    id: record.id,
    name: record.name,
    email: record.email,
    createdAt: record.createdAt,
  };
  return { user, token: createSessionToken(user, sessionId), sessionId };
}

export function loginUser(
  email: string,
  password: string,
  meta?: { ip?: string; userAgent?: string }
): { user: UserAccount; token: string; sessionId: string } {
  const normalizedEmail = email.trim().toLowerCase();
  const records = readAuthRecords();
  const found = records.find((r) => r.email === normalizedEmail);
  if (!found) {
    throw new Error('Invalid email or password');
  }
  const attempt = Buffer.from(hashPassword(password, found.salt), 'hex');
  const stored = Buffer.from(found.passwordHash, 'hex');
  if (attempt.length !== stored.length || !crypto.timingSafeEqual(attempt, stored)) {
    throw new Error('Invalid email or password');
  }

  const now = new Date().toISOString();
  const sessionId = `ses_${crypto.randomBytes(8).toString('hex')}`;
  found.loginHistory = [
    {
      id: `log_${Date.now()}`,
      timestamp: now,
      ip: meta?.ip || 'unknown',
      userAgent: (meta?.userAgent || 'Browser').slice(0, 140),
      method: 'password',
    },
    ...(found.loginHistory || []).slice(0, 19),
  ];
  found.sessions = [
    {
      sessionId,
      createdAt: now,
      lastSeenAt: now,
      userAgent: (meta?.userAgent || 'Browser').slice(0, 140),
    },
    ...(found.sessions || []).slice(0, 9),
  ];
  writeAuthRecords(records);

  const user: UserAccount = {
    id: found.id,
    name: found.name,
    email: found.email,
    avatarDataUrl: found.avatarDataUrl,
    createdAt: found.createdAt,
  };
  return { user, token: createSessionToken(user, sessionId), sessionId };
}

export function updateUserProfile(
  userId: string,
  patch: { name?: string; avatarDataUrl?: string }
): UserAccount {
  const records = readAuthRecords();
  const found = records.find((r) => r.id === userId);
  if (!found) throw new Error('Account not found');
  if (patch.name && patch.name.trim()) {
    found.name = patch.name.trim().slice(0, 80);
  }
  if (patch.avatarDataUrl !== undefined) {
    if (patch.avatarDataUrl.length > 500_000) {
      throw new Error('Profile image exceeds 500KB limit');
    }
    found.avatarDataUrl = patch.avatarDataUrl || undefined;
  }
  writeAuthRecords(records);
  return {
    id: found.id,
    name: found.name,
    email: found.email,
    avatarDataUrl: found.avatarDataUrl,
    createdAt: found.createdAt,
  };
}

export function changeUserPassword(
  userId: string,
  currentPassword: string,
  newPassword: string
): void {
  if (!newPassword || newPassword.length < 6) {
    throw new Error('New password must be at least 6 characters');
  }
  const records = readAuthRecords();
  const found = records.find((r) => r.id === userId);
  if (!found) throw new Error('Account not found');
  const attempt = Buffer.from(hashPassword(currentPassword, found.salt), 'hex');
  const stored = Buffer.from(found.passwordHash, 'hex');
  if (attempt.length !== stored.length || !crypto.timingSafeEqual(attempt, stored)) {
    throw new Error('Current password is incorrect');
  }
  const newSalt = crypto.randomBytes(16).toString('hex');
  found.salt = newSalt;
  found.passwordHash = hashPassword(newPassword, newSalt);
  writeAuthRecords(records);
}

export function getUserSecurityInfo(
  userId: string,
  currentSessionId: string
): { loginHistory: LoginHistoryEntry[]; sessions: ActiveSessionInfo[] } {
  const records = readAuthRecords();
  const found = records.find((r) => r.id === userId);
  if (!found) return { loginHistory: [], sessions: [] };
  return {
    loginHistory: found.loginHistory || [],
    sessions: (found.sessions || []).map((s) => ({
      ...s,
      current: s.sessionId === currentSessionId,
    })),
  };
}

export function revokeUserSession(userId: string, sessionId: string): ActiveSessionInfo[] {
  const records = readAuthRecords();
  const found = records.find((r) => r.id === userId);
  if (!found) return [];
  found.sessions = (found.sessions || []).filter((s) => s.sessionId !== sessionId);
  writeAuthRecords(records);
  return found.sessions;
}

export function deleteUserAccount(userId: string): void {
  const cleanId = safeId(userId);
  const records = readAuthRecords().filter((r) => r.id !== cleanId);
  writeAuthRecords(records);

  const stateFile = resolveConfinedPath(USERS_DIR, `${cleanId}.json`);
  if (fs.existsSync(stateFile)) fs.unlinkSync(stateFile);

  const userUploadDir = resolveConfinedPath(UPLOADS_DIR, cleanId);
  if (fs.existsSync(userUploadDir)) {
    fs.rmSync(userUploadDir, { recursive: true, force: true });
  }

  const userBackupDir = resolveConfinedPath(BACKUPS_DIR, cleanId);
  if (fs.existsSync(userBackupDir)) {
    fs.rmSync(userBackupDir, { recursive: true, force: true });
  }
}

export const DEFAULT_SETTINGS: AppSettings = {
  theme: 'dark',
  accentColor: 'blue',
  fontSize: 'md',
  language: 'en',
  customLanguage: '',
  personality: 'executive',
  selectedModelId: 'gemini-4-hydrogen',
  selectedMode: 'auto',
  autoRoute: true,
  voiceProvider: 'gemini',
  voiceProfileId: 'executive',
  voiceName: 'Zephyr',
  voiceLanguage: 'en-IN',
  voiceAccent: 'en-IN',
  voiceStyle: 'expressive',
  voiceSpeed: 1.0,
  voicePitch: 1.0,
  voiceVolume: 1.0,
  voicePronunciationHints: 'STRANGE 11 = Strange Eleven',
  browserVoiceURI: '',
  micDeviceId: '',
  autoSpeakResponses: false,
  wakeWordEnabled: false,
  memoryEnabled: true,
  notificationsEnabled: false,
  showStartupIntro: true,
  reducedMotion: false,
  animationsEnabled: true,
};

export interface PersistedUserData extends WorkspaceSnapshot {
  schemaVersion: number;
  files: WorkspaceFile[];
}

export function defaultUserData(): PersistedUserData {
  return {
    schemaVersion: CURRENT_SCHEMA_VERSION,
    conversations: [],
    memories: [],
    notes: [],
    todos: [],
    reminders: [],
    files: [],
    researchHistory: [],
    savedSources: [],
    codeFiles: [
      {
        id: 'code_starter_ts',
        path: 'src/hello_strange.ts',
        language: 'typescript',
        content: `// STRANGE Developer Studio — Sample TypeScript Module\nexport function greetOperator(name: string): string {\n  return \`STRANGE 11 initialized for \${name}.\`;\n}\n\nconsole.log(greetOperator('Operator'));\n`,
        updatedAt: new Date().toISOString(),
      },
      {
        id: 'code_starter_html',
        path: 'preview/index.html',
        language: 'html',
        content: `<!DOCTYPE html>\n<html>\n<head>\n<style>\n  body { background: #05070C; color: #E2E8F0; font-family: system-ui; display: grid; place-items: center; height: 100vh; margin: 0; }\n  .card { border: 1px solid #1E293B; padding: 24px 32px; border-radius: 12px; text-align: center; }\n  h1 { color: #22D3EE; margin: 0 0 8px; }\n</style>\n</head>\n<body>\n  <div class="card">\n    <h1>STRANGE 11 Preview</h1>\n    <p>Isolated browser sandbox running cleanly.</p>\n  </div>\n</body>\n</html>`,
        updatedAt: new Date().toISOString(),
      },
    ],
    creativeProjects: [],
    generatedImages: [],
    agentTasks: [],
    settings: { ...DEFAULT_SETTINGS },
  };
}

// Versioned Database Schema Migration Engine
function migrateUserData(raw: Partial<PersistedUserData>): PersistedUserData {
  const base = defaultUserData();
  const migrated: PersistedUserData = {
    schemaVersion: CURRENT_SCHEMA_VERSION,
    conversations: Array.isArray(raw.conversations) ? raw.conversations : [],
    memories: Array.isArray(raw.memories) ? raw.memories : [],
    notes: Array.isArray(raw.notes) ? raw.notes : [],
    todos: Array.isArray(raw.todos) ? raw.todos : [],
    reminders: Array.isArray(raw.reminders) ? raw.reminders : [],
    files: Array.isArray(raw.files) ? raw.files : [],
    researchHistory: Array.isArray(raw.researchHistory) ? raw.researchHistory : [],
    savedSources: Array.isArray(raw.savedSources) ? raw.savedSources : [],
    codeFiles: Array.isArray(raw.codeFiles) && raw.codeFiles.length > 0 ? raw.codeFiles : base.codeFiles,
    creativeProjects: Array.isArray(raw.creativeProjects) ? raw.creativeProjects : [],
    generatedImages: Array.isArray(raw.generatedImages) ? raw.generatedImages : [],
    agentTasks: Array.isArray(raw.agentTasks) ? raw.agentTasks : [],
    settings: { ...DEFAULT_SETTINGS, ...(raw.settings || {}) },
  };

  // Migrate v1 'fast'/'reasoning' modes to v2 'quick'/'deep_think'
  if ((raw.schemaVersion || 1) < 2) {
    const modeMap: Record<string, AppSettings['selectedMode']> = {
      fast: 'quick',
      reasoning: 'deep_think',
    };
    const oldMode = String(migrated.settings.selectedMode);
    if (modeMap[oldMode]) {
      migrated.settings.selectedMode = modeMap[oldMode];
    }
  }
  return migrated;
}

export function readUserData(userId: string): PersistedUserData {
  ensureDirs();
  const cleanId = safeId(userId);
  const filePath = resolveConfinedPath(USERS_DIR, `${cleanId}.json`);
  if (!fs.existsSync(filePath)) {
    return defaultUserData();
  }
  try {
    const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8')) as Partial<PersistedUserData>;
    const migrated = migrateUserData(parsed);
    if ((parsed.schemaVersion || 1) < CURRENT_SCHEMA_VERSION) {
      atomicWriteJson(filePath, migrated);
    }
    return migrated;
  } catch {
    return defaultUserData();
  }
}

export function writeUserData(userId: string, data: PersistedUserData): void {
  ensureDirs();
  const cleanId = safeId(userId);
  const filePath = resolveConfinedPath(USERS_DIR, `${cleanId}.json`);
  atomicWriteJson(filePath, {
    ...data,
    schemaVersion: CURRENT_SCHEMA_VERSION,
  });
}

export function createUserBackup(userId: string): { id: string; createdAt: string; size: number } {
  ensureDirs();
  const cleanId = safeId(userId);
  const backupDir = resolveConfinedPath(BACKUPS_DIR, cleanId);
  fs.mkdirSync(backupDir, { recursive: true });
  const data = readUserData(cleanId);
  const backupId = `bkp_${Date.now()}`;
  const target = resolveConfinedPath(backupDir, `${backupId}.json`);
  const payload = {
    backupId,
    createdAt: new Date().toISOString(),
    data,
  };
  atomicWriteJson(target, payload);
  const stat = fs.statSync(target);
  return { id: backupId, createdAt: payload.createdAt, size: stat.size };
}

export function listUserBackups(
  userId: string
): Array<{ id: string; createdAt: string; size: number }> {
  ensureDirs();
  const cleanId = safeId(userId);
  const backupDir = resolveConfinedPath(BACKUPS_DIR, cleanId);
  if (!fs.existsSync(backupDir)) return [];
  return fs
    .readdirSync(backupDir)
    .filter((f) => f.endsWith('.json'))
    .map((f) => {
      const full = resolveConfinedPath(backupDir, f);
      const stat = fs.statSync(full);
      return {
        id: f.replace(/\.json$/, ''),
        createdAt: stat.mtime.toISOString(),
        size: stat.size,
      };
    })
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export function restoreUserBackup(userId: string, backupId: string): PersistedUserData {
  const cleanId = safeId(userId);
  const cleanBackup = safeId(backupId);
  const backupDir = resolveConfinedPath(BACKUPS_DIR, cleanId);
  const target = resolveConfinedPath(backupDir, `${cleanBackup}.json`);
  if (!fs.existsSync(target)) throw new Error('Backup snapshot not found');
  const parsed = JSON.parse(fs.readFileSync(target, 'utf8')) as {
    data: Partial<PersistedUserData>;
  };
  const migrated = migrateUserData(parsed.data || {});
  writeUserData(cleanId, migrated);
  return migrated;
}

export function getUserStorageBytes(userId: string): number {
  const data = readUserData(userId);
  return data.files.reduce((acc, f) => acc + (f.size || 0), 0);
}

export function saveUserBinaryFile(
  userId: string,
  fileId: string,
  buffer: Buffer
): string {
  ensureDirs();
  const cleanUser = safeId(userId);
  const cleanFile = safeId(fileId);
  const userDir = resolveConfinedPath(UPLOADS_DIR, cleanUser);
  fs.mkdirSync(userDir, { recursive: true });
  const target = resolveConfinedPath(userDir, `${cleanFile}.bin`);
  fs.writeFileSync(target, buffer);
  return target;
}

export function readUserBinaryFile(userId: string, fileId: string): Buffer | null {
  const cleanUser = safeId(userId);
  const cleanFile = safeId(fileId);
  const userDir = resolveConfinedPath(UPLOADS_DIR, cleanUser);
  const target = resolveConfinedPath(userDir, `${cleanFile}.bin`);
  if (!fs.existsSync(target)) return null;
  return fs.readFileSync(target);
}

export function deleteUserBinaryFile(userId: string, fileId: string): void {
  const cleanUser = safeId(userId);
  const cleanFile = safeId(fileId);
  const userDir = resolveConfinedPath(UPLOADS_DIR, cleanUser);
  const target = resolveConfinedPath(userDir, `${cleanFile}.bin`);
  if (fs.existsSync(target)) {
    fs.unlinkSync(target);
  }
}
