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
    return res.status(200).json(result);
  } catch (err: any) {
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

// Automated verification endpoint for test suite / mock SSO
export async function mockSsoLogin(req: Request, res: Response) {
  try {
    const schema = z.object({
      oid: z.string().min(1),
      email: z.string().email(),
      displayName: z.string().min(1),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Invalid mock SSO payload', details: parsed.error.format() });
    }
    const result = await provisionOrLinkSsoUser({
      oid: parsed.data.oid,
      email: parsed.data.email,
      displayName: parsed.data.displayName,
      provider: 'microsoft',
    });
    return res.status(200).json(result);
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
}
