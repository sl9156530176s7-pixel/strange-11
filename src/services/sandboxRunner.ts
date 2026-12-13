import { NotebookOutputItem } from '../types/platform.ts';
import { apiFetch } from './apiClient.ts';

export interface SandboxExecutionResult {
  outputs: NotebookOutputItem[];
  error: string | null;
  durationMs: number;
}

export interface WorkspaceMountFile {
  name: string;
  content: string;
}

const JS_WORKER_BOOTSTRAP = `
const __scope = Object.create(null);
const __blockNetwork = () => {
  throw new Error('Network access is disabled inside the STRANGE 11 sandbox.');
};
self.fetch = __blockNetwork;
self.XMLHttpRequest = function () { __blockNetwork(); };
self.WebSocket = function () { __blockNetwork(); };
self.EventSource = function () { __blockNetwork(); };
self.importScripts = __blockNetwork;

self.onmessage = async (event) => {
  const { id, code, files } = event.data;
  const outputs = [];
  const formatVal = (v) => {
    if (typeof v === 'string') return v;
    try { return JSON.stringify(v, null, 2); } catch { return String(v); }
  };
  const consoleProxy = {
    log: (...args) => outputs.push({ type: 'stdout', text: args.map(formatVal).join(' ') }),
    info: (...args) => outputs.push({ type: 'stdout', text: args.map(formatVal).join(' ') }),
    warn: (...args) => outputs.push({ type: 'stderr', text: '[warn] ' + args.map(formatVal).join(' ') }),
    error: (...args) => outputs.push({ type: 'stderr', text: args.map(formatVal).join(' ') }),
    table: (data) => {
      if (Array.isArray(data) && data.length > 0 && typeof data[0] === 'object') {
        const headers = Object.keys(data[0]);
        const rows = data.slice(0, 50).map((row) => headers.map((h) => String(row[h] ?? '')));
        outputs.push({ type: 'table', headers, rows });
      } else {
        outputs.push({ type: 'stdout', text: formatVal(data) });
      }
    }
  };
  const workspace = {
    files: Object.freeze(Object.fromEntries((files || []).map((f) => [f.name, f.content])))
  };

  try {
    const AsyncFunction = Object.getPrototypeOf(async function () {}).constructor;
    const fn = new AsyncFunction('console', 'workspace', 'state', code);
    const returned = await fn(consoleProxy, workspace, __scope);
    if (returned !== undefined) {
      outputs.push({ type: 'result', text: formatVal(returned) });
    }
    self.postMessage({ id, ok: true, outputs });
  } catch (err) {
    const msg = err && err.stack ? String(err.stack) : String(err);
    outputs.push({ type: 'stderr', text: msg });
    self.postMessage({ id, ok: false, outputs, error: err && err.message ? String(err.message) : String(err) });
  }
};
`;

const PY_WORKER_BOOTSTRAP = `
let pyodide = null;
let loadError = null;
let bootPromise = null;

async function ensurePyodide() {
  if (pyodide) return pyodide;
  if (loadError) throw new Error(loadError);
  if (!bootPromise) {
    bootPromise = (async () => {
      try {
        const mod = await import('https://cdn.jsdelivr.net/pyodide/v0.27.5/full/pyodide.mjs');
        pyodide = await mod.loadPyodide({
          indexURL: 'https://cdn.jsdelivr.net/pyodide/v0.27.5/full/',
        });
        // Restrict outbound browser network access inside worker after Python runtime boots
        const block = () => { throw new Error('Network access is disabled inside STRANGE 11 Python sandbox.'); };
        self.fetch = block;
        self.XMLHttpRequest = function () { block(); };
        self.WebSocket = function () { block(); };
        self.EventSource = function () { block(); };
        return pyodide;
      } catch (err) {
        loadError = 'Python WebAssembly runtime unavailable (offline or blocked by network policy). Switch kernel to JavaScript/TypeScript for offline execution.';
        throw new Error(loadError);
      }
    })();
  }
  return bootPromise;
}

self.onmessage = async (event) => {
  const { id, code, files } = event.data;
  const outputs = [];
  try {
    const py = await ensurePyodide();
    py.FS.mkdirTree('/workspace');
    for (const f of (files || [])) {
      const safeName = String(f.name || 'file.txt').replace(/[^a-zA-Z0-9._-]/g, '_');
      py.FS.writeFile('/workspace/' + safeName, String(f.content || ''), { encoding: 'utf8' });
    }

    py.setStdout({ batched: (line) => outputs.push({ type: 'stdout', text: line }) });
    py.setStderr({ batched: (line) => outputs.push({ type: 'stderr', text: line }) });

    const result = await py.runPythonAsync(code);
    if (result !== undefined && result !== null) {
      const textVal = String(result);
      if (textVal !== 'None' && textVal !== '') {
        outputs.push({ type: 'result', text: textVal });
      }
      if (typeof result.destroy === 'function') result.destroy();
    }
    self.postMessage({ id, ok: true, outputs });
  } catch (err) {
    const msg = err && err.message ? String(err.message) : String(err);
    outputs.push({ type: 'stderr', text: msg });
    self.postMessage({ id, ok: false, outputs, error: msg });
  }
};
`;

class IsolatedKernelSession {
  private jsWorker: Worker | null = null;
  private pyWorker: Worker | null = null;
  private jsUrl: string | null = null;
  private pyUrl: string | null = null;
  private activeTimer: number | null = null;
  private activeReject: ((err: Error) => void) | null = null;

  private getJsWorker(): Worker {
    if (!this.jsWorker) {
      const blob = new Blob([JS_WORKER_BOOTSTRAP], { type: 'application/javascript' });
      this.jsUrl = URL.createObjectURL(blob);
      this.jsWorker = new Worker(this.jsUrl);
    }
    return this.jsWorker;
  }

  private getPyWorker(): Worker {
    if (!this.pyWorker) {
      const blob = new Blob([PY_WORKER_BOOTSTRAP], { type: 'application/javascript' });
      this.pyUrl = URL.createObjectURL(blob);
      this.pyWorker = new Worker(this.pyUrl, { type: 'module' });
    }
    return this.pyWorker;
  }

  public stopAll(reason = 'Execution stopped by user.'): void {
    if (this.activeTimer !== null) {
      window.clearTimeout(this.activeTimer);
      this.activeTimer = null;
    }
    if (this.jsWorker) {
      this.jsWorker.terminate();
      this.jsWorker = null;
    }
    if (this.pyWorker) {
      this.pyWorker.terminate();
      this.pyWorker = null;
    }
    if (this.jsUrl) {
      URL.revokeObjectURL(this.jsUrl);
      this.jsUrl = null;
    }
    if (this.pyUrl) {
      URL.revokeObjectURL(this.pyUrl);
      this.pyUrl = null;
    }
    if (this.activeReject) {
      const reject = this.activeReject;
      this.activeReject = null;
      reject(new Error(reason));
    }
  }

  public async runCell(options: {
    language: 'python' | 'javascript' | 'typescript';
    code: string;
    files: WorkspaceMountFile[];
    timeoutMs?: number;
  }): Promise<SandboxExecutionResult> {
    const started = performance.now();
    const timeoutMs = options.timeoutMs ?? (options.language === 'python' ? 20_000 : 10_000);

    let runnableCode = options.code;
    if (options.language === 'typescript') {
      const transpiled = await apiFetch<{ jsCode: string }>('/api/notebooks/transpile', {
        method: 'POST',
        body: JSON.stringify({ code: options.code, loader: 'ts' }),
      });
      runnableCode = transpiled.jsCode;
    }

    const worker = options.language === 'python' ? this.getPyWorker() : this.getJsWorker();
    const execId = Math.random().toString(36).slice(2);

    return new Promise<SandboxExecutionResult>((resolve, reject) => {
      this.activeReject = reject;

      const cleanup = () => {
        if (this.activeTimer !== null) {
          window.clearTimeout(this.activeTimer);
          this.activeTimer = null;
        }
        this.activeReject = null;
        worker.removeEventListener('message', onMessage);
        worker.removeEventListener('error', onError);
      };

      const onMessage = (event: MessageEvent) => {
        if (!event.data || event.data.id !== execId) return;
        cleanup();
        const durationMs = Math.round(performance.now() - started);
        resolve({
          outputs: event.data.outputs || [],
          error: event.data.ok ? null : String(event.data.error || 'Execution error'),
          durationMs,
        });
      };

      const onError = (err: ErrorEvent) => {
        cleanup();
        const durationMs = Math.round(performance.now() - started);
        resolve({
          outputs: [{ type: 'stderr', text: err.message || 'Worker execution failed.' }],
          error: err.message || 'Worker execution failed.',
          durationMs,
        });
      };

      worker.addEventListener('message', onMessage);
      worker.addEventListener('error', onError);

      this.activeTimer = window.setTimeout(() => {
        cleanup();
        this.stopAll(`Execution timed out after ${Math.round(timeoutMs / 1000)}s and kernel was reset.`);
      }, timeoutMs);

      worker.postMessage({
        id: execId,
        code: runnableCode,
        files: options.files,
      });
    });
  }
}

export const sharedSandboxKernel = new IsolatedKernelSession();
