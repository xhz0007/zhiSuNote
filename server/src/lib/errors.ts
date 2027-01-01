import { Request, Response } from 'express';

/**
 * Application error with a stable, client-facing error code.
 * Response envelope stays backwards compatible (`error` is the human readable
 * message) while adding `code`, optional `details` and `requestId`.
 */
export class AppError extends Error {
  status: number;
  code: string;
  details?: unknown;
  expose: boolean;

  constructor(
    status: number,
    code: string,
    message: string,
    options: { details?: unknown; cause?: unknown; expose?: boolean } = {}
  ) {
    super(message);
    this.name = 'AppError';
    this.status = status;
    this.code = code;
    this.details = options.details;
    this.expose = options.expose !== undefined ? options.expose : status < 500;
    if (options.cause !== undefined) (this as { cause?: unknown }).cause = options.cause;
  }
}

export const Errors = {
  badRequest: (message = 'Bad Request', details?: unknown) =>
    new AppError(400, 'BAD_REQUEST', message, { details }),
  unauthorized: (message = 'Unauthorized') => new AppError(401, 'UNAUTHORIZED', message),
  forbidden: (message = 'Forbidden') => new AppError(403, 'FORBIDDEN', message),
  notFound: (message = 'Not Found') => new AppError(404, 'NOT_FOUND', message),
  conflict: (message = 'Conflict') => new AppError(409, 'CONFLICT', message),
  payloadTooLarge: (message = 'Payload Too Large') => new AppError(413, 'PAYLOAD_TOO_LARGE', message),
  serviceUnavailable: (message = 'Service Unavailable') =>
    new AppError(503, 'SERVICE_UNAVAILABLE', message),
  internal: (message = 'Internal Server Error', cause?: unknown) =>
    new AppError(500, 'INTERNAL_ERROR', message, { cause, expose: false }),
};

export interface NormalizedError {
  status: number;
  code: string;
  message: string;
  details?: unknown;
  expose: boolean;
}

function statusToCode(status: number): string {
  switch (status) {
    case 400:
      return 'BAD_REQUEST';
    case 401:
      return 'UNAUTHORIZED';
    case 403:
      return 'FORBIDDEN';
    case 404:
      return 'NOT_FOUND';
    case 405:
      return 'METHOD_NOT_ALLOWED';
    case 409:
      return 'CONFLICT';
    case 413:
      return 'PAYLOAD_TOO_LARGE';
    case 415:
      return 'UNSUPPORTED_MEDIA_TYPE';
    case 429:
      return 'TOO_MANY_REQUESTS';
    default:
      return status >= 500 ? 'INTERNAL_ERROR' : 'ERROR';
  }
}

/**
 * Maps any thrown value (AppError, zod error, body-parser error, multer error,
 * arbitrary exception) to a safe, stable API error description.
 */
export function normalizeError(err: any): NormalizedError {
  if (err instanceof AppError) {
    return { status: err.status, code: err.code, message: err.message, details: err.details, expose: err.expose };
  }

  if (err && typeof err === 'object') {
    // Zod validation errors thrown from handlers
    if (err.name === 'ZodError' && Array.isArray(err.issues)) {
      const first = err.issues[0];
      const pathText = Array.isArray(first?.path) && first.path.length ? `${first.path.join('.')}: ` : '';
      return {
        status: 400,
        code: 'VALIDATION_ERROR',
        message: first ? `${pathText}${first.message || 'Invalid value'}` : 'Validation failed',
        details: typeof err.format === 'function' ? err.format() : err.issues,
        expose: true,
      };
    }

    // body-parser: malformed JSON / oversized payload / unsupported encoding
    if (err.type === 'entity.parse.failed' || (err instanceof SyntaxError && (err as any).status === 400 && 'body' in err)) {
      return { status: 400, code: 'INVALID_JSON', message: 'Request body is not valid JSON', expose: true };
    }
    if (err.type === 'entity.too.large') {
      return { status: 413, code: 'PAYLOAD_TOO_LARGE', message: 'Request body exceeds the allowed size limit', expose: true };
    }
    if (err.type === 'charset.unsupported' || err.type === 'encoding.unsupported') {
      return { status: 415, code: 'UNSUPPORTED_MEDIA_TYPE', message: 'Unsupported request encoding', expose: true };
    }

    // multer upload errors
    if (err.name === 'MulterError') {
      if (err.code === 'LIMIT_FILE_SIZE') {
        return { status: 413, code: 'UPLOAD_TOO_LARGE', message: 'Uploaded file exceeds the allowed size limit', expose: true };
      }
      return { status: 400, code: 'UPLOAD_ERROR', message: err.message || 'Upload failed', expose: true };
    }

    // HTTP-style errors raised by middleware / libraries with a 4xx status
    const status = Number(err.status || err.statusCode);
    if (Number.isInteger(status) && status >= 400 && status < 500) {
      return { status, code: statusToCode(status), message: err.message || 'Request error', expose: true };
    }
  }

  return { status: 500, code: 'INTERNAL_ERROR', message: 'Internal Server Error', expose: false };
}

/**
 * Standard 400 response for zod safeParse failures used across controllers.
 * Keeps `details` for programmatic consumers and surfaces the first issue as
 * the human readable `error` message.
 */
export function validationError(req: Request, res: Response, error: any) {
  const issues: any[] = Array.isArray(error?.issues) ? error.issues : [];
  const first = issues[0];
  const pathText = first && Array.isArray(first.path) && first.path.length ? `${first.path.join('.')}: ` : '';
  const message = first ? `${pathText}${first.message || 'Invalid value'}` : 'Validation failed';
  return res.status(400).json({
    error: message,
    code: 'VALIDATION_ERROR',
    details: typeof error?.format === 'function' ? error.format() : issues,
    requestId: req.id,
  });
}
