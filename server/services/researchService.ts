import { generateTextCompletion } from '../ai/router.ts';
import { GroundingSource } from '../ai/types.ts';

function isBlockedIpv4(ip: string): boolean {
  const parts = ip.split('.').map(Number);
  if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) {
    return false;
  }
  const [a, b] = parts;
  if (a === 127 || a === 10 || a === 0) return true;
  if (a === 169 && b === 254) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  return false;
}

export function validateExternalUrl(rawUrl: string): URL {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    throw new Error('Invalid URL format.');
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('Only HTTP and HTTPS URLs are permitted.');
  }
  const host = parsed.hostname.toLowerCase();
  if (
    host === 'localhost' ||
    host === '::1' ||
    host === '[::1]' ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    isBlockedIpv4(host)
  ) {
    throw new Error('Local, private, and internal network addresses are blocked.');
  }
  return parsed;
}

export async function fetchReadableWebPage(rawUrl: string): Promise<{
  url: string;
  title: string;
  excerpt: string;
}> {
  const url = validateExternalUrl(rawUrl);
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 9000);

  try {
    const resp = await fetch(url.toString(), {
      headers: {
        'User-Agent': 'STRANGE11-ResearchBot/1.0 (+https://strange-creation)',
        Accept: 'text/html,text/plain,application/json',
      },
      redirect: 'follow',
      signal: controller.signal,
    });

    // Re-check final redirected URL for SSRF
    validateExternalUrl(resp.url || url.toString());

    if (!resp.ok) {
      throw new Error(`HTTP ${resp.status} ${resp.statusText}`);
    }

    const html = await resp.text();
    const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
    const title = (titleMatch?.[1] || url.hostname).replace(/\s+/g, ' ').trim();

    const cleaned = html
      .replace(/<script[\s\S]*?<\/script>/gi, ' ')
      .replace(/<style[\s\S]*?<\/style>/gi, ' ')
      .replace(/<noscript[\s\S]*?<\/noscript>/gi, ' ')
      .replace(/<[^>]+>/g, ' ')
      .replace(/&nbsp;/g, ' ')
      .replace(/&amp;/g, '&')
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/\s+/g, ' ')
      .trim();

    return {
      url: resp.url || url.toString(),
      title,
      excerpt: cleaned.slice(0, 12000),
    };
  } finally {
    clearTimeout(timeout);
  }
}

export async function runLiveResearch(options: {
  query: string;
  urls?: string[];
  mode?: 'standard' | 'compare' | 'deep';
}): Promise<{
  summary: string;
  modelUsed: string;
  providerUsed: string;
  liveGrounded: boolean;
  sources: GroundingSource[];
}> {
  const fetchedPages: Array<{ url: string; title: string; excerpt: string }> = [];
  const manualSources: GroundingSource[] = [];

  for (const raw of (options.urls || []).slice(0, 5)) {
    const trimmed = raw.trim();
    if (!trimmed) continue;
    const page = await fetchReadableWebPage(trimmed);
    fetchedPages.push(page);
    manualSources.push({ title: page.title, uri: page.url, origin: 'url_context' });
  }

  const pageContext =
    fetchedPages.length > 0
      ? '\n\nFetched Page Contents:\n' +
        fetchedPages
          .map((p, idx) => `[Source ${idx + 1}: ${p.title} (${p.url})]\n${p.excerpt.slice(0, 5000)}`)
          .join('\n\n')
      : '';

  const depthPrompt =
    options.mode === 'compare'
      ? 'Compare evidence across sources, highlight consensus vs conflicting claims, and organize a clear comparison table.'
      : options.mode === 'deep'
        ? 'Prepare a structured research report with Executive Summary, Key Findings, Source Comparison, Gaps/Limitations, and Verified Citations.'
        : 'Synthesize accurate, verifiable findings clearly.';

  const prompt = `${depthPrompt}

Strictly separate sections clearly under:
1. **Live Web Findings** (only facts grounded in live search results or the fetched pages below; if live search returned no results, state that explicitly).
2. **Background Model Context** (general context from existing model knowledge, clearly labeled).

Never invent or guess URLs.

Research Question: ${options.query}${pageContext}`;

  const result = await generateTextCompletion({
    mode: 'research',
    useWebSearch: true,
    urlsToRead: fetchedPages.map((p) => p.url),
    messages: [{ role: 'user', content: prompt }],
  });

  const combinedSources = [...result.sources];
  const seen = new Set(combinedSources.map((s) => s.uri));
  for (const ms of manualSources) {
    if (!seen.has(ms.uri)) {
      seen.add(ms.uri);
      combinedSources.push(ms);
    }
  }

  return {
    summary: result.text,
    modelUsed: result.modelUsed,
    providerUsed: result.providerUsed,
    liveGrounded: result.liveGrounded || combinedSources.length > 0,
    sources: combinedSources,
  };
}
