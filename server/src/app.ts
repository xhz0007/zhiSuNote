import express, { Request, Response, NextFunction } from 'express';
import compression from 'compression';
import cors from 'cors';
import path from 'path';
import fs from 'fs';
import { checkDbHealth, getPoolStats } from './db';
import { config } from './config';
import { logger } from './lib/logger';
import { createMetricsHandler } from './lib/metrics';
import { normalizeError } from './lib/errors';
import { requestContext } from './middleware/requestContext';
import { createTimeoutMiddleware } from './middleware/timeout';
import { createRateLimiter } from './middleware/rateLimit';
import { requireAuth, AuthenticatedRequest } from './middleware/auth';

import { authRouter } from './modules/auth/auth.routes';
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

const appLogger = logger.child({ component: 'app' });

export const app = express();

// Respect X-Forwarded-For only when explicitly deployed behind a trusted proxy (see TRUST_PROXY)
app.set('trust proxy', config.security.trustProxy);

// Hide framework fingerprint
app.disable('x-powered-by');

// Content-Security-Policy compatible with the Vite production build:
// scripts are external hashed bundles, inline styles are used by React style props.
const CONTENT_SECURITY_POLICY = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https: http:",
  "font-src 'self' data:",
  "connect-src 'self'",
  "media-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'self'",
].join('; ');

// Baseline security headers for every response
app.use((req: Request, res: Response, next: NextFunction) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
  res.setHeader('X-DNS-Prefetch-Control', 'off');
  res.setHeader('X-Permitted-Cross-Domain-Policies', 'none');
  // Disable the legacy XSS auditor; CSP is the modern replacement
  res.setHeader('X-XSS-Protection', '0');
  res.setHeader('Content-Security-Policy', CONTENT_SECURITY_POLICY);
  // Only advertise HSTS when the request actually arrived over HTTPS (directly or via a trusted proxy)
  if (req.secure) {
    res.setHeader('Strict-Transport-Security', 'max-age=15552000; includeSubDomains');
  }
  next();
});

// Request id propagation, structured access logs and Prometheus metrics
app.use(requestContext);

// Gzip / deflate responses above the default 1 KB threshold (JSON + static assets)
app.use(compression());

// CORS: same-origin by default in production; configurable via CORS_ORIGINS
const devDefaultOrigins = ['http://localhost:5173', 'http://127.0.0.1:5173'];
const allowedCorsOrigins = config.security.corsOrigins.length
  ? config.security.corsOrigins
  : config.isProduction
    ? []
    : devDefaultOrigins;

app.use(
  cors({
    origin(origin, callback) {
      if (!origin) return callback(null, true); // same-origin, curl, CLI, MCP clients
      if (allowedCorsOrigins.includes('*') || allowedCorsOrigins.includes(origin)) {
        return callback(null, true);
      }
      return callback(null, false); // not an error: simply omit CORS headers
    },
    credentials: false,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'X-Request-Id'],
    exposedHeaders: [
      'X-Request-Id',
      'Content-Disposition',
      'RateLimit-Limit',
      'RateLimit-Remaining',
      'RateLimit-Reset',
      'Retry-After',
    ],
    maxAge: 600,
  })
);

// Body parsing
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true, limit: '10mb' }));

// Coarse API protection so a single client cannot monopolise the server
const apiRateLimiter = createRateLimiter({
  windowMs: config.security.apiRateLimit.windowMs,
  max: config.security.apiRateLimit.max,
  keyGenerator: (req: Request) => req.ip || req.socket?.remoteAddress || 'unknown',
  message: 'Too many requests, please slow down.',
});
app.use('/api', (req: Request, res: Response, next: NextFunction) => {
  if (req.path === '/health' || req.path === '/health/live' || req.path === '/metrics') return next();
  return apiRateLimiter(req, res, next);
});

// Per-request processing deadline (returns 503 before headers are sent)
app.use(createTimeoutMiddleware(config.http.requestTimeoutMs));

// ---------------------------------------------------------------------------
// Operational endpoints (public)
// ---------------------------------------------------------------------------

// Liveness probe (never touches the database)
app.get('/api/health/live', (_req: Request, res: Response) => {
  return res.status(200).json({
    status: 'alive',
    uptime: process.uptime(),
    timestamp: new Date().toISOString(),
    version: config.appVersion,
  });
});

// Readiness health check (verifies database connectivity)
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
          pool: getPoolStats(),
        },
      },
    });
  } catch (error: any) {
    appLogger.error('health_check_failed', {
      error: error?.message || String(error),
    });
    return res.status(503).json({
      status: 'unhealthy',
      uptime: process.uptime(),
      timestamp: new Date().toISOString(),
      version: config.appVersion,
      error: 'Database health check failed',
      services: {
        database: {
          status: 'down',
        },
      },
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

// Prometheus metrics (disabled unless METRICS_TOKEN is configured)
app.get('/api/metrics', createMetricsHandler(config.security.metricsToken));

// OpenAPI contract (served from docs/openapi.yaml in repo and Docker image layouts)
const openApiCandidates = [
  path.resolve(__dirname, '../../docs/openapi.yaml'),
  path.resolve(__dirname, '../docs/openapi.yaml'),
  path.resolve(process.cwd(), 'docs/openapi.yaml'),
];
let openApiSpec: string | null = null;
for (const candidate of openApiCandidates) {
  if (fs.existsSync(candidate)) {
    openApiSpec = fs.readFileSync(candidate, 'utf8');
    break;
  }
}
app.get('/api/openapi.yaml', (_req: Request, res: Response) => {
  if (!openApiSpec) {
    return res.status(404).json({ error: 'OpenAPI specification not found', code: 'NOT_FOUND' });
  }
  res.setHeader('Content-Type', 'application/yaml; charset=utf-8');
  res.setHeader('Cache-Control', 'public, max-age=300');
  return res.status(200).send(openApiSpec);
});

// ---------------------------------------------------------------------------
// Application routes
// ---------------------------------------------------------------------------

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
  res.status(404).json({
    error: 'Endpoint not found',
    code: 'NOT_FOUND',
    path: req.originalUrl,
    requestId: req.id,
  });
});

// Global Error Handler: normalises every failure into { error, code, requestId }
app.use((err: any, req: Request, res: Response, next: NextFunction) => {
  const info = normalizeError(err);

  if (info.status >= 500) {
    appLogger.error('request_failed', {
      requestId: req.id,
      method: req.method,
      path: req.originalUrl,
      status: info.status,
      code: info.code,
      err,
    });
  } else {
    appLogger.warn('request_rejected', {
      requestId: req.id,
      method: req.method,
      path: req.originalUrl,
      status: info.status,
      code: info.code,
      reason: info.message,
    });
  }

  if (res.headersSent) {
    return next(err);
  }

  const message = info.expose || !config.isProduction ? info.message : 'Internal Server Error';
  return res.status(info.status).json({
    error: message,
    code: info.code,
    ...(info.details !== undefined ? { details: info.details } : {}),
    requestId: req.id,
  });
});
