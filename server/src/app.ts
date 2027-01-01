import express, { Request, Response, NextFunction } from 'express';
import compression from 'compression';
import cors from 'cors';
import path from 'path';
import fs from 'fs';
import { checkDbHealth } from './db';
import { config } from './config';

export const app = express();

// Respect X-Forwarded-For only when explicitly deployed behind a trusted proxy (see TRUST_PROXY)
app.set('trust proxy', config.security.trustProxy);

// Hide framework fingerprint and add baseline security headers for every response
app.disable('x-powered-by');
app.use((_req: Request, res: Response, next: NextFunction) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
  next();
});

// Gzip / deflate responses above the default 1 KB threshold (JSON + static assets)
app.use(compression());

// Standard middleware
app.use(cors());
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true, limit: '10mb' }));

// Simple request logger
app.use((req: Request, _res: Response, next: NextFunction) => {
  const start = Date.now();
  const { method, originalUrl } = req;
  _res.on('finish', () => {
    const duration = Date.now() - start;
    console.log(`[HTTP] ${method} ${originalUrl} ${_res.statusCode} ${duration}ms`);
  });
  next();
});

import { authRouter } from './modules/auth/auth.routes';
import { requireAuth, AuthenticatedRequest } from './middleware/auth';

// Liveness probe (Public, never touches the database)
app.get('/api/health/live', (_req: Request, res: Response) => {
  return res.status(200).json({
    status: 'alive',
    uptime: process.uptime(),
    timestamp: new Date().toISOString(),
    version: config.appVersion,
  });
});

// Readiness health check (Public, verifies database connectivity)
app.get('/api/health', async (_req: Request, res: Response) => {
  try {
    const dbHealth = await checkDbHealth();
    return res.status(200).json({
      status: 'healthy',
      uptime: process.uptime(),
      timestamp: new Date().toISOString(),
      version: config.appVersion,
      environment: config.nodeEnv,
      runtime: {
        node: process.version,
        platform: process.platform,
        arch: process.arch,
      },
      services: {
        database: {
          status: dbHealth.status,
          latencyMs: dbHealth.latencyMs,
        }
      }
    });
  } catch (error: any) {
    console.error('[HealthCheck] Health check failure:', error.message);
    return res.status(503).json({
      status: 'unhealthy',
      uptime: process.uptime(),
      timestamp: new Date().toISOString(),
      error: error.message,
      services: {
        database: {
          status: 'down',
          error: error.message,
        }
      }
    });
  }
});

// Protected health check endpoint (Requires JWT)
app.get('/api/health/protected', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  return res.status(200).json({
    status: 'healthy',
    message: 'Authenticated access granted',
    user: req.user,
    timestamp: new Date().toISOString(),
  });
});

import { notebookRouter, noteRouter } from './modules/notes/notes.routes';
import { attachmentRouter, noteAttachmentRouter } from './modules/attachments/attachments.routes';
import { tagRouter, noteTagRouter } from './modules/tags/tags.routes';
import { enexRouter } from './modules/enex/enex.routes';
import { aiRouter } from './modules/ai/ai.routes';
import { templatesRouter } from './modules/templates/templates.routes';
import { adminRouter } from './modules/admin/admin.routes';
import { workspacesRouter } from './modules/workspaces/workspaces.routes';
import { notificationsRouter } from './modules/collaboration/collaboration.routes';

import { brandingRouter } from './modules/branding/branding.routes';
import { agentRouter } from './modules/agent/agent.routes';
import { rolesRouter } from './modules/roles/roles.routes';
import { aiConfigRouter } from './modules/ai/ai-config.routes';
import { clipperRouter } from './modules/clipper/clipper.routes';

// Authentication Routes
app.use('/api/auth', authRouter);

// Workspaces Routes
app.use('/api/workspaces', workspacesRouter);

// Notifications Routes
app.use('/api/notifications', notificationsRouter);

// Notebook & Note Routes
app.use('/api/notebooks', notebookRouter);
app.use('/api/notes', noteRouter);
app.use('/api/notes/:noteId/attachments', noteAttachmentRouter);
app.use('/api/notes/:noteId/tags', noteTagRouter);

// Tags, Attachments, Import, AI, Templates & Admin Routes
app.use('/api/tags', tagRouter);
app.use('/api/attachments', attachmentRouter);
app.use('/api/import', enexRouter);
app.use('/api/clipper', clipperRouter);
app.use('/api/ai', aiRouter);
app.use('/api/templates', templatesRouter);
app.use('/api/admin', adminRouter);
app.use('/api/org/branding', brandingRouter);
app.use('/api/org/ai-config', aiConfigRouter);
app.use('/api/org', rolesRouter);


// Agent v1 API (Read-only knowledge base access for Coding Agents)
app.use('/api/agent/v1', agentRouter);

// Serve frontend static build if present
const publicDir = path.join(__dirname, '../public');
if (fs.existsSync(publicDir)) {
  app.use(
    express.static(publicDir, {
      index: false,
      setHeaders: (res, filePath) => {
        const relative = path.relative(publicDir, filePath).split(path.sep).join('/');
        if (relative.startsWith('assets/')) {
          // Vite emits content-hashed filenames, so they can be cached forever
          res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
        } else {
          res.setHeader('Cache-Control', 'public, max-age=3600');
        }
      },
    })
  );
  app.get('*', (req: Request, res: Response, next: NextFunction) => {
    if (req.path.startsWith('/api')) {
      return next();
    }
    // The SPA shell must always be revalidated so new deployments take effect immediately
    res.setHeader('Cache-Control', 'no-cache');
    return res.sendFile(path.join(publicDir, 'index.html'));
  });
}

// Global 404 for undefined API routes
app.use('/api/*', (req: Request, res: Response) => {
  res.status(404).json({ error: 'Endpoint not found', path: req.originalUrl });
});

// Global Error Handler
app.use((err: any, _req: Request, res: Response, _next: NextFunction) => {
  console.error('[AppError]', err);
  const status = err.status || 500;
  res.status(status).json({
    error: err.message || 'Internal Server Error',
  });
});
