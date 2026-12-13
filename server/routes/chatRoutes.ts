import { Router } from 'express';
import fs from 'node:fs';
import { getDb, logServerError, newId, nowIso, resolveSafeUploadPath } from '../db/sqlite.ts';
import { createRateLimiter, requireAuth } from '../middleware/security.ts';
import { streamChatCompletion } from '../ai/router.ts';
import { AIModeId, AIProviderId, ChatAttachmentInput, ChatTurnInput } from '../ai/types.ts';

export const chatRouter = Router();
chatRouter.use(requireAuth);

const aiRateLimiter = createRateLimiter({ windowMs: 60_000, max: 45, keyPrefix: 'chat' });

function mapConversation(row: Record<string, unknown>) {
  return {
    id: String(row.id),
    projectId: row.project_id ? String(row.project_id) : null,
    title: String(row.title),
    mode: String(row.mode || 'auto'),
    provider: String(row.provider || 'auto'),
    model: String(row.model || 'auto'),
    pinned: Number(row.pinned || 0) === 1,
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

function mapMessage(row: Record<string, unknown>) {
  return {
    id: String(row.id),
    conversationId: String(row.conversation_id),
    role: String(row.role) as 'user' | 'assistant',
    content: String(row.content),
    modelUsed: String(row.model_used || ''),
    providerUsed: String(row.provider_used || ''),
    sources: JSON.parse(String(row.sources_json || '[]')),
    attachments: JSON.parse(String(row.attachments_json || '[]')),
    feedback: Number(row.feedback || 0),
    createdAt: String(row.created_at),
  };
}

chatRouter.get('/conversations', (req, res) => {
  const db = getDb();
  const uid = req.authUser!.id;
  const q = typeof req.query.q === 'string' ? req.query.q.trim().toLowerCase() : '';
  const projectId = typeof req.query.projectId === 'string' ? req.query.projectId.trim() : '';
  const pinnedOnly = req.query.pinnedOnly === '1';

  let rows = db.prepare(`
    SELECT * FROM conversations WHERE user_id = ?
    ORDER BY pinned DESC, updated_at DESC
  `).all(uid) as Array<Record<string, unknown>>;

  if (projectId) {
    rows = rows.filter((r) => String(r.project_id || '') === projectId);
  }
  if (pinnedOnly) {
    rows = rows.filter((r) => Number(r.pinned || 0) === 1);
  }
  if (q) {
    const matchingMsgConvIds = new Set(
      (
        db.prepare('SELECT DISTINCT conversation_id FROM messages WHERE user_id = ? AND LOWER(content) LIKE ?').all(
          uid,
          `%${q}%`
        ) as Array<{ conversation_id: string }>
      ).map((r) => r.conversation_id)
    );
    rows = rows.filter(
      (r) => String(r.title).toLowerCase().includes(q) || matchingMsgConvIds.has(String(r.id))
    );
  }

  res.json({ conversations: rows.map(mapConversation) });
});

chatRouter.post('/conversations', (req, res) => {
  const db = getDb();
  const uid = req.authUser!.id;
  const { title, mode, provider, model, projectId } = req.body || {};
  const id = newId('conv');
  const now = nowIso();
  const cleanTitle = typeof title === 'string' && title.trim() ? title.trim().slice(0, 120) : 'New Conversation';

  let validProjectId: string | null = null;
  if (typeof projectId === 'string' && projectId.trim()) {
    const p = db.prepare('SELECT id FROM projects WHERE id = ? AND user_id = ?').get(projectId.trim(), uid);
    if (p) validProjectId = projectId.trim();
  }

  db.prepare(`
    INSERT INTO conversations (id, user_id, project_id, title, mode, provider, model, pinned, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?, ?)
  `).run(
    id,
    uid,
    validProjectId,
    cleanTitle,
    String(mode || req.authUser!.preferences.defaultMode || 'auto'),
    String(provider || req.authUser!.preferences.defaultProvider || 'auto'),
    String(model || req.authUser!.preferences.defaultModel || 'auto'),
    now,
    now
  );

  const row = db.prepare('SELECT * FROM conversations WHERE id = ? AND user_id = ?').get(id, uid) as Record<string, unknown>;
  res.status(201).json({ conversation: mapConversation(row), messages: [] });
});

chatRouter.get('/conversations/:id', (req, res) => {
  const db = getDb();
  const uid = req.authUser!.id;
  const conv = db.prepare('SELECT * FROM conversations WHERE id = ? AND user_id = ?').get(req.params.id, uid) as
    | Record<string, unknown>
    | undefined;
  if (!conv) {
    res.status(404).json({ error: 'Conversation not found.' });
    return;
  }
  const msgs = db.prepare('SELECT * FROM messages WHERE conversation_id = ? AND user_id = ? ORDER BY created_at ASC').all(
    req.params.id,
    uid
  ) as Array<Record<string, unknown>>;
  res.json({ conversation: mapConversation(conv), messages: msgs.map(mapMessage) });
});

chatRouter.get('/conversations/:id/export', (req, res) => {
  const db = getDb();
  const uid = req.authUser!.id;
  const conv = db.prepare('SELECT * FROM conversations WHERE id = ? AND user_id = ?').get(req.params.id, uid) as
    | Record<string, unknown>
    | undefined;
  if (!conv) {
    res.status(404).json({ error: 'Conversation not found.' });
    return;
  }
  const msgs = db.prepare('SELECT * FROM messages WHERE conversation_id = ? AND user_id = ? ORDER BY created_at ASC').all(
    req.params.id,
    uid
  ) as Array<Record<string, unknown>>;

  const mappedConv = mapConversation(conv);
  const mappedMsgs = msgs.map(mapMessage);
  const format = req.query.format === 'json' ? 'json' : 'md';
  const safeBase = mappedConv.title.replace(/[^a-zA-Z0-9_-]+/g, '-').replace(/^-|-$/g, '').slice(0, 48) || 'strange11-chat';

  if (format === 'json') {
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${safeBase}.json"`);
    res.send(
      JSON.stringify(
        {
          platform: 'STRANGE 11',
          exportedAt: nowIso(),
          conversation: mappedConv,
          messages: mappedMsgs,
        },
        null,
        2
      )
    );
    return;
  }

  const lines = [
    `# ${mappedConv.title}`,
    '',
    `- **Platform**: STRANGE 11 (Created by Soham Lokhande · STRANGE CREATION)`,
    `- **Mode**: ${mappedConv.mode}`,
    `- **Exported**: ${nowIso()}`,
    '',
    '---',
    '',
  ];
  for (const m of mappedMsgs) {
    lines.push(
      `### ${m.role === 'user' ? req.authUser!.name : `STRANGE 11 (${m.modelUsed || 'AI'})`}`,
      '',
      m.content,
      ''
    );
    if (m.sources && m.sources.length > 0) {
      lines.push('**Sources:**');
      m.sources.forEach((s: { title: string; uri: string }, i: number) => {
        lines.push(`${i + 1}. [${s.title}](${s.uri})`);
      });
      lines.push('');
    }
  }
  res.setHeader('Content-Type', 'text/markdown; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="${safeBase}.md"`);
  res.send(lines.join('\n'));
});

chatRouter.patch('/conversations/:id', (req, res) => {
  const db = getDb();
  const uid = req.authUser!.id;
  const existing = db.prepare('SELECT * FROM conversations WHERE id = ? AND user_id = ?').get(req.params.id, uid) as
    | Record<string, unknown>
    | undefined;
  if (!existing) {
    res.status(404).json({ error: 'Conversation not found.' });
    return;
  }

  const { title, pinned, mode, provider, model, projectId } = req.body || {};
  const nextTitle = typeof title === 'string' && title.trim() ? title.trim().slice(0, 120) : String(existing.title);
  const nextPinned = typeof pinned === 'boolean' ? (pinned ? 1 : 0) : Number(existing.pinned || 0);
  const nextMode = typeof mode === 'string' ? mode : String(existing.mode);
  const nextProvider = typeof provider === 'string' ? provider : String(existing.provider);
  const nextModel = typeof model === 'string' ? model : String(existing.model);
  const nextProjectId: string | null =
    projectId !== undefined ? (projectId ? String(projectId) : null) : existing.project_id ? String(existing.project_id) : null;

  db.prepare(`
    UPDATE conversations
    SET title = ?, pinned = ?, mode = ?, provider = ?, model = ?, project_id = ?, updated_at = ?
    WHERE id = ? AND user_id = ?
  `).run(nextTitle, nextPinned, nextMode, nextProvider, nextModel, nextProjectId, nowIso(), req.params.id, uid);

  const updated = db.prepare('SELECT * FROM conversations WHERE id = ? AND user_id = ?').get(req.params.id, uid) as Record<
    string,
    unknown
  >;
  res.json({ conversation: mapConversation(updated) });
});

chatRouter.delete('/conversations/:id', (req, res) => {
  const db = getDb();
  const resDel = db.prepare('DELETE FROM conversations WHERE id = ? AND user_id = ?').run(req.params.id, req.authUser!.id);
  if (Number(resDel.changes || 0) === 0) {
    res.status(404).json({ error: 'Conversation not found.' });
    return;
  }
  res.json({ ok: true });
});

chatRouter.patch('/messages/:id/feedback', (req, res) => {
  const db = getDb();
  const uid = req.authUser!.id;
  const val = Number(req.body?.feedback);
  const safeFeedback = val === 1 ? 1 : val === -1 ? -1 : 0;
  const resUpd = db
    .prepare('UPDATE messages SET feedback = ? WHERE id = ? AND user_id = ?')
    .run(safeFeedback, req.params.id, uid);
  if (Number(resUpd.changes || 0) === 0) {
    res.status(404).json({ error: 'Message not found.' });
    return;
  }
  res.json({ ok: true, feedback: safeFeedback });
});

chatRouter.post('/chat/voice-log', (req, res) => {
  const db = getDb();
  const uid = req.authUser!.id;
  const { conversationId, userText, assistantText, modelUsed, providerUsed, projectId } = req.body || {};
  const uText = typeof userText === 'string' ? userText.trim() : '';
  const aText = typeof assistantText === 'string' ? assistantText.trim() : '';
  if (!uText && !aText) {
    res.status(400).json({ error: 'Voice transcript turn is empty.' });
    return;
  }

  let activeConvId = typeof conversationId === 'string' ? conversationId.trim() : '';
  const now = nowIso();
  let createdTitle: string | undefined;

  if (activeConvId) {
    const existing = db.prepare('SELECT id FROM conversations WHERE id = ? AND user_id = ?').get(activeConvId, uid);
    if (!existing) {
      res.status(404).json({ error: 'Conversation not found.' });
      return;
    }
  } else {
    activeConvId = newId('conv');
    createdTitle = buildTitleFromPrompt(uText || aText || 'Voice Session');
    db.prepare(`
      INSERT INTO conversations (id, user_id, project_id, title, mode, provider, model, pinned, created_at, updated_at)
      VALUES (?, ?, ?, ?, 'auto', ?, ?, 0, ?, ?)
    `).run(
      activeConvId,
      uid,
      typeof projectId === 'string' && projectId ? projectId : null,
      createdTitle,
      String(providerUsed || 'gemini'),
      String(modelUsed || 'gemini-4-live'),
      now,
      now
    );
  }

  if (uText) {
    db.prepare(`
      INSERT INTO messages (id, conversation_id, user_id, role, content, model_used, provider_used, sources_json, attachments_json, feedback, created_at)
      VALUES (?, ?, ?, 'user', ?, '', '', '[]', '[]', 0, ?)
    `).run(newId('msg'), activeConvId, uid, uText, now);
  }
  const assistantMsgId = newId('msg');
  if (aText) {
    db.prepare(`
      INSERT INTO messages (id, conversation_id, user_id, role, content, model_used, provider_used, sources_json, attachments_json, feedback, created_at)
      VALUES (?, ?, ?, 'assistant', ?, ?, ?, '[]', '[]', 0, ?)
    `).run(
      assistantMsgId,
      activeConvId,
      uid,
      aText,
      String(modelUsed || 'gemini-4-live'),
      String(providerUsed || 'voice'),
      new Date(Date.now() + 2).toISOString()
    );
  }

  db.prepare('UPDATE conversations SET updated_at = ? WHERE id = ? AND user_id = ?').run(now, activeConvId, uid);
  res.status(201).json({
    conversationId: activeConvId,
    assistantMessageId: assistantMsgId,
    title: createdTitle,
  });
});

function buildTitleFromPrompt(prompt: string): string {
  const clean = prompt.replace(/\s+/g, ' ').trim();
  if (!clean) return 'New Conversation';
  const words = clean.split(' ').slice(0, 7).join(' ');
  return words.length < clean.length ? `${words}...` : words;
}

chatRouter.post('/chat/stream', aiRateLimiter, async (req, res) => {
  const db = getDb();
  const uid = req.authUser!.id;
  const {
    conversationId,
    prompt,
    mode,
    provider,
    model,
    temporary,
    projectId,
    attachmentFileIds,
    inlineAttachments,
    temporaryMessages,
    editMessageId,
    regenerate,
  } = req.body || {};

  const isTemp = Boolean(temporary);
  const userPrompt = typeof prompt === 'string' ? prompt.trim() : '';

  if (!userPrompt && !regenerate) {
    res.status(400).json({ error: 'Message content is required.' });
    return;
  }

  // SSE headers
  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders?.();

  const sendEvent = (event: string, data: unknown) => {
    res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
  };

  const abortController = new AbortController();
  res.on('close', () => {
    abortController.abort();
  });

  try {
    // Load attachments from stored user files & inline payload
    const attachmentInputs: ChatAttachmentInput[] = [];
    const attachmentMeta: Array<{ id?: string; name: string; mimeType: string }> = [];

    if (Array.isArray(attachmentFileIds)) {
      for (const fid of attachmentFileIds.slice(0, 5)) {
        const fRow = db.prepare('SELECT * FROM files WHERE id = ? AND user_id = ?').get(String(fid), uid) as
          | Record<string, unknown>
          | undefined;
        if (!fRow) continue;
        const mimeType = String(fRow.mime_type);
        const name = String(fRow.original_name);
        attachmentMeta.push({ id: String(fRow.id), name, mimeType });

        if (mimeType.startsWith('image/') || mimeType === 'application/pdf') {
          const absPath = resolveSafeUploadPath(uid, String(fRow.storage_rel_path));
          if (fs.existsSync(absPath)) {
            attachmentInputs.push({
              name,
              mimeType,
              base64Data: fs.readFileSync(absPath).toString('base64'),
            });
            continue;
          }
        }
        attachmentInputs.push({
          name,
          mimeType,
          extractedText: String(fRow.extracted_text || ''),
        });
      }
    }

    if (Array.isArray(inlineAttachments)) {
      for (const att of inlineAttachments.slice(0, 4)) {
        if (!att || typeof att.name !== 'string' || typeof att.mimeType !== 'string') continue;
        attachmentMeta.push({ name: att.name, mimeType: att.mimeType });
        attachmentInputs.push({
          name: att.name,
          mimeType: att.mimeType,
          base64Data: typeof att.base64Data === 'string' ? att.base64Data : undefined,
          extractedText: typeof att.extractedText === 'string' ? att.extractedText : undefined,
        });
      }
    }

    // Build context turns + manage conversation record when persistent
    let activeConvId = typeof conversationId === 'string' ? conversationId : '';
    let activeProjectId = typeof projectId === 'string' && projectId ? projectId : null;
    let historyTurns: ChatTurnInput[] = [];
    let generatedTitle: string | undefined;

    if (!isTemp) {
      if (!activeConvId) {
        activeConvId = newId('conv');
        generatedTitle = buildTitleFromPrompt(userPrompt);
        const now = nowIso();
        db.prepare(`
          INSERT INTO conversations (id, user_id, project_id, title, mode, provider, model, pinned, created_at, updated_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?, ?)
        `).run(
          activeConvId,
          uid,
          activeProjectId,
          generatedTitle,
          String(mode || 'auto'),
          String(provider || 'auto'),
          String(model || 'auto'),
          now,
          now
        );
      } else {
        const existingConv = db.prepare('SELECT * FROM conversations WHERE id = ? AND user_id = ?').get(activeConvId, uid) as
          | Record<string, unknown>
          | undefined;
        if (!existingConv) {
          sendEvent('error', { error: 'Conversation not found.' });
          res.end();
          return;
        }
        if (!activeProjectId && existingConv.project_id) {
          activeProjectId = String(existingConv.project_id);
        }
      }

      let dbMsgs = db.prepare('SELECT * FROM messages WHERE conversation_id = ? AND user_id = ? ORDER BY created_at ASC').all(
        activeConvId,
        uid
      ) as Array<Record<string, unknown>>;

      if (typeof editMessageId === 'string' && editMessageId) {
        const idx = dbMsgs.findIndex((m) => String(m.id) === editMessageId);
        if (idx !== -1) {
          const cutoff = String(dbMsgs[idx].created_at);
          db.prepare('DELETE FROM messages WHERE conversation_id = ? AND user_id = ? AND created_at >= ?').run(
            activeConvId,
            uid,
            cutoff
          );
          dbMsgs = dbMsgs.slice(0, idx);
        }
      } else if (regenerate) {
        // Remove trailing assistant message(s) so last user turn gets regenerated
        while (dbMsgs.length > 0 && String(dbMsgs[dbMsgs.length - 1].role) === 'assistant') {
          const tail = dbMsgs.pop()!;
          db.prepare('DELETE FROM messages WHERE id = ? AND user_id = ?').run(String(tail.id), uid);
        }
      }

      // Context management: keep recent 24 messages + prepend summary of earlier count if long
      const recentMsgs = dbMsgs.slice(-24);
      historyTurns = recentMsgs.map((m) => ({
        role: String(m.role) === 'assistant' ? 'assistant' : 'user',
        content: String(m.content),
      }));

      if (!regenerate) {
        const userMsgId = newId('msg');
        db.prepare(`
          INSERT INTO messages (id, conversation_id, user_id, role, content, model_used, provider_used, sources_json, attachments_json, created_at)
          VALUES (?, ?, ?, 'user', ?, '', '', '[]', ?, ?)
        `).run(userMsgId, activeConvId, uid, userPrompt, JSON.stringify(attachmentMeta), nowIso());

        historyTurns.push({
          role: 'user',
          content: userPrompt,
          attachments: attachmentInputs,
        });

        if (dbMsgs.length === 0 && !generatedTitle) {
          const convRow = db.prepare('SELECT title FROM conversations WHERE id = ?').get(activeConvId) as { title?: string } | undefined;
          if (convRow?.title === 'New Conversation') {
            generatedTitle = buildTitleFromPrompt(userPrompt);
            db.prepare('UPDATE conversations SET title = ? WHERE id = ?').run(generatedTitle, activeConvId);
          }
        }
      } else if (historyTurns.length > 0 && attachmentInputs.length > 0) {
        historyTurns[historyTurns.length - 1].attachments = attachmentInputs;
      }
    } else {
      const baseTurns = Array.isArray(temporaryMessages) ? temporaryMessages.slice(-20) : [];
      historyTurns = baseTurns.map((t: { role?: string; content?: string }) => ({
        role: t.role === 'assistant' ? 'assistant' : 'user',
        content: String(t.content || ''),
      }));
      historyTurns.push({
        role: 'user',
        content: userPrompt,
        attachments: attachmentInputs,
      });
    }

    // Build workspace context: project instructions + user memory (skipped in temporary mode)
    const contextSections: string[] = [`Current user: ${req.authUser!.name}`];
    if (activeProjectId) {
      const proj = db.prepare('SELECT name, instructions FROM projects WHERE id = ? AND user_id = ?').get(
        activeProjectId,
        uid
      ) as { name?: string; instructions?: string } | undefined;
      if (proj) {
        contextSections.push(`Active Project "${proj.name}": ${proj.instructions || 'None'}`);
      }
    }
    if (!isTemp && req.authUser!.memoryEnabled) {
      const memories = db.prepare('SELECT category, content FROM memories WHERE user_id = ? ORDER BY updated_at DESC LIMIT 12').all(
        uid
      ) as Array<{ category: string; content: string }>;
      if (memories.length > 0) {
        contextSections.push(
          'User Approved Memory:\n' + memories.map((m) => `- [${m.category}] ${m.content}`).join('\n')
        );
      }
    }

    sendEvent('meta', {
      conversationId: activeConvId || null,
      temporary: isTemp,
      title: generatedTitle,
    });

    const result = await streamChatCompletion(
      {
        userId: uid,
        feature: mode === 'research' ? 'research' : 'chat',
        messages: historyTurns,
        systemInstruction: contextSections.join('\n\n'),
        mode: (mode as AIModeId) || 'auto',
        provider: (provider as AIProviderId | 'auto') || 'auto',
        model: typeof model === 'string' ? model : 'auto',
        useWebSearch: mode === 'research',
        enableWorkspaceTools: !isTemp,
        signal: abortController.signal,
      },
      (delta) => {
        sendEvent('chunk', { text: delta });
      }
    );

    let assistantMsgId = newId('msg');
    if (!isTemp && activeConvId && result.text) {
      const now = nowIso();
      db.prepare(`
        INSERT INTO messages (id, conversation_id, user_id, role, content, model_used, provider_used, sources_json, attachments_json, created_at)
        VALUES (?, ?, ?, 'assistant', ?, ?, ?, ?, '[]', ?)
      `).run(
        assistantMsgId,
        activeConvId,
        uid,
        result.text,
        result.modelUsed,
        result.providerUsed,
        JSON.stringify(result.sources),
        now
      );
      db.prepare('UPDATE conversations SET updated_at = ?, mode = ?, provider = ?, model = ? WHERE id = ? AND user_id = ?').run(
        now,
        String(mode || 'auto'),
        String(provider || 'auto'),
        String(model || 'auto'),
        activeConvId,
        uid
      );
    }

    sendEvent('done', {
      conversationId: activeConvId || null,
      messageId: assistantMsgId,
      modelUsed: result.modelUsed,
      providerUsed: result.providerUsed,
      sources: result.sources,
      liveGrounded: result.liveGrounded,
      toolEvents: result.toolEvents || [],
      title: generatedTitle,
    });
    res.end();
  } catch (err) {
    logServerError('/api/chat/stream', err, uid);
    sendEvent('error', {
      error: err instanceof Error ? err.message : 'Streaming request failed.',
    });
    res.end();
  }
});
