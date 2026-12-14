export type BrowserAiPhase = 'unloaded' | 'loading' | 'ready' | 'generating' | 'error';

export interface BrowserAiStatus {
  phase: BrowserAiPhase;
  modelId: string;
  device: 'webgpu' | 'wasm';
  progress: number;
  progressFile: string;
  error: string;
  cachedEnabled: boolean;
}

export const DEFAULT_BROWSER_MODEL = 'HuggingFaceTB/SmolLM2-135M-Instruct';
const BROWSER_AI_CACHED_KEY = 'strange11_browser_ai_cached';

class BrowserAiClient {
  private worker: Worker | null = null;
  private listeners = new Set<(status: BrowserAiStatus) => void>();
  private status: BrowserAiStatus = {
    phase: 'unloaded',
    modelId: DEFAULT_BROWSER_MODEL,
    device: 'wasm',
    progress: 0,
    progressFile: '',
    error: '',
    cachedEnabled: (() => {
      try {
        return localStorage.getItem(BROWSER_AI_CACHED_KEY) === '1';
      } catch {
        return false;
      }
    })(),
  };

  private pendingRequests = new Map<
    string,
    {
      onChunk?: (text: string) => void;
      resolve: (res: { text: string; modelId: string; device: 'webgpu' | 'wasm' }) => void;
      reject: (err: Error) => void;
    }
  >();

  private loadPromise: Promise<void> | null = null;
  private loadResolvers: Array<{ resolve: () => void; reject: (e: Error) => void }> = [];

  private emit() {
    const snap = { ...this.status };
    for (const fn of this.listeners) {
      fn(snap);
    }
  }

  getStatus(): BrowserAiStatus {
    return { ...this.status };
  }

  subscribe(listener: (status: BrowserAiStatus) => void): () => void {
    this.listeners.add(listener);
    listener(this.getStatus());
    return () => {
      this.listeners.delete(listener);
    };
  }

  private ensureWorker(): Worker {
    if (this.worker) return this.worker;
    const worker = new Worker(new URL('./browserAiWorker.ts', import.meta.url), {
      type: 'module',
    });

    worker.onmessage = (event: MessageEvent) => {
      const msg = event.data as {
        type?: string;
        requestId?: string;
        progress?: number;
        file?: string;
        modelId?: string;
        device?: 'webgpu' | 'wasm';
        text?: string;
        error?: string;
      };

      if (msg.type === 'progress') {
        this.status.phase = 'loading';
        this.status.progress = msg.progress ?? this.status.progress;
        this.status.progressFile = msg.file || '';
        this.status.error = '';
        this.emit();
        return;
      }

      if (msg.type === 'ready') {
        this.status.phase = 'ready';
        this.status.progress = 100;
        this.status.progressFile = '';
        this.status.modelId = msg.modelId || this.status.modelId;
        this.status.device = msg.device || this.status.device;
        this.status.cachedEnabled = true;
        this.status.error = '';
        try {
          localStorage.setItem(BROWSER_AI_CACHED_KEY, '1');
        } catch {
          // ignore storage errors
        }
        this.emit();
        const resolvers = this.loadResolvers.splice(0);
        this.loadPromise = null;
        for (const r of resolvers) r.resolve();
        return;
      }

      if (msg.type === 'chunk' && msg.requestId) {
        const pending = this.pendingRequests.get(msg.requestId);
        if (pending && msg.text) {
          pending.onChunk?.(msg.text);
        }
        return;
      }

      if (msg.type === 'done' && msg.requestId) {
        this.status.phase = 'ready';
        this.status.device = msg.device || this.status.device;
        this.emit();
        const pending = this.pendingRequests.get(msg.requestId);
        if (pending) {
          this.pendingRequests.delete(msg.requestId);
          pending.resolve({
            text: msg.text || '',
            modelId: msg.modelId || this.status.modelId,
            device: msg.device || this.status.device,
          });
        }
        return;
      }

      if (msg.type === 'error') {
        const err = new Error(msg.error || 'On-device AI failed.');
        if (msg.requestId) {
          const pending = this.pendingRequests.get(msg.requestId);
          if (pending) {
            this.pendingRequests.delete(msg.requestId);
            this.status.phase = this.status.cachedEnabled ? 'ready' : 'error';
            this.status.error = err.message;
            this.emit();
            pending.reject(err);
            return;
          }
        }
        this.status.phase = 'error';
        this.status.error = err.message;
        this.emit();
        const resolvers = this.loadResolvers.splice(0);
        this.loadPromise = null;
        for (const r of resolvers) r.reject(err);
      }
    };

    worker.onerror = (err) => {
      const error = new Error(err.message || 'Browser AI Web Worker crashed.');
      this.status.phase = 'error';
      this.status.error = error.message;
      this.emit();
      for (const [, p] of this.pendingRequests) p.reject(error);
      this.pendingRequests.clear();
      const resolvers = this.loadResolvers.splice(0);
      this.loadPromise = null;
      for (const r of resolvers) r.reject(error);
    };

    this.worker = worker;
    return worker;
  }

  async ensureLoaded(modelId = DEFAULT_BROWSER_MODEL): Promise<void> {
    if (this.status.phase === 'ready' && this.status.modelId === modelId) return;
    if (this.loadPromise) return this.loadPromise;

    this.status.phase = 'loading';
    this.status.modelId = modelId;
    this.status.progress = 0;
    this.status.error = '';
    this.emit();

    const worker = this.ensureWorker();
    this.loadPromise = new Promise<void>((resolve, reject) => {
      this.loadResolvers.push({ resolve, reject });
    });
    worker.postMessage({ type: 'load', modelId });
    return this.loadPromise;
  }

  async generateChat(
    messages: Array<{ role: 'system' | 'user' | 'assistant'; content: string }>,
    onChunk?: (delta: string) => void,
    signal?: AbortSignal
  ): Promise<{ text: string; modelId: string; device: 'webgpu' | 'wasm' }> {
    const worker = this.ensureWorker();
    if (this.status.phase !== 'ready') {
      await this.ensureLoaded(this.status.modelId);
    }

    const requestId = `req_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    this.status.phase = 'generating';
    this.emit();

    return new Promise((resolve, reject) => {
      if (signal?.aborted) {
        reject(new DOMException('Aborted', 'AbortError'));
        return;
      }

      const onAbort = () => {
        worker.postMessage({ type: 'interrupt' });
        this.pendingRequests.delete(requestId);
        this.status.phase = 'ready';
        this.emit();
        reject(new DOMException('Aborted', 'AbortError'));
      };
      signal?.addEventListener('abort', onAbort, { once: true });

      this.pendingRequests.set(requestId, {
        onChunk,
        resolve: (res) => {
          signal?.removeEventListener('abort', onAbort);
          resolve(res);
        },
        reject: (err) => {
          signal?.removeEventListener('abort', onAbort);
          reject(err);
        },
      });

      worker.postMessage({
        type: 'generate',
        requestId,
        modelId: this.status.modelId,
        messages,
        maxNewTokens: 320,
      });
    });
  }
}

export const browserAiClient = new BrowserAiClient();
