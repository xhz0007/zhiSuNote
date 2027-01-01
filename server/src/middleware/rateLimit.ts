import { Request, Response, NextFunction } from 'express';
import { config } from '../config';

export interface RateLimitOptions {
  windowMs: number;
  max: number;
  keyGenerator?: (req: Request) => string;
  message?: string;
}

export interface RateLimiter {
  (req: Request, res: Response, next: NextFunction): void;
  /** Clears all counters (useful in tests). */
  reset: () => void;
}

interface Bucket {
  count: number;
  resetAt: number;
}

function defaultKeyGenerator(req: Request): string {
  const ip = req.ip || req.socket?.remoteAddress || 'unknown';
  const route = `${req.baseUrl || ''}${req.path || ''}`;
  return `${ip}:${route}`;
}

/**
 * Small dependency-free fixed-window rate limiter.
 * Returns standard RateLimit-* headers and 429 with Retry-After when exceeded.
 */
export function createRateLimiter(options: RateLimitOptions): RateLimiter {
  const { windowMs, max } = options;
  const keyGenerator = options.keyGenerator || defaultKeyGenerator;
  const message = options.message || 'Too many requests, please try again later.';
  const buckets = new Map<string, Bucket>();

  // Periodically evict expired buckets so memory stays bounded
  const cleanupTimer = setInterval(() => {
    const now = Date.now();
    for (const [key, bucket] of buckets) {
      if (bucket.resetAt <= now) buckets.delete(key);
    }
  }, Math.max(1000, Math.min(windowMs, 60_000)));
  cleanupTimer.unref?.();

  const middleware = ((req: Request, res: Response, next: NextFunction) => {
    const now = Date.now();
    const key = keyGenerator(req);
    let bucket = buckets.get(key);
    if (!bucket || bucket.resetAt <= now) {
      bucket = { count: 0, resetAt: now + windowMs };
      buckets.set(key, bucket);
    }
    bucket.count += 1;

    const remaining = Math.max(0, max - bucket.count);
    const resetSeconds = Math.max(1, Math.ceil((bucket.resetAt - now) / 1000));
    res.setHeader('RateLimit-Limit', String(max));
    res.setHeader('RateLimit-Remaining', String(remaining));
    res.setHeader('RateLimit-Reset', String(resetSeconds));

    if (bucket.count > max) {
      res.setHeader('Retry-After', String(resetSeconds));
      res.status(429).json({ error: message, retryAfterSeconds: resetSeconds });
      return;
    }
    next();
  }) as RateLimiter;

  middleware.reset = () => buckets.clear();
  return middleware;
}

// Applied to login & register to slow down credential stuffing / brute-force attempts
export const authRateLimiter = createRateLimiter({
  windowMs: config.security.authRateLimit.windowMs,
  max: config.security.authRateLimit.max,
  message: 'Too many authentication attempts, please try again later.',
});
