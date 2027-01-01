import { Request, Response, NextFunction } from 'express';
import jwt, { JwtPayload } from 'jsonwebtoken';
import { config } from '../config';
import { pool } from '../db';
import { logger } from '../lib/logger';

export interface AuthUser {
  id: string;
  email: string;
  displayName: string;
}

export interface AuthenticatedRequest extends Request {
  user?: AuthUser;
}

// Tokens are strictly verified with the expected algorithm, issuer and audience
const VERIFY_OPTIONS: jwt.VerifyOptions = {
  algorithms: ['HS256'],
  issuer: config.jwt.issuer,
  audience: config.jwt.audience,
  clockTolerance: 5,
};

const authLogger = logger.child({ component: 'auth' });

function extractToken(req: Request): string {
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    return authHeader.substring(7).trim();
  }
  if (req.query.token && typeof req.query.token === 'string') {
    return req.query.token.trim();
  }
  return '';
}

interface ResolveResult {
  user?: AuthUser;
  status?: number;
  code?: string;
  error?: string;
}

async function resolveUserFromToken(token: string): Promise<ResolveResult> {
  let payload: JwtPayload & { email?: string; displayName?: string };
  try {
    payload = jwt.verify(token, config.jwt.secret, VERIFY_OPTIONS) as JwtPayload & {
      email?: string;
      displayName?: string;
    };
  } catch (err: any) {
    const expired = err?.name === 'TokenExpiredError';
    return {
      status: 401,
      code: expired ? 'TOKEN_EXPIRED' : 'INVALID_TOKEN',
      error: 'Invalid or expired token',
    };
  }

  if (!payload.sub || typeof payload.sub !== 'string') {
    return { status: 401, code: 'INVALID_TOKEN', error: 'Invalid or expired token' };
  }

  try {
    // Verify account is still active in the database on every request
    const userRes = await pool.query('SELECT id, status FROM users WHERE id = $1', [payload.sub]);
    if (userRes.rows.length === 0) {
      return { status: 401, code: 'USER_NOT_FOUND', error: 'User not found' };
    }
    if (userRes.rows[0].status === 'disabled') {
      return {
        status: 403,
        code: 'ACCOUNT_DISABLED',
        error: 'Account is disabled. Please contact your organization administrator.',
      };
    }
  } catch (err: any) {
    authLogger.error('user_lookup_failed', { error: err?.message || String(err) });
    return {
      status: 503,
      code: 'AUTH_UNAVAILABLE',
      error: 'Authentication service temporarily unavailable',
    };
  }

  return {
    user: {
      id: payload.sub,
      email: payload.email || '',
      displayName: payload.displayName || '',
    },
  };
}

export async function requireAuth(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
  const token = extractToken(req);
  if (!token) {
    res.status(401).json({
      error: 'Authentication required: missing or malformed Bearer token',
      code: 'UNAUTHORIZED',
      requestId: req.id,
    });
    return;
  }

  const result = await resolveUserFromToken(token);
  if (!result.user) {
    res.status(result.status || 401).json({
      error: result.error,
      code: result.code,
      requestId: req.id,
    });
    return;
  }

  req.user = result.user;
  next();
}

export async function optionalAuth(req: AuthenticatedRequest, _res: Response, next: NextFunction): Promise<void> {
  const token = extractToken(req);
  if (!token) {
    return next();
  }

  const result = await resolveUserFromToken(token);
  if (result.user) {
    req.user = result.user;
  }
  next();
}
