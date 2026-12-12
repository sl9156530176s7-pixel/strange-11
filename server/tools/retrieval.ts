import type {
  MemoryEntry,
  ProjectWorkspaceItem,
  WorkspaceFile,
} from '../../src/types/strange.ts';

export interface KnowledgeSearchHit {
  id: string;
  sourceType: 'file' | 'memory' | 'project';
  sourceId: string;
  title: string;
  excerpt: string;
  score: number;
  sectionHint?: string;
}

const STOP_WORDS = new Set([
  'the', 'a', 'an', 'and', 'or', 'but', 'in', 'on', 'at', 'to', 'for', 'of',
  'with', 'by', 'from', 'is', 'are', 'was', 'were', 'be', 'been', 'being',
  'this', 'that', 'these', 'those', 'it', 'its', 'as', 'if', 'can', 'could',
  'would', 'should', 'what', 'which', 'who', 'how', 'when', 'where', 'why',
]);

function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9_\-\s]+/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 2 && !STOP_WORDS.has(w));
}

function chunkText(text: string, maxChars = 650, overlap = 110): Array<{ text: string; sectionHint?: string }> {
  const clean = text.trim();
  if (!clean) return [];
  const paragraphs = clean.split(/\n{2,}/);
  const chunks: Array<{ text: string; sectionHint?: string }> = [];
  let buffer = '';
  let activeSection: string | undefined;

  for (const para of paragraphs) {
    const slideMatch = para.match(/===\s*Slide\s+\d+\s*===/i);
    const headingMatch = para.match(/^#{1,3}\s+(.+)$/m);
    if (slideMatch) activeSection = slideMatch[0].replace(/===/g, '').trim();
    else if (headingMatch) activeSection = headingMatch[1].trim().slice(0, 60);

    if ((buffer + '\n\n' + para).length <= maxChars) {
      buffer = buffer ? `${buffer}\n\n${para}` : para;
    } else {
      if (buffer) {
        chunks.push({ text: buffer.trim(), sectionHint: activeSection });
      }
      if (para.length > maxChars) {
        let start = 0;
        while (start < para.length) {
          const end = Math.min(start + maxChars, para.length);
          chunks.push({ text: para.slice(start, end).trim(), sectionHint: activeSection });
          if (end >= para.length) break;
          start = Math.max(0, end - overlap);
        }
        buffer = '';
      } else {
        buffer = para;
      }
    }
  }
  if (buffer.trim()) {
    chunks.push({ text: buffer.trim(), sectionHint: activeSection });
  }
  return chunks;
}

function scoreTokens(queryTokens: string[], docText: string, titleText: string): number {
  if (queryTokens.length === 0) return 0;
  const docLower = docText.toLowerCase();
  const titleLower = titleText.toLowerCase();
  const docTokens = tokenize(docText);
  if (docTokens.length === 0) return 0;

  const tfMap = new Map<string, number>();
  for (const t of docTokens) {
    tfMap.set(t, (tfMap.get(t) || 0) + 1);
  }

  let score = 0;
  let matchedTerms = 0;
  const normLen = 1 + Math.log(1 + docTokens.length / 40);

  for (const qt of queryTokens) {
    const tf = tfMap.get(qt) || 0;
    const partial = tf === 0 && docLower.includes(qt) ? 0.45 : 0;
    const titleBoost = titleLower.includes(qt) ? 1.8 : 0;
    if (tf > 0 || partial > 0 || titleBoost > 0) {
      matchedTerms += 1;
      const bm25ish = (tf * 2.2) / (tf + 1.2);
      score += (bm25ish + partial + titleBoost) / normLen;
    }
  }

  // Coverage bonus for multi-term queries
  const coverage = matchedTerms / queryTokens.length;
  return Number((score * (0.65 + 0.6 * coverage)).toFixed(3));
}

export function retrieveRelevantKnowledge(params: {
  query: string;
  files: WorkspaceFile[];
  memories: MemoryEntry[];
  projects?: ProjectWorkspaceItem[];
  fileIdsFilter?: string[];
  limit?: number;
}): KnowledgeSearchHit[] {
  const queryTokens = Array.from(new Set(tokenize(params.query))).slice(0, 20);
  if (queryTokens.length === 0) return [];

  const hits: KnowledgeSearchHit[] = [];
  const fileFilter = params.fileIdsFilter && params.fileIdsFilter.length > 0 ? new Set(params.fileIdsFilter) : null;

  for (const file of params.files) {
    if (fileFilter && !fileFilter.has(file.id)) continue;
    const text = [file.summary || '', file.extractedText || ''].filter(Boolean).join('\n\n');
    if (!text.trim()) continue;
    const chunks = chunkText(text, 700, 120);
    for (let i = 0; i < chunks.length; i += 1) {
      const ch = chunks[i];
      const sc = scoreTokens(queryTokens, ch.text, file.name);
      if (sc > 0.15) {
        hits.push({
          id: `hit_f_${file.id}_${i}`,
          sourceType: 'file',
          sourceId: file.id,
          title: file.name,
          excerpt: ch.text.slice(0, 420),
          score: sc,
          sectionHint: ch.sectionHint || (file.folder ? `Folder: ${file.folder}` : undefined),
        });
      }
    }
  }

  for (const mem of params.memories) {
    const sc = scoreTokens(queryTokens, mem.content, mem.category);
    if (sc > 0.15) {
      hits.push({
        id: `hit_m_${mem.id}`,
        sourceType: 'memory',
        sourceId: mem.id,
        title: `Memory (${mem.category})`,
        excerpt: mem.content.slice(0, 420),
        score: sc,
      });
    }
  }

  for (const proj of params.projects || []) {
    for (const doc of proj.documents || []) {
      const chunks = chunkText(doc.content, 700, 100);
      for (let i = 0; i < chunks.length; i += 1) {
        const ch = chunks[i];
        const sc = scoreTokens(queryTokens, ch.text, `${proj.title} ${doc.title}`);
        if (sc > 0.15) {
          hits.push({
            id: `hit_p_${proj.id}_${doc.id}_${i}`,
            sourceType: 'project',
            sourceId: proj.id,
            title: `${proj.title} / ${doc.title}`,
            excerpt: ch.text.slice(0, 420),
            score: sc,
            sectionHint: ch.sectionHint || doc.kind,
          });
        }
      }
    }
  }

  return hits
    .sort((a, b) => b.score - a.score)
    .slice(0, Math.min(20, Math.max(1, params.limit ?? 8)));
}
