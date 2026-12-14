import JSZip from 'jszip';
import {
  AuthUser,
  ChatMessage,
  ColumnProfile,
  Conversation,
  DatasetAnalysis,
  MemoryRecord,
  ModelInfo,
  NotebookRecord,
  ProjectRecord,
  ProviderStatus,
  UserPreferences,
  WorkspaceFile,
} from '../types/platform.ts';
import type { StreamCallbacks } from './apiClient.ts';
import { browserAiClient, DEFAULT_BROWSER_MODEL } from './browserAiClient.ts';

const STATIC_USER_KEY = 'strange11_static_user';
const VAULT_STORAGE_KEY = 'strange11_vault_v1';
const OLLAMA_DEFAULT_BASE = 'http://127.0.0.1:11434';

interface LocalVaultState {
  conversations: Conversation[];
  messages: Record<string, ChatMessage[]>;
  projects: ProjectRecord[];
  notebooks: NotebookRecord[];
  memories: MemoryRecord[];
  files: WorkspaceFile[];
  usageTotals: {
    requests: number;
    estimatedChars: number;
  };
}

function nowIso(): string {
  return new Date().toISOString();
}

function uid(prefix: string): string {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

function buildStarterNotebooks(): NotebookRecord[] {
  const ts = nowIso();
  return [
    {
      id: 'nb_local_python',
      projectId: null,
      title: 'STRANGE11_Python_Starter.ipynb',
      language: 'python',
      createdAt: ts,
      updatedAt: ts,
      cells: [
        {
          id: 'cell_py_md',
          type: 'markdown',
          source:
            '# STRANGE 11 — On-Device Python Notebook\nRuns directly inside your browser via WebAssembly (no server required). Your notebooks and files stay private on this device.',
          outputs: [],
          executionCount: null,
          status: 'idle',
        },
        {
          id: 'cell_py_code',
          type: 'code',
          source:
            'import math, statistics\nvalues = [12, 18, 25, 31, 42, 56]\nprint("Count:", len(values))\nprint("Mean:", round(statistics.mean(values), 2))\nprint("StdDev:", round(statistics.stdev(values), 2))',
          outputs: [],
          executionCount: null,
          status: 'idle',
        },
      ],
    },
    {
      id: 'nb_local_ts',
      projectId: null,
      title: 'STRANGE11_TypeScript_Starter.ipynb',
      language: 'typescript',
      createdAt: ts,
      updatedAt: ts,
      cells: [
        {
          id: 'cell_ts_code',
          type: 'code',
          source:
            'interface Metric {\n  label: string;\n  value: number;\n}\nconst metrics: Metric[] = [\n  { label: "Latency", value: 14 },\n  { label: "Throughput", value: 98 },\n];\nconsole.table(metrics);\nmetrics.reduce((acc, m) => acc + m.value, 0);',
          outputs: [],
          executionCount: null,
          status: 'idle',
        },
      ],
    },
  ];
}

function defaultVault(): LocalVaultState {
  return {
    conversations: [],
    messages: {},
    projects: [],
    notebooks: buildStarterNotebooks(),
    memories: [],
    files: [],
    usageTotals: { requests: 0, estimatedChars: 0 },
  };
}

export function getStaticUser(): AuthUser | null {
  try {
    const raw = localStorage.getItem(STATIC_USER_KEY);
    return raw ? (JSON.parse(raw) as AuthUser) : null;
  } catch {
    return null;
  }
}

export function saveStaticUser(user: AuthUser): void {
  try {
    localStorage.setItem(STATIC_USER_KEY, JSON.stringify(user));
  } catch {
    // Ignore storage quota errors
  }
}

export function clearAllOnDeviceData(): void {
  try {
    localStorage.removeItem(STATIC_USER_KEY);
    localStorage.removeItem(VAULT_STORAGE_KEY);
    localStorage.removeItem('strange11_intro_seen');
  } catch {
    // Ignore storage errors
  }
}

function readVault(): LocalVaultState {
  try {
    const raw = localStorage.getItem(VAULT_STORAGE_KEY);
    if (!raw) {
      const initial = defaultVault();
      localStorage.setItem(VAULT_STORAGE_KEY, JSON.stringify(initial));
      return initial;
    }
    const parsed = JSON.parse(raw) as Partial<LocalVaultState>;
    return {
      conversations: Array.isArray(parsed.conversations) ? parsed.conversations : [],
      messages: parsed.messages && typeof parsed.messages === 'object' ? parsed.messages : {},
      projects: Array.isArray(parsed.projects) ? parsed.projects : [],
      notebooks:
        Array.isArray(parsed.notebooks) && parsed.notebooks.length > 0
          ? parsed.notebooks
          : buildStarterNotebooks(),
      memories: Array.isArray(parsed.memories) ? parsed.memories : [],
      files: Array.isArray(parsed.files) ? parsed.files : [],
      usageTotals: parsed.usageTotals || { requests: 0, estimatedChars: 0 },
    };
  } catch {
    return defaultVault();
  }
}

function writeVault(vault: LocalVaultState): void {
  try {
    localStorage.setItem(VAULT_STORAGE_KEY, JSON.stringify(vault));
  } catch {
    // Ignore quota errors cleanly
  }
}

function decodeBase64ToText(base64Data: string): string {
  try {
    const binary = atob(base64Data);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return new TextDecoder('utf-8', { fatal: false }).decode(bytes);
  } catch {
    return '';
  }
}

function parseCsvRows(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    const next = text[i + 1];
    if (inQuotes) {
      if (ch === '"' && next === '"') {
        field += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(field);
      field = '';
    } else if (ch === '\n' || (ch === '\r' && next === '\n')) {
      if (ch === '\r') i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else if (ch === '\r') {
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else {
      field += ch;
    }
  }
  if (field.length > 0 || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  return rows.filter((r) => r.some((cell) => cell.trim() !== ''));
}

function analyzeRowsLocally(rows: string[][]): DatasetAnalysis {
  if (rows.length === 0) {
    return {
      rowCount: 0,
      columnCount: 0,
      duplicateRows: 0,
      missingCells: 0,
      headers: [],
      previewRows: [],
      columns: [],
    };
  }
  const headers = rows[0].map((h, i) => (h.trim() ? h.trim() : `Column ${i + 1}`));
  const body = rows.slice(1);
  const colCount = headers.length;
  const seen = new Set<string>();
  let duplicateRows = 0;
  let missingCells = 0;

  for (const r of body) {
    const key = headers.map((_, idx) => (r[idx] ?? '').trim()).join('\u0001');
    if (seen.has(key)) duplicateRows++;
    else seen.add(key);
    for (let c = 0; c < colCount; c++) {
      if (!(r[c] ?? '').trim()) missingCells++;
    }
  }

  const columns: ColumnProfile[] = headers.map((name, idx) => {
    const vals = body.map((r) => (r[idx] ?? '').trim());
    const nonEmpty = vals.filter((v) => v !== '');
    const nums = nonEmpty.map((v) => Number(v.replace(/,/g, ''))).filter((n) => Number.isFinite(n));
    const isNumeric = nonEmpty.length > 0 && nums.length / nonEmpty.length >= 0.8;
    const uniqueCount = new Set(nonEmpty).size;
    const missingCount = vals.length - nonEmpty.length;

    if (isNumeric && nums.length > 0) {
      const sorted = [...nums].sort((a, b) => a - b);
      const sum = nums.reduce((a, b) => a + b, 0);
      const mean = sum / nums.length;
      const mid = Math.floor(sorted.length / 2);
      const median = sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];
      const variance = nums.reduce((a, b) => a + (b - mean) ** 2, 0) / nums.length;
      return {
        name,
        index: idx,
        type: 'numeric',
        nonEmptyCount: nonEmpty.length,
        missingCount,
        uniqueCount,
        min: sorted[0],
        max: sorted[sorted.length - 1],
        mean: Number(mean.toFixed(4)),
        median: Number(median.toFixed(4)),
        stdDev: Number(Math.sqrt(variance).toFixed(4)),
        sum: Number(sum.toFixed(4)),
      };
    }

    const freq = new Map<string, number>();
    for (const v of nonEmpty) freq.set(v, (freq.get(v) || 0) + 1);
    const topValues = [...freq.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5)
      .map(([value, count]) => ({ value, count }));

    return {
      name,
      index: idx,
      type: 'categorical',
      nonEmptyCount: nonEmpty.length,
      missingCount,
      uniqueCount,
      topValues,
    };
  });

  return {
    rowCount: body.length,
    columnCount: colCount,
    duplicateRows,
    missingCells,
    headers,
    previewRows: body.slice(0, 25),
    columns,
  };
}

let cachedOllamaModels: { checkedAt: number; models: string[] } | null = null;

export async function discoverLocalOllamaModels(force = false): Promise<string[]> {
  if (!force && cachedOllamaModels && Date.now() - cachedOllamaModels.checkedAt < 15_000) {
    return cachedOllamaModels.models;
  }
  try {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 700);
    const resp = await fetch(`${OLLAMA_DEFAULT_BASE}/api/tags`, {
      signal: controller.signal,
    });
    window.clearTimeout(timer);
    if (!resp.ok) {
      cachedOllamaModels = { checkedAt: Date.now(), models: [] };
      return [];
    }
    const json = (await resp.json()) as { models?: Array<{ name?: string }> };
    const names = (json.models || [])
      .map((m) => String(m.name || '').trim())
      .filter(Boolean);
    cachedOllamaModels = { checkedAt: Date.now(), models: names };
    return names;
  } catch {
    cachedOllamaModels = { checkedAt: Date.now(), models: [] };
    return [];
  }
}

async function getModelsCatalogForStatic(): Promise<{
  providers: ProviderStatus[];
  models: ModelInfo[];
}> {
  const ollamaModels = await discoverLocalOllamaModels();
  const hasOllama = ollamaModels.length > 0;
  const providers: ProviderStatus[] = [
    {
      id: 'local',
      name: 'On-Device AI (Browser + Local Ollama)',
      configured: true,
      envHint: 'WebGPU / WASM in browser cache (or Ollama at 127.0.0.1:11434)',
      description: hasOllama
        ? `Browser WebGPU/WASM AI active, plus ${ollamaModels.length} local Ollama model(s) on your device.`
        : 'Runs directly in your browser on Android, iPhone, Windows, macOS, and Linux via WebGPU/WASM with zero server required.',
      capabilities: ['chat', 'coding', 'offline-device'],
    },
    {
      id: 'gemini',
      name: 'Google Gemini (Requires Backend)',
      configured: false,
      envHint: 'VITE_API_BASE_URL -> server.ts + GEMINI_API_KEY',
      description: 'Connect a STRANGE 11 backend URL to use Google Gemini cloud models, image generation, and live search.',
      capabilities: ['streaming', 'vision', 'search', 'live-voice'],
    },
  ];

  const models: ModelInfo[] = [
    {
      id: DEFAULT_BROWSER_MODEL,
      provider: 'local',
      label: 'SmolLM2 135M Instruct (On-Device)',
      category: 'Built-in Browser AI',
      description: 'Runs locally inside your browser via WebGPU/WebAssembly and caches on your device for offline use.',
      configured: true,
      supportsStreaming: true,
      supportsVision: false,
      supportsSearchGrounding: false,
      contextWindow: '2K tokens (On-Device)',
    },
    ...ollamaModels.map((name) => ({
      id: name,
      provider: 'local' as const,
      label: `${name} (Local Ollama)`,
      category: 'On-Device Ollama',
      description: 'Runs locally on your own hardware via Ollama.',
      configured: true,
      supportsStreaming: true,
      supportsVision: false,
      supportsSearchGrounding: false,
      contextWindow: 'Local runtime',
    })),
  ];

  return { providers, models };
}

export async function handleLocalApiFetch<T = Record<string, unknown>>(
  rawPath: string,
  options: RequestInit = {}
): Promise<T> {
  const [pathOnly, queryStr = ''] = rawPath.split('?');
  const method = (options.method || 'GET').toUpperCase();
  const params = new URLSearchParams(queryStr);
  const body = (() => {
    if (!options.body || typeof options.body !== 'string') return {} as Record<string, unknown>;
    try {
      return JSON.parse(options.body) as Record<string, unknown>;
    } catch {
      return {} as Record<string, unknown>;
    }
  })();

  const user = getStaticUser();
  const vault = readVault();

  // Auth / Profile
  if (pathOnly === '/api/auth/me') {
    return { user } as T;
  }
  if (pathOnly === '/api/auth/profile' && method === 'PATCH') {
    if (!user) throw new Error('Workspace not initialized.');
    const updated: AuthUser = {
      ...user,
      name: typeof body.name === 'string' && body.name.trim() ? body.name.trim() : user.name,
      memoryEnabled:
        typeof body.memoryEnabled === 'boolean' ? body.memoryEnabled : user.memoryEnabled,
      preferences: {
        ...user.preferences,
        ...((body.preferences as Partial<UserPreferences>) || {}),
      },
    };
    saveStaticUser(updated);
    return { user: updated } as T;
  }
  if (pathOnly === '/api/auth/sessions') {
    return {
      sessions: [
        {
          id: 'local-device-session',
          userAgent: navigator.userAgent,
          createdAt: user?.createdAt || nowIso(),
          lastSeenAt: nowIso(),
          expiresAt: 'On-device persistent',
          current: true,
        },
      ],
    } as T;
  }
  if (pathOnly === '/api/auth/sessions/revoke-others') {
    return { ok: true } as T;
  }
  if (pathOnly === '/api/auth/account' && method === 'DELETE') {
    clearAllOnDeviceData();
    return { ok: true } as T;
  }

  // System / Models / Usage
  if (pathOnly === '/api/models') {
    return (await getModelsCatalogForStatic()) as T;
  }
  if (pathOnly === '/api/usage') {
    return {
      usage: {
        totalRequests: vault.usageTotals.requests,
        totalInputTokens: Math.round(vault.usageTotals.estimatedChars / 4),
        totalOutputTokens: Math.round(vault.usageTotals.estimatedChars / 4),
        byProvider: [],
        byMode: [],
      },
    } as T;
  }
  if (pathOnly === '/api/system/database') {
    return {
      configured: false,
      connected: false,
      activeStorage: 'on-device-private-vault',
      migrationsApplied: [],
      tablesFound: ['conversations', 'messages', 'projects', 'notebooks', 'memories', 'files'],
      expectedTables: ['conversations', 'messages', 'projects', 'notebooks', 'memories', 'files'],
      setupSteps: [
        'All personal data in this installed/static web edition stays strictly on your own device (browser localStorage).',
        'Download a complete .ZIP backup anytime from Settings to move your personal data between devices.',
        'For server-side Neon PostgreSQL + Google Gemini cloud AI, deploy server.ts and configure VITE_API_BASE_URL.',
      ],
    } as T;
  }
  if (pathOnly === '/api/voice/capabilities') {
    return {
      engines: [
        {
          id: 'browser',
          label: 'Browser Speech (On-Device)',
          available: true,
          realTimeTwoWay: false,
          supportsExpressiveness: false,
          reason: 'Uses your browser Web Speech API directly on this device.',
          voices: [{ id: 'Browser-Default', label: 'Device System Voice' }],
        },
      ],
      recommendedEngine: 'browser',
      geminiLiveReady: false,
      cloudTtsReady: false,
      setupMessage:
        'Using on-device browser speech. Connect a STRANGE 11 backend server for Gemini Live real-time audio.',
    } as T;
  }

  // Conversations
  if (pathOnly === '/api/conversations' && method === 'GET') {
    const q = (params.get('q') || '').trim().toLowerCase();
    const pinnedOnly = params.get('pinnedOnly') === '1';
    const list = vault.conversations.filter((c) => {
      if (pinnedOnly && !c.pinned) return false;
      if (!q) return true;
      if (c.title.toLowerCase().includes(q)) return true;
      const msgs = vault.messages[c.id] || [];
      return msgs.some((m) => m.content.toLowerCase().includes(q));
    });
    return { conversations: list } as T;
  }
  if (pathOnly.startsWith('/api/conversations/') && method === 'GET') {
    const convId = decodeURIComponent(pathOnly.slice('/api/conversations/'.length));
    const conv = vault.conversations.find((c) => c.id === convId);
    if (!conv) throw new Error('Conversation not found on this device.');
    return { conversation: conv, messages: vault.messages[convId] || [] } as T;
  }
  if (pathOnly.startsWith('/api/conversations/') && method === 'PATCH') {
    const convId = decodeURIComponent(pathOnly.slice('/api/conversations/'.length));
    const idx = vault.conversations.findIndex((c) => c.id === convId);
    if (idx === -1) throw new Error('Conversation not found.');
    const updated: Conversation = {
      ...vault.conversations[idx],
      title: typeof body.title === 'string' && body.title.trim() ? body.title.trim() : vault.conversations[idx].title,
      pinned: typeof body.pinned === 'boolean' ? body.pinned : vault.conversations[idx].pinned,
      updatedAt: nowIso(),
    };
    vault.conversations[idx] = updated;
    writeVault(vault);
    return { conversation: updated } as T;
  }
  if (pathOnly.startsWith('/api/conversations/') && method === 'DELETE') {
    const convId = decodeURIComponent(pathOnly.slice('/api/conversations/'.length));
    vault.conversations = vault.conversations.filter((c) => c.id !== convId);
    delete vault.messages[convId];
    writeVault(vault);
    return { ok: true } as T;
  }
  if (pathOnly === '/api/chat/voice-log' && method === 'POST') {
    const convId = (typeof body.conversationId === 'string' && body.conversationId) || uid('conv');
    const ts = nowIso();
    const userText = String(body.userText || '').trim();
    const assistantText = String(body.assistantText || '').trim();
    let conv = vault.conversations.find((c) => c.id === convId);
    if (!conv) {
      conv = {
        id: convId,
        projectId: typeof body.projectId === 'string' ? body.projectId : null,
        title: (userText || 'Voice Session').slice(0, 60),
        mode: 'voice',
        provider: String(body.providerUsed || 'browser'),
        model: String(body.modelUsed || 'browser-speech'),
        pinned: false,
        createdAt: ts,
        updatedAt: ts,
      };
      vault.conversations.unshift(conv);
    } else {
      conv.updatedAt = ts;
    }
    const list = vault.messages[convId] || [];
    if (userText) {
      list.push({
        id: uid('msg'),
        conversationId: convId,
        role: 'user',
        content: userText,
        modelUsed: '',
        providerUsed: '',
        sources: [],
        attachments: [],
        createdAt: ts,
      });
    }
    const assistantId = uid('msg');
    if (assistantText) {
      list.push({
        id: assistantId,
        conversationId: convId,
        role: 'assistant',
        content: assistantText,
        modelUsed: String(body.modelUsed || 'browser-speech'),
        providerUsed: String(body.providerUsed || 'browser'),
        sources: [],
        attachments: [],
        createdAt: ts,
      });
    }
    vault.messages[convId] = list;
    writeVault(vault);
    return { conversationId: convId, assistantMessageId: assistantId, title: conv.title } as T;
  }
  if (pathOnly.startsWith('/api/messages/') && pathOnly.endsWith('/feedback') && method === 'POST') {
    const msgId = decodeURIComponent(pathOnly.slice('/api/messages/'.length, -'/feedback'.length));
    for (const key of Object.keys(vault.messages)) {
      const m = vault.messages[key].find((item) => item.id === msgId);
      if (m) {
        m.feedback = Number(body.rating || 0);
        writeVault(vault);
        break;
      }
    }
    return { ok: true } as T;
  }

  // Projects
  if (pathOnly === '/api/projects' && method === 'GET') {
    return { projects: vault.projects } as T;
  }
  if (pathOnly === '/api/projects' && method === 'POST') {
    const ts = nowIso();
    const project: ProjectRecord = {
      id: uid('proj'),
      name: String(body.name || 'Untitled Project').trim(),
      description: String(body.description || '').trim(),
      instructions: String(body.instructions || '').trim(),
      savedOutputs: [],
      createdAt: ts,
      updatedAt: ts,
    };
    vault.projects.unshift(project);
    writeVault(vault);
    return { project } as T;
  }
  if (pathOnly.startsWith('/api/projects/') && method === 'GET') {
    const id = decodeURIComponent(pathOnly.slice('/api/projects/'.length));
    const project = vault.projects.find((p) => p.id === id);
    if (!project) throw new Error('Project not found.');
    return {
      project,
      conversations: vault.conversations
        .filter((c) => c.projectId === id)
        .map((c) => ({ id: c.id, title: c.title, mode: c.mode, updated_at: c.updatedAt })),
      files: vault.files
        .filter((f) => f.projectId === id)
        .map((f) => ({ id: f.id, original_name: f.originalName, size_bytes: f.sizeBytes })),
      notebooks: vault.notebooks
        .filter((n) => n.projectId === id)
        .map((n) => ({ id: n.id, title: n.title, language: n.language })),
      research: [],
    } as T;
  }
  if (pathOnly.startsWith('/api/projects/') && method === 'PATCH') {
    const id = decodeURIComponent(pathOnly.slice('/api/projects/'.length));
    const p = vault.projects.find((item) => item.id === id);
    if (!p) throw new Error('Project not found.');
    if (typeof body.name === 'string') p.name = body.name.trim() || p.name;
    if (typeof body.description === 'string') p.description = body.description;
    if (typeof body.instructions === 'string') p.instructions = body.instructions;
    p.updatedAt = nowIso();
    writeVault(vault);
    return { project: p } as T;
  }
  if (pathOnly.startsWith('/api/projects/') && method === 'DELETE') {
    const id = decodeURIComponent(pathOnly.slice('/api/projects/'.length));
    vault.projects = vault.projects.filter((p) => p.id !== id);
    writeVault(vault);
    return { ok: true } as T;
  }

  // Notebooks
  if (pathOnly === '/api/notebooks' && method === 'GET') {
    return { notebooks: vault.notebooks } as T;
  }
  if (pathOnly === '/api/notebooks' && method === 'POST') {
    const ts = nowIso();
    const lang = (body.language as 'python' | 'javascript' | 'typescript') || 'python';
    const nb: NotebookRecord = {
      id: uid('nb'),
      projectId: typeof body.projectId === 'string' ? body.projectId : null,
      title: String(body.title || `STRANGE11_${lang}.ipynb`),
      language: lang,
      cells: Array.isArray(body.cells)
        ? (body.cells as NotebookRecord['cells'])
        : [
            {
              id: uid('cell'),
              type: 'code',
              source: lang === 'python' ? 'print("Hello from STRANGE 11")' : 'console.log("Hello from STRANGE 11");',
              outputs: [],
              executionCount: null,
              status: 'idle',
            },
          ],
      createdAt: ts,
      updatedAt: ts,
    };
    vault.notebooks.unshift(nb);
    writeVault(vault);
    return { notebook: nb } as T;
  }
  if (pathOnly.startsWith('/api/notebooks/') && method === 'PATCH') {
    const id = decodeURIComponent(pathOnly.slice('/api/notebooks/'.length));
    const nb = vault.notebooks.find((n) => n.id === id);
    if (!nb) throw new Error('Notebook not found.');
    if (typeof body.title === 'string') nb.title = body.title;
    if (body.language === 'python' || body.language === 'javascript' || body.language === 'typescript') {
      nb.language = body.language;
    }
    if (Array.isArray(body.cells)) nb.cells = body.cells as NotebookRecord['cells'];
    nb.updatedAt = nowIso();
    writeVault(vault);
    return { notebook: nb } as T;
  }
  if (pathOnly.startsWith('/api/notebooks/') && method === 'DELETE') {
    const id = decodeURIComponent(pathOnly.slice('/api/notebooks/'.length));
    vault.notebooks = vault.notebooks.filter((n) => n.id !== id);
    writeVault(vault);
    return { ok: true } as T;
  }

  // Memories
  if (pathOnly === '/api/memories' && method === 'GET') {
    return { memories: vault.memories } as T;
  }
  if (pathOnly === '/api/memories' && method === 'POST') {
    const ts = nowIso();
    const memory: MemoryRecord = {
      id: uid('mem'),
      projectId: null,
      category: String(body.category || 'preference'),
      content: String(body.content || '').trim(),
      createdAt: ts,
      updatedAt: ts,
    };
    vault.memories.unshift(memory);
    writeVault(vault);
    return { memory } as T;
  }
  if (pathOnly.startsWith('/api/memories/') && method === 'PATCH') {
    const id = decodeURIComponent(pathOnly.slice('/api/memories/'.length));
    const m = vault.memories.find((item) => item.id === id);
    if (!m) throw new Error('Memory not found.');
    if (typeof body.content === 'string') m.content = body.content.trim();
    m.updatedAt = nowIso();
    writeVault(vault);
    return { memory: m } as T;
  }
  if (pathOnly.startsWith('/api/memories/') && method === 'DELETE') {
    const id = decodeURIComponent(pathOnly.slice('/api/memories/'.length));
    vault.memories = vault.memories.filter((m) => m.id !== id);
    writeVault(vault);
    return { ok: true } as T;
  }

  // Files & Local Dataset Analysis
  if (pathOnly === '/api/files' && method === 'GET') {
    return { files: vault.files } as T;
  }
  if (pathOnly === '/api/files/upload' && method === 'POST') {
    const filename = String(body.filename || 'untitled.txt');
    const mimeType = String(body.mimeType || 'text/plain');
    const base64Data = String(body.base64Data || '');
    const text = decodeBase64ToText(base64Data);
    const isTable =
      filename.toLowerCase().endsWith('.csv') ||
      mimeType.includes('csv') ||
      mimeType === 'text/tab-separated-values';
    const isImage = mimeType.startsWith('image/');
    const isPdf = mimeType === 'application/pdf' || filename.toLowerCase().endsWith('.pdf');
    const tableRows = isTable ? parseCsvRows(text) : undefined;
    const saved: WorkspaceFile = {
      id: uid('file'),
      projectId: typeof body.projectId === 'string' ? body.projectId : null,
      originalName: filename,
      mimeType,
      sizeBytes: Math.round((base64Data.length * 3) / 4),
      previewType: isImage ? 'image' : isPdf ? 'pdf' : isTable ? 'table' : 'text',
      extractedText: text.slice(0, 120_000),
      metadata: tableRows ? { tablePreview: tableRows.slice(0, 25) } : {},
      createdAt: nowIso(),
    };
    vault.files.unshift(saved);
    writeVault(vault);
    return { file: saved } as T;
  }
  if (pathOnly.startsWith('/api/files/') && method === 'DELETE') {
    const id = decodeURIComponent(pathOnly.slice('/api/files/'.length));
    vault.files = vault.files.filter((f) => f.id !== id);
    writeVault(vault);
    return { ok: true } as T;
  }
  if (pathOnly === '/api/data/analyze' && method === 'POST') {
    const f = vault.files.find((item) => item.id === String(body.fileId || ''));
    if (!f) throw new Error('Dataset file not found on this device.');
    const rows = parseCsvRows(f.extractedText);
    return {
      filename: f.originalName,
      analysis: analyzeRowsLocally(rows),
      totalRowsRaw: rows,
    } as T;
  }
  if (pathOnly === '/api/data/clean' && method === 'POST') {
    const f = vault.files.find((item) => item.id === String(body.fileId || ''));
    if (!f) throw new Error('Dataset file not found.');
    let rows = parseCsvRows(f.extractedText);
    const opts = (body.options || {}) as Record<string, boolean>;
    if (opts.trimWhitespace) {
      rows = rows.map((r) => r.map((c) => c.trim()));
    }
    if (opts.dropEmptyRows) {
      rows = rows.filter((r) => r.some((c) => c !== ''));
    }
    if (opts.fillNumericZero && rows.length > 1) {
      const headers = rows[0];
      rows = [
        headers,
        ...rows.slice(1).map((r) => r.map((c) => (c === '' ? '0' : c))),
      ];
    }
    if (opts.deduplicate && rows.length > 1) {
      const seen = new Set<string>();
      const out = [rows[0]];
      for (const r of rows.slice(1)) {
        const key = r.join('\u0001');
        if (!seen.has(key)) {
          seen.add(key);
          out.push(r);
        }
      }
      rows = out;
    }
    const cleanedCsv = rows
      .map((r) => r.map((c) => (c.includes(',') || c.includes('"') ? `"${c.replace(/"/g, '""')}"` : c)).join(','))
      .join('\n');
    return {
      analysis: analyzeRowsLocally(rows),
      cleanedRows: rows,
      cleanedCsv,
    } as T;
  }

  if (pathOnly === '/api/coding/assist' && method === 'POST') {
    const action = String(body.action || 'explain');
    const lang = String(body.language || 'python');
    const targetLang = String(body.targetLanguage || 'typescript');
    const code = String(body.code || '').slice(0, 2500);
    const instruction = String(body.instruction || '').trim();
    const prompt = `Action: ${action} (${lang}${action === 'convert' ? ` -> ${targetLang}` : ''}). ${
      instruction ? `Instruction: ${instruction}\n` : ''
    }\nCode:\n\`\`\`${lang}\n${code}\n\`\`\``;
    const res = await browserAiClient.generateChat([
      { role: 'system', content: 'You are STRANGE 11 Coding Assistant. Be concise and accurate.' },
      { role: 'user', content: prompt },
    ]);
    return { text: res.text, modelUsed: res.modelId } as T;
  }

  if (pathOnly.startsWith('/api/files/') && pathOnly.endsWith('/analyze') && method === 'POST') {
    const id = decodeURIComponent(pathOnly.slice('/api/files/'.length, -'/analyze'.length));
    const f = vault.files.find((item) => item.id === id);
    if (!f) throw new Error('File not found on this device.');
    const action = String(body.action || 'summarize');
    const q = String(body.question || '').trim();
    const excerpt = f.extractedText.slice(0, 2400);
    const res = await browserAiClient.generateChat([
      { role: 'system', content: 'You are STRANGE 11 Document Intelligence. Answer strictly from the provided excerpt.' },
      {
        role: 'user',
        content: `File: ${f.originalName}\nAction: ${action}${q ? `\nQuestion: ${q}` : ''}\n\nContent:\n${excerpt}`,
      },
    ]);
    return { text: res.text, modelUsed: res.modelId } as T;
  }

  if (pathOnly === '/api/data/explain' && method === 'POST') {
    const f = vault.files.find((item) => item.id === String(body.fileId || ''));
    if (!f) throw new Error('Dataset not found on this device.');
    const rows = parseCsvRows(f.extractedText);
    const analysis = analyzeRowsLocally(rows);
    const summaryInput = `Dataset: ${f.originalName}, Rows: ${analysis.rowCount}, Columns: ${analysis.headers.join(', ')}. Question: ${String(body.question || 'Summarize key patterns.')}`;
    const res = await browserAiClient.generateChat([
      { role: 'system', content: 'You are STRANGE 11 Data Analyst. Give concise insights.' },
      { role: 'user', content: summaryInput },
    ]);
    return { text: res.text } as T;
  }

  // Empty-safe local defaults for cloud-only workspaces
  if (pathOnly === '/api/research' && method === 'GET') return { runs: [] } as T;
  if (pathOnly === '/api/creative/assets' && method === 'GET') return { assets: [] } as T;
  if (pathOnly === '/api/agents' && method === 'GET') return { runs: [] } as T;

  throw new Error(
    'This specific cloud tool requires a connected STRANGE 11 backend server (VITE_API_BASE_URL). Chat, Notebooks, Coding Lab, Files, Data Stats, Voice, and Personal Backups run directly on your device.'
  );
}

export async function handleLocalStreamPost(
  rawPath: string,
  body: Record<string, unknown>,
  callbacks: StreamCallbacks,
  signal?: AbortSignal
): Promise<void> {
  if (rawPath !== '/api/chat/stream') {
    throw new Error('Streaming endpoint requires a live STRANGE 11 backend server.');
  }

  const vault = readVault();
  const temporary = Boolean(body.temporary);
  const prompt = String(body.prompt || '').trim();
  let convId = (typeof body.conversationId === 'string' && body.conversationId) || null;
  const ts = nowIso();

  if (!temporary) {
    if (!convId || !vault.conversations.some((c) => c.id === convId)) {
      convId = uid('conv');
      vault.conversations.unshift({
        id: convId,
        projectId: typeof body.projectId === 'string' ? body.projectId : null,
        title: (prompt || 'Local Chat').slice(0, 60),
        mode: String(body.mode || 'auto'),
        provider: 'local',
        model: String(body.model || 'on-device'),
        pinned: false,
        createdAt: ts,
        updatedAt: ts,
      });
    } else {
      const existing = vault.conversations.find((c) => c.id === convId);
      if (existing) existing.updatedAt = ts;
    }
    const list = vault.messages[convId] || [];
    if (!body.regenerate) {
      list.push({
        id: uid('msg'),
        conversationId: convId,
        role: 'user',
        content: prompt,
        modelUsed: '',
        providerUsed: '',
        sources: [],
        attachments: [],
        createdAt: ts,
      });
    }
    vault.messages[convId] = list;
    writeVault(vault);
    callbacks.onMeta?.({ conversationId: convId, temporary: false });
  } else {
    callbacks.onMeta?.({ conversationId: null, temporary: true });
  }

  // Check if user has Local Ollama running on their machine; otherwise use built-in On-Device Browser AI
  const ollamaModels = await discoverLocalOllamaModels();
  const requestedModel = String(body.model || '').trim();
  const useOllama =
    ollamaModels.length > 0 &&
    (ollamaModels.includes(requestedModel) || requestedModel !== DEFAULT_BROWSER_MODEL);

  let fullReply = '';
  let modelUsed = DEFAULT_BROWSER_MODEL;
  let providerUsed = 'browser-on-device';

  const userName = getStaticUser()?.name || 'there';
  const activeMemories = vault.memories
    .slice(0, 6)
    .map((m) => `- [${m.category}] ${m.content}`)
    .join('\n');

  const historyMessages: Array<{ role: 'system' | 'user' | 'assistant'; content: string }> = [
    {
      role: 'system',
      content: `You are STRANGE 11, an intelligent, helpful, friendly AI assistant created by Soham Lokhande (STRANGE CREATION). The user's name is ${userName}. Keep answers clear, accurate, and concise.${
        activeMemories ? `\nUser Preferences:\n${activeMemories}` : ''
      }`,
    },
    ...(convId && !temporary
      ? (vault.messages[convId] || []).slice(-8).map((m) => ({
          role: m.role,
          content: m.content,
        }))
      : [{ role: 'user' as const, content: prompt }]),
  ];

  if (useOllama) {
    const chosenModel = ollamaModels.includes(requestedModel) ? requestedModel : ollamaModels[0];
    modelUsed = chosenModel;
    providerUsed = 'ollama-local';

    const resp = await fetch(`${OLLAMA_DEFAULT_BASE}/api/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: chosenModel,
        stream: true,
        messages: historyMessages,
      }),
      signal,
    });

    if (!resp.ok || !resp.body) {
      throw new Error(`Local Ollama error (${resp.status}).`);
    }

    const reader = resp.body.getReader();
    const decoder = new TextDecoder();
    let buf = '';
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buf += decoder.decode(value, { stream: true });
      const lines = buf.split('\n');
      buf = lines.pop() || '';
      for (const line of lines) {
        if (!line.trim()) continue;
        try {
          const parsed = JSON.parse(line) as { message?: { content?: string } };
          const delta = parsed.message?.content || '';
          if (delta) {
            fullReply += delta;
            callbacks.onChunk?.(delta);
          }
        } catch {
          // Ignore partial NDJSON line
        }
      }
    }
  } else {
    const res = await browserAiClient.generateChat(
      historyMessages,
      (delta) => {
        fullReply += delta;
        callbacks.onChunk?.(delta);
      },
      signal
    );
    fullReply = res.text || fullReply;
    modelUsed = `${res.modelId} (${res.device.toUpperCase()})`;
    providerUsed = 'browser-on-device';
  }

  const msgId = uid('msg');
  if (!temporary && convId) {
    const latestVault = readVault();
    const list = latestVault.messages[convId] || [];
    list.push({
      id: msgId,
      conversationId: convId,
      role: 'assistant',
      content: fullReply,
      modelUsed,
      providerUsed,
      sources: [],
      attachments: [],
      createdAt: nowIso(),
    });
    latestVault.messages[convId] = list;
    latestVault.usageTotals.requests += 1;
    latestVault.usageTotals.estimatedChars += prompt.length + fullReply.length;
    writeVault(latestVault);
  }

  callbacks.onDone?.({
    conversationId: convId,
    messageId: msgId,
    modelUsed,
    providerUsed,
    sources: [],
    toolEvents: [],
    liveGrounded: false,
  });
}

export async function handleLocalDownloadBlob(
  rawPath: string,
  fallbackFilename: string
): Promise<void> {
  if (rawPath === '/api/auth/export-account') {
    const payload = {
      exportedAt: nowIso(),
      platform: 'STRANGE 11',
      storage: 'on-device-private-vault',
      user: getStaticUser(),
      vault: readVault(),
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: 'application/json;charset=utf-8',
    });
    triggerBlobDownload(blob, fallbackFilename || 'strange11-personal-backup.json');
    return;
  }
  throw new Error('Use Export Personal Archive (.ZIP) to download all local files and data.');
}

function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

function safeFileSegment(input: string, fallback: string): string {
  const clean = input.replace(/[^a-zA-Z0-9._-]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 48);
  return clean || fallback;
}

export async function downloadPersonalWorkspaceZip(serverSnapshot?: {
  user?: AuthUser | null;
  conversations?: Array<Conversation & { messages?: ChatMessage[] }>;
  projects?: ProjectRecord[];
  notebooks?: NotebookRecord[];
  memories?: MemoryRecord[];
  files?: WorkspaceFile[];
}): Promise<void> {
  const zip = new JSZip();
  const localUser = serverSnapshot?.user ?? getStaticUser();
  const localVault = readVault();

  const conversations = serverSnapshot?.conversations ?? localVault.conversations;
  const projects = serverSnapshot?.projects ?? localVault.projects;
  const notebooks = serverSnapshot?.notebooks ?? localVault.notebooks;
  const memories = serverSnapshot?.memories ?? localVault.memories;
  const files = serverSnapshot?.files ?? localVault.files;

  zip.file(
    'README.txt',
    [
      'STRANGE 11 — Personal Workspace Archive',
      `Owner: ${localUser?.name || 'Workspace User'}`,
      `Exported: ${nowIso()}`,
      '',
      'All chats, files, notebooks, projects, and memories in this archive belong strictly to you.',
      'You can import this .zip archive into STRANGE 11 on any device (Android, iPhone, Windows, macOS, Linux) via Settings -> Restore Personal Archive.',
    ].join('\n')
  );

  const backupBundle = {
    schema: 'strange11-personal-archive-v1',
    exportedAt: nowIso(),
    user: localUser,
    projects,
    memories,
    notebooks,
    files,
    conversations: conversations.map((c) => ({
      ...c,
      messages:
        'messages' in c && Array.isArray(c.messages)
          ? c.messages
          : localVault.messages[c.id] || [],
    })),
  };

  zip.file('backup-manifest.json', JSON.stringify(backupBundle, null, 2));

  const convFolder = zip.folder('conversations');
  if (convFolder) {
    for (const c of backupBundle.conversations) {
      const baseName = safeFileSegment(c.title, c.id);
      const md = [
        `# ${c.title}`,
        `Updated: ${c.updatedAt}`,
        '',
        ...(c.messages || []).map((m) => `### ${m.role.toUpperCase()}\n\n${m.content}\n`),
      ].join('\n');
      convFolder.file(`${baseName}.md`, md);
    }
  }

  const nbFolder = zip.folder('notebooks');
  if (nbFolder) {
    for (const nb of notebooks) {
      const ipynb = {
        nbformat: 4,
        nbformat_minor: 5,
        metadata: {
          strange11: { id: nb.id, language: nb.language, title: nb.title },
          kernelspec: { display_name: nb.language, language: nb.language, name: nb.language },
        },
        cells: nb.cells.map((cell) => ({
          cell_type: cell.type,
          metadata: {},
          source: cell.source.split('\n').map((l, idx, arr) => (idx < arr.length - 1 ? `${l}\n` : l)),
          ...(cell.type === 'code'
            ? { execution_count: cell.executionCount, outputs: [] }
            : {}),
        })),
      };
      const nbName = nb.title.endsWith('.ipynb') ? nb.title : `${safeFileSegment(nb.title, nb.id)}.ipynb`;
      nbFolder.file(nbName, JSON.stringify(ipynb, null, 2));
    }
  }

  const filesFolder = zip.folder('files');
  if (filesFolder) {
    for (const f of files) {
      filesFolder.file(safeFileSegment(f.originalName, f.id), f.extractedText || '');
    }
  }

  const blob = await zip.generateAsync({ type: 'blob' });
  triggerBlobDownload(blob, `STRANGE11-${safeFileSegment(localUser?.name || 'Personal', 'Personal')}-Archive.zip`);
}

export async function importPersonalWorkspaceArchive(file: File): Promise<{
  importedChats: number;
  importedNotebooks: number;
  importedFiles: number;
  importedMemories: number;
}> {
  let rawJson = '';
  if (file.name.toLowerCase().endsWith('.zip')) {
    const zip = await JSZip.loadAsync(await file.arrayBuffer());
    const manifest = zip.file('backup-manifest.json');
    if (!manifest) {
      throw new Error('Invalid STRANGE 11 archive (.zip is missing backup-manifest.json).');
    }
    rawJson = await manifest.async('string');
  } else {
    rawJson = await file.text();
  }

  const parsed = JSON.parse(rawJson) as {
    vault?: LocalVaultState;
    conversations?: Array<Conversation & { messages?: ChatMessage[] }>;
    projects?: ProjectRecord[];
    notebooks?: NotebookRecord[];
    memories?: MemoryRecord[];
    files?: WorkspaceFile[];
  };

  const current = readVault();
  const incomingConvs = parsed.conversations || parsed.vault?.conversations || [];
  const incomingMessagesMap = parsed.vault?.messages || {};
  const incomingProjects = parsed.projects || parsed.vault?.projects || [];
  const incomingNotebooks = parsed.notebooks || parsed.vault?.notebooks || [];
  const incomingMemories = parsed.memories || parsed.vault?.memories || [];
  const incomingFiles = parsed.files || parsed.vault?.files || [];

  const convIds = new Set(current.conversations.map((c) => c.id));
  let importedChats = 0;
  for (const c of incomingConvs) {
    if (!convIds.has(c.id)) {
      const { messages, ...convMeta } = c as Conversation & { messages?: ChatMessage[] };
      current.conversations.push(convMeta);
      current.messages[c.id] = messages || incomingMessagesMap[c.id] || [];
      convIds.add(c.id);
      importedChats++;
    }
  }

  const projIds = new Set(current.projects.map((p) => p.id));
  for (const p of incomingProjects) {
    if (!projIds.has(p.id)) current.projects.push(p);
  }

  const nbIds = new Set(current.notebooks.map((n) => n.id));
  let importedNotebooks = 0;
  for (const nb of incomingNotebooks) {
    if (!nbIds.has(nb.id)) {
      current.notebooks.push(nb);
      importedNotebooks++;
    }
  }

  const memIds = new Set(current.memories.map((m) => m.id));
  let importedMemories = 0;
  for (const m of incomingMemories) {
    if (!memIds.has(m.id)) {
      current.memories.push(m);
      importedMemories++;
    }
  }

  const fileIds = new Set(current.files.map((f) => f.id));
  let importedFiles = 0;
  for (const f of incomingFiles) {
    if (!fileIds.has(f.id)) {
      current.files.push(f);
      importedFiles++;
    }
  }

  writeVault(current);
  return { importedChats, importedNotebooks, importedFiles, importedMemories };
}
