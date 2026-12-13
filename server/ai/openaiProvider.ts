import { AICompletionRequest, AICompletionResult, AIProviderId } from './types.ts';

function resolveEndpoint(provider: AIProviderId): { baseUrl: string; apiKey: string } {
  if (provider === 'openai') {
    const apiKey = process.env.OPENAI_API_KEY?.trim() || '';
    if (!apiKey) throw new Error('OpenAI is not configured on the server (OPENAI_API_KEY missing).');
    return { baseUrl: 'https://api.openai.com/v1', apiKey };
  }
  if (provider === 'compat') {
    const baseUrl = (process.env.COMPAT_AI_BASE_URL?.trim() || '').replace(/\/+$/, '');
    const apiKey = process.env.COMPAT_AI_API_KEY?.trim() || '';
    if (!baseUrl || !apiKey) throw new Error('OpenAI-compatible endpoint is not configured.');
    return { baseUrl, apiKey };
  }
  if (provider === 'local') {
    const baseUrl = (process.env.LOCAL_AI_BASE_URL?.trim() || '').replace(/\/+$/, '');
    if (!baseUrl) throw new Error('Local AI server URL (LOCAL_AI_BASE_URL) is not configured.');
    const normalized = baseUrl.endsWith('/v1') ? baseUrl : `${baseUrl}/v1`;
    return { baseUrl: normalized, apiKey: process.env.LOCAL_AI_API_KEY?.trim() || 'local' };
  }
  throw new Error(`Unsupported OpenAI-protocol provider: ${provider}`);
}

function buildMessagesPayload(req: AICompletionRequest) {
  const payload: Array<Record<string, unknown>> = [];
  if (req.systemInstruction) {
    payload.push({ role: 'system', content: req.systemInstruction });
  }
  for (const msg of req.messages) {
    const parts: Array<Record<string, unknown>> = [];
    if (msg.content.trim()) {
      parts.push({ type: 'text', text: msg.content });
    }
    if (msg.attachments) {
      for (const att of msg.attachments) {
        if (att.base64Data && att.mimeType.startsWith('image/')) {
          parts.push({
            type: 'image_url',
            image_url: { url: `data:${att.mimeType};base64,${att.base64Data}` },
          });
        } else if (att.extractedText) {
          parts.push({
            type: 'text',
            text: `[Attached File: ${att.name}]\n${att.extractedText.slice(0, 20000)}`,
          });
        }
      }
    }
    if (parts.length === 1 && parts[0].type === 'text') {
      payload.push({ role: msg.role, content: parts[0].text });
    } else if (parts.length > 0) {
      payload.push({ role: msg.role, content: parts });
    }
  }
  return payload;
}

export async function openAIStreamChat(
  provider: AIProviderId,
  model: string,
  req: AICompletionRequest,
  onDelta: (text: string) => void
): Promise<AICompletionResult> {
  const { baseUrl, apiKey } = resolveEndpoint(provider);

  const response = await fetch(`${baseUrl}/chat/completions`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model,
      messages: buildMessagesPayload(req),
      stream: true,
    }),
    signal: req.signal,
  });

  if (!response.ok || !response.body) {
    const errText = await response.text().catch(() => response.statusText);
    throw new Error(`${provider.toUpperCase()} API error (${response.status}): ${errText.slice(0, 300)}`);
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let fullText = '';

  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });

    const lines = buffer.split('\n');
    buffer = lines.pop() || '';
    for (const rawLine of lines) {
      const line = rawLine.trim();
      if (!line.startsWith('data:')) continue;
      const payload = line.slice(5).trim();
      if (payload === '[DONE]') break;
      try {
        const parsed = JSON.parse(payload) as {
          choices?: Array<{ delta?: { content?: string } }>;
        };
        const delta = parsed.choices?.[0]?.delta?.content;
        if (delta) {
          fullText += delta;
          onDelta(delta);
        }
      } catch {
        // Ignore partial SSE lines
      }
    }
  }

  return {
    text: fullText,
    modelUsed: model,
    providerUsed: provider,
    sources: [],
    liveGrounded: false,
  };
}

export async function openAIGenerateText(
  provider: AIProviderId,
  model: string,
  req: AICompletionRequest
): Promise<AICompletionResult> {
  const { baseUrl, apiKey } = resolveEndpoint(provider);
  const response = await fetch(`${baseUrl}/chat/completions`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model,
      messages: buildMessagesPayload(req),
      stream: false,
    }),
    signal: req.signal,
  });

  if (!response.ok) {
    const errText = await response.text().catch(() => response.statusText);
    throw new Error(`${provider.toUpperCase()} API error (${response.status}): ${errText.slice(0, 300)}`);
  }

  const data = (await response.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
  };
  return {
    text: data.choices?.[0]?.message?.content || '',
    modelUsed: model,
    providerUsed: provider,
    sources: [],
    liveGrounded: false,
  };
}

export async function openAIGenerateImage(options: {
  prompt: string;
  size?: '1024x1024' | '1024x1792' | '1792x1024';
}): Promise<{ base64Data: string; mimeType: string; caption: string; modelUsed: string }> {
  const { baseUrl, apiKey } = resolveEndpoint('openai');
  const response = await fetch(`${baseUrl}/images/generations`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model: 'dall-e-3',
      prompt: options.prompt,
      size: options.size || '1024x1024',
      response_format: 'b64_json',
      n: 1,
    }),
  });

  if (!response.ok) {
    const errText = await response.text().catch(() => response.statusText);
    throw new Error(`OpenAI Image error (${response.status}): ${errText.slice(0, 300)}`);
  }

  const data = (await response.json()) as {
    data?: Array<{ b64_json?: string; revised_prompt?: string }>;
  };
  const b64 = data.data?.[0]?.b64_json;
  if (!b64) {
    throw new Error('OpenAI Image API returned no image data.');
  }
  return {
    base64Data: b64,
    mimeType: 'image/png',
    caption: data.data?.[0]?.revised_prompt || '',
    modelUsed: 'dall-e-3',
  };
}
