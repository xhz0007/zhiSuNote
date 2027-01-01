import { Request, Response, NextFunction } from 'express';
import { logger } from '../lib/logger';

const timeoutLogger = logger.child({ component: 'timeout' });

/**
 * Guards API handlers with an upper bound on processing time so a stuck
 * dependency cannot pin connections forever. Responds 503 REQUEST_TIMEOUT when
 * the timeout fires before headers are sent, otherwise destroys the socket.
 */
export function createTimeoutMiddleware(timeoutMs: number) {
  return function requestTimeout(req: Request, res: Response, next: NextFunction): void {
    if (timeoutMs <= 0 || !req.path.startsWith('/api/') || req.path.startsWith('/api/health')) {
      return next();
    }

    const timer = setTimeout(() => {
      if (res.headersSent) {
        res.destroy();
        return;
      }
      timeoutLogger.warn('request_timeout', {
        requestId: req.id,
        method: req.method,
        path: req.originalUrl,
        timeoutMs,
      });
      res.status(503).json({
        error: 'Request timed out',
        code: 'REQUEST_TIMEOUT',
        requestId: req.id,
      });
    }, timeoutMs);
    timer.unref?.();

    const clear = () => clearTimeout(timer);
    res.on('finish', clear);
    res.on('close', clear);
    next();
  };
}
