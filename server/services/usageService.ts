import { getDb, newId, nowIso } from '../db/sqlite.ts';
import { recordUsageToNeon } from '../db/neon.ts';

export interface UsageSummary {
  totalRequests: number;
  totalEstimatedTokens: number;
  avgLatencyMs: number;
  byModel: Array<{ model: string; provider: string; requests: number; estimatedTokens: number }>;
  byFeature: Array<{ feature: string; requests: number; estimatedTokens: number }>;
  recent: Array<{
    id: string;
    feature: string;
    provider: string;
    model: string;
    estimatedTokens: number;
    latencyMs: number;
    status: string;
    createdAt: string;
  }>;
}

export function recordUsage(options: {
  userId?: string;
  feature: string;
  provider: string;
  model: string;
  promptChars: number;
  outputChars: number;
  latencyMs: number;
  status?: 'ok' | 'error';
}): void {
  if (!options.userId) return;
  try {
    const db = getDb();
    const id = newId('usg');
    const createdAt = nowIso();
    const estimatedTokens = Math.max(
      1,
      Math.round((Math.max(0, options.promptChars) + Math.max(0, options.outputChars)) / 4)
    );
    const status = options.status || 'ok';

    db.prepare(`
      INSERT INTO usage_records (id, user_id, feature, provider, model, prompt_chars, output_chars, estimated_tokens, latency_ms, status, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      id,
      options.userId,
      options.feature.slice(0, 48),
      options.provider.slice(0, 32),
      options.model.slice(0, 80),
      Math.max(0, Math.round(options.promptChars)),
      Math.max(0, Math.round(options.outputChars)),
      estimatedTokens,
      Math.max(0, Math.round(options.latencyMs)),
      status,
      createdAt
    );

    void recordUsageToNeon({
      id,
      userId: options.userId,
      feature: options.feature,
      provider: options.provider,
      model: options.model,
      promptChars: Math.max(0, Math.round(options.promptChars)),
      outputChars: Math.max(0, Math.round(options.outputChars)),
      estimatedTokens,
      latencyMs: Math.max(0, Math.round(options.latencyMs)),
      status,
      createdAt,
    });
  } catch {
    // Usage logging must never interrupt AI responses
  }
}

export function getUserUsageSummary(userId: string): UsageSummary {
  const db = getDb();
  const totals = db.prepare(`
    SELECT
      COUNT(*) AS total_requests,
      COALESCE(SUM(estimated_tokens), 0) AS total_tokens,
      COALESCE(AVG(latency_ms), 0) AS avg_latency
    FROM usage_records
    WHERE user_id = ?
  `).get(userId) as { total_requests: number; total_tokens: number; avg_latency: number };

  const byModel = db.prepare(`
    SELECT model, provider, COUNT(*) AS requests, COALESCE(SUM(estimated_tokens), 0) AS estimated_tokens
    FROM usage_records
    WHERE user_id = ?
    GROUP BY model, provider
    ORDER BY requests DESC
    LIMIT 12
  `).all(userId) as Array<{
    model: string;
    provider: string;
    requests: number;
    estimated_tokens: number;
  }>;

  const byFeature = db.prepare(`
    SELECT feature, COUNT(*) AS requests, COALESCE(SUM(estimated_tokens), 0) AS estimated_tokens
    FROM usage_records
    WHERE user_id = ?
    GROUP BY feature
    ORDER BY requests DESC
    LIMIT 12
  `).all(userId) as Array<{
    feature: string;
    requests: number;
    estimated_tokens: number;
  }>;

  const recent = db.prepare(`
    SELECT id, feature, provider, model, estimated_tokens, latency_ms, status, created_at
    FROM usage_records
    WHERE user_id = ?
    ORDER BY created_at DESC
    LIMIT 20
  `).all(userId) as Array<{
    id: string;
    feature: string;
    provider: string;
    model: string;
    estimated_tokens: number;
    latency_ms: number;
    status: string;
    created_at: string;
  }>;

  return {
    totalRequests: Number(totals?.total_requests || 0),
    totalEstimatedTokens: Number(totals?.total_tokens || 0),
    avgLatencyMs: Math.round(Number(totals?.avg_latency || 0)),
    byModel: byModel.map((m) => ({
      model: m.model,
      provider: m.provider,
      requests: Number(m.requests),
      estimatedTokens: Number(m.estimated_tokens),
    })),
    byFeature: byFeature.map((f) => ({
      feature: f.feature,
      requests: Number(f.requests),
      estimatedTokens: Number(f.estimated_tokens),
    })),
    recent: recent.map((r) => ({
      id: r.id,
      feature: r.feature,
      provider: r.provider,
      model: r.model,
      estimatedTokens: Number(r.estimated_tokens),
      latencyMs: Number(r.latency_ms),
      status: r.status,
      createdAt: r.created_at,
    })),
  };
}
