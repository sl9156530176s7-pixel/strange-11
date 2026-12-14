// In-memory bearer token mirror (never written to localStorage/sessionStorage) paired with HttpOnly cookie
let memorySessionToken: string | null = null;

export const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL || '').trim().replace(/\/+$/, '');

export function resolveApiUrl(path: string): string {
  if (/^https?:\/\//i.test(path)) return path;
  return API_BASE_URL ? `${API_BASE_URL}${path.startsWith('/') ? path : `/${path}`}` : path;
}

export function resolveVoiceWsUrl(): string {
  if (API_BASE_URL) {
    return `${API_BASE_URL.replace(/^http/i, 'ws')}/ws/voice`;
  }
  const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${protocol}//${window.location.host}/ws/voice`;
}

export function isStaticModeWithoutBackend(user?: { id?: string } | null): boolean {
  return Boolean(!API_BASE_URL && user?.id === 'static-browser-user');
}

export function isLocalDeviceVaultMode(): boolean {
  if (API_BASE_URL || typeof window === 'undefined') return false;
  try {
    return Boolean(localStorage.getItem('strange11_static_user'));
  } catch {
    return false;
  }
}

function formatFriendlyApiError(status: number, rawText: string, parsedJson?: unknown): string {
  const jsonErr = (parsedJson as { error?: string } | null)?.error;
  if (jsonErr && typeof jsonErr === 'string' && !jsonErr.trim().startsWith('<')) {
    return jsonErr;
  }
  const trimmed = rawText.trim();
  const looksLikeHtml =
    trimmed.startsWith('<') ||
    /<html/i.test(trimmed) ||
    /<!doctype/i.test(trimmed);

  if (status === 405 || (looksLikeHtml && (status === 404 || status === 405))) {
    return 'No STRANGE 11 backend API server is running on this static site (HTTP 405/404). Open the full-stack STRANGE 11 server URL or configure VITE_API_BASE_URL for cloud AI.';
  }
  if (looksLikeHtml) {
    return `Backend returned an unexpected HTML response (${status || 'network error'}).`;
  }
  return trimmed || `Request failed (${status})`;
}

export function setMemorySessionToken(token: string | null): void {
  memorySessionToken = token;
}

export function getMemorySessionToken(): string | null {
  return memorySessionToken;
}

export async function apiFetch<T = Record<string, unknown>>(
  path: string,
  options: RequestInit = {}
): Promise<T> {
  if (isLocalDeviceVaultMode() && path !== '/api/auth/me' && path !== '/api/auth/quick-start') {
    const { handleLocalApiFetch } = await import('./localVault.ts');
    return handleLocalApiFetch<T>(path, options);
  }

  const headers = new Headers(options.headers || {});
  if (!headers.has('Content-Type') && options.body && !(options.body instanceof FormData)) {
    headers.set('Content-Type', 'application/json');
  }
  headers.set('X-Requested-With', 'STRANGE11');
  if (memorySessionToken && !headers.has('Authorization')) {
    headers.set('Authorization', `Bearer ${memorySessionToken}`);
  }

  const resp = await fetch(resolveApiUrl(path), {
    ...options,
    headers,
    credentials: 'include',
  });

  const text = await resp.text();
  let parsed: unknown = null;
  try {
    parsed = text ? JSON.parse(text) : {};
  } catch {
    parsed = { error: text || resp.statusText };
  }

  if (!resp.ok) {
    throw new Error(formatFriendlyApiError(resp.status, text, parsed));
  }

  return parsed as T;
}

export async function apiDownloadBlob(
  path: string,
  options: RequestInit = {},
  fallbackFilename = 'download'
): Promise<void> {
  if (isLocalDeviceVaultMode()) {
    const { handleLocalDownloadBlob } = await import('./localVault.ts');
    await handleLocalDownloadBlob(path, fallbackFilename);
    return;
  }

  const headers = new Headers(options.headers || {});
  if (!headers.has('Content-Type') && options.body) {
    headers.set('Content-Type', 'application/json');
  }
  headers.set('X-Requested-With', 'STRANGE11');
  if (memorySessionToken && !headers.has('Authorization')) {
    headers.set('Authorization', `Bearer ${memorySessionToken}`);
  }

  const resp = await fetch(resolveApiUrl(path), {
    ...options,
    headers,
    credentials: 'include',
  });
  if (!resp.ok) {
    const errText = await resp.text().catch(() => resp.statusText);
    throw new Error(formatFriendlyApiError(resp.status, errText));
  }

  const blob = await resp.blob();
  const cd = resp.headers.get('Content-Disposition') || '';
  const match = cd.match(/filename="?([^";]+)"?/i);
  const filename = match?.[1] || fallbackFilename;

  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export interface StreamCallbacks {
  onMeta?: (meta: { conversationId: string | null; temporary: boolean; title?: string }) => void;
  onChunk?: (text: string) => void;
  onDone?: (done: {
    conversationId: string | null;
    messageId: string;
    modelUsed: string;
    providerUsed: string;
    sources: Array<{ title: string; uri: string; origin: 'live_web' | 'url_context' | 'document' }>;
    toolEvents?: Array<{ name: string; summary: string }>;
    liveGrounded: boolean;
    title?: string;
  }) => void;
}

export async function streamSsePost(
  path: string,
  body: Record<string, unknown>,
  callbacks: StreamCallbacks,
  signal?: AbortSignal
): Promise<void> {
  if (isLocalDeviceVaultMode()) {
    const { handleLocalStreamPost } = await import('./localVault.ts');
    await handleLocalStreamPost(path, body, callbacks, signal);
    return;
  }

  const headers = new Headers({
    'Content-Type': 'application/json',
    'X-Requested-With': 'STRANGE11',
  });
  if (memorySessionToken) {
    headers.set('Authorization', `Bearer ${memorySessionToken}`);
  }

  const resp = await fetch(resolveApiUrl(path), {
    method: 'POST',
    headers,
    body: JSON.stringify(body),
    credentials: 'include',
    signal,
  });

  if (!resp.ok || !resp.body) {
    const errText = await resp.text().catch(() => resp.statusText);
    let parsed: unknown = null;
    try {
      parsed = JSON.parse(errText);
    } catch {
      // keep raw for HTML check
    }
    throw new Error(formatFriendlyApiError(resp.status, errText, parsed));
  }

  const reader = resp.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';

  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });

    const blocks = buffer.split('\n\n');
    buffer = blocks.pop() || '';

    for (const block of blocks) {
      const lines = block.split('\n');
      let eventName = 'message';
      let dataStr = '';
      for (const line of lines) {
        if (line.startsWith('event:')) {
          eventName = line.slice(6).trim();
        } else if (line.startsWith('data:')) {
          dataStr += line.slice(5).trim();
        }
      }
      if (!dataStr) continue;
      let payload: Record<string, unknown>;
      try {
        payload = JSON.parse(dataStr) as Record<string, unknown>;
      } catch {
        continue;
      }

      if (eventName === 'error') {
        throw new Error(String(payload.error || 'Streaming error'));
      }
      if (eventName === 'meta') {
        callbacks.onMeta?.(payload as Parameters<NonNullable<StreamCallbacks['onMeta']>>[0]);
      } else if (eventName === 'chunk') {
        callbacks.onChunk?.(String(payload.text || ''));
      } else if (eventName === 'done') {
        callbacks.onDone?.(payload as Parameters<NonNullable<StreamCallbacks['onDone']>>[0]);
      }
    }
  }
}

export function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const res = String(reader.result || '');
      const comma = res.indexOf(',');
      resolve(comma >= 0 ? res.slice(comma + 1) : res);
    };
    reader.onerror = () => reject(new Error(`Failed to read ${file.name}`));
    reader.readAsDataURL(file);
  });
}
