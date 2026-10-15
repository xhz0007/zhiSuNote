import { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import { config } from '../config';

export interface AuthUser {
  id: string;
  email: string;
  displayName: string;
}

export interface AuthenticatedRequest extends Request {
  user?: AuthUser;
}

import { pool } from '../db';

export async function requireAuth(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
  let token = '';
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    token = authHeader.substring(7).trim();
  } else if (req.query.token && typeof req.query.token === 'string') {
    token = req.query.token.trim();
  }

  if (!token) {
    res.status(401).json({ error: 'Authentication required: missing or malformed Bearer token' });
    return;
  }

  try {
    const decoded = jwt.verify(token, config.jwt.secret) as {
      sub: string;
      email: string;
      displayName: string;
    };

    // Verify account active in database
    const userRes = await pool.query('SELECT id, status FROM users WHERE id = $1', [decoded.sub]);
    if (userRes.rows.length === 0) {
      res.status(401).json({ error: 'User not found' });
      return;
    }
    if (userRes.rows[0].status === 'disabled') {
      res.status(403).json({ error: 'Account is disabled. Please contact your organization administrator.' });
      return;
    }

    req.user = {
      id: decoded.sub,
      email: decoded.email,
      displayName: decoded.displayName,
    };
    next();
  } catch (err: any) {
    res.status(401).json({ error: 'Invalid or expired token', message: err.message });
  }
}

export async function optionalAuth(req: AuthenticatedRequest, _res: Response, next: NextFunction): Promise<void> {
  let token = '';
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    token = authHeader.substring(7).trim();
  } else if (req.query.token && typeof req.query.token === 'string') {
    token = req.query.token.trim();
  }

  if (!token) {
    return next();
  }

  try {
    const decoded = jwt.verify(token, config.jwt.secret) as {
      sub: string;
      email: string;
      displayName: string;
    };

    const userRes = await pool.query('SELECT id, status FROM users WHERE id = $1', [decoded.sub]);
    if (userRes.rows.length > 0 && userRes.rows[0].status !== 'disabled') {
      req.user = {
        id: decoded.sub,
        email: decoded.email,
        displayName: decoded.displayName,
      };
    }
  } catch {
    // Ignore invalid token in optional auth
  }

  next();
}
