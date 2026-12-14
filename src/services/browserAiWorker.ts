import {
  env,
  InterruptableStoppingCriteria,
  pipeline,
  type TextGenerationPipeline,
  TextStreamer,
} from '@huggingface/transformers';

env.allowLocalModels = false;
env.useBrowserCache = true;

export const DEFAULT_BROWSER_MODEL = 'HuggingFaceTB/SmolLM2-135M-Instruct';

let activePipeline: TextGenerationPipeline | null = null;
let loadedModelId = '';
let activeDevice: 'webgpu' | 'wasm' = 'wasm';
const stoppingCriteria = new InterruptableStoppingCriteria();

async function detectDevice(): Promise<'webgpu' | 'wasm'> {
  try {
    const nav = globalThis.navigator as unknown as {
      gpu?: { requestAdapter: () => Promise<unknown | null> };
    };
    if (nav?.gpu) {
      const adapter = await nav.gpu.requestAdapter();
      if (adapter) return 'webgpu';
    }
  } catch {
    // Fallback to wasm
  }
  return 'wasm';
}

async function ensureModelLoaded(modelId: string) {
  if (activePipeline && loadedModelId === modelId) {
    return activePipeline;
  }

  const device = await detectDevice();
  activeDevice = device;

  const progressMap = new Map<string, { loaded: number; total: number }>();
  const reportProgress = (info: {
    status?: string;
    file?: string;
    progress?: number;
    loaded?: number;
    total?: number;
  }) => {
    if (info.file && typeof info.loaded === 'number' && typeof info.total === 'number' && info.total > 0) {
      progressMap.set(info.file, { loaded: info.loaded, total: info.total });
      let sumLoaded = 0;
      let sumTotal = 0;
      for (const entry of progressMap.values()) {
        sumLoaded += entry.loaded;
        sumTotal += entry.total;
      }
      const pct = sumTotal > 0 ? Math.min(99, Math.round((sumLoaded / sumTotal) * 100)) : 0;
      self.postMessage({
        type: 'progress',
        progress: pct,
        file: info.file,
        status: info.status || 'downloading',
      });
    } else if (typeof info.progress === 'number') {
      self.postMessage({
        type: 'progress',
        progress: Math.min(99, Math.round(info.progress)),
        file: info.file || '',
        status: info.status || 'loading',
      });
    }
  };

  try {
    activePipeline = await pipeline('text-generation', modelId, {
      device,
      dtype: 'q4',
      progress_callback: reportProgress,
    });
  } catch (err) {
    if (device === 'webgpu') {
      // Fallback to portable WASM runtime if WebGPU shader compilation fails on device
      activeDevice = 'wasm';
      activePipeline = await pipeline('text-generation', modelId, {
        device: 'wasm',
        dtype: 'q4',
        progress_callback: reportProgress,
      });
    } else {
      throw err;
    }
  }

  loadedModelId = modelId;
  self.postMessage({
    type: 'ready',
    modelId,
    device: activeDevice,
  });
  return activePipeline;
}

self.addEventListener('message', async (event: MessageEvent) => {
  const data = event.data as {
    type?: string;
    requestId?: string;
    modelId?: string;
    messages?: Array<{ role: 'system' | 'user' | 'assistant'; content: string }>;
    maxNewTokens?: number;
  };

  if (data.type === 'interrupt') {
    stoppingCriteria.interrupt();
    return;
  }

  if (data.type === 'load') {
    const modelId = data.modelId || DEFAULT_BROWSER_MODEL;
    try {
      await ensureModelLoaded(modelId);
    } catch (err) {
      self.postMessage({
        type: 'error',
        requestId: data.requestId,
        error: err instanceof Error ? err.message : 'Failed to load on-device AI model.',
      });
    }
    return;
  }

  if (data.type === 'generate') {
    const requestId = data.requestId || '';
    const modelId = data.modelId || DEFAULT_BROWSER_MODEL;
    try {
      const pipe = await ensureModelLoaded(modelId);
      stoppingCriteria.reset();

      const messages = data.messages || [];
      let accumulated = '';

      const streamer = new TextStreamer(pipe.tokenizer, {
        skip_prompt: true,
        skip_special_tokens: true,
        callback_function: (text: string) => {
          if (text) {
            accumulated += text;
            self.postMessage({
              type: 'chunk',
              requestId,
              text,
            });
          }
        },
      });

      const output = await pipe(messages, {
        max_new_tokens: data.maxNewTokens || 320,
        do_sample: true,
        temperature: 0.65,
        top_p: 0.9,
        repetition_penalty: 1.12,
        streamer,
        stopping_criteria: [stoppingCriteria],
      });

      let finalText = accumulated.trim();
      if (!finalText && Array.isArray(output) && output[0]) {
        const gen = (output[0] as { generated_text?: unknown }).generated_text;
        if (Array.isArray(gen)) {
          const last = gen[gen.length - 1] as { content?: string } | undefined;
          finalText = String(last?.content || '').trim();
        } else if (typeof gen === 'string') {
          finalText = gen.trim();
        }
      }

      self.postMessage({
        type: 'done',
        requestId,
        text: finalText,
        modelId,
        device: activeDevice,
      });
    } catch (err) {
      self.postMessage({
        type: 'error',
        requestId,
        error: err instanceof Error ? err.message : 'On-device AI generation failed.',
      });
    }
  }
});
