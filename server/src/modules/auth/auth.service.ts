import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import * as msal from '@azure/msal-node';
import crypto from 'crypto';
import { pool } from '../../db';
import { config } from '../../config';

// In-memory state store for CSRF verification in OAuth flow
const oauthStateCache = new Map<string, { createdAt: number; nonce: string }>();

// Clean up expired states older than 10 minutes
setInterval(() => {
  const tenMinutesAgo = Date.now() - 10 * 60 * 1000;
  for (const [state, meta] of oauthStateCache.entries()) {
    if (meta.createdAt < tenMinutesAgo) {
      oauthStateCache.delete(state);
    }
  }
}, 60 * 1000);

// Initialize MSAL client if configured
let msalClient: msal.ConfidentialClientApplication | null = null;
if (config.azureAd.enabled) {
  msalClient = new msal.ConfidentialClientApplication({
    auth: {
      clientId: config.azureAd.clientId,
      authority: `https://login.microsoftonline.com/${config.azureAd.tenantId}`,
      clientSecret: config.azureAd.clientSecret,
    }
  });
}

export function generateToken(user: { id: string; email: string; displayName: string }): string {
  return jwt.sign(
    {
      sub: user.id,
      email: user.email,
      displayName: user.displayName,
    },
    config.jwt.secret,
    { expiresIn: config.jwt.expiresIn as any }
  );
}

export async function registerLocal(email: string, password: string, displayName: string) {
  const normalizedEmail = email.trim().toLowerCase();
  const client = await pool.connect();

  try {
    await client.query('BEGIN');

    // Check existing
    const existing = await client.query('SELECT id FROM users WHERE email = $1', [normalizedEmail]);
    if (existing.rows.length > 0) {
      throw new Error('User with this email already exists');
    }

    // Hash password
    const salt = await bcrypt.genSalt(10);
    const passwordHash = await bcrypt.hash(password, salt);

    // Insert user
    const userRes = await client.query(
      `INSERT INTO users (email, password_hash, display_name, auth_provider)
       VALUES ($1, $2, $3, 'local')
       RETURNING id, email, display_name, created_at`,
      [normalizedEmail, passwordHash, displayName.trim()]
    );
    const user = userRes.rows[0];

    // Create default personal organization
    const orgRes = await client.query(
      `INSERT INTO organizations (name, slug)
       VALUES ($1, $2)
       RETURNING id, name, slug`,
      [`${user.display_name}'s Organization`, `org-${user.id.substring(0, 8)}`]
    );
    const org = orgRes.rows[0];

    // Link user as org admin
    await client.query(
      `INSERT INTO org_members (org_id, user_id, role)
       VALUES ($1, $2, 'admin')`,
      [org.id, user.id]
    );

    // Create default Workspace
    const wsRes = await client.query(
      `INSERT INTO workspaces (org_id, name, description, is_private, owner_id)
       VALUES ($1, 'Default Workspace', 'Personal default workspace', false, $2)
       RETURNING id, name`,
      [org.id, user.id]
    );
    const ws = wsRes.rows[0];

    // Link user as workspace owner
    await client.query(
      `INSERT INTO workspace_members (workspace_id, user_id, role)
       VALUES ($1, $2, 'owner')`,
      [ws.id, user.id]
    );

    await client.query('COMMIT');

    const token = generateToken({
      id: user.id,
      email: user.email,
      displayName: user.display_name,
    });

    return {
      user: {
        id: user.id,
        email: user.email,
        displayName: user.display_name,
        defaultOrgId: org.id,
        defaultWorkspaceId: ws.id,
      },
      token,
    };
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

export async function loginLocal(email: string, password: string) {
  const normalizedEmail = email.trim().toLowerCase();
  const { rows } = await pool.query(
    'SELECT id, email, password_hash, display_name, status FROM users WHERE email = $1',
    [normalizedEmail]
  );

  if (rows.length === 0) {
    throw new Error('Invalid email or password');
  }

  const user = rows[0];
  if (!user.password_hash) {
    throw new Error('This account was created via SSO. Please sign in with Microsoft SSO.');
  }

  const isMatch = await bcrypt.compare(password, user.password_hash);
  if (!isMatch) {
    throw new Error('Invalid email or password');
  }

  const token = generateToken({
    id: user.id,
    email: user.email,
    displayName: user.display_name,
  });

  return {
    user: {
      id: user.id,
      email: user.email,
      displayName: user.display_name,
    },
    token,
  };
}

export async function getUserProfile(userId: string) {
  const userRes = await pool.query(
    'SELECT id, email, display_name, auth_provider, created_at FROM users WHERE id = $1',
    [userId]
  );
  if (userRes.rows.length === 0) {
    throw new Error('User not found');
  }
  const user = userRes.rows[0];

  const orgRes = await pool.query(
    `SELECT o.id, o.name, o.slug, om.role
     FROM organizations o
     JOIN org_members om ON o.id = om.org_id
     WHERE om.user_id = $1`,
    [userId]
  );

  const wsRes = await pool.query(
    `SELECT w.id, w.org_id, w.name, wm.role
     FROM workspaces w
     JOIN workspace_members wm ON w.id = wm.workspace_id
     WHERE wm.user_id = $1`,
    [userId]
  );

  return {
    user,
    organizations: orgRes.rows,
    workspaces: wsRes.rows,
  };
}

// ==================== Microsoft Entra ID SSO ====================

export async function getMicrosoftLoginUrl(): Promise<string> {
  if (!config.azureAd.enabled || !msalClient) {
    throw new Error('Microsoft Azure AD SSO is not configured or disabled on this server.');
  }

  const state = crypto.randomBytes(32).toString('hex');
  const nonce = crypto.randomBytes(16).toString('hex');
  oauthStateCache.set(state, { createdAt: Date.now(), nonce });

  const authCodeUrlParameters = {
    scopes: ['user.read', 'openid', 'profile', 'email'],
    redirectUri: config.azureAd.redirectUri,
    state,
    nonce,
  };

  return await msalClient.getAuthCodeUrl(authCodeUrlParameters);
}

export async function handleMicrosoftCallback(code: string, state: string) {
  if (!config.azureAd.enabled || !msalClient) {
    throw new Error('Microsoft Azure AD SSO is not configured or disabled on this server.');
  }

  // State verification (Anti-CSRF)
  const cachedState = oauthStateCache.get(state);
  if (!cachedState) {
    throw new Error('Invalid or expired OAuth state parameter (potential CSRF).');
  }
  oauthStateCache.delete(state);

  const tokenRequest = {
    code,
    scopes: ['user.read', 'openid', 'profile', 'email'],
    redirectUri: config.azureAd.redirectUri,
  };

  const response = await msalClient.acquireTokenByCode(tokenRequest);
  if (!response || !response.account) {
    throw new Error('Failed to acquire token from Microsoft Entra ID');
  }

  const claims = response.idTokenClaims as any;
  const oid = claims?.oid || response.account.homeAccountId.split('.')[0];
  const email = (claims?.email || claims?.preferred_username || response.account.username || '').toLowerCase();
  const displayName = claims?.name || response.account.name || email.split('@')[0] || 'Microsoft User';

  if (!email || !oid) {
    throw new Error('Microsoft token does not contain a valid email or OID');
  }

  return await provisionOrLinkSsoUser({ oid, email, displayName, provider: 'microsoft' });
}

export async function provisionOrLinkSsoUser(params: {
  oid: string;
  email: string;
  displayName: string;
  provider: string;
}) {
  const { oid, email, displayName, provider } = params;
  const client = await pool.connect();

  try {
    await client.query('BEGIN');

    // 1. Search by provider OID
    let userRes = await client.query('SELECT id, email, display_name FROM users WHERE microsoft_oid = $1', [oid]);
    let user = userRes.rows[0];

    // 2. If not found by OID, search by email to link local account
    if (!user) {
      userRes = await client.query('SELECT id, email, display_name, microsoft_oid FROM users WHERE email = $1', [email]);
      if (userRes.rows.length > 0) {
        user = userRes.rows[0];
        // Link the existing user with microsoft_oid
        await client.query('UPDATE users SET microsoft_oid = $1 WHERE id = $2', [oid, user.id]);
        console.log(`[SSO] Successfully linked existing local account (${email}) with Microsoft OID: ${oid}`);
      }
    }

    // 3. If user does not exist at all, provision new user
    if (!user) {
      const newUserRes = await client.query(
        `INSERT INTO users (email, display_name, auth_provider, microsoft_oid)
         VALUES ($1, $2, $3, $4)
         RETURNING id, email, display_name`,
        [email, displayName, provider, oid]
      );
      user = newUserRes.rows[0];

      // Create default personal org & workspace
      const orgRes = await client.query(
        `INSERT INTO organizations (name, slug)
         VALUES ($1, $2)
         RETURNING id`,
        [`${displayName}'s Organization`, `org-${user.id.substring(0, 8)}`]
      );
      const orgId = orgRes.rows[0].id;

      await client.query('INSERT INTO org_members (org_id, user_id, role) VALUES ($1, $2, $3)', [
        orgId,
        user.id,
        'admin',
      ]);

      const wsRes = await client.query(
        `INSERT INTO workspaces (org_id, name, description, is_private, owner_id)
         VALUES ($1, 'Default Workspace', 'Personal default workspace', false, $2)
         RETURNING id`,
        [orgId, user.id]
      );
      const wsId = wsRes.rows[0].id;

      await client.query('INSERT INTO workspace_members (workspace_id, user_id, role) VALUES ($1, $2, $3)', [
        wsId,
        user.id,
        'owner',
      ]);

      console.log(`[SSO] Successfully provisioned new user via SSO: ${email}`);
    }

    await client.query('COMMIT');

    const token = generateToken({
      id: user.id,
      email: user.email,
      displayName: user.display_name,
    });

    return {
      user: {
        id: user.id,
        email: user.email,
        displayName: user.display_name,
      },
      token,
    };
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}
