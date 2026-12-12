import crypto from 'crypto';
import fs from 'fs';
import path from 'path';

const DATA_ROOT = path.resolve(process.cwd(), 'data');
const OWNER_FILE = path.resolve(DATA_ROOT, 'owner.json');

const OWNER_TOKEN_SECRET =
  process.env.SESSION_SECRET?.trim() || crypto.randomBytes(32).toString('hex');

interface StoredOwnerRecord {
  passwordHash: string;
  salt: string;
  createdAt: string;
}

function ensureDataDir(): void {
  fs.mkdirSync(DATA_ROOT, { recursive: true });
}

function readOwnerRecord(): StoredOwnerRecord | null {
  if (!fs.existsSync(OWNER_FILE)) return null;
  try {
    const raw = fs.readFileSync(OWNER_FILE, 'utf8');
    const parsed = JSON.parse(raw) as Partial<StoredOwnerRecord>;
    if (
      typeof parsed.passwordHash === 'string' &&
      typeof parsed.salt === 'string' &&
      parsed.passwordHash.length > 0 &&
      parsed.salt.length > 0
    ) {
      return {
        passwordHash: parsed.passwordHash,
        salt: parsed.salt,
        createdAt: parsed.createdAt || new Date().toISOString(),
      };
    }
    return null;
  } catch {
    return null;
  }
}

function hashPasscode(passcode: string, salt: string): string {
  return crypto.scryptSync(passcode, salt, 64).toString('hex');
}

function getEnvOwnerCode(): string {
  return process.env.OWNER_ACCESS_CODE?.trim() || '';
}

export function getOwnerStatus(): {
  configuredViaEnv: boolean;
  claimed: boolean;
  setupRequired: boolean;
} {
  const configuredViaEnv = getEnvOwnerCode().length > 0;
  const claimed = readOwnerRecord() !== null;
  return {
    configuredViaEnv,
    claimed,
    setupRequired: !configuredViaEnv && !claimed,
  };
}

export function claimOwnerPasscode(passcode: string): { ok: true } {
  if (getEnvOwnerCode().length > 0) {
    throw new Error('Owner passcode is already configured via server secrets.');
  }
  const existing = readOwnerRecord();
  if (existing) {
    throw new Error('Owner passcode has already been claimed.');
  }
  const clean = passcode.trim();
  if (clean.length < 6 || clean.length > 128) {
    throw new Error('Owner passcode must be between 6 and 128 characters.');
  }

  ensureDataDir();
  const salt = crypto.randomBytes(16).toString('hex');
  const passwordHash = hashPasscode(clean, salt);
  const record: StoredOwnerRecord = {
    passwordHash,
    salt,
    createdAt: new Date().toISOString(),
  };

  // Use exclusive write flag ('wx') so concurrent first-run setup cannot overwrite an existing claim.
  try {
    fs.writeFileSync(OWNER_FILE, JSON.stringify(record, null, 2), { encoding: 'utf8', flag: 'wx' });
  } catch (err) {
    if ((err as NodeJS.ErrnoException)?.code === 'EEXIST') {
      throw new Error('Owner passcode has already been claimed.');
    }
    throw err;
  }

  return { ok: true };
}

export function verifyOwnerPasscode(passcode: string): boolean {
  const candidate = passcode.trim();
  if (!candidate) return false;

  const envCode = getEnvOwnerCode();
  if (envCode.length > 0) {
    const a = crypto.createHash('sha256').update(candidate).digest();
    const b = crypto.createHash('sha256').update(envCode).digest();
    return crypto.timingSafeEqual(a, b);
  }

  const record = readOwnerRecord();
  if (!record) return false;

  const candidateHash = Buffer.from(hashPasscode(candidate, record.salt), 'hex');
  const expectedHash = Buffer.from(record.passwordHash, 'hex');
  if (candidateHash.length !== expectedHash.length) return false;
  return crypto.timingSafeEqual(candidateHash, expectedHash);
}

export function createOwnerSessionToken(): string {
  const payload = Buffer.from(
    JSON.stringify({
      role: 'owner',
      jti: crypto.randomBytes(8).toString('hex'),
      exp: Date.now() + 12 * 60 * 60 * 1000,
    })
  ).toString('base64url');
  const sig = crypto
    .createHmac('sha256', OWNER_TOKEN_SECRET)
    .update(payload)
    .digest('base64url');
  return `${payload}.${sig}`;
}

export function verifyOwnerToken(token: string | undefined | null): boolean {
  if (!token || typeof token !== 'string') return false;
  const parts = token.split('.');
  if (parts.length !== 2) return false;
  const [payload, sig] = parts;
  const expected = crypto
    .createHmac('sha256', OWNER_TOKEN_SECRET)
    .update(payload)
    .digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expected);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return false;
  }
  try {
    const decoded = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as {
      role?: string;
      exp?: number;
    };
    return decoded.role === 'owner' && typeof decoded.exp === 'number' && decoded.exp > Date.now();
  } catch {
    return false;
  }
}
