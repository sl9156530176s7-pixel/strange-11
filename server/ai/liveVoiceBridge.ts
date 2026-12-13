import type { IncomingMessage, Server as HttpServer } from 'node:http';
import { GoogleGenAI, LiveServerMessage, Modality } from '@google/genai';
import { WebSocket, WebSocketServer } from 'ws';
import { verifySession, SESSION_COOKIE_NAME } from '../auth/authService.ts';
import { isGeminiConfigured } from './providerRegistry.ts';
import { formatGeminiError } from './geminiProvider.ts';

let sharedLiveAi: GoogleGenAI | null = null;

function getLiveGeminiClient(): GoogleGenAI {
  if (!isGeminiConfigured()) {
    throw new Error('Google Gemini Live API requires GEMINI_API_KEY to be configured on the server.');
  }
  if (!sharedLiveAi) {
    sharedLiveAi = new GoogleGenAI({
      apiKey: process.env.GEMINI_API_KEY,
      apiVersion: 'v1beta',
      httpOptions: {
        headers: { 'User-Agent': 'aistudio-build' },
      },
    });
  }
  return sharedLiveAi;
}

function extractCookieToken(req: IncomingMessage): string | null {
  const rawCookie = req.headers.cookie;
  if (!rawCookie) return null;
  for (const part of rawCookie.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    if (key === SESSION_COOKIE_NAME) {
      return decodeURIComponent(part.slice(idx + 1).trim());
    }
  }
  return null;
}

const VALID_PRESET_VOICES = new Set(['Zephyr', 'Kore', 'Puck', 'Charon', 'Fenrir']);

export function attachVoiceWebSocketBridge(httpServer: HttpServer): void {
  const wss = new WebSocketServer({ noServer: true });

  httpServer.on('upgrade', (req, socket, head) => {
    let pathname = '';
    try {
      pathname = new URL(req.url || '/', 'http://localhost').pathname;
    } catch {
      return;
    }
    if (pathname !== '/ws/voice') return;

    wss.handleUpgrade(req, socket, head, (ws) => {
      wss.emit('connection', ws, req);
    });
  });

  wss.on('connection', (clientWs: WebSocket, req: IncomingMessage) => {
    const cookieToken = extractCookieToken(req);
    let sessionPromise: Promise<{
      sendRealtimeInput: (input: { audio?: { data: string; mimeType: string }; text?: string }) => void;
      close: () => void;
    }> | null = null;
    let closed = false;

    const sendJson = (payload: Record<string, unknown>) => {
      if (clientWs.readyState === WebSocket.OPEN) {
        clientWs.send(JSON.stringify(payload));
      }
    };

    const startTimeout = setTimeout(() => {
      if (!sessionPromise && !closed) {
        sendJson({ type: 'error', code: 'HANDSHAKE_TIMEOUT', error: 'Voice session setup timed out.' });
        clientWs.close(4408, 'Handshake timeout');
      }
    }, 8000);

    clientWs.on('message', async (rawData) => {
      let msg: Record<string, unknown>;
      try {
        msg = JSON.parse(rawData.toString()) as Record<string, unknown>;
      } catch {
        return;
      }

      if (msg.type === 'start' && !sessionPromise) {
        clearTimeout(startTimeout);
        const token = (typeof msg.token === 'string' && msg.token.trim()) || cookieToken || '';
        const authUser = verifySession(token);
        if (!authUser) {
          sendJson({ type: 'error', code: 'UNAUTHORIZED', error: 'Session expired. Please refresh STRANGE 11.' });
          clientWs.close(4401, 'Unauthorized');
          return;
        }

        if (!isGeminiConfigured()) {
          sendJson({
            type: 'error',
            code: 'NOT_CONFIGURED',
            error: 'Gemini Live real-time audio is not configured (missing GEMINI_API_KEY on server).',
          });
          clientWs.close(4400, 'Gemini not configured');
          return;
        }

        const voiceName =
          typeof msg.voiceName === 'string' && VALID_PRESET_VOICES.has(msg.voiceName)
            ? msg.voiceName
            : 'Zephyr';
        const style = typeof msg.style === 'string' ? msg.style : 'Natural';
        const language = typeof msg.language === 'string' ? msg.language : 'en-US';
        const expressiveness = typeof msg.expressiveness === 'string' ? msg.expressiveness : 'balanced';
        const contextSummary = typeof msg.contextSummary === 'string' ? msg.contextSummary.slice(0, 2000) : '';

        const langLabel =
          language === 'hi-IN'
            ? 'Hindi (natural conversational Hindi, with clear pronunciation)'
            : language === 'mr-IN'
              ? 'Marathi (natural conversational Marathi)'
              : 'English';

        const systemInstruction = [
          `You are STRANGE 11 ("One AI. Multiple Intelligences. Unlimited Possibilities."), created by Soham Lokhande at STRANGE CREATION.`,
          `You are speaking live with ${authUser.name}.`,
          `Voice personality: intelligent, professional, warm, natural, clear, confident, and genuinely helpful—never robotic.`,
          `Preferred language: ${langLabel}. Speaking style: ${style}. Expressiveness: ${expressiveness}.`,
          `Keep spoken answers natural, well-paced, and conversational unless the user asks for detailed technical depth.`,
          contextSummary ? `Recent conversation context:\n${contextSummary}` : '',
        ]
          .filter(Boolean)
          .join('\n');

        try {
          const liveAi = getLiveGeminiClient();
          sendJson({ type: 'status', state: 'connecting', model: 'gemini-4-live' });

          sessionPromise = liveAi.live.connect({
            model: 'gemini-4-live',
            config: {
              responseModalities: [Modality.AUDIO],
              speechConfig: {
                voiceConfig: {
                  prebuiltVoiceConfig: { voiceName },
                },
              },
              inputAudioTranscription: {},
              outputAudioTranscription: {},
              systemInstruction,
            },
            callbacks: {
              onopen: () => {
                sendJson({ type: 'ready', model: 'gemini-4-live', voiceName });
              },
              onmessage: (message: LiveServerMessage) => {
                const content = message.serverContent;
                if (content?.inputTranscription?.text) {
                  sendJson({ type: 'input_transcript', text: content.inputTranscription.text });
                }
                if (content?.outputTranscription?.text) {
                  sendJson({ type: 'output_transcript', text: content.outputTranscription.text });
                }
                for (const part of content?.modelTurn?.parts ?? []) {
                  if (part.inlineData?.data) {
                    sendJson({ type: 'audio', data: part.inlineData.data });
                  }
                }
                if (content?.interrupted) {
                  sendJson({ type: 'interrupted' });
                }
                if (content?.turnComplete) {
                  sendJson({ type: 'turn_complete' });
                }
              },
              onerror: (err: unknown) => {
                sendJson({
                  type: 'error',
                  code: 'LIVE_STREAM_ERROR',
                  error: formatGeminiError(err, 'gemini-4-live'),
                });
              },
              onclose: () => {
                if (!closed) {
                  sendJson({ type: 'closed' });
                }
              },
            },
          });

          await sessionPromise;
        } catch (err) {
          sendJson({
            type: 'error',
            code: 'LIVE_CONNECT_FAILED',
            error: formatGeminiError(err, 'gemini-4-live'),
          });
          clientWs.close();
        }
        return;
      }

      if (msg.type === 'audio' && typeof msg.data === 'string' && sessionPromise) {
        try {
          const session = await sessionPromise;
          session.sendRealtimeInput({
            audio: { data: msg.data, mimeType: 'audio/pcm;rate=16000' },
          });
        } catch {
          // Ignore send errors on closing socket
        }
        return;
      }

      if (msg.type === 'text' && typeof msg.text === 'string' && sessionPromise) {
        try {
          const session = await sessionPromise;
          session.sendRealtimeInput({ text: msg.text });
        } catch {
          // Ignore
        }
      }
    });

    clientWs.on('close', async () => {
      closed = true;
      clearTimeout(startTimeout);
      if (sessionPromise) {
        try {
          const session = await sessionPromise;
          session.close();
        } catch {
          // Already closed
        }
      }
    });
  });
}
