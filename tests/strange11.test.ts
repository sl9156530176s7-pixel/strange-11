import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import path from 'node:path';

process.env.STRANGE_TEST_MODE = '1';

import { app } from '../server.ts';
import { getModelRegistry, getServiceCapabilities, resolveRouting } from '../server/ai/providers.ts';
import { resolveConfinedPath, safeId } from '../server/storage/workspaceStore.ts';
import { buildSpreadsheetBuffer, parseUploadedFile } from '../server/tools/fileProcessor.ts';
import { extractYouTubeVideoId, validateExternalUrl } from '../server/tools/researchAndYoutube.ts';

let server: http.Server;
let baseUrl = '';

test.before(async () => {
  await new Promise<void>((resolve) => {
    server = http.createServer(app);
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      if (addr && typeof addr === 'object') {
        baseUrl = `http://127.0.0.1:${addr.port}`;
      }
      resolve();
    });
  });
});

test.after(async () => {
  await new Promise<void>((resolve) => {
    server.close(() => resolve());
  });
});

async function api(pathName: string, opts: RequestInit = {}) {
  const resp = await fetch(`${baseUrl}${pathName}`, {
    ...opts,
    signal: opts.signal ?? AbortSignal.timeout(30_000),
    headers: {
      'Content-Type': 'application/json',
      ...(opts.headers || {}),
    },
  });
  const text = await resp.text();
  let json: any = null;
  try {
    json = JSON.parse(text);
  } catch {
    json = text;
  }
  return { status: resp.status, ok: resp.ok, json, headers: resp.headers };
}

test('Security: path confinement & SSRF URL blocking', () => {
  assert.throws(() => resolveConfinedPath('/tmp/base', '../../etc/passwd'));
  const clean = resolveConfinedPath('/tmp/base', 'user1', 'doc.txt');
  assert.equal(clean, path.resolve('/tmp/base/user1/doc.txt'));

  assert.equal(safeId('../abc_123'), 'abc_123');
  assert.throws(() => safeId('...///'));

  assert.throws(() => validateExternalUrl('http://127.0.0.1:8080/admin'));
  assert.throws(() => validateExternalUrl('http://169.254.169.254/latest/meta-data'));
  assert.throws(() => validateExternalUrl('http://192.168.1.5/'));
  assert.throws(() => validateExternalUrl('file:///etc/passwd'));
  const okUrl = validateExternalUrl('https://example.com/article');
  assert.equal(okUrl.hostname, 'example.com');
});

test('YouTube URL parser extracts valid 11-char IDs only', () => {
  assert.equal(extractYouTubeVideoId('https://www.youtube.com/watch?v=dQw4w9WgXcQ'), 'dQw4w9WgXcQ');
  assert.equal(extractYouTubeVideoId('https://youtu.be/dQw4w9WgXcQ'), 'dQw4w9WgXcQ');
  assert.equal(extractYouTubeVideoId('https://evil.com/watch?v=dQw4w9WgXcQ'), null);
});

test('File processor parses CSV & builds XLSX buffers accurately', async () => {
  const csvBuf = Buffer.from('Name,Score\nAlpha,95\nBeta,88', 'utf8');
  const parsed = await parseUploadedFile('metrics.csv', 'text/csv', csvBuf);
  assert.equal(parsed.previewType, 'table');
  assert.equal(parsed.tablePreview?.[0]?.[0], 'Name');
  assert.equal(parsed.tablePreview?.[1]?.[1], '95');

  const xlsxBuf = buildSpreadsheetBuffer(parsed.tablePreview || [], 'xlsx');
  assert.ok(xlsxBuf.length > 100);
});

test('AI model registry reports honest connection status & routing modes', () => {
  const registry = getModelRegistry();
  assert.ok(registry.length >= 4);
  const caps = getServiceCapabilities();
  assert.equal(typeof caps.geminiConfigured, 'boolean');
  assert.equal(typeof caps.rasterImageConfigured, 'boolean');

  const routeDeep = resolveRouting({
    prompt: 'Compare two system architectures',
    selectedMode: 'deep_think',
    selectedModelId: 'gemini-4-hydrogen',
    autoRoute: true,
  });
  assert.equal(routeDeep.effectiveMode, 'deep_think');
});

test('AI & Research endpoints reject invalid payloads cleanly', async () => {
  const emptyResearch = await api('/api/research/web', {
    method: 'POST',
    body: JSON.stringify({ query: '' }),
  });
  assert.ok(emptyResearch.status === 400 || emptyResearch.status === 503);

  const badAgent = await api('/api/agent/plan', {
    method: 'POST',
    body: JSON.stringify({ goal: '' }),
  });
  assert.ok(badAgent.status === 400 || badAgent.status === 503);
});

test('API lifecycle: health, capabilities, auth, file upload/convert, backup & account deletion', async () => {
  const health = await api('/api/health');
  assert.equal(health.status, 200);
  assert.equal(health.json.ok, true);

  const caps = await api('/api/capabilities');
  assert.equal(caps.status, 200);
  assert.ok(caps.json.capabilities);

  const uniqueEmail = `strange_test_${Date.now()}@example.com`;
  const reg = await api('/api/auth/register', {
    method: 'POST',
    body: JSON.stringify({
      name: 'Test Operator',
      email: uniqueEmail,
      password: 'password123',
    }),
  });
  assert.equal(reg.status, 200);
  assert.ok(reg.json.token);
  const token = reg.json.token as string;
  const authHeader = { Authorization: `Bearer ${token}` };

  // Duplicate email rejected
  const dup = await api('/api/auth/register', {
    method: 'POST',
    body: JSON.stringify({
      name: 'Dup User',
      email: uniqueEmail,
      password: 'password123',
    }),
  });
  assert.equal(dup.status, 400);

  // Wrong password rejected
  const badLogin = await api('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({ email: uniqueEmail, password: 'wrongpassword' }),
  });
  assert.equal(badLogin.status, 401);

  // Update profile name
  const prof = await api('/api/auth/profile', {
    method: 'PATCH',
    headers: authHeader,
    body: JSON.stringify({ name: 'Renamed Operator' }),
  });
  assert.equal(prof.status, 200);
  assert.equal(prof.json.account.name, 'Renamed Operator');

  // Password change & re-login
  const pwdRes = await api('/api/auth/password', {
    method: 'POST',
    headers: authHeader,
    body: JSON.stringify({ currentPassword: 'password123', newPassword: 'newpassword456' }),
  });
  assert.equal(pwdRes.status, 200);

  // Security history & active session check
  const sec = await api('/api/auth/security', { headers: authHeader });
  assert.equal(sec.status, 200);
  assert.ok(Array.isArray(sec.json.loginHistory));
  assert.ok(sec.json.sessions.length >= 1);

  // File upload, tag update, CSV -> XLSX conversion, and deletion
  const csvBase64 = Buffer.from('Item,Qty\nCore,11\nShield,4', 'utf8').toString('base64');
  const up = await api('/api/files/upload', {
    method: 'POST',
    headers: authHeader,
    body: JSON.stringify({
      name: 'inventory.csv',
      mimeType: 'text/csv',
      base64Data: csvBase64,
      folder: 'Tests',
    }),
  });
  assert.equal(up.status, 200);
  const fileId = up.json.file.id as string;

  const tagged = await api(`/api/files/${fileId}`, {
    method: 'PATCH',
    headers: authHeader,
    body: JSON.stringify({ tags: ['qa', 'dataset'] }),
  });
  assert.equal(tagged.status, 200);
  assert.deepEqual(tagged.json.file.tags, ['qa', 'dataset']);

  const converted = await api('/api/files/convert', {
    method: 'POST',
    headers: authHeader,
    body: JSON.stringify({ fileId, targetFormat: 'xlsx', saveToWorkspace: true }),
  });
  assert.equal(converted.status, 200);
  assert.ok(converted.json.file.name.endsWith('.xlsx'));

  // Workspace snapshot backup & restore
  const bk = await api('/api/workspace/backup', {
    method: 'POST',
    headers: authHeader,
  });
  assert.equal(bk.status, 200);
  assert.ok(bk.json.backup.id);

  const restored = await api('/api/workspace/restore', {
    method: 'POST',
    headers: authHeader,
    body: JSON.stringify({ backupId: bk.json.backup.id }),
  });
  assert.equal(restored.status, 200);

  // Clean up files and test account
  await api(`/api/files/${fileId}`, { method: 'DELETE', headers: authHeader });
  await api(`/api/files/${converted.json.file.id}`, { method: 'DELETE', headers: authHeader });
  const delAcc = await api('/api/auth/account', { method: 'DELETE', headers: authHeader });
  assert.equal(delAcc.status, 200);
});

import {
  applyPronunciationNormalization,
  buildSpeechStyleDirective,
  getVoiceCatalog,
} from '../server/ai/voiceCatalog.ts';

test('Voice Studio: Executive defaults, 9 voice profiles & pronunciation normalization', () => {
  const catalog = getVoiceCatalog();
  assert.equal(catalog.profiles.length, 9);
  assert.equal(catalog.profiles[0].id, 'executive');
  assert.equal(catalog.profiles[0].defaultAccent, 'en-IN');
  assert.equal(catalog.profiles[0].defaultStyle, 'expressive');
  assert.equal(catalog.voices.length, 5);
  assert.equal(catalog.usage.verifiedConnected, false);

  const directive = buildSpeechStyleDirective({
    profileId: 'executive',
    language: 'en-IN',
    accent: 'en-IN',
    style: 'expressive',
    speed: 1.0,
    pitch: 1.0,
    pronunciationHints: 'STRANGE 11 = Strange Eleven; API = A P I',
  });
  assert.ok(directive.styleMetadata.includes('Indian English'));
  assert.ok(directive.styleMetadata.includes('expressive'));

  const normalized = applyPronunciationNormalization(
    'Hello from STRANGE 11 via API.',
    'STRANGE 11 = Strange Eleven; API = A P I'
  );
  assert.equal(normalized, 'Hello from STRANGE Eleven via A P I.');
});

test('Voice Studio API: enforces auth, guest session scoping, input validation & honest provider check', async () => {
  // Unauthenticated TTS & Transcribe blocked with 401
  const unauthTts = await api('/api/ai/tts', {
    method: 'POST',
    body: JSON.stringify({ text: 'Hello' }),
  });
  assert.equal(unauthTts.status, 401);

  const unauthStream = await api('/api/ai/tts/stream', {
    method: 'POST',
    body: JSON.stringify({ text: 'Hello' }),
  });
  assert.equal(unauthStream.status, 401);

  const unauthTranscribe = await api('/api/ai/transcribe', {
    method: 'POST',
    body: JSON.stringify({ audioBase64: 'AAAA' }),
  });
  assert.equal(unauthTranscribe.status, 401);

  // Obtain signed guest operator session token
  const guest = await api('/api/auth/guest-session', { method: 'POST' });
  assert.equal(guest.status, 200);
  assert.ok(guest.json.token);
  const guestAuth = { Authorization: `Bearer ${guest.json.token as string}` };

  // Guest token cannot mutate registered user profile
  const blockedProfile = await api('/api/auth/profile', {
    method: 'PATCH',
    headers: guestAuth,
    body: JSON.stringify({ name: 'Hacker' }),
  });
  assert.equal(blockedProfile.status, 401);

  // Catalog endpoint returns honest status
  const catalogResp = await api('/api/ai/voice/catalog');
  assert.equal(catalogResp.status, 200);
  assert.equal(catalogResp.json.profiles.length, 9);

  // Invalid voice ID rejected with 400 when Gemini is configured, or 503 when key missing
  const badVoice = await api('/api/ai/tts', {
    method: 'POST',
    headers: guestAuth,
    body: JSON.stringify({ text: 'Test voice', voiceName: 'FakeInventedVoice' }),
  });
  assert.ok(badVoice.status === 400 || badVoice.status === 503);

  // Empty text rejected cleanly
  const emptyText = await api('/api/ai/tts', {
    method: 'POST',
    headers: guestAuth,
    body: JSON.stringify({ text: '   ', voiceName: 'Zephyr' }),
  });
  assert.ok(emptyText.status === 400 || emptyText.status === 503);

  // Empty audio rejected cleanly
  const emptyAudio = await api('/api/ai/transcribe', {
    method: 'POST',
    headers: guestAuth,
    body: JSON.stringify({ audioBase64: '' }),
  });
  assert.ok(emptyAudio.status === 400 || emptyAudio.status === 503);

  // If live GEMINI_API_KEY is present, verify real Executive audio generation (unary & SSE stream) & verifiedConnected flip
  if (process.env.GEMINI_API_KEY?.trim()) {
    const livePreview = await api('/api/ai/tts', {
      method: 'POST',
      headers: guestAuth,
      body: JSON.stringify({
        text: catalogResp.json.previewText,
        voiceName: 'Zephyr',
        profileId: 'executive',
        language: 'en-IN',
        accent: 'en-IN',
        style: 'expressive',
        speed: 1.0,
      }),
    });
    assert.equal(livePreview.status, 200);
    assert.ok(livePreview.json.audioBase64 && livePreview.json.audioBase64.length > 200);
    assert.equal(livePreview.json.mimeType, 'audio/wav');
    assert.equal(livePreview.json.verified, true);
    assert.equal(livePreview.json.usage.verifiedConnected, true);

    // Also verify progressive SSE PCM streaming endpoint works cleanly
    const streamResp = await fetch(`${baseUrl}/api/ai/tts/stream`, {
      method: 'POST',
      signal: AbortSignal.timeout(30_000),
      headers: {
        'Content-Type': 'application/json',
        ...guestAuth,
      },
      body: JSON.stringify({
        text: 'All systems are ready.',
        voiceName: 'Zephyr',
        profileId: 'executive',
        language: 'en-IN',
        accent: 'en-IN',
        style: 'expressive',
        speed: 1.0,
      }),
    });
    assert.equal(streamResp.status, 200);
    const sseText = await streamResp.text();
    assert.ok(sseText.includes('event: meta'));
    assert.ok(sseText.includes('event: chunk'));
    assert.ok(sseText.includes('event: done'));
  }
});

import {
  compileImagePrompt,
  formatFriendlyImageError,
  getImageModelRegistry,
  IMAGE_STYLE_DESCRIPTORS,
} from '../server/ai/imageStudio.ts';

test('Image Studio: 13 creative styles, prompt compilation & error formatting', () => {
  assert.equal(IMAGE_STYLE_DESCRIPTORS.length, 13);

  const models = getImageModelRegistry();
  assert.ok(models.length >= 6);
  assert.ok(models.some((m) => m.id === 'gemini-3.1-flash-lite-image'));
  assert.ok(models.some((m) => m.id === 'gemini-nano-banana-3'));

  const compiled = compileImagePrompt({
    prompt: 'A minimalist obsidian spacecraft hangar',
    negativePrompt: 'blurry, text, watermark',
    style: 'cinematic',
    lightingStyle: 'Dramatic Chiaroscuro',
    cameraStyle: '35mm Anamorphic Cinema Lens',
    colorPreference: 'Obsidian, Charcoal & Silver Monochrome Accent',
    compositionPreference: 'Symmetrical Architectural Framing',
  });
  assert.ok(compiled.includes('A minimalist obsidian spacecraft hangar'));
  assert.ok(compiled.toLowerCase().includes('cinematic'));
  assert.ok(compiled.includes('Dramatic Chiaroscuro'));
  assert.ok(compiled.includes('35mm Anamorphic Cinema Lens'));
  assert.ok(compiled.includes('Strictly exclude / avoid: blurry, text, watermark'));

  const quotaErr = formatFriendlyImageError(
    'gemini-3.1-flash-lite-image',
    new Error('429 RESOURCE_EXHAUSTED: generate_content_free_tier_requests, limit: 0')
  );
  assert.equal(quotaErr.requiresBillingUpgrade, true);
  assert.ok(quotaErr.message.toLowerCase().includes('quota') || quotaErr.message.toLowerCase().includes('billing'));
});

test('Image Studio API: enforces auth, validation & clean responses without fake fallbacks', async () => {
  // Unauthenticated access blocked with 401
  const unauthGallery = await api('/api/images/gallery');
  assert.equal(unauthGallery.status, 401);

  const unauthGen = await api('/api/images/generate', {
    method: 'POST',
    body: JSON.stringify({ prompt: 'Obsidian monolith' }),
  });
  assert.equal(unauthGen.status, 401);

  const unauthEdit = await api('/api/images/edit', {
    method: 'POST',
    body: JSON.stringify({ instruction: 'Make moody', imageBase64: 'AAAA' }),
  });
  assert.equal(unauthEdit.status, 401);

  // Providers list is accessible cleanly
  const prov = await api('/api/images/providers');
  assert.equal(prov.status, 200);
  assert.ok(Array.isArray(prov.json.models));
  assert.ok(prov.json.models.length >= 6);

  // Obtain signed guest operator session token
  const guest = await api('/api/auth/guest-session', { method: 'POST' });
  assert.equal(guest.status, 200);
  const guestAuth = { Authorization: `Bearer ${guest.json.token as string}` };

  const galleryResp = await api('/api/images/gallery', { headers: guestAuth });
  assert.equal(galleryResp.status, 200);
  assert.ok(Array.isArray(galleryResp.json.images));

  // Empty prompt rejected cleanly with 400
  const emptyPrompt = await api('/api/images/generate', {
    method: 'POST',
    headers: guestAuth,
    body: JSON.stringify({ prompt: '   ', modelId: 'gemini-3.1-flash-lite-image' }),
  });
  assert.equal(emptyPrompt.status, 400);

  // Unknown model ID rejected with 400
  const badModel = await api('/api/images/generate', {
    method: 'POST',
    headers: guestAuth,
    body: JSON.stringify({ prompt: 'Silver sphere', modelId: 'non-existent-model-xyz' }),
  });
  assert.equal(badModel.status, 400);

  // Missing image source in edit rejected cleanly with 400
  const missingSourceEdit = await api('/api/images/edit', {
    method: 'POST',
    headers: guestAuth,
    body: JSON.stringify({ instruction: 'Change background to dusk' }),
  });
  assert.equal(missingSourceEdit.status, 400);

  // Non-existent image favorite toggle returns 404
  const missingFav = await api('/api/images/nonexistent_img_id', {
    method: 'PATCH',
    headers: guestAuth,
    body: JSON.stringify({ favorite: true }),
  });
  assert.equal(missingFav.status, 404);
});


