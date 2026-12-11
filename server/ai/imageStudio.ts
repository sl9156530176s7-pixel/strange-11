import { ThinkingLevel } from '@google/genai';
import type {
  ImageAspectRatio,
  ImageModelDescriptor,
  ImageProviderId,
  ImageResolutionId,
  ImageStyleId,
} from '../../src/types/strange.ts';
import { ai, hasGeminiKey, imageBetaAi } from './geminiClient.ts';

export const IMAGE_STYLE_DESCRIPTORS: ReadonlyArray<{
  id: ImageStyleId;
  label: string;
  promptCue: string;
}> = [
  {
    id: 'ultra-realistic',
    label: 'Ultra-realistic photography',
    promptCue:
      'Ultra-realistic editorial photograph, authentic natural skin and surface micro-textures, physically accurate global illumination, full-frame DSLR realism, zero CGI artifacts',
  },
  {
    id: 'cinematic',
    label: 'Cinematic',
    promptCue:
      'Cinematic film still, anamorphic 35mm lens depth, atmospheric volumetric haze, dramatic color grading, theatrical visual storytelling',
  },
  {
    id: '3d-realistic',
    label: '3D realistic',
    promptCue:
      'Photorealistic 3D Octane/Unreal render, physically based PBR materials, subsurface scattering, crisp ray-traced studio reflections',
  },
  {
    id: 'anime',
    label: 'Anime',
    promptCue:
      'High-craft modern anime feature film aesthetic, expressive linework, luminous cel shading, richly painted atmospheric background',
  },
  {
    id: 'digital-art',
    label: 'Digital art',
    promptCue:
      'Refined contemporary digital illustration, crisp brushwork, dynamic tonal hierarchy, gallery-grade digital painting',
  },
  {
    id: 'fantasy',
    label: 'Fantasy',
    promptCue:
      'Epic high-fantasy illustration, mythic worldbuilding scale, ethereal ambient luminescence, intricate ornate craft details',
  },
  {
    id: 'architecture',
    label: 'Architecture',
    promptCue:
      'Architectural Digest photography, clean geometric perspective control, brutalist obsidian stone, brushed metal and glass interplay, natural daylight balance',
  },
  {
    id: 'portrait',
    label: 'Portrait photography',
    promptCue:
      'Intimate luxury studio portrait photography, 85mm f/1.4 shallow depth of field, catchlight in eyes, sculpted key-and-rim lighting',
  },
  {
    id: 'product',
    label: 'Product photography',
    promptCue:
      'Commercial luxury hero product photography, obsidian/slate studio pedestal, precision softbox specular highlights, ultra-clean commercial polish',
  },
  {
    id: 'landscape',
    label: 'Landscape',
    promptCue:
      'Breathtaking fine-art landscape photography, sweeping atmospheric depth, golden-hour terrain definition, large-format medium-sensor clarity',
  },
  {
    id: 'concept-art',
    label: 'Concept art',
    promptCue:
      'Senior entertainment production concept art, bold silhouette readability, environmental storytelling, atmospheric matte-painting depth',
  },
  {
    id: 'minimalist',
    label: 'Minimalist',
    promptCue:
      'Architectural minimalism, disciplined negative space, restrained monochrome and silver tonal harmony, serene sculptural clarity',
  },
  {
    id: 'surrealism',
    label: 'Surrealism',
    promptCue:
      'Fine-art surrealist composition, dreamlike impossible geometry rendered with hyper-tactile realism, poetic symbolic juxtaposition',
  },
];

const verifiedModels = new Set<string>();
const modelErrors = new Map<string, string>();

export function getImageModelRegistry(): ImageModelDescriptor[] {
  const geminiReady = hasGeminiKey();
  const openaiReady = Boolean(process.env.OPENAI_API_KEY?.trim());
  const openrouterReady = Boolean(process.env.OPENROUTER_API_KEY?.trim());
  const stabilityReady = Boolean(process.env.STABILITY_API_KEY?.trim());
  const hfReady = Boolean(process.env.HUGGINGFACE_API_KEY?.trim());

  return [
    {
      id: 'gemini-3.1-flash-lite-image',
      name: 'Gemini Flash Lite Image',
      provider: 'gemini',
      providerLabel: 'Google Gemini',
      description:
        'Fast high-efficiency Gemini model for prompt-to-image generation and natural-language image editing.',
      supportsEditing: true,
      supportsReferenceImage: true,
      supportedAspectRatios: ['1:1', '3:4', '16:9', '21:9', '4:3', '9:16'],
      supportedResolutions: ['standard'],
      maxBatchCount: 4,
      configured: geminiReady,
      verifiedConnected: geminiReady && verifiedModels.has('gemini-3.1-flash-lite-image'),
      requiresEnvKey: 'GEMINI_API_KEY',
      note: geminiReady
        ? modelErrors.get('gemini-3.1-flash-lite-image') || 'Requires billing-enabled Gemini API key'
        : 'Add GEMINI_API_KEY in Settings > Secrets',
    },
    {
      id: 'gemini-nano-banana-3',
      name: 'Gemini Nano Banana 3',
      provider: 'gemini',
      providerLabel: 'Google Gemini (v1beta)',
      description:
        'Flagship Gemini image studio model supporting 1K, 2K, and 4K resolution, precision reference edits, and wide aspect ratios.',
      supportsEditing: true,
      supportsReferenceImage: true,
      supportedAspectRatios: ['1:1', '3:4', '16:9', '21:9', '4:3', '9:16'],
      supportedResolutions: ['1K', '2K', '4K'],
      maxBatchCount: 4,
      configured: geminiReady,
      verifiedConnected: geminiReady && verifiedModels.has('gemini-nano-banana-3'),
      requiresEnvKey: 'GEMINI_API_KEY',
      note: geminiReady
        ? modelErrors.get('gemini-nano-banana-3') || 'Supports 1K / 2K / 4K · Requires billing-enabled key'
        : 'Add GEMINI_API_KEY in Settings > Secrets',
    },
    {
      id: 'gemini-3-pro-image',
      name: 'Gemini 3 Pro Image',
      provider: 'gemini',
      providerLabel: 'Google Gemini',
      description:
        'High-craft editorial Gemini image model supporting 1K, 2K, and 4K compositions and multi-turn visual refinement.',
      supportsEditing: true,
      supportsReferenceImage: true,
      supportedAspectRatios: ['1:1', '3:4', '16:9', '21:9', '4:3', '9:16'],
      supportedResolutions: ['1K', '2K', '4K'],
      maxBatchCount: 4,
      configured: geminiReady,
      verifiedConnected: geminiReady && verifiedModels.has('gemini-3-pro-image'),
      requiresEnvKey: 'GEMINI_API_KEY',
      note: geminiReady
        ? modelErrors.get('gemini-3-pro-image') || 'Supports 1K / 2K / 4K · Requires billing-enabled key'
        : 'Add GEMINI_API_KEY in Settings > Secrets',
    },
    {
      id: 'openai-gpt-image-1',
      name: 'OpenAI GPT Image 1',
      provider: 'openai',
      providerLabel: 'OpenAI Images',
      description:
        'OpenAI flagship image generation and natural-language image editing model with multi-image batch output.',
      supportsEditing: true,
      supportsReferenceImage: true,
      supportedAspectRatios: ['1:1', '3:4', '16:9'],
      supportedResolutions: ['1K', '2K'],
      maxBatchCount: 4,
      configured: openaiReady,
      verifiedConnected: openaiReady && verifiedModels.has('openai-gpt-image-1'),
      requiresEnvKey: 'OPENAI_API_KEY',
      note: openaiReady ? 'Connected via OPENAI_API_KEY' : 'Add OPENAI_API_KEY in server secrets',
    },
    {
      id: 'openai-dall-e-3',
      name: 'OpenAI DALL·E 3',
      provider: 'openai',
      providerLabel: 'OpenAI Images',
      description: 'High-detail illustrative and photographic generation via OpenAI DALL·E 3.',
      supportsEditing: false,
      supportsReferenceImage: false,
      supportedAspectRatios: ['1:1', '3:4', '16:9'],
      supportedResolutions: ['1K', '2K'],
      maxBatchCount: 4,
      configured: openaiReady,
      verifiedConnected: openaiReady && verifiedModels.has('openai-dall-e-3'),
      requiresEnvKey: 'OPENAI_API_KEY',
      note: openaiReady ? 'Connected via OPENAI_API_KEY' : 'Add OPENAI_API_KEY in server secrets',
    },
    {
      id: 'openrouter-flux',
      name: 'OpenRouter Image Gateway',
      provider: 'openrouter',
      providerLabel: 'OpenRouter',
      description: 'Unified OpenRouter gateway routing to configured Flux/Gemini image endpoints.',
      supportsEditing: true,
      supportsReferenceImage: true,
      supportedAspectRatios: ['1:1', '3:4', '16:9', '21:9'],
      supportedResolutions: ['standard'],
      maxBatchCount: 4,
      configured: openrouterReady,
      verifiedConnected: openrouterReady && verifiedModels.has('openrouter-flux'),
      requiresEnvKey: 'OPENROUTER_API_KEY',
      note: openrouterReady ? 'Connected via OPENROUTER_API_KEY' : 'Add OPENROUTER_API_KEY in server secrets',
    },
    {
      id: 'stability-core',
      name: 'Stability Image Core',
      provider: 'stability',
      providerLabel: 'Stability AI',
      description: 'Stability AI v2beta Core high-contrast photorealistic and conceptual synthesis.',
      supportsEditing: false,
      supportsReferenceImage: false,
      supportedAspectRatios: ['1:1', '3:4', '16:9', '21:9'],
      supportedResolutions: ['standard'],
      maxBatchCount: 4,
      configured: stabilityReady,
      verifiedConnected: stabilityReady && verifiedModels.has('stability-core'),
      requiresEnvKey: 'STABILITY_API_KEY',
      note: stabilityReady ? 'Connected via STABILITY_API_KEY' : 'Add STABILITY_API_KEY in server secrets',
    },
    {
      id: 'huggingface-flux',
      name: 'FLUX.1 Schnell (Hugging Face)',
      provider: 'huggingface',
      providerLabel: 'Hugging Face',
      description: 'Fast open-weights FLUX.1 inference via Hugging Face Router.',
      supportsEditing: false,
      supportsReferenceImage: false,
      supportedAspectRatios: ['1:1', '3:4', '16:9'],
      supportedResolutions: ['standard'],
      maxBatchCount: 4,
      configured: hfReady,
      verifiedConnected: hfReady && verifiedModels.has('huggingface-flux'),
      requiresEnvKey: 'HUGGINGFACE_API_KEY',
      note: hfReady ? 'Connected via HUGGINGFACE_API_KEY' : 'Add HUGGINGFACE_API_KEY in server secrets',
    },
  ];
}

export function compileImagePrompt(params: {
  prompt: string;
  negativePrompt?: string;
  style?: ImageStyleId;
  lightingStyle?: string;
  cameraStyle?: string;
  colorPreference?: string;
  compositionPreference?: string;
  isEdit?: boolean;
}): string {
  const styleDesc =
    IMAGE_STYLE_DESCRIPTORS.find((s) => s.id === params.style) || IMAGE_STYLE_DESCRIPTORS[0];

  const blocks: string[] = [];
  if (params.isEdit) {
    blocks.push(`Edit Instruction: ${params.prompt.trim()}`);
    if (params.style) {
      blocks.push(`Target Visual Style: ${styleDesc.label} (${styleDesc.promptCue}).`);
    }
  } else {
    blocks.push(params.prompt.trim());
    blocks.push(`Visual Style: ${styleDesc.label} — ${styleDesc.promptCue}.`);
  }

  const modifiers: string[] = [];
  if (params.lightingStyle?.trim()) modifiers.push(`Lighting: ${params.lightingStyle.trim()}`);
  if (params.cameraStyle?.trim()) modifiers.push(`Camera/Lens: ${params.cameraStyle.trim()}`);
  if (params.colorPreference?.trim()) modifiers.push(`Palette: ${params.colorPreference.trim()}`);
  if (params.compositionPreference?.trim()) {
    modifiers.push(`Composition: ${params.compositionPreference.trim()}`);
  }
  if (modifiers.length > 0) {
    blocks.push(modifiers.join('. ') + '.');
  }

  if (params.negativePrompt?.trim()) {
    blocks.push(`Strictly exclude / avoid: ${params.negativePrompt.trim()}.`);
  }

  return blocks.join('\n\n');
}

export function formatFriendlyImageError(modelId: string, rawErr: unknown): {
  status: number;
  message: string;
  requiresBillingUpgrade: boolean;
} {
  const rawText = rawErr instanceof Error ? rawErr.message : String(rawErr || 'Image generation failed');
  const lower = rawText.toLowerCase();

  if (
    lower.includes('429') ||
    lower.includes('resource_exhausted') ||
    lower.includes('quota') ||
    lower.includes('free_tier')
  ) {
    const msg =
      `Gemini image model "${modelId}" requires a billing-enabled Gemini API key or active quota (Free Tier image quota limit is 0). Select a paid Gemini API key in Settings > Secrets or switch to another configured image provider.`;
    modelErrors.set(modelId, 'Billing-enabled API key / quota required');
    return { status: 429, message: msg, requiresBillingUpgrade: true };
  }

  if (lower.includes('403') || lower.includes('permission_denied') || lower.includes('api_key_invalid')) {
    const msg = `Image provider authentication failed for "${modelId}". Please verify your server API key in Settings > Secrets.`;
    modelErrors.set(modelId, 'Check API key permissions');
    return { status: 403, message: msg, requiresBillingUpgrade: false };
  }

  if (lower.includes('safety') || lower.includes('blocked')) {
    return {
      status: 400,
      message: 'The image prompt was filtered by provider safety policies. Please adjust your description and try again.',
      requiresBillingUpgrade: false,
    };
  }

  modelErrors.set(modelId, rawText.slice(0, 120));
  return { status: 500, message: rawText, requiresBillingUpgrade: false };
}

function parseDataUrl(dataUrl: string): { mimeType: string; base64: string } {
  const match = /^data:([^;]+);base64,(.+)$/i.exec(dataUrl.trim());
  if (match) {
    return { mimeType: match[1], base64: match[2] };
  }
  return { mimeType: 'image/png', base64: dataUrl.trim() };
}

export interface GeneratedBinaryOutput {
  buffer: Buffer;
  mimeType: string;
  notesText?: string;
  seedUsed?: number;
}

export async function generateOrEditImageAsset(params: {
  modelId: string;
  compiledPrompt: string;
  aspectRatio: ImageAspectRatio;
  resolution: ImageResolutionId;
  seed?: number;
  referenceImageDataUrl?: string;
  isEdit?: boolean;
  transparentBackground?: boolean;
  useSearchGrounding?: boolean;
}): Promise<GeneratedBinaryOutput> {
  const registry = getImageModelRegistry();
  const model = registry.find((m) => m.id === params.modelId);
  if (!model) {
    throw new Error(`Unknown image model "${params.modelId}".`);
  }
  if (!model.configured) {
    throw new Error(
      `Model "${model.name}" is unavailable: ${model.requiresEnvKey} is not configured on the server.`
    );
  }

  // 1. Google Gemini Image Models
  if (model.provider === 'gemini') {
    const isNano3 = model.id === 'gemini-nano-banana-3';
    const isProImg = model.id === 'gemini-3-pro-image';
    const client = isNano3 ? imageBetaAi : ai;

    const parts: Array<
      | { text: string }
      | { inlineData: { mimeType: string; data: string } }
    > = [];

    if (params.referenceImageDataUrl) {
      const parsed = parseDataUrl(params.referenceImageDataUrl);
      parts.push({
        inlineData: {
          mimeType: parsed.mimeType,
          data: parsed.base64,
        },
      });
    }
    parts.push({ text: params.compiledPrompt });

    const imageConfig: Record<string, unknown> = {
      aspectRatio: params.aspectRatio,
    };

    if ((isNano3 || isProImg) && (params.resolution === '1K' || params.resolution === '2K' || params.resolution === '4K')) {
      imageConfig.imageSize = params.resolution;
    }

    if (isNano3 && params.transparentBackground) {
      imageConfig.background = 'TRANSPARENT';
    }

    const config: Record<string, unknown> = {
      imageConfig,
    };

    if (typeof params.seed === 'number' && Number.isFinite(params.seed)) {
      config.seed = Math.floor(params.seed);
    }

    if (isNano3) {
      config.thinkingConfig = { thinkingLevel: ThinkingLevel.MEDIUM };
      if (params.useSearchGrounding) {
        config.tools = [
          {
            googleSearch: {
              searchTypes: {
                webSearch: {},
                imageSearch: {},
              },
            },
          },
        ];
      }
    }

    const response = await client.models.generateContent({
      model: model.id,
      contents: { parts },
      config,
    });

    let foundData: string | undefined;
    let foundMime = 'image/png';
    const textNotes: string[] = [];

    for (const part of response.candidates?.[0]?.content?.parts ?? []) {
      if (part.thought) continue;
      if (part.inlineData?.data && !foundData) {
        foundData = part.inlineData.data;
        foundMime = part.inlineData.mimeType || 'image/png';
      } else if (part.text) {
        textNotes.push(part.text);
      }
    }

    if (!foundData) {
      throw new Error(`Gemini model "${model.id}" completed without returning image bytes.`);
    }

    verifiedModels.add(model.id);
    modelErrors.delete(model.id);

    return {
      buffer: Buffer.from(foundData, 'base64'),
      mimeType: foundMime,
      notesText: textNotes.join('\n').trim() || undefined,
      seedUsed: params.seed,
    };
  }

  // 2. OpenAI Images (gpt-image-1 / dall-e-3)
  if (model.provider === 'openai') {
    const key = process.env.OPENAI_API_KEY?.trim();
    if (!key) throw new Error('OPENAI_API_KEY is not configured');

    const sizeMap: Record<ImageAspectRatio, string> = {
      '1:1': '1024x1024',
      '3:4': '1024x1536',
      '16:9': '1536x1024',
      '21:9': '1536x1024',
      '4:3': '1536x1024',
      '9:16': '1024x1536',
    };
    const dalle3SizeMap: Record<ImageAspectRatio, string> = {
      '1:1': '1024x1024',
      '3:4': '1024x1792',
      '16:9': '1792x1024',
      '21:9': '1792x1024',
      '4:3': '1792x1024',
      '9:16': '1024x1792',
    };

    if (params.isEdit && params.referenceImageDataUrl && model.id === 'openai-gpt-image-1') {
      const parsed = parseDataUrl(params.referenceImageDataUrl);
      const form = new FormData();
      const imgBlob = new Blob([Buffer.from(parsed.base64, 'base64')], { type: parsed.mimeType });
      form.append('model', 'gpt-image-1');
      form.append('prompt', params.compiledPrompt);
      form.append('image', imgBlob, 'source.png');
      form.append('size', sizeMap[params.aspectRatio] || '1024x1024');

      const resp = await fetch('https://api.openai.com/v1/images/edits', {
        method: 'POST',
        headers: { Authorization: `Bearer ${key}` },
        body: form,
        signal: AbortSignal.timeout(90_000),
      });
      if (!resp.ok) {
        const errText = await resp.text();
        throw new Error(`OpenAI Image Edit error (${resp.status}): ${errText.slice(0, 200)}`);
      }
      const json = (await resp.json()) as { data?: Array<{ b64_json?: string; revised_prompt?: string }> };
      const b64 = json.data?.[0]?.b64_json;
      if (!b64) throw new Error('OpenAI Image Edit returned no image bytes');
      verifiedModels.add(model.id);
      return {
        buffer: Buffer.from(b64, 'base64'),
        mimeType: 'image/png',
        notesText: json.data?.[0]?.revised_prompt,
      };
    }

    const openaiModel = model.id === 'openai-dall-e-3' ? 'dall-e-3' : 'gpt-image-1';
    const bodyPayload: Record<string, unknown> = {
      model: openaiModel,
      prompt: params.compiledPrompt,
      n: 1,
      size:
        openaiModel === 'dall-e-3'
          ? dalle3SizeMap[params.aspectRatio] || '1024x1024'
          : sizeMap[params.aspectRatio] || '1024x1024',
    };
    if (openaiModel === 'dall-e-3') {
      bodyPayload.response_format = 'b64_json';
      if (params.resolution === '2K') bodyPayload.quality = 'hd';
    } else if (params.resolution === '2K') {
      bodyPayload.quality = 'high';
    }

    const resp = await fetch('https://api.openai.com/v1/images/generations', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${key}`,
      },
      body: JSON.stringify(bodyPayload),
      signal: AbortSignal.timeout(90_000),
    });
    if (!resp.ok) {
      const errText = await resp.text();
      throw new Error(`OpenAI Image error (${resp.status}): ${errText.slice(0, 200)}`);
    }
    const json = (await resp.json()) as { data?: Array<{ b64_json?: string; revised_prompt?: string }> };
    const b64 = json.data?.[0]?.b64_json;
    if (!b64) throw new Error('OpenAI Image returned no image bytes');
    verifiedModels.add(model.id);
    return {
      buffer: Buffer.from(b64, 'base64'),
      mimeType: 'image/png',
      notesText: json.data?.[0]?.revised_prompt,
    };
  }

  // 3. OpenRouter Image Gateway
  if (model.provider === 'openrouter') {
    const key = process.env.OPENROUTER_API_KEY?.trim();
    if (!key) throw new Error('OPENROUTER_API_KEY is not configured');

    const contentParts: Array<
      { type: 'text'; text: string } | { type: 'image_url'; image_url: { url: string } }
    > = [{ type: 'text', text: params.compiledPrompt }];
    if (params.referenceImageDataUrl) {
      contentParts.push({ type: 'image_url', image_url: { url: params.referenceImageDataUrl } });
    }

    const resp = await fetch('https://openrouter.ai/api/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${key}`,
      },
      body: JSON.stringify({
        model: 'google/gemini-2.5-flash-image-preview',
        messages: [{ role: 'user', content: contentParts }],
        modalities: ['image', 'text'],
      }),
      signal: AbortSignal.timeout(90_000),
    });
    if (!resp.ok) {
      const errText = await resp.text();
      throw new Error(`OpenRouter Image error (${resp.status}): ${errText.slice(0, 200)}`);
    }
    const json = (await resp.json()) as {
      choices?: Array<{
        message?: {
          images?: Array<{ image_url?: { url?: string } }>;
          content?: string;
        };
      }>;
    };
    const url = json.choices?.[0]?.message?.images?.[0]?.image_url?.url;
    if (!url) throw new Error('OpenRouter returned no generated image payload.');
    const parsed = parseDataUrl(url);
    verifiedModels.add(model.id);
    return {
      buffer: Buffer.from(parsed.base64, 'base64'),
      mimeType: parsed.mimeType,
      notesText: json.choices?.[0]?.message?.content,
    };
  }

  // 4. Stability AI Core
  if (model.provider === 'stability') {
    const key = process.env.STABILITY_API_KEY?.trim();
    if (!key) throw new Error('STABILITY_API_KEY is not configured');

    const form = new FormData();
    form.append('prompt', params.compiledPrompt);
    form.append('aspect_ratio', params.aspectRatio);
    form.append('output_format', 'png');
    if (typeof params.seed === 'number') form.append('seed', String(Math.floor(params.seed)));

    const resp = await fetch('https://api.stability.ai/v2beta/stable-image/generate/core', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${key}`,
        Accept: 'image/*',
      },
      body: form,
      signal: AbortSignal.timeout(90_000),
    });
    if (!resp.ok) {
      const errText = await resp.text();
      throw new Error(`Stability AI error (${resp.status}): ${errText.slice(0, 200)}`);
    }
    const arrBuf = await resp.arrayBuffer();
    verifiedModels.add(model.id);
    return {
      buffer: Buffer.from(arrBuf),
      mimeType: 'image/png',
    };
  }

  // 5. Hugging Face FLUX.1 Schnell
  const hfKey = process.env.HUGGINGFACE_API_KEY?.trim();
  if (!hfKey) throw new Error('HUGGINGFACE_API_KEY is not configured');
  const hfResp = await fetch(
    'https://router.huggingface.co/hf-inference/models/black-forest-labs/FLUX.1-schnell',
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${hfKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ inputs: params.compiledPrompt }),
      signal: AbortSignal.timeout(90_000),
    }
  );
  if (!hfResp.ok) {
    const errText = await hfResp.text();
    throw new Error(`Hugging Face Image error (${hfResp.status}): ${errText.slice(0, 200)}`);
  }
  const arrBuf = await hfResp.arrayBuffer();
  verifiedModels.add(model.id);
  return {
    buffer: Buffer.from(arrBuf),
    mimeType: hfResp.headers.get('content-type') || 'image/png',
  };
}

export function isValidImageAspectRatio(val: string): val is ImageAspectRatio {
  return ['1:1', '3:4', '16:9', '21:9', '4:3', '9:16'].includes(val);
}

export function isValidImageResolution(val: string): val is ImageResolutionId {
  return ['standard', '1K', '2K', '4K'].includes(val);
}

export function isValidImageStyle(val: string): val is ImageStyleId {
  return IMAGE_STYLE_DESCRIPTORS.some((s) => s.id === val);
}

export type { ImageProviderId };
