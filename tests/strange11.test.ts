import assert from 'node:assert/strict';
import http from 'node:http';
import test, { after, before } from 'node:test';

process.env.STRANGE_TEST_MODE = '1';

const { app } = await import('../server.ts');
const { clearTestStorage, resolveSafeUploadPath } = await import('../server/db/sqlite.ts');
const { validateExternalUrl } = await import('../server/services/researchService.ts');
const { executeWorkspaceToolCall } = await import('../server/ai/workspaceTools.ts');

let server: http.Server;
let baseUrl = '';

before(async () => {
  clearTestStorage();
  await new Promise<void>((resolve) => {
    server = app.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      if (addr && typeof addr === 'object') {
        baseUrl = `http://127.0.0.1:${addr.port}`;
      }
      resolve();
    });
  });
});

after(async () => {
  await new Promise<void>((resolve, reject) => {
    server.close((err) => (err ? reject(err) : resolve()));
  });
  clearTestStorage();
});

async function apiJson(
  path: string,
  options: {
    method?: string;
    token?: string;
    body?: unknown;
    headers?: Record<string, string>;
  } = {}
): Promise<{ status: number; headers: Headers; data: any }> {
  const headers: Record<string, string> = {
    'X-Requested-With': 'STRANGE11',
    ...(options.headers || {}),
  };
  if (options.token) {
    headers['Authorization'] = `Bearer ${options.token}`;
  }
  if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }
  const res = await fetch(`${baseUrl}${path}`, {
    method: options.method || 'GET',
    headers,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });
  const text = await res.text();
  let data: any = null;
  try {
    data = JSON.parse(text);
  } catch {
    data = text;
  }
  return { status: res.status, headers: res.headers, data };
}

test('Health endpoint identifies STRANGE 11 and Soham Lokhande', async () => {
  const res = await apiJson('/api/health');
  assert.equal(res.status, 200);
  assert.equal(res.data.ok, true);
  assert.equal(res.data.platform, 'STRANGE 11');
  assert.equal(res.data.creator, 'Soham Lokhande');
  assert.equal(res.data.organization, 'STRANGE CREATION');
});

test('Authentication lifecycle: register, login, recovery code rotation, sessions, and account deletion', async () => {
  const email = 'alice@strange11.test';
  const password = 'StrongPassword!123';

  const reg = await apiJson('/api/auth/register', {
    method: 'POST',
    body: { email, name: 'Alice Tester', password },
  });
  assert.equal(reg.status, 201);
  assert.ok(reg.data.token);
  assert.ok(reg.data.recoveryCode);
  assert.equal(reg.data.user.email, email);

  const badLogin = await apiJson('/api/auth/login', {
    method: 'POST',
    body: { email, password: 'WrongPassword!123' },
  });
  assert.equal(badLogin.status, 401);

  const secondLogin = await apiJson('/api/auth/login', {
    method: 'POST',
    body: { email, password },
  });
  assert.equal(secondLogin.status, 200);
  assert.ok(secondLogin.data.token);

  // Recover password with issued backup recovery code
  const newPassword = 'UpdatedPassword!456';
  const recover = await apiJson('/api/auth/recover', {
    method: 'POST',
    body: { email, recoveryCode: reg.data.recoveryCode, newPassword },
  });
  assert.equal(recover.status, 200);
  assert.equal(recover.data.ok, true);
  assert.ok(recover.data.newRecoveryCode);
  assert.notEqual(recover.data.newRecoveryCode, reg.data.recoveryCode);

  // Old recovery code is rejected after rotation
  const replayRecover = await apiJson('/api/auth/recover', {
    method: 'POST',
    body: { email, recoveryCode: reg.data.recoveryCode, newPassword: 'AnotherPassword!789' },
  });
  assert.equal(replayRecover.status, 400);

  // Old password no longer works; new password logs in cleanly
  const oldPwLogin = await apiJson('/api/auth/login', {
    method: 'POST',
    body: { email, password },
  });
  assert.equal(oldPwLogin.status, 401);

  const freshLogin = await apiJson('/api/auth/login', {
    method: 'POST',
    body: { email, password: newPassword },
  });
  assert.equal(freshLogin.status, 200);
  const activeToken = freshLogin.data.token;

  // Sessions listing and revocation
  const sessionsRes = await apiJson('/api/auth/sessions', { token: activeToken });
  assert.equal(sessionsRes.status, 200);
  assert.ok(Array.isArray(sessionsRes.data.sessions));
  assert.ok(sessionsRes.data.sessions.length >= 1);

  const revokeOthers = await apiJson('/api/auth/sessions/revoke-others', {
    method: 'POST',
    token: activeToken,
  });
  assert.equal(revokeOthers.status, 200);
  assert.equal(revokeOthers.data.ok, true);

  // Permanent account deletion
  const del = await apiJson('/api/auth/account', {
    method: 'DELETE',
    token: activeToken,
  });
  assert.equal(del.status, 200);
  assert.equal(del.data.ok, true);

  const afterDel = await apiJson('/api/projects', { token: activeToken });
  assert.equal(afterDel.status, 401);
});

test('Multi-user data isolation across projects, conversations, notebooks, memories, and files', async () => {
  const regA = await apiJson('/api/auth/register', {
    method: 'POST',
    body: { email: 'usera@strange11.test', name: 'User A', password: 'PasswordA!123' },
  });
  const regB = await apiJson('/api/auth/register', {
    method: 'POST',
    body: { email: 'userb@strange11.test', name: 'User B', password: 'PasswordB!123' },
  });
  assert.equal(regA.status, 201);
  assert.equal(regB.status, 201);

  const tokenA = regA.data.token;
  const tokenB = regB.data.token;

  const projA = await apiJson('/api/projects', {
    method: 'POST',
    token: tokenA,
    body: { name: 'Alpha Private', instructions: 'Confidential instructions' },
  });
  assert.equal(projA.status, 201);

  const convA = await apiJson('/api/conversations', {
    method: 'POST',
    token: tokenA,
    body: { title: 'Private Thread' },
  });
  assert.equal(convA.status, 201);

  const nbA = await apiJson('/api/notebooks', {
    method: 'POST',
    token: tokenA,
    body: { title: 'Private.ipynb', language: 'python' },
  });
  assert.equal(nbA.status, 201);

  const memA = await apiJson('/api/memories', {
    method: 'POST',
    token: tokenA,
    body: { category: 'preference', content: 'Prefer concise TypeScript answers.' },
  });
  assert.equal(memA.status, 201);

  const csvBase64 = Buffer.from('item,score\nalpha,10\nbeta,20\n', 'utf8').toString('base64');
  const fileA = await apiJson('/api/files/upload', {
    method: 'POST',
    token: tokenA,
    body: { filename: 'secret.csv', mimeType: 'text/csv', base64Data: csvBase64 },
  });
  assert.equal(fileA.status, 201);

  // User B only sees its own starter workspace project and receives 404 when targeting User A IDs
  const listProjB = await apiJson('/api/projects', { token: tokenB });
  assert.equal(listProjB.data.projects.length, 1);
  assert.equal(listProjB.data.projects[0].name, 'General Workspace');
  assert.equal(listProjB.data.projects.some((p: any) => p.id === projA.data.project.id), false);

  const getProjB = await apiJson(`/api/projects/${projA.data.project.id}`, { token: tokenB });
  assert.equal(getProjB.status, 404);

  const getConvB = await apiJson(`/api/conversations/${convA.data.conversation.id}`, { token: tokenB });
  assert.equal(getConvB.status, 404);

  const delNbB = await apiJson(`/api/notebooks/${nbA.data.notebook.id}`, { method: 'DELETE', token: tokenB });
  assert.equal(delNbB.status, 404);

  const patchMemB = await apiJson(`/api/memories/${memA.data.memory.id}`, {
    method: 'PATCH',
    token: tokenB,
    body: { content: 'Tamper attempt' },
  });
  assert.equal(patchMemB.status, 404);

  const getFileB = await apiJson(`/api/files/${fileA.data.file.id}/content`, { token: tokenB });
  assert.equal(getFileB.status, 404);
});

test('Security protections: path confinement, external URL validation, CSRF validation, and rate limiting', async () => {
  // Path confinement
  assert.throws(() => resolveSafeUploadPath('user_1', '..'), /Path traversal blocked/);
  assert.throws(() => resolveSafeUploadPath('!!!', 'report.pdf'), /Invalid user storage directory/);
  const safePath = resolveSafeUploadPath('user_1', 'notes.txt');
  assert.ok(safePath.endsWith('user_1/notes.txt') || safePath.endsWith('user_1\\notes.txt'));

  // External URL SSRF guards
  assert.throws(() => validateExternalUrl('http://127.0.0.1:8080/secret'), /blocked/i);
  assert.throws(() => validateExternalUrl('http://169.254.169.254/latest/meta-data/'), /blocked/i);
  assert.throws(() => validateExternalUrl('http://192.168.1.10/admin'), /blocked/i);
  assert.throws(() => validateExternalUrl('http://localhost:3000/api/health'), /blocked/i);
  assert.throws(() => validateExternalUrl('file:///etc/passwd'), /HTTP and HTTPS/i);
  assert.equal(validateExternalUrl('https://example.com/research').hostname, 'example.com');

  // CSRF validation rejects state-changing POST without Bearer, X-Requested-With, or matching Origin
  const rawCsrf = await fetch(`${baseUrl}/api/auth/logout`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
  });
  assert.equal(rawCsrf.status, 403);

  // Rate limiting on auth endpoint
  let hit429 = false;
  for (let i = 0; i < 24; i++) {
    const r = await apiJson('/api/auth/login', {
      method: 'POST',
      headers: { 'x-test-ratelimit': '1' },
      body: { email: 'nobody@strange11.test', password: 'WrongPassword!123' },
    });
    if (r.status === 429) {
      assert.ok(r.headers.get('retry-after'));
      hit429 = true;
      break;
    }
  }
  assert.equal(hit429, true);
});

test('File analysis, data cleaning/export, PDF/DOCX reports, pure TS transpile, and honest provider routing', async () => {
  const reg = await apiJson('/api/auth/register', {
    method: 'POST',
    body: { email: 'analyst@strange11.test', name: 'Data Analyst', password: 'AnalystPass!123' },
  });
  const token = reg.data.token;

  // Upload CSV with duplicate row & whitespace
  const csvContent = 'category,revenue\n Alpha ,100\nAlpha,100\nBeta,200\nGamma,300\n';
  const upload = await apiJson('/api/files/upload', {
    method: 'POST',
    token,
    body: {
      filename: 'sales.csv',
      mimeType: 'text/csv',
      base64Data: Buffer.from(csvContent, 'utf8').toString('base64'),
    },
  });
  assert.equal(upload.status, 201);
  assert.equal(upload.data.file.previewType, 'table');

  // Analyze dataset deterministically
  const analyzed = await apiJson('/api/data/analyze', {
    method: 'POST',
    token,
    body: { fileId: upload.data.file.id },
  });
  assert.equal(analyzed.status, 200);
  const revCol = analyzed.data.analysis.columns.find((c: any) => c.name === 'revenue');
  assert.equal(revCol.type, 'numeric');
  assert.equal(revCol.min, 100);
  assert.equal(revCol.max, 300);
  assert.equal(revCol.mean, 175);
  assert.equal(revCol.median, 150);

  // Clean dataset (trim + deduplicate)
  const cleaned = await apiJson('/api/data/clean', {
    method: 'POST',
    token,
    body: {
      fileId: upload.data.file.id,
      options: { trimWhitespace: true, dropEmptyRows: true, deduplicate: true },
    },
  });
  assert.equal(cleaned.status, 200);
  assert.equal(cleaned.data.analysis.rowCount, 3);
  assert.equal(cleaned.data.analysis.duplicateRows, 0);

  // Export CSV and XLSX
  const xlsxRes = await fetch(`${baseUrl}/api/data/clean`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ rows: cleaned.data.cleanedRows, exportFormat: 'xlsx' }),
  });
  assert.equal(xlsxRes.status, 200);
  const xlsxBuf = Buffer.from(await xlsxRes.arrayBuffer());
  assert.equal(xlsxBuf.subarray(0, 2).toString('utf8'), 'PK');

  // Export PDF and DOCX reports
  const pdfRes = await fetch(`${baseUrl}/api/files/export-report`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ title: 'Q4 Summary', body: 'Verified Q4 revenue analysis.', format: 'pdf' }),
  });
  assert.equal(pdfRes.status, 200);
  const pdfBuf = Buffer.from(await pdfRes.arrayBuffer());
  assert.equal(pdfBuf.subarray(0, 4).toString('utf8'), '%PDF');

  const docxRes = await fetch(`${baseUrl}/api/files/export-report`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ title: 'Q4 Summary', body: '# Summary\nVerified findings.', format: 'docx' }),
  });
  assert.equal(docxRes.status, 200);
  const docxBuf = Buffer.from(await docxRes.arrayBuffer());
  assert.equal(docxBuf.subarray(0, 2).toString('utf8'), 'PK');

  // Notebook pure TS transpilation
  const transpileOk = await apiJson('/api/notebooks/transpile', {
    method: 'POST',
    token,
    body: { code: 'const answer: number = 42; console.log(answer);', loader: 'ts' },
  });
  assert.equal(transpileOk.status, 200);
  assert.ok(transpileOk.data.jsCode.includes('const answer = 42'));

  const transpileBad = await apiJson('/api/notebooks/transpile', {
    method: 'POST',
    token,
    body: { code: 'const broken: = ;', loader: 'ts' },
  });
  assert.equal(transpileBad.status, 400);

  // Models endpoint exposes all 4 providers & rejects unconfigured provider calls honestly
  const modelsRes = await apiJson('/api/models', { token });
  assert.equal(modelsRes.status, 200);
  assert.equal(modelsRes.data.providers.length, 4);

  const probeUnconfigured = await apiJson('/api/models/test', {
    method: 'POST',
    token,
    body: { provider: 'local', prompt: 'Hello' },
  });
  assert.equal(probeUnconfigured.status, 400);
  assert.match(String(probeUnconfigured.data.error), /not configured/i);
});

test('Name-only quick-start workspace, voice capabilities, voice turn logging, feedback isolation, and data mode', async () => {
  const shortName = await apiJson('/api/auth/quick-start', {
    method: 'POST',
    body: { name: 'A' },
  });
  assert.equal(shortName.status, 400);

  const quickA = await apiJson('/api/auth/quick-start', {
    method: 'POST',
    body: { name: 'Soham Explorer' },
  });
  assert.equal(quickA.status, 201);
  assert.ok(quickA.data.token);
  assert.equal(quickA.data.user.name, 'Soham Explorer');

  const quickB = await apiJson('/api/auth/quick-start', {
    method: 'POST',
    body: { name: 'Another User' },
  });
  assert.equal(quickB.status, 201);

  const tokenA = quickA.data.token;
  const tokenB = quickB.data.token;

  const caps = await apiJson('/api/voice/capabilities', { token: tokenA });
  assert.equal(caps.status, 200);
  assert.ok(Array.isArray(caps.data.engines));
  assert.ok(Array.isArray(caps.data.cloudVoices));
  assert.equal(caps.data.styles.length, 9);

  const dataConv = await apiJson('/api/conversations', {
    method: 'POST',
    token: tokenA,
    body: { title: 'Data Mode Session', mode: 'data' },
  });
  assert.equal(dataConv.status, 201);
  assert.equal(dataConv.data.conversation.mode, 'data');

  const voiceLog = await apiJson('/api/chat/voice-log', {
    method: 'POST',
    token: tokenA,
    body: {
      conversationId: dataConv.data.conversation.id,
      userText: 'Explain vector databases simply',
      assistantText: 'Vector databases store embeddings so similar ideas can be retrieved quickly.',
      modelUsed: 'gemini-4-live',
      providerUsed: 'gemini',
    },
  });
  assert.equal(voiceLog.status, 201);
  assert.ok(voiceLog.data.assistantMessageId);

  const fbOk = await apiJson(`/api/messages/${voiceLog.data.assistantMessageId}/feedback`, {
    method: 'PATCH',
    token: tokenA,
    body: { feedback: 1 },
  });
  assert.equal(fbOk.status, 200);
  assert.equal(fbOk.data.feedback, 1);

  const fbCrossUser = await apiJson(`/api/messages/${voiceLog.data.assistantMessageId}/feedback`, {
    method: 'PATCH',
    token: tokenB,
    body: { feedback: -1 },
  });
  assert.equal(fbCrossUser.status, 404);

  // Conversation export (.md & .json) and cross-user isolation
  const exportMd = await fetch(`${baseUrl}/api/conversations/${dataConv.data.conversation.id}/export?format=md`, {
    headers: { Authorization: `Bearer ${tokenA}` },
  });
  assert.equal(exportMd.status, 200);
  const mdText = await exportMd.text();
  assert.match(mdText, /STRANGE 11/);
  assert.match(mdText, /Explain vector databases simply/);

  const exportJson = await apiJson(`/api/conversations/${dataConv.data.conversation.id}/export?format=json`, {
    token: tokenA,
  });
  assert.equal(exportJson.status, 200);
  assert.equal(exportJson.data.platform, 'STRANGE 11');
  assert.equal(exportJson.data.messages.length, 2);

  const exportCrossUser = await apiJson(`/api/conversations/${dataConv.data.conversation.id}/export?format=json`, {
    token: tokenB,
  });
  assert.equal(exportCrossUser.status, 404);

  // Usage telemetry & honest Neon PostgreSQL database status
  const usageRes = await apiJson('/api/usage', { token: tokenA });
  assert.equal(usageRes.status, 200);
  assert.equal(typeof usageRes.data.usage.totalRequests, 'number');
  assert.ok(Array.isArray(usageRes.data.usage.byModel));

  const dbStatusRes = await apiJson('/api/system/database', { token: tokenA });
  assert.equal(dbStatusRes.status, 200);
  assert.equal(dbStatusRes.data.configured, false);
  assert.equal(dbStatusRes.data.connected, false);
  assert.equal(dbStatusRes.data.activeStorage, 'sqlite-local');
  assert.ok(Array.isArray(dbStatusRes.data.expectedTables));
  assert.ok(dbStatusRes.data.expectedTables.includes('usage_records'));

  const dbMigrateUnset = await apiJson('/api/system/database/migrate', {
    method: 'POST',
    token: tokenA,
  });
  assert.equal(dbMigrateUnset.status, 400);
  assert.match(String(dbMigrateUnset.data.error), /DATABASE_URL/i);

  // User-scoped Gemini workspace tool calls isolate files strictly by userId
  const uploadA = await apiJson('/api/files/upload', {
    method: 'POST',
    token: tokenA,
    body: {
      filename: 'quantum-notes.txt',
      mimeType: 'text/plain',
      base64Data: Buffer.from('Superconducting qubits and surface codes.', 'utf8').toString('base64'),
    },
  });
  assert.equal(uploadA.status, 201);

  const toolResultA = executeWorkspaceToolCall(quickA.data.user.id, 'search_user_files', {
    query: 'Superconducting',
  });
  const matchesA = toolResultA.result.matches as Array<{ name: string }>;
  assert.equal(matchesA.length, 1);
  assert.equal(matchesA[0].name, 'quantum-notes.txt');

  const toolResultB = executeWorkspaceToolCall(quickB.data.user.id, 'search_user_files', {
    query: 'Superconducting',
  });
  const matchesB = toolResultB.result.matches as Array<{ name: string }>;
  assert.equal(matchesB.length, 0);
});


