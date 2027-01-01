import { config } from '../config';

export type LogLevel = 'debug' | 'info' | 'warn' | 'error' | 'silent';
export type LogFormat = 'json' | 'pretty';

export interface LogFields {
  [key: string]: unknown;
}

export interface Logger {
  debug(message: string, fields?: LogFields | Error): void;
  info(message: string, fields?: LogFields | Error): void;
  warn(message: string, fields?: LogFields | Error): void;
  error(message: string, fields?: LogFields | Error): void;
  child(bindings: LogFields): Logger;
  isLevelEnabled(level: LogLevel): boolean;
}

export interface LogStream {
  write(chunk: string): unknown;
}

export interface LoggerOptions {
  level?: LogLevel;
  format?: LogFormat;
  bindings?: LogFields;
  stream?: LogStream;
  color?: boolean;
  service?: string;
  version?: string;
}

const LEVEL_WEIGHTS: Record<LogLevel, number> = {
  debug: 10,
  info: 20,
  warn: 30,
  error: 40,
  silent: 100,
};

// Any field whose key looks like a credential is never written to the log stream
const SENSITIVE_KEY = /(pass(word|wd)?|secret|token|authorization|cookie|api[-_]?key)/i;
const MAX_STRING_LENGTH = 2000;

const ANSI = {
  reset: '\x1b[0m',
  dim: '\x1b[90m',
  cyan: '\x1b[36m',
  yellow: '\x1b[33m',
  red: '\x1b[31m',
  gray: '\x1b[90m',
};

/**
 * Removes credentials from URL query strings before they reach logs.
 * (Access tokens may legitimately travel in `?token=` for file downloads.)
 */
export function redactUrl(url: string): string {
  return String(url ?? '').replace(
    /([?&](?:token|access_token|refresh_token|api_key|apikey|key|secret)=)[^&#\s]*/gi,
    '$1[REDACTED]'
  );
}

function redactValue(key: string, value: unknown, depth = 0): unknown {
  if (value === null || value === undefined) return value;
  if (SENSITIVE_KEY.test(key)) return '[REDACTED]';
  if (typeof value === 'string') return redactUrl(value).slice(0, MAX_STRING_LENGTH);
  if (typeof value !== 'object') return value;
  if (value instanceof Error) return serializeError(value);
  if (depth >= 4) return '[Truncated]';
  if (Array.isArray(value)) {
    return value.slice(0, 50).map((item) => redactValue(key, item, depth + 1));
  }
  const out: Record<string, unknown> = {};
  for (const [childKey, childValue] of Object.entries(value as Record<string, unknown>).slice(0, 50)) {
    out[childKey] = redactValue(childKey, childValue, depth + 1);
  }
  return out;
}

function serializeError(err: Error): LogFields {
  const code = (err as { code?: unknown }).code;
  const out: LogFields = {
    name: err.name,
    message: redactUrl(err.message || err.name).slice(0, 1000),
    stack: err.stack ? err.stack.split('\n').slice(0, 8).join('\n') : undefined,
  };
  if (typeof code === 'string') out.code = code;
  if (err instanceof AggregateError && Array.isArray(err.errors)) {
    out.errors = err.errors.slice(0, 5).map((inner: any) => ({
      name: inner?.name,
      message: inner?.message,
      code: inner?.code,
    }));
  }
  return out;
}

function normalizeFields(fields?: LogFields | Error): LogFields {
  if (!fields) return {};
  if (fields instanceof Error) return { err: serializeError(fields) };
  const out: LogFields = {};
  for (const [key, value] of Object.entries(fields)) {
    if (value === undefined) continue;
    out[key] = redactValue(key, value);
  }
  return out;
}

function writeLine(stream: LogStream, line: string): void {
  try {
    stream.write(line);
  } catch {
    // Logging must never crash the request path
  }
}

function formatPrettyValue(value: unknown): string {
  if (typeof value === 'string') return value;
  try {
    return JSON.stringify(value);
  } catch {
    return String(value);
  }
}

function createLoggerInternal(options: LoggerOptions, bindings: LogFields): Logger {
  const level: LogLevel = options.level || 'info';
  const format: LogFormat = options.format || 'json';
  const stream: LogStream = options.stream || process.stdout;
  const service = options.service || 'zhisu-server';
  const version = options.version || config.appVersion;
  const useColor =
    options.color !== undefined
      ? options.color
      : Boolean((stream as { isTTY?: boolean }).isTTY && !process.env.NO_COLOR);

  const emit = (entryLevel: Exclude<LogLevel, 'silent'>, message: string, fields?: LogFields | Error): void => {
    if (LEVEL_WEIGHTS[entryLevel] < LEVEL_WEIGHTS[level]) return;
    const extra = normalizeFields(fields);
    const safeMessage = redactUrl(String(message)).slice(0, 1000);

    if (format === 'pretty') {
      const timestamp = new Date().toISOString().replace('T', ' ').slice(0, 23);
      const label = entryLevel.toUpperCase().padEnd(5);
      const color =
        !useColor ? '' : entryLevel === 'error' ? ANSI.red : entryLevel === 'warn' ? ANSI.yellow : entryLevel === 'debug' ? ANSI.gray : ANSI.cyan;
      const reset = useColor ? ANSI.reset : '';
      const dim = useColor ? ANSI.dim : '';
      const merged: LogFields = { ...bindings, ...extra };
      const detail = Object.keys(merged).length
        ? ' ' +
          Object.entries(merged)
            .map(([k, v]) => `${dim}${k}=${reset}${formatPrettyValue(v)}`)
            .join(' ')
        : '';
      writeLine(stream, `${dim}${timestamp}${reset} ${color}${label}${reset} ${safeMessage}${detail}\n`);
      return;
    }

    const record: LogFields = {
      time: new Date().toISOString(),
      level: entryLevel,
      service,
      version,
      ...bindings,
      ...extra,
      msg: safeMessage,
    };
    writeLine(stream, `${JSON.stringify(record)}\n`);
  };

  return {
    debug: (message, fields) => emit('debug', message, fields),
    info: (message, fields) => emit('info', message, fields),
    warn: (message, fields) => emit('warn', message, fields),
    error: (message, fields) => emit('error', message, fields),
    child: (childBindings) => createLoggerInternal(options, { ...bindings, ...childBindings }),
    isLevelEnabled: (target) => LEVEL_WEIGHTS[target] >= LEVEL_WEIGHTS[level],
  };
}

/** Creates an isolated logger (used by tests and by the default logger below). */
export function createLogger(options: LoggerOptions = {}): Logger {
  return createLoggerInternal(options, options.bindings || {});
}

// Default application logger follows LOG_LEVEL / LOG_FORMAT (JSON in production)
export const logger: Logger = createLogger({
  level: config.log.level as LogLevel,
  format: config.log.format as LogFormat,
});
