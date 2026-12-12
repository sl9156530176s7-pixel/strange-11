import { ThinkingLevel } from '@google/genai';
import type {
  GroundingSource,
  YouTubeAnalysisResult,
  YouTubeVideoResult,
} from '../../src/types/strange.ts';
import { ai } from '../ai/geminiClient.ts';

const ALLOWED_YOUTUBE_HOSTS = new Set([
  'www.youtube.com',
  'youtube.com',
  'm.youtube.com',
  'youtu.be',
]);

export function validateExternalUrl(rawUrl: string): URL {
  const parsed = new URL(rawUrl);
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('Only HTTP and HTTPS URLs are permitted');
  }
  const host = parsed.hostname.toLowerCase();
  if (
    host === 'localhost' ||
    host === '127.0.0.1' ||
    host === '::1' ||
    host === '0.0.0.0' ||
    host.startsWith('10.') ||
    host.startsWith('192.168.') ||
    host.startsWith('169.254.') ||
    /^172\.(1[6-9]|2\d|3[01])\./.test(host) ||
    host.endsWith('.local') ||
    host.endsWith('.internal')
  ) {
    throw new Error('Blocked private or loopback network address');
  }
  return parsed;
}

export function extractYouTubeVideoId(rawUrl: string): string | null {
  try {
    const parsed = new URL(rawUrl);
    const host = parsed.hostname.toLowerCase();
    if (!ALLOWED_YOUTUBE_HOSTS.has(host)) return null;
    if (host === 'youtu.be') {
      const id = parsed.pathname.slice(1).split('/')[0];
      return /^[a-zA-Z0-9_-]{11}$/.test(id) ? id : null;
    }
    const v = parsed.searchParams.get('v');
    if (v && /^[a-zA-Z0-9_-]{11}$/.test(v)) return v;
    const shortsMatch = parsed.pathname.match(/\/(?:shorts|embed)\/([a-zA-Z0-9_-]{11})/);
    return shortsMatch ? shortsMatch[1] : null;
  } catch {
    return null;
  }
}

export async function searchYouTubeVideos(query: string): Promise<{
  videos: YouTubeVideoResult[];
  providerNote: string;
}> {
  const ytKey = process.env.YOUTUBE_API_KEY?.trim();

  if (ytKey) {
    const apiUrl = new URL('https://www.googleapis.com/youtube/v3/search');
    apiUrl.searchParams.set('part', 'snippet');
    apiUrl.searchParams.set('type', 'video');
    apiUrl.searchParams.set('maxResults', '8');
    apiUrl.searchParams.set('q', query);
    apiUrl.searchParams.set('key', ytKey);

    const resp = await fetch(apiUrl.toString());
    if (resp.ok) {
      const json = (await resp.json()) as {
        items?: Array<{
          id?: { videoId?: string };
          snippet?: {
            title?: string;
            channelTitle?: string;
            description?: string;
            thumbnails?: { high?: { url?: string }; medium?: { url?: string } };
          };
        }>;
      };
      const videos: YouTubeVideoResult[] = (json.items || [])
        .filter((i) => i.id?.videoId)
        .map((i) => ({
          id: i.id!.videoId!,
          title: i.snippet?.title || 'Untitled Video',
          channel: i.snippet?.channelTitle || 'YouTube Channel',
          url: `https://www.youtube.com/watch?v=${i.id!.videoId!}`,
          thumbnail:
            i.snippet?.thumbnails?.high?.url ||
            `https://i.ytimg.com/vi/${i.id!.videoId!}/hqdefault.jpg`,
          snippet: i.snippet?.description || '',
        }));
      return { videos, providerNote: 'YouTube Data API v3' };
    }
  }

  // Fallback: Use Gemini Google Search grounding specifically for YouTube watch links, then verify via YouTube oEmbed
  const response = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents: `Find real YouTube video URLs (https://www.youtube.com/watch?v=...) for: "${query}". List up to 8 relevant video links with brief descriptions.`,
    config: {
      tools: [{ googleSearch: {} }],
      thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
    },
  });

  const candidateUrls = new Set<string>();
  const chunks = response.candidates?.[0]?.groundingMetadata?.groundingChunks || [];
  for (const chunk of chunks) {
    const uri = (chunk as { web?: { uri?: string } }).web?.uri;
    if (uri) candidateUrls.add(uri);
  }
  const textMatches = (response.text || '').match(
    /https?:\/\/(?:www\.|m\.)?(?:youtube\.com\/watch\?[^\s)"'>]+|youtu\.be\/[a-zA-Z0-9_-]{11})/g
  );
  for (const m of textMatches || []) {
    candidateUrls.add(m);
  }

  const videoIds = new Set<string>();
  for (const u of candidateUrls) {
    const id = extractYouTubeVideoId(u);
    if (id) videoIds.add(id);
  }

  // Also check if groundingChunks titles are YouTube titles and resolve oEmbed for verified IDs
  const verified: YouTubeVideoResult[] = [];
  await Promise.all(
    Array.from(videoIds)
      .slice(0, 8)
      .map(async (id) => {
        const watchUrl = `https://www.youtube.com/watch?v=${id}`;
        try {
          const oembedResp = await fetch(
            `https://www.youtube.com/oembed?url=${encodeURIComponent(watchUrl)}&format=json`,
            { signal: AbortSignal.timeout(4500) }
          );
          if (oembedResp.ok) {
            const meta = (await oembedResp.json()) as {
              title?: string;
              author_name?: string;
              thumbnail_url?: string;
            };
            verified.push({
              id,
              title: meta.title || `YouTube Video (${id})`,
              channel: meta.author_name || 'YouTube Creator',
              url: watchUrl,
              thumbnail: meta.thumbnail_url || `https://i.ytimg.com/vi/${id}/hqdefault.jpg`,
            });
          }
        } catch {
          // Skip unverified or unreachable videos
        }
      })
  );

  return {
    videos: verified,
    providerNote: 'Google Search Grounding + YouTube oEmbed Verification',
  };
}

async function fetchPublicYouTubeTranscript(videoId: string): Promise<{
  available: boolean;
  transcript: string;
  source: string;
}> {
  if (!/^[a-zA-Z0-9_-]{11}$/.test(videoId)) {
    throw new Error('Invalid YouTube video ID');
  }
  try {
    const watchUrl = `https://www.youtube.com/watch?v=${videoId}`;
    const resp = await fetch(watchUrl, {
      headers: {
        'User-Agent':
          'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
        'Accept-Language': 'en-US,en;q=0.9',
      },
      signal: AbortSignal.timeout(6000),
    });
    if (!resp.ok) {
      return { available: false, transcript: '', source: 'Watch page inaccessible' };
    }
    const html = await resp.text();
    const match = html.match(/"captionTracks":(\[.*?\])/);
    if (!match) {
      return {
        available: false,
        transcript: '',
        source: 'No public caption tracks found on this video',
      };
    }
    const tracks = JSON.parse(match[1]) as Array<{
      baseUrl?: string;
      languageCode?: string;
      name?: { simpleText?: string };
    }>;
    const preferred =
      tracks.find((t) => t.languageCode?.startsWith('en')) || tracks[0];
    if (!preferred?.baseUrl) {
      return { available: false, transcript: '', source: 'No usable caption URL' };
    }

    const captionUrl = validateExternalUrl(preferred.baseUrl);
    if (
      !captionUrl.hostname.endsWith('youtube.com') &&
      !captionUrl.hostname.endsWith('google.com')
    ) {
      return { available: false, transcript: '', source: 'Untrusted caption host' };
    }

    const capResp = await fetch(captionUrl.toString(), {
      signal: AbortSignal.timeout(6000),
    });
    if (!capResp.ok) {
      return { available: false, transcript: '', source: 'Caption download failed' };
    }
    const xml = await capResp.text();
    const segments = Array.from(xml.matchAll(/<text[^>]*>([\s\S]*?)<\/text>/g))
      .map((m) =>
        m[1]
          .replace(/&amp;/g, '&')
          .replace(/&lt;/g, '<')
          .replace(/&gt;/g, '>')
          .replace(/&quot;/g, '"')
          .replace(/&#39;/g, "'")
          .replace(/<[^>]+>/g, '')
          .trim()
      )
      .filter(Boolean);

    const joined = segments.join(' ').replace(/\s+/g, ' ').trim();
    if (!joined) {
      return { available: false, transcript: '', source: 'Caption track empty' };
    }
    return {
      available: true,
      transcript: joined.slice(0, 45000),
      source: `Public YouTube captions (${preferred.languageCode || 'auto'})`,
    };
  } catch {
    return {
      available: false,
      transcript: '',
      source: 'Transcript unavailable or restricted',
    };
  }
}

export async function analyzeYouTubeVideo(params: {
  videoId: string;
  title?: string;
  channel?: string;
  question?: string;
}): Promise<YouTubeAnalysisResult> {
  const cleanId = params.videoId.trim();
  if (!/^[a-zA-Z0-9_-]{11}$/.test(cleanId)) {
    throw new Error('Invalid YouTube video ID');
  }

  let title = params.title || `YouTube Video ${cleanId}`;
  let channel = params.channel || 'YouTube Creator';
  const watchUrl = `https://www.youtube.com/watch?v=${cleanId}`;

  try {
    const oembedResp = await fetch(
      `https://www.youtube.com/oembed?url=${encodeURIComponent(watchUrl)}&format=json`,
      { signal: AbortSignal.timeout(4000) }
    );
    if (oembedResp.ok) {
      const meta = (await oembedResp.json()) as { title?: string; author_name?: string };
      if (meta.title) title = meta.title;
      if (meta.author_name) channel = meta.author_name;
    }
  } catch {
    // keep provided metadata
  }

  const transcriptInfo = await fetchPublicYouTubeTranscript(cleanId);

  const prompt = transcriptInfo.available
    ? `Analyze this YouTube video strictly from its verified title, channel, and real transcript below.
Video Title: ${title}
Channel: ${channel}
URL: ${watchUrl}
${params.question ? `User Question: ${params.question}\n` : ''}
Transcript:
${transcriptInfo.transcript}

Provide:
1. A clear summary (or direct answer if User Question is set).
2. 5-8 concise key learning points as bullet items.
3. Structured study notes in Markdown.`
    : `IMPORTANT: Public captions/transcript could NOT be retrieved for this YouTube video (${transcriptInfo.source}).
Do NOT pretend to have watched the video or invent details from inside the video.
Video Title: ${title}
Channel: ${channel}
URL: ${watchUrl}
${params.question ? `User Question: ${params.question}\n` : ''}
State transparently that the transcript was unavailable, and provide only verified public context about this video/topic via Google Search if helpful, clearly distinguishing verified context from missing video transcript.`;

  const aiResp = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents: prompt,
    config: {
      tools: transcriptInfo.available ? undefined : [{ googleSearch: {} }],
      thinkingConfig: { thinkingLevel: ThinkingLevel.MEDIUM },
    },
  });

  const text = aiResp.text || 'Unable to generate analysis.';
  const lines = text.split('\n');
  const learningPoints = lines
    .filter((l) => /^\s*[-*•]\s+/.test(l))
    .map((l) => l.replace(/^\s*[-*•]\s+/, '').trim())
    .slice(0, 8);

  return {
    videoId: cleanId,
    title,
    channel,
    transcriptAvailable: transcriptInfo.available,
    transcriptSource: transcriptInfo.source,
    transcriptExcerpt: transcriptInfo.available
      ? transcriptInfo.transcript.slice(0, 1200)
      : undefined,
    summary: text,
    learningPoints,
    notesMarkdown: `# ${title}\n**Channel:** ${channel}\n**Source:** ${watchUrl}\n**Transcript Status:** ${transcriptInfo.source}\n\n${text}`,
  };
}

export async function compareYouTubeVideos(
  videos: Array<{ id: string; title: string; channel: string }>
): Promise<{ comparisonMarkdown: string }> {
  const analyses = await Promise.all(
    videos.slice(0, 3).map(async (v) => {
      const t = await fetchPublicYouTubeTranscript(v.id);
      return {
        ...v,
        transcriptAvailable: t.available,
        excerpt: t.available ? t.transcript.slice(0, 10000) : 'Transcript unavailable',
      };
    })
  );

  const prompt = `Compare these YouTube videos honestly based ONLY on their verified metadata and available transcripts below. If a transcript is unavailable for a video, explicitly state that comparison for that video is limited to metadata.

${analyses
  .map(
    (a, idx) =>
      `Video ${idx + 1}: "${a.title}" by ${a.channel} (https://www.youtube.com/watch?v=${a.id})\nTranscript Available: ${a.transcriptAvailable}\nContent/Excerpt:\n${a.excerpt}`
  )
  .join('\n\n---\n\n')}

Output a structured comparison table (Scope, Depth, Target Audience, Transcript Availability) and key takeaways.`;

  const resp = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents: prompt,
    config: { thinkingConfig: { thinkingLevel: ThinkingLevel.MEDIUM } },
  });

  return { comparisonMarkdown: resp.text || 'Comparison unavailable.' };
}

function classifyDomainReliability(rawUri: string): GroundingSource['reliabilityTier'] {
  try {
    const host = new URL(rawUri).hostname.toLowerCase();
    if (
      host.endsWith('.gov') ||
      host.endsWith('.edu') ||
      host.endsWith('.ac.uk') ||
      host.endsWith('.ac.in') ||
      host.includes('arxiv.org') ||
      host.includes('nih.gov') ||
      host.includes('who.int') ||
      host.includes('ieee.org')
    ) {
      return 'official_or_academic';
    }
    if (
      host.includes('wikipedia.org') ||
      host.includes('reuters.com') ||
      host.includes('apnews.com') ||
      host.includes('nature.com') ||
      host.includes('science.org') ||
      host.includes('developer.mozilla.org') ||
      host.includes('github.com') ||
      host.includes('python.org') ||
      host.includes('typescriptlang.org')
    ) {
      return 'reputable_news_or_docs';
    }
  } catch {
    // ignore malformed URL
  }
  return 'general_web';
}

export async function runInternetResearch(params: {
  query: string;
  urls?: string[];
  language?: string;
  level?: 'quick' | 'standard' | 'deep';
}): Promise<{
  reportMarkdown: string;
  sources: GroundingSource[];
  subtopics?: string[];
}> {
  const safeUrls: string[] = [];
  for (const raw of params.urls || []) {
    try {
      const u = validateExternalUrl(raw.trim());
      safeUrls.push(u.toString());
    } catch {
      // skip invalid/blocked URLs
    }
  }

  const level = params.level || 'standard';
  const thinkingLevel =
    level === 'quick'
      ? ThinkingLevel.LOW
      : level === 'deep'
        ? ThinkingLevel.XHIGH
        : ThinkingLevel.MEDIUM;

  const depthGuidance =
    level === 'quick'
      ? 'Deliver a concise, verified executive brief with key facts and cited sources.'
      : level === 'deep'
        ? 'Conduct an exhaustive deep research synthesis: break down into 3-5 clear subtopics, cross-compare multiple sources, highlight any conflicting claims across sources, detail edge cases, surface quantitative figures, explicitly separate verified facts from uncertain claims, and list open questions.'
        : 'Deliver a balanced research report with Overview, Verified Findings, Fact Comparison, and Open Questions.';

  const prompt = `Conduct internet research (${level.toUpperCase()} level) on: "${params.query}"
${safeUrls.length > 0 ? `Also inspect these specific URLs: ${safeUrls.join(', ')}\n` : ''}
Requirements:
- ${depthGuidance}
- Never claim a webpage was accessed unless it was retrieved via Google Search or URL Context.
- Distinguish clearly between **Verified Facts (backed by retrieved sources)** and **Conflicting / Unverified Claims**.
- Preferred language: ${params.language || 'English'}.`;

  const response = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents: prompt,
    config: {
      tools: [{ googleSearch: {} }, { urlContext: {} }],
      thinkingConfig: { thinkingLevel },
    },
  });

  const chunks = response.candidates?.[0]?.groundingMetadata?.groundingChunks || [];
  const sources: GroundingSource[] = [];
  const seen = new Set<string>();

  for (const c of chunks) {
    const web = (c as { web?: { uri?: string; title?: string } }).web;
    if (web?.uri && !seen.has(web.uri)) {
      seen.add(web.uri);
      sources.push({
        uri: web.uri,
        title: web.title || web.uri,
        reliabilityTier: classifyDomainReliability(web.uri),
      });
    }
  }

  const reportMarkdown = response.text || 'No research output returned.';
  const subtopics = Array.from(reportMarkdown.matchAll(/^#{2,3}\s+(.+)$/gm))
    .map((m) => m[1].replace(/\*\*/g, '').trim())
    .filter(Boolean)
    .slice(0, 6);

  return {
    reportMarkdown,
    sources,
    subtopics: subtopics.length > 0 ? subtopics : undefined,
  };
}

