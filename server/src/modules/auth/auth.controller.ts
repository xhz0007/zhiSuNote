import { Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import {
  registerLocal,
  loginLocal,
  getUserProfile,
  getMicrosoftLoginUrl,
  handleMicrosoftCallback,
  provisionOrLinkSsoUser,
  AuthRequestContext,
} from './auth.service';
import { AuthenticatedRequest } from '../../middleware/auth';
import { validationError } from '../../lib/errors';
import { config } from '../../config';
import { pool } from '../../db';

// Shared password policy (min 8 chars, max 72 bytes for bcrypt, letters + digits)
const passwordSchema = z
  .string()
  .min(8, '密码至少需要 8 位')
  .max(72, '密码长度不能超过 72 位')
  .regex(/[A-Za-z]/, '密码需包含字母')
  .regex(/\d/, '密码需包含数字');

const registerSchema = z.object({
  email: z.string().trim().toLowerCase().email('邮箱格式不正确'),
  password: passwordSchema,
  displayName: z.string().trim().min(1, '显示名称不能为空').max(100, '显示名称不能超过 100 个字符'),
});

const loginSchema = z.object({
  email: z.string().trim().toLowerCase().email('邮箱格式不正确'),
  password: z.string().min(1, '请输入密码').max(200, '密码长度超出限制'),
});

function requestMeta(req: Request): AuthRequestContext {
  return {
    ip: req.ip,
    userAgent: String(req.headers['user-agent'] || '').slice(0, 200),
  };
}

export async function register(req: Request, res: Response, next: NextFunction) {
  try {
    const parsed = registerSchema.safeParse(req.body);
    if (!parsed.success) {
      return validationError(req, res, parsed.error);
    }
    const result = await registerLocal(
      parsed.data.email,
      parsed.data.password,
      parsed.data.displayName,
      requestMeta(req)
    );
    return res.status(201).json(result);
  } catch (err: any) {
    if (err?.message?.includes('already exists')) {
      return res.status(409).json({ error: err.message, code: 'EMAIL_ALREADY_EXISTS', requestId: req.id });
    }
    return next(err);
  }
}

export async function login(req: Request, res: Response, next: NextFunction) {
  try {
    const parsed = loginSchema.safeParse(req.body);
    if (!parsed.success) {
      return validationError(req, res, parsed.error);
    }
    const result = await loginLocal(parsed.data.email, parsed.data.password, requestMeta(req));
    return res.status(200).json(result);
  } catch (err: any) {
    if (err?.message?.includes('Account is disabled')) {
      return res.status(403).json({ error: err.message, code: 'ACCOUNT_DISABLED', requestId: req.id });
    }
    if (err?.message?.includes('Microsoft SSO')) {
      return res.status(409).json({ error: err.message, code: 'SSO_REQUIRED', requestId: req.id });
    }
    if (err?.message?.includes('Invalid email or password')) {
      return res.status(401).json({ error: err.message, code: 'INVALID_CREDENTIALS', requestId: req.id });
    }
    return next(err);
  }
}

export async function me(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    if (!req.user) {
      return res.status(401).json({ error: 'Unauthorized', code: 'UNAUTHORIZED', requestId: req.id });
    }
    const profile = await getUserProfile(req.user.id);
    return res.status(200).json(profile);
  } catch (err) {
    return next(err);
  }
}

export async function microsoftLogin(_req: Request, res: Response, next: NextFunction) {
  try {
    const authUrl = await getMicrosoftLoginUrl();
    return res.redirect(authUrl);
  } catch (err) {
    return next(err);
  }
}

export async function microsoftCallback(req: Request, res: Response) {
  try {
    const { code, state, error, error_description } = req.query;

    if (error) {
      return res.status(400).json({
        error: 'Microsoft authorization failed',
        code: 'SSO_AUTHORIZATION_FAILED',
        details: error_description || error,
        requestId: req.id,
      });
    }

    if (!code || !state) {
      return res.status(400).json({
        error: 'Missing code or state parameter',
        code: 'SSO_BAD_REQUEST',
        requestId: req.id,
      });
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
    return res.status(400).json({
      error: err.message,
      code: 'SSO_CALLBACK_FAILED',
      requestId: req.id,
    });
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

export async function searchUsers(req: Request, res: Response, next: NextFunction) {
  try {
    const q = ((req.query.q as string) || '').trim().slice(0, 100);
    const parsedLimit = parseInt(String(req.query.limit ?? '50'), 10);
    const limit = Number.isFinite(parsedLimit) ? Math.min(Math.max(parsedLimit, 1), 100) : 50;

    const values: any[] = [];
    let sql = `
      SELECT u.id, u.email, u.display_name as "displayName", u.status, u.auth_provider as "authProvider",
             COALESCE((SELECT om.role FROM org_members om WHERE om.user_id = u.id ORDER BY CASE WHEN om.role = 'owner' THEN 1 WHEN om.role = 'admin' THEN 2 ELSE 3 END LIMIT 1), 'member') as role
      FROM users u
    `;
    if (q) {
      values.push(`%${q}%`, q, limit);
      sql += ' WHERE (u.email ILIKE $1 OR u.display_name ILIKE $1)';
      sql += ` ORDER BY CASE 
        WHEN LOWER(u.email) = LOWER($2) THEN 0 
        WHEN LOWER(u.display_name) = LOWER($2) THEN 1 
        WHEN LOWER(u.email) LIKE LOWER($2) || '@%' THEN 2
        WHEN LOWER(u.email) LIKE LOWER($2) || '%' THEN 3
        WHEN LOWER(u.display_name) LIKE LOWER($2) || '%' THEN 4
        ELSE 5 
      END, u.display_name ASC, u.created_at ASC LIMIT $3`;
    } else {
      values.push(limit);
      sql += ' ORDER BY u.display_name ASC LIMIT $1';
    }
    const { rows } = await pool.query(sql, values);
    return res.status(200).json(rows);
  } catch (err) {
    return next(err);
  }
}
