import 'dotenv/config';
import express, { Request, Response, NextFunction } from 'express';
import http from 'http';
import path from 'path';
import fs from 'fs';
import crypto from 'crypto';
import { WebSocketServer, WebSocket } from 'ws';
import {
  FunctionDeclaration,
  LiveServerMessage,
  Modality,
  Type,
} from '@google/genai';
import { createServer as createViteServer } from 'vite';
import { ai, hasGeminiKey, liveAi, ttsAi } from './server/ai/geminiClient.ts';
import {
  buildSystemInstruction,
  callExternalProviderText,
  compareModels,
  getModelPerformanceStats,
  getModelRegistry,
  getRecentServerErrors,
  getServiceCapabilities,
  getUsageSummary,
  recordModelMetric,
  recordServerError,
  resolveRouting,
} from './server/ai/providers.ts';
import {
  appendAuditLog,
  changeUserPassword,
  createGuestSessionToken,
  createUserBackup,
  deleteUserAccount,
  deleteUserBinaryFile,
  getUserSecurityInfo,
  getUserStorageBytes,
  getWorkspaceAggregateStats,
  listUserBackups,
  loginUser,
  readAdminConfig,
  readAuditLogs,
  readUserBinaryFile,
  readUserData,
  registerUser,
  restoreUserBackup,
  revokeUserSession,
  safeId,
  saveUserBinaryFile,
  updateUserProfile,
  verifySessionToken,
  writeAdminConfig,
  writeUserData,
} from './server/storage/workspaceStore.ts';
import {
  claimOwnerPasscode,
  createOwnerSessionToken,
  getOwnerStatus,
  verifyOwnerPasscode,
  verifyOwnerToken,
} from './server/storage/ownerVault.ts';
import { createOwnerSourceBundle } from './server/storage/sourceExporter.ts';
import {
  applyPronunciationNormalization,
  buildSpeechStyleDirective,
  getVoiceCatalog,
  isSupportedGeminiVoice,
  recordVoiceMetric,
} from './server/ai/voiceCatalog.ts';
import {
  IMAGE_STYLE_DESCRIPTORS,
  compileImagePrompt,
  formatFriendlyImageError,
  generateOrEditImageAsset,
  getImageModelRegistry,
  isValidImageAspectRatio,
  isValidImageResolution,
  isValidImageStyle,
} from './server/ai/imageStudio.ts';
import {
  buildDocxBuffer,
  buildPdfBuffer,
  buildSpreadsheetBuffer,
  parseUploadedFile,
} from './server/tools/fileProcessor.ts';
import {
  analyzeYouTubeVideo,
  compareYouTubeVideos,
  runInternetResearch,
  searchYouTubeVideos,
} from './server/tools/researchAndYoutube.ts';
import { retrieveRelevantKnowledge } from './server/tools/retrieval.ts';
import type {
  AIMode,
  ChatMessage,
  GeneratedImageItem,
  ImageAspectRatio,
  ImageResolutionId,
  ImageStyleId,
  LanguageCode,
  PersonalityId,
  UserAccount,
  VoiceProfileId,
  VoiceStyleId,
  WorkspaceFile,
  WorkspaceSnapshot,
  WorkspaceTab,
} from './src/types/strange.ts';

const PORT = Number(process.env.PORT || 3000);
const app = express();
app.set('trust proxy', 1);
app.use(express.json({ limit: '25mb' }));

// Cross-origin & PWA preflight support for mobile clients and static GitHub Pages frontends
app.use('/api', (req: Request, res: Response, next: NextFunction) => {
  const origin = req.headers.origin;
  res.setHeader('Access-Control-Allow-Origin', origin || '*');
  res.setHeader('Vary', 'Origin');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
  res.setHeader(
    'Access-Control-Allow-Headers',
    'Content-Type, Authorization, X-Owner-Token'
  );
  res.setHeader('Access-Control-Expose-Headers', 'Content-Disposition');
  if (req.method === 'OPTIONS') {
    return res.status(204).end();
  }
  return next();
});

// Simple sliding-window rate limiter for /api/*
const rateBuckets = new Map<string, { count: number; resetAt: number }>();
app.use('/api', (req: Request, res: Response, next: NextFunction) => {
  const key = req.ip || 'unknown';
  const now = Date.now();
  const bucket = rateBuckets.get(key);
  if (!bucket || bucket.resetAt < now) {
    rateBuckets.set(key, { count: 1, resetAt: now + 60_000 });
    return next();
  }
  bucket.count += 1;
  if (bucket.count > 240) {
    return res.status(429).json({ error: 'Rate limit exceeded. Please wait briefly.' });
  }
  return next();
});

interface AuthedRequest extends Request {
  userId: string;
  sessionId: string;
  account: UserAccount | null;
  isOwner: boolean;
}

function resolveUserContext(req: Request, _res: Response, next: NextFunction): void {
  const r = req as unknown as AuthedRequest;
  const ownerHeader = req.headers['x-owner-token'];
  const ownerToken = Array.isArray(ownerHeader) ? ownerHeader[0] : ownerHeader;
  r.isOwner = verifyOwnerToken(ownerToken);

  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    const token = authHeader.slice(7).trim();
    const verified = verifySessionToken(token);
    if (verified) {
      r.userId = safeId(verified.account.id);
      r.sessionId = verified.sessionId;
      r.account = verified.account;
      return next();
    }
  }
  r.userId = 'local-operator';
  r.sessionId = '';
  r.account = null;
  next();
}

app.use('/api', resolveUserContext);

function requireRegisteredAuth(req: Request, res: Response, next: NextFunction): void {
  const r = req as unknown as AuthedRequest;
  if (!r.account || r.account.isGuest) {
    res.status(401).json({ error: 'Authentication required for this account action.' });
    return;
  }
  next();
}

function requireVoiceAuth(req: Request, res: Response, next: NextFunction): void {
  const r = req as unknown as AuthedRequest;
  if (!r.account) {
    res.status(401).json({ error: 'Authenticated workspace session required for Voice API access.' });
    return;
  }
  next();
}

function requireSessionAuth(req: Request, res: Response, next: NextFunction): void {
  const r = req as unknown as AuthedRequest;
  if (!r.account) {
    res.status(401).json({ error: 'Authenticated workspace session required.' });
    return;
  }
  next();
}

function requireOwnerAuth(req: Request, res: Response, next: NextFunction): void {
  const r = req as unknown as AuthedRequest;
  if (!r.isOwner) {
    res.status(403).json({
      error: 'Owner access required. Unlock Owner Mode with your secret passcode to access source and core tools.',
    });
    return;
  }
  next();
}

const ownerAttemptBuckets = new Map<string, { count: number; resetAt: number }>();
function ownerAuthRateLimit(req: Request, res: Response, next: NextFunction): void {
  const key = req.ip || 'unknown';
  const now = Date.now();
  const bucket = ownerAttemptBuckets.get(key);
  if (!bucket || bucket.resetAt < now) {
    ownerAttemptBuckets.set(key, { count: 1, resetAt: now + 5 * 60_000 });
    return next();
  }
  bucket.count += 1;
  if (bucket.count > 12) {
    res.status(429).json({
      error: 'Too many Owner passcode attempts. Please wait a few minutes and try again.',
    });
    return;
  }
  next();
}

// Dedicated tighter rate limiter for expensive Voice TTS & Transcription endpoints
const voiceRateBuckets = new Map<string, { count: number; resetAt: number }>();
function voiceRateLimit(req: Request, res: Response, next: NextFunction): void {
  const r = req as unknown as AuthedRequest;
  const key = `${req.ip || 'unknown'}:${r.userId || 'anon'}`;
  const now = Date.now();
  const bucket = voiceRateBuckets.get(key);
  if (!bucket || bucket.resetAt < now) {
    voiceRateBuckets.set(key, { count: 1, resetAt: now + 60_000 });
    return next();
  }
  bucket.count += 1;
  if (bucket.count > 45) {
    res.status(429).json({
      error: 'Voice API rate limit exceeded (45 requests/min). Please wait briefly.',
    });
    return;
  }
  next();
}

// Dedicated rate limiter for Image Generation & Editing endpoints
const imageRateBuckets = new Map<string, { count: number; resetAt: number }>();
function imageRateLimit(req: Request, res: Response, next: NextFunction): void {
  const r = req as unknown as AuthedRequest;
  const key = `${req.ip || 'unknown'}:${r.userId || 'anon'}`;
  const now = Date.now();
  const bucket = imageRateBuckets.get(key);
  if (!bucket || bucket.resetAt < now) {
    imageRateBuckets.set(key, { count: 1, resetAt: now + 60_000 });
    return next();
  }
  bucket.count += 1;
  if (bucket.count > 30) {
    res.status(429).json({
      error: 'Image Studio rate limit exceeded (30 requests/min). Please wait briefly.',
    });
    return;
  }
  next();
}

// Health, Capabilities & Model Registry
app.get('/api/health', (_req, res) => {
  res.json({
    ok: true,
    geminiConfigured: hasGeminiKey(),
    uptimeSec: Math.round(process.uptime()),
    memoryMb: Math.round(process.memoryUsage().rss / (1024 * 1024)),
    timestamp: new Date().toISOString(),
  });
});

app.get('/api/capabilities', (req, res) => {
  const r = req as unknown as AuthedRequest;
  res.json({
    capabilities: getServiceCapabilities(),
    storageBytes: getUserStorageBytes(r.userId),
    uptimeSec: Math.round(process.uptime()),
    adminConfig: readAdminConfig(),
    version: '3.0.0',
  });
});

app.get('/api/models', (req, res) => {
  const r = req as unknown as AuthedRequest;
  const registry = getModelRegistry();
  res.json({
    models: r.isOwner
      ? registry
      : registry.map((m) => ({
          ...m,
          requiresEnvKey: m.connected ? 'Configured' : 'Protected',
        })),
    stats: r.isOwner ? getModelPerformanceStats() : [],
  });
});

app.get('/api/usage/summary', (req, res) => {
  const r = req as unknown as AuthedRequest;
  res.json(getUsageSummary(getUserStorageBytes(r.userId)));
});

// Owner Secret Passcode & Core Access Routes
app.get('/api/owner/status', (req, res) => {
  const r = req as unknown as AuthedRequest;
  res.json({
    ...getOwnerStatus(),
    ownerUnlocked: r.isOwner,
  });
});

app.post('/api/owner/setup', ownerAuthRateLimit, (req, res) => {
  try {
    const { passcode } = (req.body || {}) as { passcode?: string };
    claimOwnerPasscode(typeof passcode === 'string' ? passcode : '');
    const ownerToken = createOwnerSessionToken();
    appendAuditLog({
      action: 'owner.setup',
      actor: 'owner',
      detail: 'Owner secret passcode claimed on server.',
    });
    res.json({
      ok: true,
      ownerToken,
      ...getOwnerStatus(),
      ownerUnlocked: true,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unable to set up owner passcode.';
    const status = message.includes('already') ? 403 : 400;
    res.status(status).json({ error: message });
  }
});

app.post('/api/owner/unlock', ownerAuthRateLimit, (req, res) => {
  const { passcode } = (req.body || {}) as { passcode?: string };
  const status = getOwnerStatus();
  if (status.setupRequired) {
    return res.status(409).json({
      error: 'Owner passcode has not been claimed yet. Complete first-run Owner setup first.',
    });
  }
  if (!verifyOwnerPasscode(typeof passcode === 'string' ? passcode : '')) {
    appendAuditLog({
      action: 'owner.unlock_failed',
      actor: 'system',
      detail: `Rejected Owner unlock attempt from ${req.ip || 'unknown'}`,
    });
    return res.status(401).json({ error: 'Invalid Owner secret passcode.' });
  }
  const ownerToken = createOwnerSessionToken();
  appendAuditLog({
    action: 'owner.unlock',
    actor: 'owner',
    detail: 'Owner Mode unlocked via passcode verification.',
  });
  res.json({
    ok: true,
    ownerToken,
    ...status,
    ownerUnlocked: true,
  });
});

app.post('/api/owner/lock', (_req, res) => {
  appendAuditLog({
    action: 'owner.lock',
    actor: 'owner',
    detail: 'Owner Mode session locked by user.',
  });
  res.json({ ok: true, ownerUnlocked: false });
});

// Owner-Only Full Project Source Archive Export (excludes secrets & runtime data)
app.get('/api/owner/source-bundle', requireOwnerAuth, async (_req, res) => {
  try {
    const bundle = await createOwnerSourceBundle();
    appendAuditLog({
      action: 'owner.source_bundle_exported',
      actor: 'owner',
      detail: `Exported complete source archive (${bundle.fileCount} files).`,
    });
    res.setHeader('Content-Type', 'application/zip');
    res.setHeader('Content-Disposition', `attachment; filename="${bundle.filename}"`);
    res.setHeader('Cache-Control', 'no-store');
    res.send(bundle.buffer);
  } catch (err) {
    res.status(500).json({
      error: err instanceof Error ? err.message : 'Unable to generate source archive.',
    });
  }
});

// Owner-Only Admin Control Center Routes
app.get('/api/admin/overview', requireOwnerAuth, (_req, res) => {
  res.json({
    version: '3.0.0',
    product: 'STRANGE 11 V3',
    creator: 'Soham Lokhande',
    company: 'STRANGE CREATION',
    health: {
      ok: true,
      uptimeSec: Math.round(process.uptime()),
      memoryMb: Math.round(process.memoryUsage().rss / (1024 * 1024)),
      nodeVersion: process.version,
      timestamp: new Date().toISOString(),
    },
    capabilities: getServiceCapabilities(),
    models: getModelRegistry(),
    modelStats: getModelPerformanceStats(),
    usage: getUsageSummary(),
    workspaceTotals: getWorkspaceAggregateStats(),
    recentErrors: getRecentServerErrors(),
    auditLogs: readAuditLogs(),
    adminConfig: readAdminConfig(),
  });
});

app.patch('/api/admin/config', requireOwnerAuth, (req, res) => {
  const body = (req.body || {}) as {
    maintenanceBanner?: string;
    disabledTabs?: WorkspaceTab[];
  };
  const current = readAdminConfig();
  const next = writeAdminConfig({
    maintenanceBanner:
      body.maintenanceBanner !== undefined ? body.maintenanceBanner : current.maintenanceBanner,
    disabledTabs: Array.isArray(body.disabledTabs) ? body.disabledTabs : current.disabledTabs,
  });
  appendAuditLog({
    action: 'admin.config_updated',
    actor: 'owner',
    detail: `Maintenance banner ${next.maintenanceBanner ? 'set' : 'cleared'}; disabled tabs: ${next.disabledTabs.join(', ') || 'none'}`,
  });
  res.json({ adminConfig: next });
});

// Authentication & Account Security Routes
app.post('/api/auth/register', (req, res) => {
  try {
    const { name, email, password } = req.body as {
      name?: string;
      email?: string;
      password?: string;
    };
    const result = registerUser(name || '', email || '', password || '', {
      ip: req.ip,
      userAgent: req.headers['user-agent'],
    });
    res.json(result);
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Registration failed' });
  }
});

app.post('/api/auth/login', (req, res) => {
  try {
    const { email, password } = req.body as { email?: string; password?: string };
    const result = loginUser(email || '', password || '', {
      ip: req.ip,
      userAgent: req.headers['user-agent'],
    });
    res.json(result);
  } catch (err) {
    res.status(401).json({ error: err instanceof Error ? err.message : 'Login failed' });
  }
});

app.post('/api/auth/guest-session', (_req, res) => {
  const session = createGuestSessionToken();
  res.json({ token: session.token, user: session.user });
});

app.get('/api/auth/me', (req, res) => {
  const r = req as unknown as AuthedRequest;
  res.json({ account: r.account && !r.account.isGuest ? r.account : null });
});

app.patch('/api/auth/profile', requireRegisteredAuth, (req, res) => {
  const r = req as unknown as AuthedRequest;
  try {
    const { name, avatarDataUrl } = req.body as { name?: string; avatarDataUrl?: string };
    const updated = updateUserProfile(r.userId, { name, avatarDataUrl });
    res.json({ account: updated });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Profile update failed' });
  }
});

app.post('/api/auth/password', requireRegisteredAuth, (req, res) => {
  const r = req as unknown as AuthedRequest;
  try {
    const { currentPassword, newPassword } = req.body as {
      currentPassword?: string;
      newPassword?: string;
    };
    changeUserPassword(r.userId, currentPassword || '', newPassword || '');
    res.json({ ok: true });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Password change failed' });
  }
});

app.get('/api/auth/security', requireRegisteredAuth, (req, res) => {
  const r = req as unknown as AuthedRequest;
  res.json(getUserSecurityInfo(r.userId, r.sessionId));
});

app.delete('/api/auth/sessions/:sid', requireRegisteredAuth, (req, res) => {
  const r = req as unknown as AuthedRequest;
  const sessions = revokeUserSession(r.userId, String(req.params.sid));
  res.json({ sessions });
});

app.delete('/api/auth/account', requireRegisteredAuth, (req, res) => {
  const r = req as unknown as AuthedRequest;
  try {
    deleteUserAccount(r.userId);
    appendAuditLog({
      action: 'auth.account_deleted',
      actor: 'user',
      detail: 'User permanently deleted account and isolated data.',
    });
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Delete failed' });
  }
});

// Workspace State Persistence & Backup/Recovery
app.get('/api/workspace/state', (req, res) => {
  const r = req as unknown as AuthedRequest;
  const data = readUserData(r.userId);
  res.json(data);
});

app.put('/api/workspace/state', (req, res) => {
  const r = req as unknown as AuthedRequest;
  try {
    const incoming = req.body as Partial<WorkspaceSnapshot>;
    const current = readUserData(r.userId);
    writeUserData(r.userId, {
      ...current,
      conversations: Array.isArray(incoming.conversations)
        ? incoming.conversations.filter((c) => !c.isTemporary)
        : current.conversations,
      memories: Array.isArray(incoming.memories) ? incoming.memories : current.memories,
      notes: Array.isArray(incoming.notes) ? incoming.notes : current.notes,
      todos: Array.isArray(incoming.todos) ? incoming.todos : current.todos,
      reminders: Array.isArray(incoming.reminders) ? incoming.reminders : current.reminders,
      researchHistory: Array.isArray(incoming.researchHistory)
        ? incoming.researchHistory
        : current.researchHistory,
      savedSources: Array.isArray(incoming.savedSources)
        ? incoming.savedSources
        : current.savedSources,
      codeFiles: Array.isArray(incoming.codeFiles) ? incoming.codeFiles : current.codeFiles,
      creativeProjects: Array.isArray(incoming.creativeProjects)
        ? incoming.creativeProjects
        : current.creativeProjects,
      agentTasks: Array.isArray(incoming.agentTasks) ? incoming.agentTasks : current.agentTasks,
      projects: Array.isArray(incoming.projects) ? incoming.projects : current.projects,
      videoCollections: Array.isArray(incoming.videoCollections)
        ? incoming.videoCollections
        : current.videoCollections,
      knowledgeCollections: Array.isArray(incoming.knowledgeCollections)
        ? incoming.knowledgeCollections
        : current.knowledgeCollections,
      settings: incoming.settings ? { ...current.settings, ...incoming.settings } : current.settings,
    });
    res.json({ ok: true });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Save failed' });
  }
});

app.get('/api/workspace/backups', (req, res) => {
  const r = req as unknown as AuthedRequest;
  res.json({ backups: listUserBackups(r.userId) });
});

app.post('/api/workspace/backup', (req, res) => {
  const r = req as unknown as AuthedRequest;
  try {
    const backup = createUserBackup(r.userId);
    res.json({ backup });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Backup failed' });
  }
});

app.post('/api/workspace/restore', (req, res) => {
  const r = req as unknown as AuthedRequest;
  try {
    const { backupId } = req.body as { backupId?: string };
    if (!backupId) return res.status(400).json({ error: 'backupId is required' });
    const restored = restoreUserBackup(r.userId, backupId);
    res.json({ state: restored });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Restore failed' });
  }
});

app.get('/api/workspace/export', requireOwnerAuth, (req, res) => {
  const r = req as unknown as AuthedRequest;
  const data = readUserData(r.userId);
  res.setHeader('Content-Disposition', 'attachment; filename="strange11-workspace-export.json"');
  res.json({
    exportedAt: new Date().toISOString(),
    product: 'STRANGE 11',
    developer: 'STRANGE CREATION',
    ...data,
  });
});

// Assistant Function Declarations for Smart Workspace Actions
const workspaceTools: FunctionDeclaration[] = [
  {
    name: 'save_note',
    description: 'Save a structured note to the user Notes Manager.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        title: { type: Type.STRING, description: 'Short descriptive note title' },
        content: { type: Type.STRING, description: 'Markdown body of the note' },
        tags: {
          type: Type.ARRAY,
          items: { type: Type.STRING },
          description: 'Up to 5 topic tags',
        },
      },
      required: ['title', 'content'],
    },
  },
  {
    name: 'create_todo',
    description: 'Create a task in the user To-Do Manager.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        title: { type: Type.STRING, description: 'Actionable task description' },
        priority: {
          type: Type.STRING,
          description: 'Priority level: low, medium, or high',
        },
        dueDate: { type: Type.STRING, description: 'Optional ISO date YYYY-MM-DD' },
      },
      required: ['title'],
    },
  },
  {
    name: 'create_reminder',
    description: 'Schedule a reminder for the user.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        title: { type: Type.STRING, description: 'Reminder title' },
        datetime: {
          type: Type.STRING,
          description: 'ISO datetime string or clear date/time',
        },
        notes: { type: Type.STRING, description: 'Optional context' },
      },
      required: ['title', 'datetime'],
    },
  },
  {
    name: 'propose_memory',
    description:
      'Propose storing an important user preference, project detail, or instruction in long-term memory (requires user approval).',
    parameters: {
      type: Type.OBJECT,
      properties: {
        category: {
          type: Type.STRING,
          description: 'One of: preference, project, instruction, context, task',
        },
        content: {
          type: Type.STRING,
          description: 'Concise factual memory statement to remember',
        },
      },
      required: ['category', 'content'],
    },
  },
];

// Streaming Chat Endpoint (SSE)
app.post('/api/ai/chat/stream', async (req, res) => {
  const r = req as AuthedRequest;
  if (!hasGeminiKey()) {
    return res.status(503).json({
      error:
        'GEMINI_API_KEY is not configured on the server. Please add your Gemini API key in Settings > Secrets.',
    });
  }

  const body = req.body as {
    messages: ChatMessage[];
    selectedMode?: AIMode;
    selectedModelId?: string;
    autoRoute?: boolean;
    personality?: PersonalityId;
    language?: LanguageCode;
    customLanguage?: string;
    memories?: Array<{ category: string; content: string }>;
    temporaryMode?: boolean;
    attachedFileIds?: string[];
    operatorName?: string;
    customOwnerInstructions?: string;
  };

  const incomingMessages = Array.isArray(body.messages) ? body.messages : [];
  const lastUserMsg = [...incomingMessages].reverse().find((m) => m.role === 'user');
  if (!lastUserMsg) {
    return res.status(400).json({ error: 'No user message provided.' });
  }

  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');

  const sendEvent = (event: string, data: unknown) => {
    res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
  };

  const startMs = performance.now();
  const routing = resolveRouting({
    prompt: lastUserMsg.content,
    selectedMode: body.selectedMode || 'auto',
    selectedModelId: body.selectedModelId || 'gemini-4-hydrogen',
    autoRoute: body.autoRoute !== false,
    hasAttachments: (body.attachedFileIds?.length || 0) > 0,
  });

  sendEvent('meta', {
    modelId: routing.targetModelId,
    mode: routing.effectiveMode,
    reason: routing.reason,
    fallbackFrom: routing.fallbackFrom,
  });

  const systemInstruction = buildSystemInstruction({
    personality: body.personality || 'professional',
    language: body.language || 'en',
    customLanguage: body.customLanguage,
    mode: routing.effectiveMode,
    memories: body.memories || [],
    temporaryMode: Boolean(body.temporaryMode),
    operatorName: typeof body.operatorName === 'string' ? body.operatorName : undefined,
    ownerUnlocked: r.isOwner,
    customOwnerInstructions:
      r.isOwner && typeof body.customOwnerInstructions === 'string'
        ? body.customOwnerInstructions
        : undefined,
  });

  try {
    // Load attached files from user workspace if any
    const userData = readUserData(r.userId);
    const attachmentParts: Array<
      { text: string } | { inlineData: { mimeType: string; data: string } }
    > = [];

    for (const fileId of (body.attachedFileIds || []).slice(0, 4)) {
      const meta = userData.files.find((f) => f.id === fileId);
      if (!meta) continue;
      if (meta.extractedText && meta.extractedText.trim().length > 0) {
        attachmentParts.push({
          text: `\n[Attached Document: ${meta.name}]\n${meta.extractedText.slice(0, 35000)}\n`,
        });
      } else {
        const bin = readUserBinaryFile(r.userId, meta.id);
        if (bin && bin.length <= 15 * 1024 * 1024) {
          attachmentParts.push({
            inlineData: {
              mimeType: meta.mimeType || 'application/octet-stream',
              data: bin.toString('base64'),
            },
          });
        }
      }
    }

    // Inject selective retrieval-based context from workspace files/memories/projects
    if (userData.files.length > 0 || (userData.projects?.length || 0) > 0) {
      const retrieved = retrieveRelevantKnowledge({
        query: lastUserMsg.content,
        files: userData.files,
        memories: body.temporaryMode ? [] : userData.memories,
        projects: userData.projects,
        fileIdsFilter:
          body.attachedFileIds && body.attachedFileIds.length > 0 ? body.attachedFileIds : undefined,
        limit: 4,
      });
      if (retrieved.length > 0 && (body.attachedFileIds?.length || 0) === 0) {
        attachmentParts.push({
          text: `\n[Relevant Workspace Knowledge Snippets]\n${retrieved
            .map((h) => `- (${h.sourceType}: ${h.title}${h.sectionHint ? ` · ${h.sectionHint}` : ''}): ${h.excerpt}`)
            .join('\n')}\n`,
        });
      }
    }

    // Check if an external or local configured provider (OpenAI / Anthropic / OpenRouter / Local) was explicitly chosen
    const chosenDescriptor = getModelRegistry().find((m) => m.id === body.selectedModelId);
    if (
      chosenDescriptor &&
      chosenDescriptor.provider !== 'gemini' &&
      chosenDescriptor.connected &&
      attachmentParts.length === 0
    ) {
      try {
        const extRes = await callExternalProviderText({
          provider: chosenDescriptor.provider,
          systemInstruction,
          messages: incomingMessages
            .filter((m) => m.role === 'user' || m.role === 'assistant')
            .slice(-16)
            .map((m) => ({
              role: m.role as 'user' | 'assistant',
              content: m.content,
            })),
        });
        const latencyMs = Math.round(performance.now() - startMs);
        const pTok = extRes.promptTokens ?? Math.ceil(lastUserMsg.content.length / 4);
        const cTok = extRes.completionTokens ?? Math.ceil(extRes.text.length / 4);
        recordModelMetric(chosenDescriptor.id, latencyMs, 'success', undefined, {
          endpoint: '/api/ai/chat/stream',
          promptTokens: pTok,
          completionTokens: cTok,
          tokensEstimated: extRes.promptTokens === undefined,
        });
        sendEvent('chunk', { text: extRes.text });
        sendEvent('done', {
          latencyMs,
          modelId: chosenDescriptor.id,
          sources: [],
          tokenUsage: { promptTokens: pTok, completionTokens: cTok, totalTokens: pTok + cTok },
        });
        res.end();
        return;
      } catch (extErr) {
        const errMsg = extErr instanceof Error ? extErr.message : 'External provider error';
        recordModelMetric(chosenDescriptor.id, performance.now() - startMs, 'fallback', errMsg, {
          endpoint: '/api/ai/chat/stream',
        });
        sendEvent('meta', {
          modelId: routing.targetModelId,
          mode: routing.effectiveMode,
          reason: `${chosenDescriptor.name} failed (${errMsg}); fell back to Gemini 4 Hydrogen`,
          fallbackFrom: chosenDescriptor.name,
        });
      }
    }

    // Build Gemini contents array preserving conversation history
    const historyTurns = incomingMessages
      .filter((m) => m.role === 'user' || m.role === 'assistant')
      .slice(-18)
      .map((m, idx, arr) => {
        const isLastUser = idx === arr.length - 1 && m.role === 'user';
        const parts: Array<
          { text: string } | { inlineData: { mimeType: string; data: string } }
        > = [{ text: m.content }];
        if (isLastUser && attachmentParts.length > 0) {
          parts.push(...attachmentParts);
        }
        return {
          role: m.role === 'assistant' ? ('model' as const) : ('user' as const),
          parts,
        };
      });

    // Check if prompt asks to research on YouTube so we can surface real video cards inline
    const lowerPrompt = lastUserMsg.content.toLowerCase();
    if (
      lowerPrompt.includes('youtube') &&
      (lowerPrompt.includes('find') ||
        lowerPrompt.includes('research') ||
        lowerPrompt.includes('search') ||
        lowerPrompt.includes('video'))
    ) {
      try {
        const ytRes = await searchYouTubeVideos(lastUserMsg.content);
        if (ytRes.videos.length > 0) {
          sendEvent('youtube', { videos: ytRes.videos });
        }
      } catch {
        // non-fatal, continue chat
      }
    }

    const tools: Array<Record<string, unknown>> = [{ functionDeclarations: workspaceTools }];
    if (routing.useGoogleSearch) tools.push({ googleSearch: {} });
    if (routing.useUrlContext) tools.push({ urlContext: {} });

    const useHybridTools = routing.useGoogleSearch || routing.useUrlContext;

    const config: Record<string, unknown> = {
      systemInstruction,
      tools,
      ...(useHybridTools ? { toolConfig: { includeServerSideToolInvocations: true } } : {}),
      ...(routing.thinkingLevel ? { thinkingConfig: { thinkingLevel: routing.thinkingLevel } } : {}),
    };

    const runStreamWithModel = async (modelId: string) => {
      const stream = await ai.models.generateContentStream({
        model: modelId,
        contents: historyTurns,
        config,
      });

      const sourcesMap = new Map<string, { title: string; uri: string }>();
      const pendingCalls: Array<{ id?: string; name?: string; args?: Record<string, unknown> }> =
        [];
      let streamedChars = 0;
      let fullReplyText = '';
      let promptTokens = 0;
      let completionTokens = 0;

      for await (const chunk of stream) {
        if (chunk.text) {
          streamedChars += chunk.text.length;
          fullReplyText += chunk.text;
          sendEvent('chunk', { text: chunk.text });
        }
        if (chunk.usageMetadata) {
          if (chunk.usageMetadata.promptTokenCount) promptTokens = chunk.usageMetadata.promptTokenCount;
          if (chunk.usageMetadata.candidatesTokenCount) {
            completionTokens = chunk.usageMetadata.candidatesTokenCount;
          }
        }
        if (chunk.functionCalls && chunk.functionCalls.length > 0) {
          pendingCalls.push(...chunk.functionCalls);
        }
        const groundingChunks = chunk.candidates?.[0]?.groundingMetadata?.groundingChunks || [];
        for (const gc of groundingChunks) {
          const web = (gc as { web?: { uri?: string; title?: string } }).web;
          if (web?.uri && !sourcesMap.has(web.uri)) {
            sourcesMap.set(web.uri, { uri: web.uri, title: web.title || web.uri });
          }
        }
      }

      if (pendingCalls.length > 0) {
        const toolResults: Array<{
          functionResponse: { id?: string; name: string; response: Record<string, unknown> };
        }> = [];
        for (const call of pendingCalls) {
          if (!call.name) continue;
          const args = call.args || {};
          sendEvent('tool_action', {
            tool: call.name,
            args,
          });
          toolResults.push({
            functionResponse: {
              id: call.id,
              name: call.name,
              response: {
                status: 'queued_for_workspace',
                note:
                  call.name === 'propose_memory'
                    ? 'Memory proposal presented to user for explicit approval.'
                    : 'Action applied to user workspace.',
              },
            },
          });
        }

        const followUp = await ai.models.generateContentStream({
          model: modelId,
          contents: [
            ...historyTurns,
            {
              role: 'model',
              parts: pendingCalls.map((c) => ({ functionCall: c })),
            },
            {
              role: 'user',
              parts: toolResults,
            },
          ],
          config: { systemInstruction },
        });
        for await (const chunk of followUp) {
          if (chunk.text) {
            streamedChars += chunk.text.length;
            fullReplyText += chunk.text;
            sendEvent('chunk', { text: chunk.text });
          }
          if (chunk.usageMetadata) {
            if (chunk.usageMetadata.candidatesTokenCount) {
              completionTokens += chunk.usageMetadata.candidatesTokenCount;
            }
          }
        }
      }

      const estimated = promptTokens === 0 && completionTokens === 0;
      const finalPromptTok = promptTokens || Math.ceil(lastUserMsg.content.length / 4);
      const finalCompTok = completionTokens || Math.ceil(streamedChars / 4);

      // Generate 2-3 context-aware follow-up suggestions non-destructively
      let followUps: string[] = [];
      if (fullReplyText.trim().length > 24 && !body.temporaryMode) {
        try {
          const sugResp = await ai.models.generateContent({
            model: 'gemini-3.5-flash-lite',
            contents: `Given the user query "${lastUserMsg.content.slice(0, 260)}" and assistant response summary "${fullReplyText.slice(0, 420)}", suggest 3 concise, relevant follow-up questions the user might ask next. Return JSON array of 3 short strings.`,
            config: {
              abortSignal: AbortSignal.timeout(4000),
              responseMimeType: 'application/json',
              responseSchema: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
              },
            },
          });
          const parsedSug = JSON.parse((sugResp.text || '[]').trim());
          if (Array.isArray(parsedSug)) {
            followUps = parsedSug.map((s) => String(s).trim()).filter(Boolean).slice(0, 3);
          }
        } catch {
          // Follow-up suggestions are optional enhancement
        }
      }

      return {
        sources: Array.from(sourcesMap.values()),
        promptTokens: finalPromptTok,
        completionTokens: finalCompTok,
        tokensEstimated: estimated,
        followUps,
      };
    };

    let finalModel = routing.targetModelId;
    let fallbackFrom = routing.fallbackFrom;

    try {
      const streamResult = await runStreamWithModel(routing.targetModelId);
      const latencyMs = Math.round(performance.now() - startMs);
      recordModelMetric(
        routing.targetModelId,
        latencyMs,
        fallbackFrom ? 'fallback' : 'success',
        undefined,
        {
          endpoint: '/api/ai/chat/stream',
          promptTokens: streamResult.promptTokens,
          completionTokens: streamResult.completionTokens,
          tokensEstimated: streamResult.tokensEstimated,
        }
      );
      sendEvent('done', {
        latencyMs,
        modelId: finalModel,
        sources: streamResult.sources,
        fallbackFrom,
        followUps: streamResult.followUps,
        tokenUsage: {
          promptTokens: streamResult.promptTokens,
          completionTokens: streamResult.completionTokens,
          totalTokens: streamResult.promptTokens + streamResult.completionTokens,
        },
      });
    } catch (primaryErr) {
      const errMsg = primaryErr instanceof Error ? primaryErr.message : 'Primary model failure';
      recordModelMetric(routing.targetModelId, performance.now() - startMs, 'error', errMsg, {
        endpoint: '/api/ai/chat/stream',
      });

      const fallbackModel =
        routing.targetModelId === 'gemini-3.5-flash-lite'
          ? 'gemini-4-hydrogen'
          : 'gemini-3.5-flash-lite';
      fallbackFrom = routing.targetModelId;
      finalModel = fallbackModel;

      sendEvent('meta', {
        modelId: fallbackModel,
        mode: routing.effectiveMode,
        reason: `Primary model encountered an error; automatically switched to ${fallbackModel}`,
        fallbackFrom,
      });

      const retryStream = await ai.models.generateContentStream({
        model: fallbackModel,
        contents: historyTurns,
        config: { systemInstruction },
      });
      let retryChars = 0;
      for await (const chunk of retryStream) {
        if (chunk.text) {
          retryChars += chunk.text.length;
          sendEvent('chunk', { text: chunk.text });
        }
      }
      const latencyMs = Math.round(performance.now() - startMs);
      const pTok = Math.ceil(lastUserMsg.content.length / 4);
      const cTok = Math.ceil(retryChars / 4);
      recordModelMetric(fallbackModel, latencyMs, 'fallback', errMsg, {
        endpoint: '/api/ai/chat/stream',
        promptTokens: pTok,
        completionTokens: cTok,
        tokensEstimated: true,
      });
      sendEvent('done', {
        latencyMs,
        modelId: finalModel,
        sources: [],
        fallbackFrom,
        tokenUsage: { promptTokens: pTok, completionTokens: cTok, totalTokens: pTok + cTok },
      });
    }

    res.end();
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Streaming failed';
    recordServerError('chat_stream', message);
    sendEvent('error', { error: message });
    res.end();
  }
});

// Multi-Model Side-by-Side Comparison Endpoint
app.post('/api/ai/compare', async (req, res) => {
  const r = req as AuthedRequest;
  try {
    const { prompt, modelIds, personality, language } = req.body as {
      prompt?: string;
      modelIds?: string[];
      personality?: PersonalityId;
      language?: LanguageCode;
    };
    if (!prompt || !prompt.trim()) {
      return res.status(400).json({ error: 'Comparison prompt is required.' });
    }
    if (!Array.isArray(modelIds) || modelIds.length < 2) {
      return res.status(400).json({ error: 'Select at least 2 models to compare.' });
    }
    const systemInstruction = buildSystemInstruction({
      personality: personality || 'professional',
      language: language || 'en',
      mode: 'deep_think',
      memories: [],
      ownerUnlocked: r.isOwner,
    });
    const results = await compareModels({
      prompt: prompt.trim().slice(0, 6000),
      modelIds,
      systemInstruction,
    });
    res.json({ results });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Model comparison failed' });
  }
});

// Retrieval-Based Knowledge Search Endpoint (files + memories + projects)
app.post('/api/knowledge/search', (req, res) => {
  const r = req as AuthedRequest;
  try {
    const { query, fileIdsFilter, limit } = req.body as {
      query?: string;
      fileIdsFilter?: string[];
      limit?: number;
    };
    if (!query || !query.trim()) {
      return res.status(400).json({ error: 'Search query is required.' });
    }
    const data = readUserData(r.userId);
    const hits = retrieveRelevantKnowledge({
      query: query.trim(),
      files: data.files,
      memories: data.memories,
      projects: data.projects,
      fileIdsFilter,
      limit,
    });
    res.json({ hits });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Knowledge search failed' });
  }
});

// Voice Studio Catalog, Real Usage Stats & Verification Status
app.get('/api/ai/voice/catalog', (_req, res) => {
  res.json(getVoiceCatalog());
});

// Natural Text-to-Speech (Gemini 3.8 Flash Lite TTS / Flash TTS, Unary WAV)
app.post('/api/ai/tts', requireVoiceAuth, voiceRateLimit, async (req, res) => {
  if (!hasGeminiKey()) {
    return res.status(503).json({
      error:
        'GEMINI_API_KEY is not configured on the server. Add GEMINI_API_KEY in Settings > Secrets or switch to Browser Speech Synthesis fallback.',
    });
  }

  const {
    text,
    voiceName,
    profileId,
    language,
    accent,
    style,
    speed,
    pitch,
    pronunciationHints,
    customStyle,
  } = req.body as {
    text?: string;
    voiceName?: string;
    profileId?: VoiceProfileId;
    language?: string;
    accent?: string;
    style?: VoiceStyleId;
    speed?: number;
    pitch?: number;
    pronunciationHints?: string;
    customStyle?: string;
  };

  if (voiceName && !isSupportedGeminiVoice(voiceName)) {
    return res.status(400).json({
      error: `Unsupported Gemini voice ID "${voiceName}". Allowed voices: Zephyr, Charon, Kore, Puck, Fenrir.`,
    });
  }

  const selectedVoice = voiceName && isSupportedGeminiVoice(voiceName) ? voiceName : 'Zephyr';
  const cleaned = applyPronunciationNormalization(text || '', pronunciationHints).slice(0, 2800);
  if (!cleaned) {
    return res.status(400).json({ error: 'No text provided for speech synthesis.' });
  }

  const directive = buildSpeechStyleDirective({
    profileId,
    language,
    accent,
    style,
    speed,
    pitch,
    pronunciationHints,
    customStyle,
  });

  const startMs = performance.now();
  let clientClosed = false;
  let timedOut = false;
  const upstreamAbort = new AbortController();
  const timeoutHandle = setTimeout(() => {
    timedOut = true;
    upstreamAbort.abort();
  }, 30_000);

  res.on('close', () => {
    if (!res.writableEnded) {
      clientClosed = true;
      upstreamAbort.abort();
    }
  });

  try {
    const response = await ttsAi.models.generateContent({
      model: directive.modelId,
      contents: [
        {
          role: 'user',
          parts: [
            {
              text: cleaned,
              speechMetadata: {
                style: directive.styleMetadata,
              },
            },
          ],
        },
      ],
      config: {
        abortSignal: upstreamAbort.signal,
        responseModalities: ['AUDIO'],
        speechConfig: {
          voiceConfig: {
            prebuiltVoiceConfig: { voiceName: selectedVoice },
          },
        },
      },
    });
    clearTimeout(timeoutHandle);

    const latencyMs = Math.round(performance.now() - startMs);
    if (clientClosed) {
      recordVoiceMetric({ voiceId: selectedVoice, outcome: 'cancelled', latencyMs });
      return;
    }

    const base64Audio = response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
    if (!base64Audio) {
      recordVoiceMetric({
        voiceId: selectedVoice,
        outcome: 'error',
        latencyMs,
        errorMsg: 'Speech synthesis returned no audio.',
      });
      return res.status(502).json({ error: 'Gemini TTS returned an empty audio payload.' });
    }

    recordVoiceMetric({ voiceId: selectedVoice, outcome: 'success', latencyMs });
    res.json({
      audioBase64: base64Audio,
      mimeType: 'audio/wav',
      voiceName: selectedVoice,
      model: directive.modelId,
      styleMetadata: directive.styleMetadata,
      latencyMs,
      verified: true,
      usage: getVoiceCatalog().usage,
    });
  } catch (err) {
    clearTimeout(timeoutHandle);
    const latencyMs = Math.round(performance.now() - startMs);
    if (clientClosed) {
      recordVoiceMetric({ voiceId: selectedVoice, outcome: 'cancelled', latencyMs });
      return;
    }
    const rawMsg = timedOut
      ? 'Gemini TTS timed out after 30s. Try again or switch to Browser Speech Synthesis fallback.'
      : err instanceof Error
        ? err.message
        : 'Gemini TTS generation failed';
    const isQuotaExceeded = /429|RESOURCE_EXHAUSTED|quota/i.test(rawMsg);
    const msg = isQuotaExceeded
      ? 'Gemini TTS quota limit reached for now. Switch to Browser Speech Synthesis fallback or try again later.'
      : rawMsg;
    recordVoiceMetric({ voiceId: selectedVoice, outcome: 'error', latencyMs, errorMsg: msg });
    res
      .status(timedOut ? 504 : isQuotaExceeded ? 429 : 500)
      .json({ error: msg, usage: getVoiceCatalog().usage });
  }
});

// Streaming Chunked Text-to-Speech via SSE (24kHz Raw L16 PCM Chunks)
app.post('/api/ai/tts/stream', requireVoiceAuth, voiceRateLimit, async (req, res) => {
  if (!hasGeminiKey()) {
    return res.status(503).json({
      error:
        'GEMINI_API_KEY is not configured on the server. Add GEMINI_API_KEY in Settings > Secrets.',
    });
  }

  const {
    text,
    voiceName,
    profileId,
    language,
    accent,
    style,
    speed,
    pitch,
    pronunciationHints,
    customStyle,
  } = req.body as {
    text?: string;
    voiceName?: string;
    profileId?: VoiceProfileId;
    language?: string;
    accent?: string;
    style?: VoiceStyleId;
    speed?: number;
    pitch?: number;
    pronunciationHints?: string;
    customStyle?: string;
  };

  if (voiceName && !isSupportedGeminiVoice(voiceName)) {
    return res.status(400).json({
      error: `Unsupported Gemini voice ID "${voiceName}". Allowed voices: Zephyr, Charon, Kore, Puck, Fenrir.`,
    });
  }

  const selectedVoice = voiceName && isSupportedGeminiVoice(voiceName) ? voiceName : 'Zephyr';
  const cleaned = applyPronunciationNormalization(text || '', pronunciationHints).slice(0, 2800);
  if (!cleaned) {
    return res.status(400).json({ error: 'No text provided for speech synthesis.' });
  }

  const directive = buildSpeechStyleDirective({
    profileId,
    language,
    accent,
    style,
    speed,
    pitch,
    pronunciationHints,
    customStyle,
  });

  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');

  const sendEvent = (event: string, data: unknown) => {
    if (!res.writableEnded) {
      res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
    }
  };

  let clientClosed = false;
  let timedOut = false;
  const upstreamAbort = new AbortController();
  const timeoutHandle = setTimeout(() => {
    timedOut = true;
    upstreamAbort.abort();
  }, 30_000);

  res.on('close', () => {
    if (!res.writableEnded) {
      clientClosed = true;
      upstreamAbort.abort();
    }
  });

  const startMs = performance.now();
  let chunkCount = 0;

  try {
    sendEvent('meta', {
      voiceName: selectedVoice,
      model: directive.modelId,
      sampleRate: 24000,
      format: 'pcm_l16',
    });

    const responseStream = await ttsAi.models.generateContentStream({
      model: directive.modelId,
      contents: [
        {
          role: 'user',
          parts: [
            {
              text: cleaned,
              speechMetadata: {
                style: directive.styleMetadata,
              },
            },
          ],
        },
      ],
      config: {
        abortSignal: upstreamAbort.signal,
        responseModalities: ['AUDIO'],
        speechConfig: {
          voiceConfig: {
            prebuiltVoiceConfig: { voiceName: selectedVoice },
          },
        },
      },
    });

    for await (const chunk of responseStream) {
      if (clientClosed) {
        clearTimeout(timeoutHandle);
        recordVoiceMetric({
          voiceId: selectedVoice,
          outcome: 'cancelled',
          latencyMs: performance.now() - startMs,
        });
        res.end();
        return;
      }
      const data = chunk.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
      if (data) {
        chunkCount += 1;
        sendEvent('chunk', { pcmBase64: data, index: chunkCount });
      }
    }
    clearTimeout(timeoutHandle);

    const latencyMs = Math.round(performance.now() - startMs);
    if (chunkCount === 0) {
      recordVoiceMetric({
        voiceId: selectedVoice,
        outcome: 'error',
        latencyMs,
        errorMsg: 'Streaming TTS produced zero audio chunks.',
      });
      sendEvent('error', { error: 'Streaming TTS returned no audio chunks.' });
      res.end();
      return;
    }

    recordVoiceMetric({ voiceId: selectedVoice, outcome: 'success', latencyMs });
    sendEvent('done', {
      voiceName: selectedVoice,
      model: directive.modelId,
      chunkCount,
      latencyMs,
      verified: true,
      usage: getVoiceCatalog().usage,
    });
    res.end();
  } catch (err) {
    clearTimeout(timeoutHandle);
    const latencyMs = Math.round(performance.now() - startMs);
    if (clientClosed) {
      recordVoiceMetric({ voiceId: selectedVoice, outcome: 'cancelled', latencyMs });
      return;
    }
    const msg = timedOut
      ? 'Gemini streaming TTS timed out after 30s.'
      : err instanceof Error
        ? err.message
        : 'Streaming TTS failed';
    recordVoiceMetric({ voiceId: selectedVoice, outcome: 'error', latencyMs, errorMsg: msg });
    sendEvent('error', { error: msg, usage: getVoiceCatalog().usage });
    res.end();
  }
});

// Speech-to-Text Transcription (Gemini 3.5 Transcribe — Audio processed in RAM only, never saved)
app.post('/api/ai/transcribe', requireVoiceAuth, voiceRateLimit, async (req, res) => {
  if (!hasGeminiKey()) {
    return res.status(503).json({ error: 'GEMINI_API_KEY is not configured.' });
  }
  try {
    const { audioBase64, mimeType, languageHint } = req.body as {
      audioBase64?: string;
      mimeType?: string;
      languageHint?: string;
    };
    if (!audioBase64) {
      return res.status(400).json({ error: 'No audio payload received.' });
    }
    if (audioBase64.length > 15 * 1024 * 1024) {
      return res.status(413).json({ error: 'Audio clip exceeds 10MB limit.' });
    }
    const response = await ai.models.generateContent({
      model: 'gemini-3.5-transcribe',
      contents: {
        parts: [
          {
            inlineData: {
              mimeType: mimeType || 'audio/webm',
              data: audioBase64,
            },
          },
          {
            text: `Transcribe the spoken audio accurately in its original language (hint: ${languageHint || 'English (India), Hindi, or Marathi'}). Output only the transcript text.`,
          },
        ],
      },
    });
    res.json({
      transcript: (response.text || '').trim(),
      engine: 'Gemini 3.5 Transcribe',
      stored: false,
    });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Transcription failed' });
  }
});

// Internet Research Route
app.post('/api/research/web', async (req, res) => {
  if (!hasGeminiKey()) {
    return res.status(503).json({ error: 'GEMINI_API_KEY is not configured.' });
  }
  try {
    const { query, urls, language, level } = req.body as {
      query?: string;
      urls?: string[];
      language?: string;
      level?: 'quick' | 'standard' | 'deep';
    };
    if (!query || !query.trim()) {
      return res.status(400).json({ error: 'Research query is required.' });
    }
    const startMs = performance.now();
    const result = await runInternetResearch({
      query: query.trim(),
      urls,
      language,
      level,
    });
    recordModelMetric('gemini-4-hydrogen', performance.now() - startMs, 'success');
    res.json(result);
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Research failed' });
  }
});

// YouTube Intelligence Routes
app.post('/api/research/youtube/search', async (req, res) => {
  if (!hasGeminiKey() && !process.env.YOUTUBE_API_KEY) {
    return res.status(503).json({ error: 'GEMINI_API_KEY or YOUTUBE_API_KEY is required.' });
  }
  try {
    const { query } = req.body as { query?: string };
    if (!query || !query.trim()) {
      return res.status(400).json({ error: 'YouTube topic query is required.' });
    }
    const result = await searchYouTubeVideos(query.trim());
    res.json(result);
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'YouTube search failed' });
  }
});

app.post('/api/research/youtube/analyze', async (req, res) => {
  if (!hasGeminiKey()) {
    return res.status(503).json({ error: 'GEMINI_API_KEY is not configured.' });
  }
  try {
    const { videoId, title, channel, question } = req.body as {
      videoId?: string;
      title?: string;
      channel?: string;
      question?: string;
    };
    if (!videoId) {
      return res.status(400).json({ error: 'videoId is required.' });
    }
    const analysis = await analyzeYouTubeVideo({ videoId, title, channel, question });
    res.json(analysis);
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'YouTube analysis failed' });
  }
});

app.post('/api/research/youtube/compare', async (req, res) => {
  if (!hasGeminiKey()) {
    return res.status(503).json({ error: 'GEMINI_API_KEY is not configured.' });
  }
  try {
    const { videos } = req.body as {
      videos?: Array<{ id: string; title: string; channel: string }>;
    };
    if (!Array.isArray(videos) || videos.length < 2) {
      return res.status(400).json({ error: 'Select at least 2 videos to compare.' });
    }
    const out = await compareYouTubeVideos(videos);
    res.json(out);
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Comparison failed' });
  }
});

// Smart Assistant Utility AI Endpoints (Translator, Dictionary, Study, Quiz, Summarizer, Email, Document/Deck)
app.post('/api/ai/tool-run', async (req, res) => {
  if (!hasGeminiKey()) {
    return res.status(503).json({ error: 'GEMINI_API_KEY is not configured.' });
  }
  try {
    const { tool, payload } = req.body as {
      tool: 'translate' | 'dictionary' | 'study' | 'quiz' | 'summarize' | 'email' | 'document' | 'presentation';
      payload: Record<string, string>;
    };
    let prompt = '';
    if (tool === 'translate') {
      prompt = `Translate the following text accurately into ${payload.targetLanguage || 'Hindi'}. Preserve tone, formatting, and nuance. Also include pronunciation transliteration if translating to Hindi, Marathi, or Japanese.\n\nText:\n${payload.text || ''}`;
    } else if (tool === 'dictionary') {
      prompt = `Provide a crisp, authoritative dictionary entry for "${payload.term || ''}" (language context: ${payload.language || 'English'}): pronunciation, part of speech, clear definitions, example sentences, synonyms, antonyms, and brief etymology.`;
    } else if (tool === 'study') {
      prompt = `Act as an expert personal tutor. Topic: "${payload.topic || ''}". Level: ${payload.level || 'Intermediate'}. Language: ${payload.language || 'English'}. Provide: 1) Intuitive core explanation, 2) Key mental models, 3) Worked example, 4) 4 active-recall quiz questions with hidden/spoiler answer key at the bottom.`;
    } else if (tool === 'quiz') {
      prompt = `Create a structured ${payload.count || '6'}-question practice quiz on "${payload.topic || ''}" (${payload.difficulty || 'Mixed'} difficulty, language: ${payload.language || 'English'}). Include multiple-choice & short-answer questions, followed by a clearly separated **Answer Key & Brief Explanations** section at the end.`;
    } else if (tool === 'summarize') {
      prompt = `Summarize the following source material cleanly (${payload.style || 'Executive Bullets'} style, language: ${payload.language || 'English'}). Extract key facts, action items, and numbers without inventing details.\n\nContent:\n${(payload.text || '').slice(0, 45000)}`;
    } else if (tool === 'email') {
      prompt = `Draft a polished ${payload.tone || 'Executive'} email.\nRecipient: ${payload.recipient || 'Colleague'}\nPurpose: ${payload.purpose || ''}\nKey points: ${payload.points || ''}\nLanguage: ${payload.language || 'English'}\nProvide a clear Subject line and ready-to-send body.`;
    } else if (tool === 'document') {
      prompt = `Generate a comprehensive, clean Markdown document on: "${payload.title || ''}".\nInstructions: ${payload.instructions || ''}\nInclude executive summary, structured sections, and actionable recommendations.`;
    } else if (tool === 'presentation') {
      prompt = `Create a structured ${payload.slideCount || '8'}-slide presentation deck outline for "${payload.topic || ''}" (Audience: ${payload.audience || 'Leadership'}). For each slide include Slide Title, 3-4 crisp bullet points, Visual/Chart suggestion, and concise Speaker Notes.`;
    } else {
      return res.status(400).json({ error: 'Unknown assistant tool.' });
    }

    const startMs = performance.now();
    const response = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: prompt,
    });
    const pTok = response.usageMetadata?.promptTokenCount ?? Math.ceil(prompt.length / 4);
    const cTok = response.usageMetadata?.candidatesTokenCount ?? Math.ceil((response.text || '').length / 4);
    recordModelMetric('gemini-4-hydrogen', performance.now() - startMs, 'success', undefined, {
      endpoint: '/api/ai/tool-run',
      promptTokens: pTok,
      completionTokens: cTok,
      tokensEstimated: !response.usageMetadata?.totalTokenCount,
    });
    res.json({ output: response.text || '' });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Tool execution failed' });
  }
});

// Live Weather Lookup via Open-Meteo (real, zero-key public API)
app.get('/api/tools/weather', async (req, res) => {
  try {
    const city = String(req.query.city || '').trim();
    if (!city) {
      return res.status(400).json({ error: 'City parameter is required.' });
    }
    const geoUrl = new URL('https://geocoding-api.open-meteo.com/v1/search');
    geoUrl.searchParams.set('name', city);
    geoUrl.searchParams.set('count', '1');
    geoUrl.searchParams.set('language', 'en');
    geoUrl.searchParams.set('format', 'json');

    const geoResp = await fetch(geoUrl.toString(), { signal: AbortSignal.timeout(5000) });
    if (!geoResp.ok) throw new Error('Geocoding service unavailable');
    const geoJson = (await geoResp.json()) as {
      results?: Array<{
        name: string;
        country: string;
        admin1?: string;
        latitude: number;
        longitude: number;
      }>;
    };
    const place = geoJson.results?.[0];
    if (!place) {
      return res.status(404).json({ error: `Location "${city}" not found.` });
    }

    const wxUrl = new URL('https://api.open-meteo.com/v1/forecast');
    wxUrl.searchParams.set('latitude', String(place.latitude));
    wxUrl.searchParams.set('longitude', String(place.longitude));
    wxUrl.searchParams.set(
      'current',
      'temperature_2m,relative_humidity_2m,apparent_temperature,wind_speed_10m,weather_code'
    );
    wxUrl.searchParams.set('daily', 'temperature_2m_max,temperature_2m_min,weather_code');
    wxUrl.searchParams.set('timezone', 'auto');

    const wxResp = await fetch(wxUrl.toString(), { signal: AbortSignal.timeout(5000) });
    if (!wxResp.ok) throw new Error('Weather forecast unavailable');
    const wxJson = await wxResp.json();
    res.json({
      location: `${place.name}${place.admin1 ? `, ${place.admin1}` : ''}, ${place.country}`,
      weather: wxJson,
    });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Weather lookup failed' });
  }
});

// File Management Workspace APIs
app.get('/api/files', (req, res) => {
  const r = req as AuthedRequest;
  const data = readUserData(r.userId);
  res.json({ files: data.files });
});

app.post('/api/files/upload', async (req, res) => {
  const r = req as AuthedRequest;
  try {
    const { name, mimeType, base64Data, folder } = req.body as {
      name?: string;
      mimeType?: string;
      base64Data?: string;
      folder?: string;
    };
    if (!name || !base64Data) {
      return res.status(400).json({ error: 'File name and data are required.' });
    }
    const cleanBase64 = base64Data.includes(',') ? base64Data.split(',')[1] : base64Data;
    const buffer = Buffer.from(cleanBase64, 'base64');
    if (buffer.length > 20 * 1024 * 1024) {
      return res.status(413).json({ error: 'File exceeds 20MB workspace upload limit.' });
    }

    const fileId = `fil_${crypto.randomUUID().replace(/-/g, '').slice(0, 14)}`;
    const safeName = path.basename(name).slice(0, 180) || 'untitled';
    const parsed = await parseUploadedFile(safeName, mimeType || 'application/octet-stream', buffer);

    saveUserBinaryFile(r.userId, fileId, buffer);

    const now = new Date().toISOString();
    const record: WorkspaceFile = {
      id: fileId,
      name: safeName,
      folder: (folder || 'General').trim() || 'General',
      mimeType: mimeType || 'application/octet-stream',
      size: buffer.length,
      createdAt: now,
      updatedAt: now,
      extractedText: parsed.extractedText,
      previewType: parsed.previewType,
      tablePreview: parsed.tablePreview,
    };

    const data = readUserData(r.userId);
    data.files.unshift(record);
    writeUserData(r.userId, data);

    res.json({ file: record });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'File upload failed' });
  }
});

app.get('/api/files/:id/raw', (req, res) => {
  const r = req as unknown as AuthedRequest;
  try {
    const fileId = safeId(String(req.params.id));
    const data = readUserData(r.userId);
    const meta = data.files.find((f) => f.id === fileId);
    if (!meta) return res.status(404).json({ error: 'File not found.' });
    const bin = readUserBinaryFile(r.userId, fileId);
    if (!bin) return res.status(404).json({ error: 'File payload missing.' });
    res.setHeader('Content-Type', meta.mimeType || 'application/octet-stream');
    res.setHeader(
      'Content-Disposition',
      `inline; filename="${meta.name.replace(/"/g, '')}"`
    );
    res.send(bin);
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Invalid file request' });
  }
});

app.patch('/api/files/:id', (req, res) => {
  const r = req as unknown as AuthedRequest;
  try {
    const fileId = safeId(String(req.params.id));
    const { name, folder, tags } = req.body as {
      name?: string;
      folder?: string;
      tags?: string[];
    };
    const data = readUserData(r.userId);
    const target = data.files.find((f) => f.id === fileId);
    if (!target) return res.status(404).json({ error: 'File not found.' });
    if (name && name.trim()) target.name = path.basename(name.trim()).slice(0, 180);
    if (folder !== undefined) target.folder = folder.trim() || 'General';
    if (Array.isArray(tags)) {
      target.tags = tags.map((t) => String(t).trim()).filter(Boolean).slice(0, 12);
    }
    target.updatedAt = new Date().toISOString();
    writeUserData(r.userId, data);
    res.json({ file: target });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Update failed' });
  }
});

app.delete('/api/files/:id', (req, res) => {
  const r = req as unknown as AuthedRequest;
  try {
    const fileId = safeId(String(req.params.id));
    const data = readUserData(r.userId);
    data.files = data.files.filter((f) => f.id !== fileId);
    writeUserData(r.userId, data);
    deleteUserBinaryFile(r.userId, fileId);
    res.json({ ok: true });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Delete failed' });
  }
});

app.post('/api/files/convert', async (req, res) => {
  const r = req as unknown as AuthedRequest;
  try {
    const { fileId, targetFormat, saveToWorkspace } = req.body as {
      fileId?: string;
      targetFormat?: 'csv' | 'xlsx' | 'md' | 'txt' | 'html' | 'json';
      saveToWorkspace?: boolean;
    };
    if (!fileId || !targetFormat) {
      return res.status(400).json({ error: 'fileId and targetFormat are required.' });
    }
    const cleanId = safeId(fileId);
    const data = readUserData(r.userId);
    const meta = data.files.find((f) => f.id === cleanId);
    if (!meta) return res.status(404).json({ error: 'Source file not found.' });

    const baseName = meta.name.replace(/\.[^.]+$/, '') || 'converted';
    let outBuffer: Buffer;
    let outMime = 'text/plain; charset=utf-8';
    const outName = `${baseName}.${targetFormat}`;

    if (targetFormat === 'xlsx' || targetFormat === 'csv') {
      let rows: string[][] = meta.tablePreview || [];
      if (rows.length === 0) {
        const lines = (meta.extractedText || '').split(/\r?\n/).filter((l) => l.trim().length > 0);
        rows =
          lines.length > 0
            ? lines.map((line) => line.split(',').map((c) => c.trim()))
            : [['Content'], [meta.extractedText || meta.name]];
      }
      outBuffer = buildSpreadsheetBuffer(rows, targetFormat);
      outMime =
        targetFormat === 'xlsx'
          ? 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
          : 'text/csv; charset=utf-8';
    } else if (targetFormat === 'json') {
      const payload = meta.tablePreview
        ? { fileName: meta.name, rows: meta.tablePreview }
        : { fileName: meta.name, text: meta.extractedText || '' };
      outBuffer = Buffer.from(JSON.stringify(payload, null, 2), 'utf8');
      outMime = 'application/json; charset=utf-8';
    } else if (targetFormat === 'html') {
      const escaped = (meta.extractedText || '').replace(/&/g, '&amp;').replace(/</g, '&lt;');
      const html = `<!doctype html><html><head><meta charset="utf-8"><title>${baseName}</title></head><body style="font-family:system-ui,sans-serif;max-width:860px;margin:40px auto;line-height:1.6;"><pre style="white-space:pre-wrap;">${escaped}</pre></body></html>`;
      outBuffer = Buffer.from(html, 'utf8');
      outMime = 'text/html; charset=utf-8';
    } else {
      outBuffer = Buffer.from(meta.extractedText || '', 'utf8');
      outMime = targetFormat === 'md' ? 'text/markdown; charset=utf-8' : 'text/plain; charset=utf-8';
    }

    if (saveToWorkspace) {
      const newId = `fil_${crypto.randomUUID().replace(/-/g, '').slice(0, 14)}`;
      saveUserBinaryFile(r.userId, newId, outBuffer);
      const parsed = await parseUploadedFile(outName, outMime.split(';')[0], outBuffer);
      const now = new Date().toISOString();
      const record: WorkspaceFile = {
        id: newId,
        name: outName,
        folder: meta.folder || 'General',
        tags: [...(meta.tags || []), 'converted'],
        mimeType: outMime.split(';')[0],
        size: outBuffer.length,
        createdAt: now,
        updatedAt: now,
        extractedText: parsed.extractedText,
        previewType: parsed.previewType,
        tablePreview: parsed.tablePreview,
      };
      data.files.unshift(record);
      writeUserData(r.userId, data);
      return res.json({ file: record });
    }

    res.setHeader('Content-Type', outMime);
    res.setHeader('Content-Disposition', `attachment; filename="${outName.replace(/"/g, '')}"`);
    return res.send(outBuffer);
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'File conversion failed' });
  }
});

app.post('/api/files/analyze', async (req, res) => {
  const r = req as AuthedRequest;
  if (!hasGeminiKey()) {
    return res.status(503).json({ error: 'GEMINI_API_KEY is not configured.' });
  }
  try {
    const { fileId, action, question } = req.body as {
      fileId?: string;
      action?: 'summarize' | 'explain' | 'extract' | 'qa' | 'notes' | 'report';
      question?: string;
    };
    if (!fileId) return res.status(400).json({ error: 'fileId is required.' });
    const cleanId = safeId(fileId);
    const data = readUserData(r.userId);
    const meta = data.files.find((f) => f.id === cleanId);
    if (!meta) return res.status(404).json({ error: 'File not found.' });

    const parts: Array<{ text: string } | { inlineData: { mimeType: string; data: string } }> = [];
    if (meta.extractedText && meta.extractedText.trim().length > 0) {
      parts.push({
        text: `File Name: ${meta.name}\nFile Type: ${meta.mimeType}\n\nDocument Content:\n${meta.extractedText.slice(0, 60000)}`,
      });
    } else {
      const bin = readUserBinaryFile(r.userId, cleanId);
      if (!bin) return res.status(404).json({ error: 'File data missing.' });
      parts.push({
        inlineData: {
          mimeType: meta.mimeType || 'application/octet-stream',
          data: bin.toString('base64'),
        },
      });
    }

    let instruction = 'Provide a clear, structured executive summary of this file.';
    if (action === 'explain') {
      instruction =
        'Explain the contents, concepts, terminology, and structure of this document clearly in plain language for easy comprehension.';
    } else if (action === 'extract') {
      instruction =
        'Extract all key facts, entities, dates, numbers, action items, and structured data from this file in clean Markdown tables and bullets.';
    } else if (action === 'notes') {
      instruction =
        'Create concise, high-retention structured study notes and key takeaways from this document with clear headings and bullet points.';
    } else if (action === 'qa') {
      instruction = `Answer the user's question strictly based on the contents of this file. If the answer is not present in the file, state that clearly.\n\nQuestion: ${question || ''}`;
    } else if (action === 'report') {
      instruction =
        'Generate a formal analytical report based on this file, including Executive Overview, Key Metrics/Insights, Risks or Anomalies, and Recommended Next Steps.';
    }
    parts.push({ text: instruction });

    const startMs = performance.now();
    const response = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: { parts },
    });
    recordModelMetric('gemini-4-hydrogen', performance.now() - startMs, 'success');

    const analysis = response.text || '';
    if (action === 'summarize') {
      meta.summary = analysis;
      writeUserData(r.userId, data);
    }
    res.json({ analysis });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'File analysis failed' });
  }
});

app.post('/api/files/compare', async (req, res) => {
  const r = req as AuthedRequest;
  if (!hasGeminiKey()) {
    return res.status(503).json({ error: 'GEMINI_API_KEY is not configured.' });
  }
  try {
    const { fileIdA, fileIdB } = req.body as { fileIdA?: string; fileIdB?: string };
    if (!fileIdA || !fileIdB) {
      return res.status(400).json({ error: 'Two file IDs are required for comparison.' });
    }
    const data = readUserData(r.userId);
    const fileA = data.files.find((f) => f.id === safeId(fileIdA));
    const fileB = data.files.find((f) => f.id === safeId(fileIdB));
    if (!fileA || !fileB) return res.status(404).json({ error: 'One or both files not found.' });

    const parts: Array<{ text: string } | { inlineData: { mimeType: string; data: string } }> = [];
    const appendFile = (f: WorkspaceFile, label: string) => {
      if (f.extractedText && f.extractedText.trim()) {
        parts.push({ text: `=== ${label}: ${f.name} ===\n${f.extractedText.slice(0, 35000)}` });
      } else {
        const bin = readUserBinaryFile(r.userId, f.id);
        if (bin) {
          parts.push({ text: `=== ${label}: ${f.name} ===` });
          parts.push({ inlineData: { mimeType: f.mimeType, data: bin.toString('base64') } });
        }
      }
    };
    appendFile(fileA, 'Document A');
    appendFile(fileB, 'Document B');
    parts.push({
      text: 'Compare Document A and Document B thoroughly. Highlight similarities, key differences, numerical/factual discrepancies, and provide a side-by-side Markdown comparison table.',
    });

    const response = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: { parts },
    });
    res.json({ comparison: response.text || '' });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Comparison failed' });
  }
});

app.post('/api/files/generate-report', async (req, res) => {
  try {
    const { title, format, rows, content } = req.body as {
      title?: string;
      format?: 'xlsx' | 'csv' | 'md' | 'txt' | 'html' | 'pdf' | 'docx';
      rows?: string[][];
      content?: string;
    };
    const safeTitle = (title || 'strange11-report').replace(/[^a-zA-Z0-9_-]/g, '_');
    const fmt = format || 'md';

    if (fmt === 'pdf') {
      const pdfBuf = buildPdfBuffer(title || 'STRANGE 11 V3 Report', content || '');
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', `attachment; filename="${safeTitle}.pdf"`);
      return res.send(pdfBuf);
    }

    if (fmt === 'docx') {
      const docxBuf = await buildDocxBuffer(title || 'STRANGE 11 V3 Report', content || '');
      res.setHeader(
        'Content-Type',
        'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
      );
      res.setHeader('Content-Disposition', `attachment; filename="${safeTitle}.docx"`);
      return res.send(docxBuf);
    }

    if ((fmt === 'xlsx' || fmt === 'csv') && Array.isArray(rows) && rows.length > 0) {
      const buf = buildSpreadsheetBuffer(rows, fmt);
      res.setHeader(
        'Content-Type',
        fmt === 'xlsx'
          ? 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
          : 'text/csv; charset=utf-8'
      );
      res.setHeader('Content-Disposition', `attachment; filename="${safeTitle}.${fmt}"`);
      return res.send(buf);
    }

    const textBody =
      fmt === 'html'
        ? `<!doctype html><html><head><meta charset="utf-8"><title>${safeTitle}</title></head><body><pre style="font-family:system-ui;white-space:pre-wrap;max-width:860px;margin:40px auto;line-height:1.6;">${(
            content || ''
          )
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')}</pre></body></html>`
        : content || '';
    res.setHeader(
      'Content-Type',
      fmt === 'md'
        ? 'text/markdown; charset=utf-8'
        : fmt === 'html'
          ? 'text/html; charset=utf-8'
          : 'text/plain; charset=utf-8'
    );
    res.setHeader('Content-Disposition', `attachment; filename="${safeTitle}.${fmt}"`);
    return res.send(textBody);
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Report generation failed' });
  }
});

// Developer Studio AI Assistance (Owner Protected)
app.post('/api/coding/assist', requireOwnerAuth, async (req, res) => {
  if (!hasGeminiKey()) {
    return res.status(503).json({ error: 'GEMINI_API_KEY is not configured.' });
  }
  try {
    const { action, language, code, prompt, errorText, filePath, allFilesSummary } = req.body as {
      action:
        | 'generate'
        | 'debug'
        | 'explain_error'
        | 'review'
        | 'explain'
        | 'docs'
        | 'refactor'
        | 'tests'
        | 'project_analyze';
      language: string;
      code: string;
      prompt?: string;
      errorText?: string;
      filePath?: string;
      allFilesSummary?: string;
    };

    const actionPrompts: Record<typeof action, string> = {
      generate: `Generate clean, idiomatic, production-ready ${language} code for file "${filePath || 'main'}".\nTask: ${prompt || ''}\nReturn a concise explanation and a single fenced \`\`\`${language} code block.`,
      debug: `Debug the following ${language} code and fix all logical, runtime, or type issues.\nError/Symptom: ${errorText || 'General check'}\nCode:\n\`\`\`${language}\n${code}\n\`\`\`\nExplain root cause and provide the corrected fenced \`\`\`${language} block.`,
      explain_error: `Explain this ${language} error clearly, identify the exact line/cause, and show how to fix it.\nError:\n${errorText || ''}\nCode:\n\`\`\`${language}\n${code}\n\`\`\``,
      review: `Perform a thorough senior engineering code review of this ${language} code (correctness, security, performance, readability).\n\`\`\`${language}\n${code}\n\`\`\``,
      explain: `Explain what this ${language} code does step-by-step in clear plain language.\n\`\`\`${language}\n${code}\n\`\`\``,
      docs: `Generate clean technical documentation (module overview, function/class API docs, usage examples) in Markdown for this ${language} code:\n\`\`\`${language}\n${code}\n\`\`\``,
      refactor: `Refactor this ${language} code to improve modularity, readability, type safety, and error handling while preserving exact behavior.\n${prompt ? `Notes: ${prompt}\n` : ''}\n\`\`\`${language}\n${code}\n\`\`\`\nReturn a concise summary of changes and a single updated fenced \`\`\`${language} block.`,
      tests: `Write comprehensive, runnable unit tests covering happy paths and edge cases for this ${language} code:\n\`\`\`${language}\n${code}\n\`\`\`\nReturn a fenced \`\`\`${language} test block.`,
      project_analyze: `Perform a multi-file architecture & quality audit across this Coding Studio project (${filePath || 'all files'}):\n\n${(allFilesSummary || code).slice(0, 48000)}\n\nIdentify cross-file dependencies, structural gaps, security risks, and priority improvements.`,
    };

    const startMs = performance.now();
    const response = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: actionPrompts[action] || actionPrompts.review,
    });
    const pTok = response.usageMetadata?.promptTokenCount ?? Math.ceil((code || '').length / 4);
    const cTok = response.usageMetadata?.candidatesTokenCount ?? Math.ceil((response.text || '').length / 4);
    recordModelMetric('gemini-4-hydrogen', performance.now() - startMs, 'success', undefined, {
      endpoint: '/api/coding/assist',
      promptTokens: pTok,
      completionTokens: cTok,
      tokensEstimated: !response.usageMetadata?.totalTokenCount,
    });
    res.json({ output: response.text || '' });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Coding assist failed' });
  }
});

// Creative AI Studio (Vision, Vector SVG Concept Designer, Writing, Story, Presentation, and Gated Raster)
app.post('/api/creative/generate', async (req, res) => {
  if (!hasGeminiKey()) {
    return res.status(503).json({ error: 'GEMINI_API_KEY is not configured.' });
  }
  try {
    const { kind, prompt, imageBase64, imageMime } = req.body as {
      kind: 'logo' | 'banner' | 'poster' | 'thumbnail' | 'writing' | 'story' | 'presentation' | 'vision' | 'raster_image';
      prompt: string;
      imageBase64?: string;
      imageMime?: string;
    };

    if (kind === 'raster_image') {
      const registry = getImageModelRegistry();
      const firstConfigured = registry.find((m) => m.configured);
      if (!firstConfigured) {
        return res.status(503).json({
          error: 'No raster image provider key is configured on the server.',
        });
      }
      try {
        const out = await generateOrEditImageAsset({
          modelId: firstConfigured.id,
          compiledPrompt: prompt,
          aspectRatio: '1:1',
          resolution: firstConfigured.supportedResolutions[0] || 'standard',
        });
        return res.json({
          outputText: out.notesText || `Generated raster asset via ${firstConfigured.name} for: ${prompt}`,
          imageDataUrl: `data:${out.mimeType};base64,${out.buffer.toString('base64')}`,
        });
      } catch (imgErr) {
        const friendly = formatFriendlyImageError(firstConfigured.id, imgErr);
        return res.status(friendly.status).json({ error: friendly.message });
      }
    }

    if (kind === 'vision') {
      if (!imageBase64) return res.status(400).json({ error: 'Image upload is required.' });
      const clean = imageBase64.includes(',') ? imageBase64.split(',')[1] : imageBase64;
      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: {
          parts: [
            { inlineData: { mimeType: imageMime || 'image/png', data: clean } },
            { text: prompt || 'Analyze this image thoroughly: subjects, composition, text/OCR, and design feedback.' },
          ],
        },
      });
      return res.json({ outputText: response.text || '' });
    }

    if (kind === 'logo' || kind === 'banner' || kind === 'poster' || kind === 'thumbnail') {
      const dims =
        kind === 'logo'
          ? 'viewBox="0 0 400 400"'
          : kind === 'poster'
            ? 'viewBox="0 0 600 800"'
            : 'viewBox="0 0 960 540"';
      const svgPrompt = `Create a crisp, futuristic, production-grade standalone SVG ${kind} concept for: "${prompt}".
Return JSON with keys:
- "title": short concept title
- "rationale": 2-sentence design notes
- "svgMarkup": valid standalone <svg xmlns="http://www.w3.org/2000/svg" ${dims}>...</svg> using clean geometric shapes, linearGradients, typography, and zero external images or scripts.`;

      const resp = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: svgPrompt,
        config: {
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              title: { type: Type.STRING },
              rationale: { type: Type.STRING },
              svgMarkup: { type: Type.STRING },
            },
          },
        },
      });
      const parsed = JSON.parse((resp.text || '{}').trim()) as {
        title?: string;
        rationale?: string;
        svgMarkup?: string;
      };
      return res.json({
        title: parsed.title || `${kind} Concept`,
        outputText: parsed.rationale || '',
        svgMarkup: parsed.svgMarkup || '',
      });
    }

    const textPrompts: Record<string, string> = {
      writing: `Write a polished, compelling piece based on: ${prompt}`,
      story: `Craft an engaging, vivid original story based on: ${prompt}`,
      presentation: `Create a crisp 8-slide presentation deck with Slide Titles, bullet points, visual directions, and speaker notes for: ${prompt}`,
    };
    const resp = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: textPrompts[kind] || prompt,
    });
    res.json({ outputText: resp.text || '' });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Creative generation failed' });
  }
});

// AI Image Generation Studio Routes
app.get('/api/images/providers', (_req, res) => {
  res.json({
    models: getImageModelRegistry(),
    styles: IMAGE_STYLE_DESCRIPTORS,
  });
});

app.get('/api/images/gallery', requireSessionAuth, (req, res) => {
  const r = req as unknown as AuthedRequest;
  const data = readUserData(r.userId);
  res.json({ images: data.generatedImages || [] });
});

app.get('/api/images/file/:id', requireSessionAuth, (req, res) => {
  const r = req as unknown as AuthedRequest;
  try {
    const cleanId = safeId(String(req.params.id));
    const data = readUserData(r.userId);
    const meta = (data.generatedImages || []).find((img) => img.id === cleanId);
    if (!meta) {
      return res.status(404).json({ error: 'Generated image not found.' });
    }
    const bin = readUserBinaryFile(r.userId, cleanId);
    if (!bin) {
      return res.status(404).json({ error: 'Image binary payload missing.' });
    }
    const safeMime =
      meta.mimeType === 'image/jpeg' || meta.mimeType === 'image/webp'
        ? meta.mimeType
        : 'image/png';
    res.setHeader('Content-Type', safeMime);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'private, max-age=3600');
    res.send(bin);
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Invalid image request' });
  }
});

app.post('/api/images/generate', requireSessionAuth, imageRateLimit, async (req, res) => {
  const r = req as unknown as AuthedRequest;
  const body = req.body as {
    prompt?: string;
    negativePrompt?: string;
    style?: string;
    aspectRatio?: string;
    resolution?: string;
    count?: number;
    modelId?: string;
    lightingStyle?: string;
    cameraStyle?: string;
    colorPreference?: string;
    compositionPreference?: string;
    seed?: number;
    referenceImageDataUrl?: string;
    transparentBackground?: boolean;
    useSearchGrounding?: boolean;
  };

  const prompt = (body.prompt || '').trim();
  if (!prompt) {
    return res.status(400).json({ error: 'Image prompt is required.' });
  }
  if (prompt.length > 2000) {
    return res.status(400).json({ error: 'Image prompt must be 2000 characters or fewer.' });
  }
  if (body.referenceImageDataUrl && body.referenceImageDataUrl.length > 14 * 1024 * 1024) {
    return res.status(413).json({ error: 'Reference image exceeds 10MB limit.' });
  }

  const style: ImageStyleId =
    body.style && isValidImageStyle(body.style) ? body.style : 'ultra-realistic';
  const aspectRatio: ImageAspectRatio =
    body.aspectRatio && isValidImageAspectRatio(body.aspectRatio) ? body.aspectRatio : '1:1';
  const resolution: ImageResolutionId =
    body.resolution && isValidImageResolution(body.resolution) ? body.resolution : 'standard';

  const registry = getImageModelRegistry();
  const requestedModelId = body.modelId || 'gemini-3.1-flash-lite-image';
  const model = registry.find((m) => m.id === requestedModelId);
  if (!model) {
    return res.status(400).json({ error: `Unsupported image model "${requestedModelId}".` });
  }
  if (!model.configured) {
    return res.status(503).json({
      error: `${model.name} is not configured on the server (${model.requiresEnvKey} missing).`,
    });
  }

  const count = Math.max(1, Math.min(model.maxBatchCount, Number(body.count || 1) || 1));
  const compiledPrompt = compileImagePrompt({
    prompt,
    negativePrompt: body.negativePrompt,
    style,
    lightingStyle: body.lightingStyle,
    cameraStyle: body.cameraStyle,
    colorPreference: body.colorPreference,
    compositionPreference: body.compositionPreference,
  });

  const createdItems: Array<{ item: GeneratedImageItem; previewDataUrl: string }> = [];
  let lastErr: unknown = null;

  for (let i = 0; i < count; i++) {
    const startMs = performance.now();
    const iterSeed =
      typeof body.seed === 'number' && Number.isFinite(body.seed)
        ? Math.floor(body.seed) + i
        : undefined;
    try {
      const output = await generateOrEditImageAsset({
        modelId: model.id,
        compiledPrompt,
        aspectRatio,
        resolution: model.supportedResolutions.includes(resolution)
          ? resolution
          : model.supportedResolutions[0],
        seed: iterSeed,
        referenceImageDataUrl: body.referenceImageDataUrl,
        transparentBackground: Boolean(body.transparentBackground),
        useSearchGrounding: Boolean(body.useSearchGrounding),
      });
      const latencyMs = Math.round(performance.now() - startMs);
      const imageId = `img_${crypto.randomUUID().replace(/-/g, '').slice(0, 14)}`;
      saveUserBinaryFile(r.userId, imageId, output.buffer);

      const item: GeneratedImageItem = {
        id: imageId,
        prompt,
        negativePrompt: body.negativePrompt?.trim() || undefined,
        compiledPrompt,
        style,
        aspectRatio,
        resolution: model.supportedResolutions.includes(resolution)
          ? resolution
          : model.supportedResolutions[0],
        lightingStyle: body.lightingStyle?.trim() || undefined,
        cameraStyle: body.cameraStyle?.trim() || undefined,
        colorPreference: body.colorPreference?.trim() || undefined,
        compositionPreference: body.compositionPreference?.trim() || undefined,
        seed: iterSeed,
        modelId: model.id,
        modelName: model.name,
        provider: model.provider,
        mimeType: output.mimeType,
        favorite: false,
        createdAt: new Date().toISOString(),
        latencyMs,
        notesText: output.notesText,
      };
      createdItems.push({
        item,
        previewDataUrl: `data:${output.mimeType};base64,${output.buffer.toString('base64')}`,
      });
    } catch (err) {
      lastErr = err;
      break;
    }
  }

  if (createdItems.length === 0) {
    const friendly = formatFriendlyImageError(model.id, lastErr);
    return res.status(friendly.status).json({
      error: friendly.message,
      requiresBillingUpgrade: friendly.requiresBillingUpgrade,
      models: getImageModelRegistry(),
    });
  }

  const data = readUserData(r.userId);
  const existing = data.generatedImages || [];
  data.generatedImages = [...createdItems.map((c) => c.item).reverse(), ...existing].slice(0, 120);
  writeUserData(r.userId, data);

  res.json({
    images: createdItems.map((c) => ({ ...c.item, previewDataUrl: c.previewDataUrl })),
    partialError: lastErr ? formatFriendlyImageError(model.id, lastErr).message : undefined,
    models: getImageModelRegistry(),
  });
});

app.post('/api/images/edit', requireSessionAuth, imageRateLimit, async (req, res) => {
  const r = req as unknown as AuthedRequest;
  const body = req.body as {
    instruction?: string;
    sourceImageDataUrl?: string;
    sourceImageId?: string;
    style?: string;
    aspectRatio?: string;
    resolution?: string;
    modelId?: string;
    negativePrompt?: string;
  };

  const instruction = (body.instruction || '').trim();
  if (!instruction) {
    return res.status(400).json({ error: 'Natural language edit instruction is required.' });
  }

  let referenceDataUrl = body.sourceImageDataUrl?.trim() || '';
  if (!referenceDataUrl && body.sourceImageId) {
    try {
      const cleanParentId = safeId(body.sourceImageId);
      const data = readUserData(r.userId);
      const parentMeta = (data.generatedImages || []).find((img) => img.id === cleanParentId);
      if (parentMeta) {
        const bin = readUserBinaryFile(r.userId, cleanParentId);
        if (bin) {
          referenceDataUrl = `data:${parentMeta.mimeType || 'image/png'};base64,${bin.toString('base64')}`;
        }
      }
    } catch {
      return res.status(400).json({ error: 'Invalid source image reference.' });
    }
  }

  if (!referenceDataUrl) {
    return res.status(400).json({ error: 'Upload or select a source image to edit.' });
  }
  if (referenceDataUrl.length > 14 * 1024 * 1024) {
    return res.status(413).json({ error: 'Source image exceeds 10MB limit.' });
  }

  const registry = getImageModelRegistry();
  const requestedModelId = body.modelId || 'gemini-3.1-flash-lite-image';
  const model = registry.find((m) => m.id === requestedModelId);
  if (!model) {
    return res.status(400).json({ error: `Unsupported image model "${requestedModelId}".` });
  }
  if (!model.configured) {
    return res.status(503).json({
      error: `${model.name} is not configured on the server (${model.requiresEnvKey} missing).`,
    });
  }
  if (!model.supportsEditing) {
    return res.status(400).json({
      error: `${model.name} does not support natural-language image editing. Switch to Gemini Image or OpenAI GPT Image 1.`,
    });
  }

  const style: ImageStyleId | undefined =
    body.style && isValidImageStyle(body.style) ? body.style : undefined;
  const aspectRatio: ImageAspectRatio =
    body.aspectRatio && isValidImageAspectRatio(body.aspectRatio) ? body.aspectRatio : '1:1';
  const resolution: ImageResolutionId =
    body.resolution && isValidImageResolution(body.resolution) ? body.resolution : 'standard';

  const compiledPrompt = compileImagePrompt({
    prompt: instruction,
    negativePrompt: body.negativePrompt,
    style,
    isEdit: true,
  });

  const startMs = performance.now();
  try {
    const output = await generateOrEditImageAsset({
      modelId: model.id,
      compiledPrompt,
      aspectRatio,
      resolution: model.supportedResolutions.includes(resolution)
        ? resolution
        : model.supportedResolutions[0],
      referenceImageDataUrl: referenceDataUrl,
      isEdit: true,
    });
    const latencyMs = Math.round(performance.now() - startMs);
    const imageId = `img_${crypto.randomUUID().replace(/-/g, '').slice(0, 14)}`;
    saveUserBinaryFile(r.userId, imageId, output.buffer);

    const item: GeneratedImageItem = {
      id: imageId,
      prompt: instruction,
      negativePrompt: body.negativePrompt?.trim() || undefined,
      compiledPrompt,
      style: style || 'ultra-realistic',
      aspectRatio,
      resolution: model.supportedResolutions.includes(resolution)
        ? resolution
        : model.supportedResolutions[0],
      modelId: model.id,
      modelName: model.name,
      provider: model.provider,
      mimeType: output.mimeType,
      isEdited: true,
      editInstruction: instruction,
      parentImageId: body.sourceImageId,
      favorite: false,
      createdAt: new Date().toISOString(),
      latencyMs,
      notesText: output.notesText,
    };

    const data = readUserData(r.userId);
    data.generatedImages = [item, ...(data.generatedImages || [])].slice(0, 120);
    writeUserData(r.userId, data);

    res.json({
      image: {
        ...item,
        previewDataUrl: `data:${output.mimeType};base64,${output.buffer.toString('base64')}`,
      },
      models: getImageModelRegistry(),
    });
  } catch (err) {
    const friendly = formatFriendlyImageError(model.id, err);
    res.status(friendly.status).json({
      error: friendly.message,
      requiresBillingUpgrade: friendly.requiresBillingUpgrade,
      models: getImageModelRegistry(),
    });
  }
});

app.patch('/api/images/:id', requireSessionAuth, (req, res) => {
  const r = req as unknown as AuthedRequest;
  try {
    const cleanId = safeId(String(req.params.id));
    const { favorite } = req.body as { favorite?: boolean };
    const data = readUserData(r.userId);
    const images = data.generatedImages || [];
    const target = images.find((img) => img.id === cleanId);
    if (!target) {
      return res.status(404).json({ error: 'Image not found in gallery.' });
    }
    target.favorite = typeof favorite === 'boolean' ? favorite : !target.favorite;
    writeUserData(r.userId, { ...data, generatedImages: images });
    res.json({ image: target });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to update image' });
  }
});

app.delete('/api/images/:id', requireSessionAuth, (req, res) => {
  const r = req as unknown as AuthedRequest;
  try {
    const cleanId = safeId(String(req.params.id));
    const data = readUserData(r.userId);
    const nextImages = (data.generatedImages || []).filter((img) => img.id !== cleanId);
    writeUserData(r.userId, { ...data, generatedImages: nextImages });
    deleteUserBinaryFile(r.userId, cleanId);
    res.json({ ok: true });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to delete image' });
  }
});

// Data Analysis Studio Endpoint
app.post('/api/data/analyze', async (req, res) => {
  if (!hasGeminiKey()) {
    return res.status(503).json({ error: 'GEMINI_API_KEY is not configured.' });
  }
  try {
    const { csvText, question } = req.body as { csvText?: string; question?: string };
    if (!csvText || !csvText.trim()) {
      return res.status(400).json({ error: 'Dataset content is required.' });
    }
    const resp = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: `Analyze this tabular dataset carefully. Compute accurate summary statistics, trends, anomalies, and answer the user's question.\nQuestion: ${question || 'Provide full statistical summary and insights.'}\n\nDataset:\n${csvText.slice(0, 50000)}`,
    });
    res.json({ analysis: resp.text || '' });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Data analysis failed' });
  }
});

// Multi-Step AI Task Planner & Step Executor
app.post('/api/agent/plan', async (req, res) => {
  if (!hasGeminiKey()) {
    return res.status(503).json({ error: 'GEMINI_API_KEY is not configured.' });
  }
  try {
    const { goal } = req.body as { goal?: string };
    if (!goal || !goal.trim()) {
      return res.status(400).json({ error: 'Task goal is required.' });
    }
    const resp = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: `Break down this user goal into 3-6 actionable execution steps for STRANGE 11:
Goal: "${goal.trim()}"

Available tools:
- "web_research": live Google search and web synthesis
- "youtube_search": YouTube tutorial/video discovery
- "analysis": deep comparison, synthesis, or data analysis
- "writing": draft report, brief, or communication
- "save_note": save final report into user Notes Manager
- "communication_approval": any external communication, file deletion, or consequential change (MUST set requiresApproval: true)

Return JSON array of steps.`,
      config: {
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              title: { type: Type.STRING },
              tool: { type: Type.STRING },
              description: { type: Type.STRING },
              requiresApproval: { type: Type.BOOLEAN },
            },
          },
        },
      },
    });
    const rawSteps = JSON.parse((resp.text || '[]').trim()) as Array<{
      title?: string;
      tool?: string;
      description?: string;
      requiresApproval?: boolean;
    }>;
    const allowedTools = new Set([
      'web_research',
      'youtube_search',
      'analysis',
      'writing',
      'save_note',
      'communication_approval',
    ]);
    const steps = rawSteps.slice(0, 6).map((s, idx) => {
      const rawTool = String(s.tool || '');
      const tool = allowedTools.has(rawTool) ? rawTool : 'analysis';
      const needsApproval = Boolean(s.requiresApproval) || tool === 'communication_approval';
      return {
        id: `step_${Date.now()}_${idx}`,
        title: s.title || `Step ${idx + 1}`,
        tool,
        description: s.description || '',
        requiresApproval: needsApproval,
        approved: !needsApproval,
        status: needsApproval ? 'awaiting_approval' : 'pending',
      };
    });
    res.json({ steps });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Task planning failed' });
  }
});

app.post('/api/agent/execute-step', async (req, res) => {
  if (!hasGeminiKey()) {
    return res.status(503).json({ error: 'GEMINI_API_KEY is not configured.' });
  }
  try {
    const { goal, step, priorOutputs } = req.body as {
      goal: string;
      step: { title: string; tool: string; description: string };
      priorOutputs: string[];
    };
    const contextText = priorOutputs.filter(Boolean).join('\n\n---\n\n').slice(0, 35000);

    if (step.tool === 'web_research') {
      const research = await runInternetResearch({
        query: `${goal} — ${step.description || step.title}`,
        level: 'standard',
      });
      const sourcesLine =
        research.sources.length > 0
          ? `\n\n**Sources:**\n${research.sources.map((s) => `- [${s.title}](${s.uri})`).join('\n')}`
          : '';
      return res.json({ output: `${research.reportMarkdown}${sourcesLine}` });
    }

    if (step.tool === 'youtube_search') {
      const yt = await searchYouTubeVideos(`${goal} ${step.description}`);
      const md =
        yt.videos.length > 0
          ? yt.videos.map((v) => `- [${v.title}](${v.url}) — *${v.channel}*`).join('\n')
          : 'No matching YouTube videos verified.';
      return res.json({ output: md });
    }

    const resp = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: `Overall Goal: ${goal}
Current Step (${step.tool}): ${step.title}
Instructions: ${step.description}

Prior Step Context:
${contextText || 'None yet'}

Execute this step thoroughly and produce clean Markdown output.`,
    });
    res.json({ output: resp.text || '' });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Step execution failed' });
  }
});

// Create HTTP server + WebSocket Server for Gemini Live API (/api/live)
const server = http.createServer(app);
const wss = new WebSocketServer({ noServer: true });

server.on('upgrade', (req, socket, head) => {
  const urlPath = req.url ? req.url.split('?')[0] : '';
  if (urlPath === '/api/live') {
    wss.handleUpgrade(req, socket, head, (ws) => {
      wss.emit('connection', ws, req);
    });
  }
});

wss.on('connection', async (clientWs: WebSocket, req) => {
  if (!hasGeminiKey()) {
    clientWs.send(JSON.stringify({ error: 'GEMINI_API_KEY is not configured on the server.' }));
    clientWs.close();
    return;
  }

  const reqUrl = new URL(req.url || '/api/live', 'http://localhost');
  const voiceName = reqUrl.searchParams.get('voice') || 'Zephyr';
  const personality = (reqUrl.searchParams.get('personality') || 'professional') as PersonalityId;
  const language = (reqUrl.searchParams.get('language') || 'en') as LanguageCode;

  const allowedVoices = new Set(['Puck', 'Charon', 'Kore', 'Fenrir', 'Zephyr']);
  const selectedVoice = allowedVoices.has(voiceName) ? voiceName : 'Zephyr';

  const systemInstruction = buildSystemInstruction({
    personality,
    language,
    mode: 'auto',
    memories: [],
  }) + '\nKeep spoken voice replies concise, conversational, and natural.';

  let session: Awaited<ReturnType<typeof liveAi.live.connect>> | null = null;
  let closed = false;

  try {
    session = await liveAi.live.connect({
      model: 'gemini-4-live',
      config: {
        responseModalities: [Modality.AUDIO],
        inputAudioTranscription: {},
        outputAudioTranscription: {},
        speechConfig: {
          voiceConfig: {
            prebuiltVoiceConfig: { voiceName: selectedVoice },
          },
        },
        systemInstruction,
      },
      callbacks: {
        onopen: () => {
          if (!closed && clientWs.readyState === WebSocket.OPEN) {
            clientWs.send(JSON.stringify({ ready: true }));
          }
        },
        onmessage: (message: LiveServerMessage) => {
          if (closed || clientWs.readyState !== WebSocket.OPEN) return;
          const sc = message.serverContent;
          if (sc?.inputTranscription?.text) {
            clientWs.send(JSON.stringify({ inputTranscript: sc.inputTranscription.text }));
          }
          if (sc?.outputTranscription?.text) {
            clientWs.send(JSON.stringify({ outputTranscript: sc.outputTranscription.text }));
          }
          for (const part of sc?.modelTurn?.parts ?? []) {
            if (part.inlineData?.data) {
              clientWs.send(JSON.stringify({ audio: part.inlineData.data }));
            }
          }
          if (sc?.interrupted) {
            clientWs.send(JSON.stringify({ interrupted: true }));
          }
          if (sc?.turnComplete) {
            clientWs.send(JSON.stringify({ turnComplete: true }));
          }
        },
        onerror: (err) => {
          if (!closed && clientWs.readyState === WebSocket.OPEN) {
            clientWs.send(
              JSON.stringify({ error: err instanceof Error ? err.message : 'Live session error' })
            );
          }
        },
        onclose: () => {
          if (!closed && clientWs.readyState === WebSocket.OPEN) {
            clientWs.close();
          }
        },
      },
    });
  } catch (err) {
    clientWs.send(
      JSON.stringify({
        error: err instanceof Error ? err.message : 'Failed to connect Gemini Live session',
      })
    );
    clientWs.close();
    return;
  }

  clientWs.on('message', (raw) => {
    if (!session || closed) return;
    try {
      const parsed = JSON.parse(raw.toString()) as { audio?: string; text?: string };
      if (parsed.audio) {
        session.sendRealtimeInput({
          audio: { data: parsed.audio, mimeType: 'audio/pcm;rate=16000' },
        });
      } else if (parsed.text) {
        session.sendRealtimeInput({ text: parsed.text });
      }
    } catch {
      // ignore malformed frame
    }
  });

  clientWs.on('close', () => {
    closed = true;
    try {
      session?.close();
    } catch {
      // ignore close error
    }
  });
});

// Mount Vite Dev Server or Serve Static Dist
async function startServer() {
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(process.cwd(), 'dist');
    if (fs.existsSync(distPath)) {
      app.use(express.static(distPath));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distPath, 'index.html'));
      });
    }
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`STRANGE 11 server active on http://0.0.0.0:${PORT}`);
  });
}

export { app, server };

if (process.env.STRANGE_TEST_MODE !== '1') {
  startServer();
}
