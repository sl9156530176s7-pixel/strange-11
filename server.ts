import 'dotenv/config';
import express from 'express';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { createServer as createViteServer } from 'vite';
import { getDb, logServerError } from './server/db/sqlite.ts';
import { initNeonIfConfigured } from './server/db/neon.ts';
import { getProviderStatuses } from './server/ai/providerRegistry.ts';
import { csrfGuard } from './server/middleware/security.ts';
import { authRouter } from './server/routes/authRoutes.ts';
import { chatRouter } from './server/routes/chatRoutes.ts';
import { workspaceRouter } from './server/routes/workspaceRoutes.ts';
import { studioRouter } from './server/routes/studioRoutes.ts';
import { attachVoiceWebSocketBridge } from './server/ai/liveVoiceBridge.ts';

// Initialize SQLite schema on startup
getDb();
if (process.env.STRANGE_TEST_MODE !== '1') {
  void initNeonIfConfigured();
}

export const app = express();
app.set('trust proxy', 1);

app.use(express.json({ limit: '24mb' }));
app.use(express.urlencoded({ extended: true, limit: '24mb' }));

// CORS headers for cross-origin mobile / PWA / GitHub Pages requests without wildcard credentials
const EXTRA_CORS_HOSTS = new Set(
  [
    'sl9156530176s7-pixel.github.io',
    ...(process.env.CORS_ORIGINS || '')
      .split(',')
      .map((s) => {
        const trimmed = s.trim();
        if (!trimmed) return '';
        try {
          return new URL(trimmed).host;
        } catch {
          return trimmed.replace(/^https?:\/\//i, '').replace(/\/.*$/, '');
        }
      }),
  ].filter(Boolean)
);

app.use('/api', (req, res, next) => {
  const origin = req.headers.origin;
  const host = (req.headers['x-forwarded-host'] as string | undefined) || req.headers.host;
  if (origin && host) {
    try {
      const originHost = new URL(origin).host;
      if (
        originHost === host ||
        originHost.startsWith('localhost') ||
        originHost.startsWith('127.0.0.1') ||
        EXTRA_CORS_HOSTS.has(originHost)
      ) {
        res.setHeader('Access-Control-Allow-Origin', origin);
        res.setHeader('Vary', 'Origin');
        res.setHeader('Access-Control-Allow-Credentials', 'true');
        res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
        res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-Requested-With');
        res.setHeader('Access-Control-Expose-Headers', 'Content-Disposition');
      }
    } catch {
      // Ignore invalid origin header
    }
  }
  if (req.method === 'OPTIONS') {
    res.status(204).end();
    return;
  }
  next();
});

app.use('/api', csrfGuard);

app.get('/api/health', (_req, res) => {
  const providers = getProviderStatuses();
  res.json({
    ok: true,
    platform: 'STRANGE 11',
    creator: 'Soham Lokhande',
    organization: 'STRANGE CREATION',
    providersConnected: providers.filter((p) => p.configured).map((p) => p.id),
    timestamp: new Date().toISOString(),
  });
});

app.use('/api/auth', authRouter);
app.use('/api', chatRouter);
app.use('/api', workspaceRouter);
app.use('/api', studioRouter);

app.use('/api', (_req, res) => {
  res.status(404).json({ error: 'API route not found.' });
});

app.use((err: unknown, req: express.Request, res: express.Response, _next: express.NextFunction) => {
  logServerError(req.originalUrl, err, req.authUser?.id);
  const message = err instanceof Error ? err.message : 'Internal server error';
  res.status(500).json({ error: message });
});

async function startServer() {
  const port = Number(process.env.PORT || 3000);
  const isProd = process.env.NODE_ENV === 'production';
  const httpServer = http.createServer(app);

  if (!isProd) {
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        allowedHosts: true,
        hmr: false,
        ws: false,
      },
      appType: 'spa',
    });

    app.get('/@vite/client', async (_req, res, next) => {
      try {
        const result = await vite.transformRequest('/@vite/client');
        if (!result?.code) {
          next();
          return;
        }
        const safeCode = result.code
          .replace('let isConnected = !invokeableTransport.connect;', 'let isConnected = true;')
          .replace(
            'ws.send(JSON.stringify(data));',
            'if (ws && ws.readyState === ws.OPEN) ws.send(JSON.stringify(data));'
          )
          .replace(
            'transport.connect(createHMRHandler(handleMessage));',
            '/* Vite HMR WebSocket disabled */'
          );
        res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
        res.setHeader('Cache-Control', 'no-cache');
        res.send(safeCode);
      } catch {
        next();
      }
    });

    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir, { index: false }));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  }

  attachVoiceWebSocketBridge(httpServer);
  httpServer.listen(port, '0.0.0.0', () => {
    console.log(`STRANGE 11 server listening on http://0.0.0.0:${port}`);
  });
}

if (process.env.STRANGE_TEST_MODE !== '1') {
  void startServer();
}
