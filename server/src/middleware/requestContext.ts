import crypto from 'crypto';
import { Request, Response, NextFunction } from 'express';
import { logger, LogFields } from '../lib/logger';
import { decInflight, incInflight, observeHttpRequest } from '../lib/metrics';

const httpLogger = logger.child({ component: 'http' });
const REQUEST_ID_PATTERN = /^[A-Za-z0-9._:\-]{8,128}$/;

function resolveRequestId(req: Request): string {
  const header = req.headers['x-request-id'];
  const raw = Array.isArray(header) ? header[0] : header;
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (REQUEST_ID_PATTERN.test(trimmed)) return trimmed;
  }
  return crypto.randomUUID();
}

/** Low-cardinality route template used for access logs and metrics labels. */
export function routeLabel(req: Request): string {
  if (req.route?.path) return `${req.baseUrl || ''}${req.route.path}`;
  if (req.path === '/api/metrics') return '/api/metrics';
  if (req.path === '/api/openapi.yaml') return '/api/openapi.yaml';
  if (req.path.startsWith('/api')) return 'unmatched';
  if (req.path.startsWith('/assets')) return '/assets/*';
  return 'static';
}

/**
 * Assigns/propagates X-Request-Id, records access logs (structured) and feeds
 * the Prometheus metrics registry once the response finishes.
 */
export function requestContext(req: Request, res: Response, next: NextFunction): void {
  const startedAt = process.hrtime.bigint();
  req.id = resolveRequestId(req);
  res.setHeader('X-Request-Id', req.id);
  incInflight();

  let finished = false;
  res.on('finish', () => {
    if (finished) return;
    finished = true;
    decInflight();

    const durationMs = Number(process.hrtime.bigint() - startedAt) / 1e6;
    const route = routeLabel(req);
    observeHttpRequest({ method: req.method, route, statusCode: res.statusCode, durationMs });

    const fields: LogFields = {
      requestId: req.id,
      method: req.method,
      path: req.originalUrl,
      route,
      status: res.statusCode,
      durationMs: Math.round(durationMs * 10) / 10,
      ip: req.ip,
      userId: (req as { user?: { id?: string } }).user?.id,
    };

    const isProbe = route === '/api/health' || route === '/api/health/live';
    if (res.statusCode >= 500) httpLogger.error('http_request', fields);
    else if (isProbe && res.statusCode < 400) httpLogger.debug('http_request', fields);
    else httpLogger.info('http_request', fields);
  });
  res.on('close', () => {
    if (!finished) {
      finished = true;
      decInflight();
    }
  });

  next();
}
