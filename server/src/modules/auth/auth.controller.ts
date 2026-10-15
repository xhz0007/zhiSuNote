import { Request, Response } from 'express';
import { z } from 'zod';
import {
  registerLocal,
  loginLocal,
  getUserProfile,
  getMicrosoftLoginUrl,
  handleMicrosoftCallback,
  provisionOrLinkSsoUser,
} from './auth.service';
import { AuthenticatedRequest } from '../../middleware/auth';
import { config } from '../../config';
import { pool } from '../../db';

const registerSchema = z.object({
  email: z.string().email(),
  password: z.string().min(6),
  displayName: z.string().min(1),
});

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});

export async function register(req: Request, res: Response) {
  try {
    const parsed = registerSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Validation failed', details: parsed.error.format() });
    }
    const result = await registerLocal(parsed.data.email, parsed.data.password, parsed.data.displayName);
    return res.status(201).json(result);
  } catch (err: any) {
    if (err.message.includes('already exists')) {
      return res.status(409).json({ error: err.message });
    }
    return res.status(500).json({ error: err.message });
  }
}

export async function login(req: Request, res: Response) {
  try {
    const parsed = loginSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Validation failed', details: parsed.error.format() });
    }
    const result = await loginLocal(parsed.data.email, parsed.data.password);
    return res.status(200).json(result);
  } catch (err: any) {
    if (err.message.includes('Account is disabled')) {
      return res.status(403).json({ error: err.message });
    }
    if (err.message.includes('Invalid email or password')) {
      return res.status(401).json({ error: err.message });
    }
    return res.status(500).json({ error: err.message });
  }
}

export async function me(req: AuthenticatedRequest, res: Response) {
  try {
    if (!req.user) {
      return res.status(401).json({ error: 'Unauthorized' });
    }
    const profile = await getUserProfile(req.user.id);
    return res.status(200).json(profile);
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
}

export async function microsoftLogin(_req: Request, res: Response) {
  try {
    const authUrl = await getMicrosoftLoginUrl();
    return res.redirect(authUrl);
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
}

export async function microsoftCallback(req: Request, res: Response) {
  try {
    const { code, state, error, error_description } = req.query;

    if (error) {
      return res.status(400).json({
        error: 'Microsoft authorization failed',
        details: error_description || error,
      });
    }

    if (!code || !state) {
      return res.status(400).json({ error: 'Missing code or state parameter' });
    }

    const result = await handleMicrosoftCallback(code as string, state as string);
    const acceptHeader = req.headers.accept || '';
    if (acceptHeader.includes('text/html')) {
      return res.redirect(`/?token=${result.token}`);
    }
    return res.status(200).json(result);
  } catch (err: any) {
    const acceptHeader = req.headers.accept || '';
    if (acceptHeader.includes('text/html')) {
      return res.redirect(`/login?error=${encodeURIComponent(err.message)}`);
    }
    return res.status(400).json({ error: err.message });
  }
}

export async function microsoftLogout(_req: Request, res: Response) {
  const logoutUrl = config.azureAd.enabled
    ? `https://login.microsoftonline.com/${config.azureAd.tenantId}/oauth2/v2.0/logout?post_logout_redirect_uri=${encodeURIComponent('http://localhost:3000')}`
    : 'http://localhost:3000';
  return res.status(200).json({
    message: 'Logged out successfully from local session.',
    microsoftLogoutUrl: logoutUrl,
  });
}

export async function searchUsers(req: Request, res: Response) {
  try {
    const q = ((req.query.q as string) || '').trim();
    const limit = req.query.limit ? parseInt(req.query.limit as string, 10) : 50;
    const values: any[] = [];
    let sql = `
      SELECT u.id, u.email, u.display_name as "displayName", u.status, u.auth_provider as "authProvider",
             COALESCE((SELECT om.role FROM org_members om WHERE om.user_id = u.id ORDER BY CASE WHEN om.role = 'owner' THEN 1 WHEN om.role = 'admin' THEN 2 ELSE 3 END LIMIT 1), 'member') as role
      FROM users u
    `;
    if (q) {
      values.push(`%${q}%`);
      values.push(q);
      sql += ' WHERE (u.email ILIKE $1 OR u.display_name ILIKE $1)';
      sql += ` ORDER BY CASE 
        WHEN LOWER(u.email) = LOWER($2) THEN 0 
        WHEN LOWER(u.display_name) = LOWER($2) THEN 1 
        WHEN LOWER(u.email) LIKE LOWER($2) || '@%' THEN 2
        WHEN LOWER(u.email) LIKE LOWER($2) || '%' THEN 3
        WHEN LOWER(u.display_name) LIKE LOWER($2) || '%' THEN 4
        ELSE 5 
      END, u.display_name ASC, u.created_at ASC LIMIT ${limit}`;
    } else {
      sql += ` ORDER BY u.display_name ASC LIMIT ${limit}`;
    }
    const { rows } = await pool.query(sql, values);
    return res.status(200).json(rows);
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
}

