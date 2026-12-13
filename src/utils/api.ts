const SESSION_STORAGE_KEY = 'strange11_session_token_v1';
const OWNER_STORAGE_KEY = 'strange11_owner_token_v1';

function readSessionValue(key: string): string | null {
  try {
    if (typeof window !== 'undefined' && window.sessionStorage) {
      return window.sessionStorage.getItem(key);
    }
  } catch {
    // ignore private browsing / storage errors
  }
  return null;
}

function writeSessionValue(key: string, value: string | null): void {
  try {
    if (typeof window !== 'undefined' && window.sessionStorage) {
      if (value) window.sessionStorage.setItem(key, value);
      else window.sessionStorage.removeItem(key);
    }
  } catch {
    // ignore private browsing / storage errors
  }
}

let inMemoryToken: string | null = readSessionValue(SESSION_STORAGE_KEY);
let inMemoryOwnerToken: string | null = readSessionValue(OWNER_STORAGE_KEY);
let pendingGuestSessionPromise: Promise<string | null> | null = null;

export function setAuthToken(token: string | null): void {
  inMemoryToken = token;
  writeSessionValue(SESSION_STORAGE_KEY, token);
}

export function getAuthToken(): string | null {
  return inMemoryToken;
}

export function setOwnerToken(token: string | null): void {
  inMemoryOwnerToken = token;
  writeSessionValue(OWNER_STORAGE_KEY, token);
}

export function getOwnerToken(): string | null {
  return inMemoryOwnerToken;
}

const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL || '').trim().replace(/\/+$/, '');

export function resolveApiUrl(input: string): string {
  if (!API_BASE_URL || /^https?:\/\//i.test(input)) {
    return input;
  }
  const normalizedPath = input.startsWith('/') ? input : `/${input}`;
  return `${API_BASE_URL}${normalizedPath}`;
}

async function ensureGuestSessionToken(): Promise<string | null> {
  if (inMemoryToken) return inMemoryToken;
  if (typeof window === 'undefined') return null;
  if (pendingGuestSessionPromise) return pendingGuestSessionPromise;

  pendingGuestSessionPromise = (async () => {
    try {
      const resp = await fetch(resolveApiUrl('/api/auth/guest-session'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
      });
      if (!resp.ok) return null;
      const contentType = resp.headers.get('content-type') || '';
      if (!contentType.includes('application/json')) return null;
      const data = (await resp.json()) as { token?: string };
      if (data.token && !inMemoryToken) {
        setAuthToken(data.token);
      }
      return inMemoryToken;
    } catch {
      return null;
    } finally {
      pendingGuestSessionPromise = null;
    }
  })();

  return pendingGuestSessionPromise;
}

export async function apiFetch(input: string, init: RequestInit = {}): Promise<Response> {
  if (!inMemoryToken && !input.includes('/api/auth/')) {
    await ensureGuestSessionToken();
  }

  const headers = new Headers(init.headers);
  if (inMemoryToken) {
    headers.set('Authorization', `Bearer ${inMemoryToken}`);
  }
  if (inMemoryOwnerToken) {
    headers.set('X-Owner-Token', inMemoryOwnerToken);
  }
  if (!headers.has('Content-Type') && typeof init.body === 'string') {
    headers.set('Content-Type', 'application/json');
  }
  return fetch(resolveApiUrl(input), { ...init, headers });
}

export async function apiJson<T>(input: string, init: RequestInit = {}): Promise<T> {
  const res = await apiFetch(input, init);
  const contentType = res.headers.get('content-type') || '';
  if (!res.ok) {
    let msg = `Request failed (${res.status})`;
    if (contentType.includes('application/json')) {
      try {
        const errJson = (await res.json()) as { error?: string };
        if (errJson.error) msg = errJson.error;
      } catch {
        // ignore json parse failure
      }
    } else if (res.status === 404) {
      msg = 'Backend API service is unavailable in static preview mode.';
    }
    throw new Error(msg);
  }
  if (!contentType.includes('application/json')) {
    throw new Error('Backend API service returned a non-JSON response.');
  }
  return (await res.json()) as T;
}

export function float32ToPcm16Base64(float32: Float32Array): string {
  const buffer = new ArrayBuffer(float32.length * 2);
  const view = new DataView(buffer);
  for (let i = 0; i < float32.length; i++) {
    const s = Math.max(-1, Math.min(1, float32[i]));
    view.setInt16(i * 2, s < 0 ? s * 0x8000 : s * 0x7fff, true);
  }
  const bytes = new Uint8Array(buffer);
  let binary = '';
  for (let i = 0; i < bytes.byteLength; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

export function pcm16Base64ToFloat32(base64: string): Float32Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  const view = new DataView(bytes.buffer);
  const out = new Float32Array(bytes.byteLength / 2);
  for (let i = 0; i < out.length; i++) {
    out[i] = view.getInt16(i * 2, true) / 32768;
  }
  return out;
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function downloadBlob(filename: string, content: BlobPart, mimeType: string): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}
