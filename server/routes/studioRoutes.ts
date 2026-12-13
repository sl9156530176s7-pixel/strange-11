import { Router } from 'express';
import fs from 'node:fs';
import { getDb, newId, nowIso, resolveSafeUploadPath } from '../db/sqlite.ts';
import { createRateLimiter, requireAuth } from '../middleware/security.ts';
import {
  generateImageAsset,
  generateTextCompletion,
  synthesizeSpeechAsset,
  transcribeAudioAsset,
} from '../ai/router.ts';
import {
  analyzeTabularRows,
  buildDocxReportBuffer,
  buildPdfReportBuffer,
  buildSpreadsheetBuffer,
  cleanTabularRows,
  MAX_FILE_BYTES,
  parseUploadedBuffer,
} from '../services/fileService.ts';
import { runLiveResearch } from '../services/researchService.ts';
import { controlAgentRun, createAgentRun, getAgentRun, listAgentRuns } from '../services/agentService.ts';
import { isGeminiConfigured, isOpenAIConfigured } from '../ai/providerRegistry.ts';
import * as XLSX from 'xlsx';

export const studioRouter = Router();
studioRouter.use(requireAuth);

const heavyAiLimiter = createRateLimiter({ windowMs: 60_000, max: 30, keyPrefix: 'studio-ai' });

// ==================== VOICE ASSISTANT ====================
studioRouter.get('/voice/capabilities', (_req, res) => {
  const geminiOn = isGeminiConfigured();
  const openaiOn = isOpenAIConfigured();
  res.json({
    engines: [
      {
        id: 'gemini-live',
        label: 'Google Gemini Live (Real-Time)',
        available: geminiOn,
        model: 'gemini-4-live',
        reason: geminiOn
          ? 'Connected via server Live WebSocket bridge'
          : 'Requires GEMINI_API_KEY on the server',
      },
      {
        id: 'cloud-tts',
        label: 'Cloud Neural Speech (Turn-Based)',
        available: geminiOn,
        model: 'gemini-3.8-flash-lite-tts',
        reason: geminiOn
          ? 'Turn-based streaming AI + neural TTS'
          : 'Requires GEMINI_API_KEY on the server',
      },
      {
        id: 'openai-realtime',
        label: 'OpenAI Realtime API',
        available: false,
        configuredViaChat: openaiOn,
        model: 'gpt-4o-realtime-preview',
        reason: openaiOn
          ? 'OPENAI_API_KEY is active for Chat & Browser Speech fallback; native WebRTC token flow not enabled.'
          : 'Requires OPENAI_API_KEY on the server',
      },
      {
        id: 'browser',
        label: 'Browser Speech Recognition & Voice',
        available: true,
        model: 'device-speech',
        reason: 'Uses browser speech APIs paired with any active AI chat provider',
      },
    ],
    cloudVoices: [
      { id: 'Zephyr', label: 'Zephyr', gender: 'Female', tone: 'Clear & Natural' },
      { id: 'Kore', label: 'Kore', gender: 'Female', tone: 'Balanced & Warm' },
      { id: 'Puck', label: 'Puck', gender: 'Male', tone: 'Expressive & Bright' },
      { id: 'Charon', label: 'Charon', gender: 'Male', tone: 'Calm & Deep' },
      { id: 'Fenrir', label: 'Fenrir', gender: 'Male', tone: 'Executive & Confident' },
    ],
    styles: [
      'Executive',
      'Natural',
      'Calm',
      'Energetic',
      'British English',
      'Indian English',
      'American English',
      'Hindi',
      'Marathi',
    ],
  });
});

studioRouter.post('/voice/synthesize', heavyAiLimiter, async (req, res) => {
  try {
    const { text, voiceName, style } = req.body || {};
    if (typeof text !== 'string' || !text.trim()) {
      res.status(400).json({ error: 'Text is required for speech synthesis.' });
      return;
    }
    const audio = await synthesizeSpeechAsset({
      userId: req.authUser!.id,
      text: text.trim(),
      voiceName,
      style,
    });
    res.json(audio);
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Speech synthesis failed.' });
  }
});

studioRouter.post('/voice/transcribe', heavyAiLimiter, async (req, res) => {
  try {
    const { audioBase64, mimeType, languageHint } = req.body || {};
    if (typeof audioBase64 !== 'string' || !audioBase64) {
      res.status(400).json({ error: 'Audio data is required.' });
      return;
    }
    const result = await transcribeAudioAsset({
      userId: req.authUser!.id,
      audioBase64,
      mimeType: typeof mimeType === 'string' ? mimeType : 'audio/webm',
      languageHint,
    });
    res.json(result);
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Audio transcription failed.' });
  }
});

// ==================== CREATIVE STUDIO & IMAGE EDITING ====================
studioRouter.get('/creative/assets', (req, res) => {
  const db = getDb();
  const rows = db.prepare('SELECT * FROM creative_assets WHERE user_id = ? ORDER BY created_at DESC LIMIT 60').all(
    req.authUser!.id
  ) as Array<Record<string, unknown>>;
  res.json({
    assets: rows.map((r) => ({
      id: String(r.id),
      prompt: String(r.prompt),
      preset: String(r.preset),
      aspectRatio: String(r.aspect_ratio),
      modelUsed: String(r.model_used),
      mimeType: String(r.mime_type),
      imageUrl: `/api/creative/assets/${r.id}/image`,
      createdAt: String(r.created_at),
    })),
  });
});

studioRouter.get('/creative/assets/:id/image', (req, res) => {
  const db = getDb();
  const uid = req.authUser!.id;
  const row = db.prepare('SELECT * FROM creative_assets WHERE id = ? AND user_id = ?').get(req.params.id, uid) as
    | Record<string, unknown>
    | undefined;
  if (!row) {
    res.status(404).json({ error: 'Asset not found.' });
    return;
  }
  const absPath = resolveSafeUploadPath(uid, String(row.storage_rel_path));
  if (!fs.existsSync(absPath)) {
    res.status(404).json({ error: 'Image file missing.' });
    return;
  }
  res.setHeader('Content-Type', String(row.mime_type || 'image/png'));
  res.sendFile(absPath);
});

studioRouter.post('/creative/generate', heavyAiLimiter, async (req, res) => {
  try {
    const uid = req.authUser!.id;
    const {
      prompt,
      preset,
      style,
      background,
      aspectRatio,
      imageSize,
      model,
      provider,
      sourceImageBase64,
      sourceImageMimeType,
      projectId,
    } = req.body || {};

    if (typeof prompt !== 'string' || !prompt.trim()) {
      res.status(400).json({ error: 'Image prompt is required.' });
      return;
    }

    const presetDirectives: Record<string, string> = {
      general: '',
      poster: 'Design a crisp editorial poster composition with clean visual hierarchy and balanced typography space.',
      banner: 'Wide panoramic banner framing with clear focal balance and clean atmospheric background.',
      logo: 'Minimalist modern vector-inspired emblem concept on a clean neutral backdrop, sharp geometric forms.',
      thumbnail: 'High-contrast eye-catching focal subject with crisp studio separation.',
    };

    const parts = [prompt.trim()];
    if (preset && presetDirectives[preset]) parts.push(presetDirectives[preset]);
    if (typeof style === 'string' && style.trim()) parts.push(`Visual style: ${style.trim()}`);
    if (typeof background === 'string' && background.trim()) parts.push(`Background & lighting: ${background.trim()}`);

    const generated = await generateImageAsset({
      userId: uid,
      prompt: parts.join('. '),
      provider: provider === 'openai' ? 'openai' : 'auto',
      model: typeof model === 'string' ? model : undefined,
      aspectRatio: typeof aspectRatio === 'string' ? aspectRatio : '1:1',
      imageSize: imageSize === '2K' || imageSize === '4K' ? imageSize : '1K',
      sourceImageBase64: typeof sourceImageBase64 === 'string' ? sourceImageBase64 : undefined,
      sourceImageMimeType: typeof sourceImageMimeType === 'string' ? sourceImageMimeType : undefined,
    });

    const assetId = newId('img');
    const ext = generated.mimeType.includes('jpeg') ? 'jpg' : 'png';
    const relName = `${assetId}.${ext}`;
    const absPath = resolveSafeUploadPath(uid, relName);
    fs.writeFileSync(absPath, Buffer.from(generated.base64Data, 'base64'));

    const db = getDb();
    const now = nowIso();
    db.prepare(`
      INSERT INTO creative_assets (id, user_id, project_id, prompt, preset, aspect_ratio, model_used, mime_type, storage_rel_path, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      assetId,
      uid,
      projectId || null,
      prompt.trim().slice(0, 1200),
      String(preset || 'general'),
      String(aspectRatio || '1:1'),
      generated.modelUsed,
      generated.mimeType,
      relName,
      now
    );

    res.status(201).json({
      asset: {
        id: assetId,
        prompt: prompt.trim(),
        preset: String(preset || 'general'),
        aspectRatio: String(aspectRatio || '1:1'),
        modelUsed: generated.modelUsed,
        mimeType: generated.mimeType,
        imageUrl: `/api/creative/assets/${assetId}/image`,
        createdAt: now,
      },
      caption: generated.caption,
    });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Image generation failed.' });
  }
});

studioRouter.delete('/creative/assets/:id', (req, res) => {
  const db = getDb();
  const uid = req.authUser!.id;
  const row = db.prepare('SELECT storage_rel_path FROM creative_assets WHERE id = ? AND user_id = ?').get(
    req.params.id,
    uid
  ) as { storage_rel_path?: string } | undefined;
  if (!row) {
    res.status(404).json({ error: 'Asset not found.' });
    return;
  }
  db.prepare('DELETE FROM creative_assets WHERE id = ? AND user_id = ?').run(req.params.id, uid);
  if (row.storage_rel_path) {
    const absPath = resolveSafeUploadPath(uid, row.storage_rel_path);
    if (fs.existsSync(absPath)) fs.unlinkSync(absPath);
  }
  res.json({ ok: true });
});

// ==================== IMAGE UNDERSTANDING (VISION) ====================
studioRouter.post('/vision/analyze', heavyAiLimiter, async (req, res) => {
  try {
    const { images, task, question } = req.body || {};
    if (!Array.isArray(images) || images.length === 0) {
      res.status(400).json({ error: 'Please upload at least one image.' });
      return;
    }

    const attachments = images.slice(0, 2).map((img: { name?: string; mimeType?: string; base64Data?: string }, idx: number) => ({
      name: img.name || `Image_${idx + 1}.png`,
      mimeType: img.mimeType || 'image/png',
      base64Data: String(img.base64Data || ''),
    }));

    const taskPrompts: Record<string, string> = {
      describe: 'Provide a detailed, accurate description of the uploaded image(s), including layout, objects, lighting, and context.',
      ocr: 'Extract all visible text accurately, preserving tables, labels, and reading order.',
      diagram: 'Explain the diagram, chart, or architecture shown, detailing all components, metrics, and relationships.',
      compare: 'Compare the two uploaded images side-by-side: key similarities, exact visual differences, and composition changes.',
      qa: typeof question === 'string' && question.trim() ? question.trim() : 'Analyze this image carefully.',
    };

    const prompt = taskPrompts[String(task || 'qa')] || taskPrompts.qa;
    const result = await generateTextCompletion({
      userId: req.authUser!.id,
      feature: 'vision',
      mode: 'vision',
      messages: [{ role: 'user', content: prompt, attachments }],
    });
    res.json({
      text: result.text,
      modelUsed: result.modelUsed,
      providerUsed: result.providerUsed,
    });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Image analysis failed.' });
  }
});

// ==================== FILE INTELLIGENCE ====================
function mapFileRow(row: Record<string, unknown>) {
  const meta = JSON.parse(String(row.metadata_json || '{}')) as Record<string, unknown>;
  return {
    id: String(row.id),
    projectId: row.project_id ? String(row.project_id) : null,
    originalName: String(row.original_name),
    mimeType: String(row.mime_type),
    sizeBytes: Number(row.size_bytes),
    previewType: String(row.preview_type),
    extractedText: String(row.extracted_text || ''),
    metadata: meta,
    createdAt: String(row.created_at),
  };
}

studioRouter.get('/files', (req, res) => {
  const db = getDb();
  const rows = db.prepare('SELECT * FROM files WHERE user_id = ? ORDER BY created_at DESC').all(req.authUser!.id) as Array<
    Record<string, unknown>
  >;
  res.json({ files: rows.map(mapFileRow) });
});

studioRouter.post('/files/upload', async (req, res) => {
  try {
    const uid = req.authUser!.id;
    const { filename, mimeType, base64Data, projectId } = req.body || {};
    if (typeof filename !== 'string' || typeof base64Data !== 'string') {
      res.status(400).json({ error: 'Filename and base64 file content are required.' });
      return;
    }

    const buffer = Buffer.from(base64Data, 'base64');
    if (buffer.length === 0) {
      res.status(400).json({ error: 'Uploaded file is empty.' });
      return;
    }
    if (buffer.length > MAX_FILE_BYTES) {
      res.status(400).json({ error: 'File exceeds 12 MB limit.' });
      return;
    }

    const parsed = await parseUploadedBuffer(filename, String(mimeType || 'application/octet-stream'), buffer);
    const id = newId('fil');
    const safeExt = filename.split('.').pop()?.replace(/[^a-zA-Z0-9]/g, '') || 'bin';
    const relName = `${id}.${safeExt}`;
    const absPath = resolveSafeUploadPath(uid, relName);
    fs.writeFileSync(absPath, buffer);

    const db = getDb();
    const now = nowIso();
    const metadata = {
      tablePreview: parsed.tablePreview,
      sheetNames: parsed.sheetNames,
      sections: parsed.sections,
    };

    db.prepare(`
      INSERT INTO files (id, user_id, project_id, original_name, mime_type, size_bytes, storage_rel_path, preview_type, extracted_text, metadata_json, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      id,
      uid,
      projectId || null,
      filename.slice(0, 180),
      String(mimeType || 'application/octet-stream'),
      buffer.length,
      relName,
      parsed.previewType,
      parsed.extractedText,
      JSON.stringify(metadata),
      now
    );

    const row = db.prepare('SELECT * FROM files WHERE id = ? AND user_id = ?').get(id, uid) as Record<string, unknown>;
    res.status(201).json({ file: mapFileRow(row) });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'File upload failed.' });
  }
});

studioRouter.get('/files/:id/content', (req, res) => {
  const db = getDb();
  const uid = req.authUser!.id;
  const row = db.prepare('SELECT * FROM files WHERE id = ? AND user_id = ?').get(req.params.id, uid) as
    | Record<string, unknown>
    | undefined;
  if (!row) {
    res.status(404).json({ error: 'File not found.' });
    return;
  }
  const absPath = resolveSafeUploadPath(uid, String(row.storage_rel_path));
  if (!fs.existsSync(absPath)) {
    res.status(404).json({ error: 'Stored file missing.' });
    return;
  }
  res.setHeader('Content-Type', String(row.mime_type || 'application/octet-stream'));
  res.sendFile(absPath);
});

studioRouter.post('/files/:id/analyze', heavyAiLimiter, async (req, res) => {
  try {
    const db = getDb();
    const uid = req.authUser!.id;
    const row = db.prepare('SELECT * FROM files WHERE id = ? AND user_id = ?').get(req.params.id, uid) as
      | Record<string, unknown>
      | undefined;
    if (!row) {
      res.status(404).json({ error: 'File not found.' });
      return;
    }

    const { action, question } = req.body || {};
    const fname = String(row.original_name);
    const mime = String(row.mime_type);
    const absPath = resolveSafeUploadPath(uid, String(row.storage_rel_path));

    const attachments: Array<{ name: string; mimeType: string; base64Data?: string; extractedText?: string }> = [];
    if ((mime === 'application/pdf' || mime.startsWith('image/')) && fs.existsSync(absPath)) {
      attachments.push({
        name: fname,
        mimeType: mime,
        base64Data: fs.readFileSync(absPath).toString('base64'),
      });
    } else {
      attachments.push({
        name: fname,
        mimeType: mime,
        extractedText: String(row.extracted_text || ''),
      });
    }

    const actionPrompts: Record<string, string> = {
      summarize: `Summarize "${fname}" clearly with key takeaways and cite page, slide, or section references wherever available.`,
      extract_info: `Extract all key facts, entities, dates, metrics, and requirements from "${fname}" with page or section citations.`,
      extract_tables: `Extract any tabular data from "${fname}" into clean Markdown tables with section/sheet references.`,
      notes: `Create structured study/executive notes from "${fname}" organized by section or page.`,
      report: `Generate a formal structured analytical report based on "${fname}", referencing specific pages/sections.`,
      qa: `Answer this question strictly using "${fname}" and cite the specific page, slide, sheet, or section for each point:\n\nQuestion: ${question || 'What is this document about?'}`,
    };

    const result = await generateTextCompletion({
      userId: uid,
      feature: 'files',
      mode: 'document',
      messages: [
        {
          role: 'user',
          content: actionPrompts[String(action || 'summarize')] || actionPrompts.qa,
          attachments,
        },
      ],
    });
    res.json({
      text: result.text,
      modelUsed: result.modelUsed,
      providerUsed: result.providerUsed,
    });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Document analysis failed.' });
  }
});

studioRouter.post('/files/compare', heavyAiLimiter, async (req, res) => {
  try {
    const db = getDb();
    const uid = req.authUser!.id;
    const { fileIdA, fileIdB, focus } = req.body || {};
    const rowA = db.prepare('SELECT * FROM files WHERE id = ? AND user_id = ?').get(String(fileIdA || ''), uid) as
      | Record<string, unknown>
      | undefined;
    const rowB = db.prepare('SELECT * FROM files WHERE id = ? AND user_id = ?').get(String(fileIdB || ''), uid) as
      | Record<string, unknown>
      | undefined;
    if (!rowA || !rowB) {
      res.status(404).json({ error: 'Select two valid uploaded files to compare.' });
      return;
    }

    const resAi = await generateTextCompletion({
      userId: uid,
      feature: 'files-compare',
      mode: 'document',
      messages: [
        {
          role: 'user',
          content: `Compare Document A ("${rowA.original_name}") and Document B ("${rowB.original_name}"). Focus: ${focus || 'Key differences, agreements, metrics, and omissions'}.\n\n[Document A]\n${String(rowA.extracted_text || '').slice(0, 14000)}\n\n[Document B]\n${String(rowB.extracted_text || '').slice(0, 14000)}`,
        },
      ],
    });
    res.json({ text: resAi.text, modelUsed: resAi.modelUsed, providerUsed: resAi.providerUsed });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Comparison failed.' });
  }
});

studioRouter.post('/files/export-report', async (req, res) => {
  try {
    const { title, body, format } = req.body || {};
    if (typeof body !== 'string' || !body.trim()) {
      res.status(400).json({ error: 'Report body is required.' });
      return;
    }
    const cleanTitle = typeof title === 'string' && title.trim() ? title.trim() : 'STRANGE 11 Report';
    if (format === 'docx') {
      const buf = await buildDocxReportBuffer(cleanTitle, body);
      res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document');
      res.setHeader('Content-Disposition', 'attachment; filename="strange11-report.docx"');
      res.send(buf);
      return;
    }
    const pdfBuf = buildPdfReportBuffer(cleanTitle, body);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', 'attachment; filename="strange11-report.pdf"');
    res.send(pdfBuf);
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Export failed.' });
  }
});

studioRouter.delete('/files/:id', (req, res) => {
  const db = getDb();
  const uid = req.authUser!.id;
  const row = db.prepare('SELECT storage_rel_path FROM files WHERE id = ? AND user_id = ?').get(req.params.id, uid) as
    | { storage_rel_path?: string }
    | undefined;
  if (!row) {
    res.status(404).json({ error: 'File not found.' });
    return;
  }
  db.prepare('DELETE FROM files WHERE id = ? AND user_id = ?').run(req.params.id, uid);
  if (row.storage_rel_path) {
    const absPath = resolveSafeUploadPath(uid, row.storage_rel_path);
    if (fs.existsSync(absPath)) fs.unlinkSync(absPath);
  }
  res.json({ ok: true });
});

// ==================== RESEARCH ENGINE ====================
studioRouter.get('/research', (req, res) => {
  const db = getDb();
  const rows = db.prepare('SELECT * FROM research_runs WHERE user_id = ? ORDER BY created_at DESC LIMIT 40').all(
    req.authUser!.id
  ) as Array<Record<string, unknown>>;
  res.json({
    runs: rows.map((r) => ({
      id: String(r.id),
      projectId: r.project_id ? String(r.project_id) : null,
      query: String(r.query),
      summary: String(r.summary),
      liveGrounded: Number(r.live_grounded || 0) === 1,
      modelUsed: String(r.model_used),
      sources: JSON.parse(String(r.sources_json || '[]')),
      savedReference: Number(r.saved_reference || 0) === 1,
      createdAt: String(r.created_at),
    })),
  });
});

studioRouter.post('/research/run', heavyAiLimiter, async (req, res) => {
  try {
    const uid = req.authUser!.id;
    const { query, urls, mode, projectId } = req.body || {};
    if (typeof query !== 'string' || !query.trim()) {
      res.status(400).json({ error: 'Research query is required.' });
      return;
    }

    const result = await runLiveResearch({
      query: query.trim(),
      urls: Array.isArray(urls) ? urls.map(String) : [],
      mode: mode === 'compare' || mode === 'deep' ? mode : 'standard',
    });

    const id = newId('res');
    const now = nowIso();
    const db = getDb();
    db.prepare(`
      INSERT INTO research_runs (id, user_id, project_id, query, summary, live_grounded, model_used, sources_json, saved_reference, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, ?)
    `).run(
      id,
      uid,
      projectId || null,
      query.trim(),
      result.summary,
      result.liveGrounded ? 1 : 0,
      result.modelUsed,
      JSON.stringify(result.sources),
      now
    );

    res.status(201).json({
      run: {
        id,
        projectId: projectId || null,
        query: query.trim(),
        summary: result.summary,
        liveGrounded: result.liveGrounded,
        modelUsed: result.modelUsed,
        sources: result.sources,
        savedReference: false,
        createdAt: now,
      },
    });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Research run failed.' });
  }
});

studioRouter.patch('/research/:id', (req, res) => {
  const db = getDb();
  const uid = req.authUser!.id;
  const { savedReference } = req.body || {};
  const result = db.prepare('UPDATE research_runs SET saved_reference = ? WHERE id = ? AND user_id = ?').run(
    savedReference ? 1 : 0,
    req.params.id,
    uid
  );
  if (Number(result.changes || 0) === 0) {
    res.status(404).json({ error: 'Research entry not found.' });
    return;
  }
  res.json({ ok: true });
});

studioRouter.delete('/research/:id', (req, res) => {
  const db = getDb();
  db.prepare('DELETE FROM research_runs WHERE id = ? AND user_id = ?').run(req.params.id, req.authUser!.id);
  res.json({ ok: true });
});

// ==================== DATA ANALYSIS STUDIO ====================
function loadRowsFromStoredFile(userId: string, fileId: string): { rows: string[][]; filename: string } {
  const db = getDb();
  const row = db.prepare('SELECT * FROM files WHERE id = ? AND user_id = ?').get(fileId, userId) as
    | Record<string, unknown>
    | undefined;
  if (!row) throw new Error('Dataset file not found.');
  const absPath = resolveSafeUploadPath(userId, String(row.storage_rel_path));
  const buf = fs.readFileSync(absPath);
  const wb = XLSX.read(buf, { type: 'buffer' });
  const sheet = wb.Sheets[wb.SheetNames[0]];
  const rows = (XLSX.utils.sheet_to_json(sheet, { header: 1, defval: '' }) as unknown[][]).map((r) =>
    r.map((c) => String(c ?? ''))
  );
  return { rows, filename: String(row.original_name) };
}

studioRouter.post('/data/analyze', (req, res) => {
  try {
    const uid = req.authUser!.id;
    const { fileId, rows } = req.body || {};
    let targetRows: string[][] = [];
    let filename = 'dataset.csv';

    if (typeof fileId === 'string' && fileId) {
      const loaded = loadRowsFromStoredFile(uid, fileId);
      targetRows = loaded.rows;
      filename = loaded.filename;
    } else if (Array.isArray(rows)) {
      targetRows = rows;
    } else {
      res.status(400).json({ error: 'Provide a CSV/XLSX fileId or tabular rows.' });
      return;
    }

    const analysis = analyzeTabularRows(targetRows);
    res.json({ filename, analysis, totalRowsRaw: targetRows });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Dataset analysis failed.' });
  }
});

studioRouter.post('/data/clean', (req, res) => {
  try {
    const uid = req.authUser!.id;
    const { fileId, rows, options, exportFormat } = req.body || {};
    let sourceRows: string[][] = [];
    if (Array.isArray(rows) && rows.length > 0) {
      sourceRows = rows;
    } else if (typeof fileId === 'string' && fileId) {
      sourceRows = loadRowsFromStoredFile(uid, fileId).rows;
    } else {
      res.status(400).json({ error: 'No dataset rows provided.' });
      return;
    }

    const cleaned = cleanTabularRows(sourceRows, options || {});
    if (exportFormat === 'csv' || exportFormat === 'xlsx') {
      const buf = buildSpreadsheetBuffer(cleaned, exportFormat);
      res.setHeader(
        'Content-Type',
        exportFormat === 'csv'
          ? 'text/csv; charset=utf-8'
          : 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
      );
      res.setHeader('Content-Disposition', `attachment; filename="strange11-cleaned.${exportFormat}"`);
      res.send(buf);
      return;
    }

    res.json({
      cleanedRows: cleaned,
      analysis: analyzeTabularRows(cleaned),
    });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Data cleaning failed.' });
  }
});

studioRouter.post('/data/explain', heavyAiLimiter, async (req, res) => {
  try {
    const { filename, analysis, question } = req.body || {};
    if (!analysis || !Array.isArray(analysis.columns)) {
      res.status(400).json({ error: 'Computed dataset analysis is required.' });
      return;
    }

    const statsSummary = JSON.stringify(
      {
        filename,
        rowCount: analysis.rowCount,
        columnCount: analysis.columnCount,
        duplicateRows: analysis.duplicateRows,
        missingCells: analysis.missingCells,
        columns: analysis.columns,
        sampleRows: (analysis.previewRows || []).slice(0, 12),
      },
      null,
      2
    );

    const prompt = `Strictly base your analysis ONLY on these verified computed statistics and sample rows from "${filename || 'dataset'}". Do not invent numbers outside the provided data.

Question/Focus: ${question || 'Summarize key trends, outliers, data quality issues, and actionable insights.'}

Computed Statistics:
${statsSummary}`;

    const result = await generateTextCompletion({
      userId: req.authUser!.id,
      feature: 'data',
      mode: 'reasoning',
      messages: [{ role: 'user', content: prompt }],
    });

    res.json({
      text: result.text,
      modelUsed: result.modelUsed,
      providerUsed: result.providerUsed,
    });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'AI explanation failed.' });
  }
});

// ==================== AI AGENTS ====================
studioRouter.get('/agents', (req, res) => {
  res.json({ runs: listAgentRuns(req.authUser!.id) });
});

studioRouter.post('/agents', heavyAiLimiter, async (req, res) => {
  try {
    const { goal, projectId } = req.body || {};
    if (typeof goal !== 'string' || !goal.trim()) {
      res.status(400).json({ error: 'Agent task goal is required.' });
      return;
    }
    const run = await createAgentRun({
      userId: req.authUser!.id,
      goal: goal.trim(),
      projectId: projectId || null,
    });
    res.status(201).json({ run });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to start agent.' });
  }
});

studioRouter.get('/agents/:id', (req, res) => {
  const run = getAgentRun(req.authUser!.id, req.params.id);
  if (!run) {
    res.status(404).json({ error: 'Agent run not found.' });
    return;
  }
  res.json({ run });
});

studioRouter.post('/agents/:id/control', (req, res) => {
  const { action } = req.body || {};
  if (!['pause', 'resume', 'cancel', 'approve'].includes(action)) {
    res.status(400).json({ error: 'Invalid agent action.' });
    return;
  }
  const run = controlAgentRun(req.authUser!.id, req.params.id, action);
  if (!run) {
    res.status(404).json({ error: 'Agent run not found.' });
    return;
  }
  res.json({ run });
});

studioRouter.delete('/agents/:id', (req, res) => {
  const db = getDb();
  db.prepare('DELETE FROM agent_runs WHERE id = ? AND user_id = ?').run(req.params.id, req.authUser!.id);
  res.json({ ok: true });
});
