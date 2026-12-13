import { Router } from 'express';
import {
  clearSessionCookie,
  createSession,
  deleteUserAccount,
  listUserSessions,
  loginUser,
  quickStartUser,
  recoverUserPassword,
  registerUser,
  revokeAllOtherSessions,
  revokeSession,
  setSessionCookie,
  updateUserProfile,
} from '../auth/authService.ts';
import { getDb } from '../db/sqlite.ts';
import { createRateLimiter, requireAuth } from '../middleware/security.ts';

export const authRouter = Router();

const authLimiter = createRateLimiter({ windowMs: 60_000, max: 20, keyPrefix: 'auth' });

authRouter.get('/me', (req, res) => {
  // Lightweight check without forcing 401 on landing
  const headerToken = req.headers.authorization?.startsWith('Bearer ')
    ? req.headers.authorization.slice(7).trim()
    : null;
  if (!headerToken && !req.headers.cookie) {
    res.json({ user: null });
    return;
  }
  import('../auth/authService.ts').then(({ extractSessionToken, verifySession }) => {
    const token = extractSessionToken(req);
    const user = token ? verifySession(token) : null;
    res.json({ user });
  });
});

authRouter.post('/quick-start', authLimiter, (req, res) => {
  try {
    const { name } = req.body || {};
    const { user } = quickStartUser(String(name || ''));
    const session = createSession(user.id, String(req.headers['user-agent'] || ''));
    setSessionCookie(req, res, session.token);
    res.status(201).json({ user, token: session.token });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Workspace setup failed.' });
  }
});

authRouter.post('/register', authLimiter, (req, res) => {
  try {
    const { email, name, password } = req.body || {};
    const { user, recoveryCode } = registerUser({
      email: String(email || ''),
      name: String(name || ''),
      password: String(password || ''),
    });
    const session = createSession(user.id, String(req.headers['user-agent'] || ''));
    setSessionCookie(req, res, session.token);
    res.status(201).json({ user, recoveryCode, token: session.token });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Registration failed.' });
  }
});

authRouter.post('/login', authLimiter, (req, res) => {
  try {
    const { email, password } = req.body || {};
    const user = loginUser({
      email: String(email || ''),
      password: String(password || ''),
    });
    const session = createSession(user.id, String(req.headers['user-agent'] || ''));
    setSessionCookie(req, res, session.token);
    res.json({ user, token: session.token });
  } catch (err) {
    res.status(401).json({ error: err instanceof Error ? err.message : 'Sign-in failed.' });
  }
});

authRouter.post('/recover', authLimiter, (req, res) => {
  try {
    const { email, recoveryCode, newPassword } = req.body || {};
    const result = recoverUserPassword({
      email: String(email || ''),
      recoveryCode: String(recoveryCode || ''),
      newPassword: String(newPassword || ''),
    });
    res.json({ ok: true, newRecoveryCode: result.newRecoveryCode });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Password recovery failed.' });
  }
});

authRouter.post('/logout', (req, res) => {
  import('../auth/authService.ts').then(({ extractSessionToken }) => {
    const token = extractSessionToken(req);
    if (token) revokeSession(token);
    clearSessionCookie(req, res);
    res.json({ ok: true });
  });
});

authRouter.get('/sessions', requireAuth, (req, res) => {
  const sessions = listUserSessions(req.authUser!.id, req.sessionToken || null);
  res.json({ sessions });
});

authRouter.post('/sessions/revoke-others', requireAuth, (req, res) => {
  const revoked = revokeAllOtherSessions(req.authUser!.id, req.sessionToken || null);
  res.json({ ok: true, revoked });
});

authRouter.patch('/profile', requireAuth, (req, res) => {
  try {
    const { name, memoryEnabled, preferences } = req.body || {};
    const user = updateUserProfile(req.authUser!.id, { name, memoryEnabled, preferences });
    res.json({ user });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Profile update failed.' });
  }
});

authRouter.get('/export-account', requireAuth, (req, res) => {
  const db = getDb();
  const uid = req.authUser!.id;
  const payload = {
    exportedAt: new Date().toISOString(),
    platform: 'STRANGE 11',
    user: req.authUser,
    projects: db.prepare('SELECT * FROM projects WHERE user_id = ?').all(uid),
    conversations: db.prepare('SELECT * FROM conversations WHERE user_id = ?').all(uid),
    messages: db.prepare('SELECT * FROM messages WHERE user_id = ?').all(uid),
    notebooks: db.prepare('SELECT * FROM notebooks WHERE user_id = ?').all(uid),
    memories: db.prepare('SELECT * FROM memories WHERE user_id = ?').all(uid),
    research: db.prepare('SELECT * FROM research_runs WHERE user_id = ?').all(uid),
    agents: db.prepare('SELECT * FROM agent_runs WHERE user_id = ?').all(uid),
  };
  res.setHeader('Content-Type', 'application/json');
  res.setHeader('Content-Disposition', 'attachment; filename="strange11-account-export.json"');
  res.send(JSON.stringify(payload, null, 2));
});

authRouter.delete('/account', requireAuth, (req, res) => {
  deleteUserAccount(req.authUser!.id);
  clearSessionCookie(req, res);
  res.json({ ok: true });
});
