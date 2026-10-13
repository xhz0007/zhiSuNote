import { config } from '../../config';

export class RateLimitError extends Error {
  constructor(message = 'AI rate limit exceeded. Please wait before submitting more requests.') {
    super(message);
    this.name = 'RateLimitError';
  }
}

export class TimeoutError extends Error {
  constructor(message = 'AI request timed out.') {
    super(message);
    this.name = 'TimeoutError';
  }
}

// In-memory sliding window rate limiter
interface UserRateRecord {
  timestamps: number[];
}

const rateStore = new Map<string, UserRateRecord>();

export function checkRateLimit(userId: string): void {
  const now = Date.now();
  const windowMs = 60 * 1000; // 1 minute
  const maxRequests = config.ai.rateLimitPerMinute;

  let record = rateStore.get(userId);
  if (!record) {
    record = { timestamps: [] };
    rateStore.set(userId, record);
  }

  // Filter timestamps within the current sliding window
  record.timestamps = record.timestamps.filter((ts) => now - ts < windowMs);

  if (record.timestamps.length >= maxRequests) {
    throw new RateLimitError(`Rate limit of ${maxRequests} requests per minute exceeded.`);
  }

  record.timestamps.push(now);
}

export async function withTimeout<T>(
  promiseFn: (signal: AbortSignal) => Promise<T>,
  timeoutMs = config.ai.timeoutMs
): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => {
    controller.abort();
  }, timeoutMs);

  try {
    const result = await promiseFn(controller.signal);
    return result;
  } catch (err: any) {
    if (controller.signal.aborted || err.name === 'AbortError') {
      throw new TimeoutError(`AI operation timed out after ${timeoutMs}ms`);
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}
