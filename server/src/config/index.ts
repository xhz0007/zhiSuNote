import dotenv from 'dotenv';
import fs from 'fs';
import os from 'os';
import path from 'path';

function readPackageVersion(): string {
  try {
    const pkgPath = path.resolve(__dirname, '../../package.json');
    const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
    return typeof pkg.version === 'string' && pkg.version ? pkg.version : '0.0.0';
  } catch {
    return '0.0.0';
  }
}

// Load .env from the repository root or server directory regardless of the
// current working directory (important on Windows where users may launch the
// server from a shortcut or a different drive).
const envCandidates = [
  path.resolve(process.cwd(), '.env'),
  path.resolve(process.cwd(), 'server/.env'),
  path.resolve(__dirname, '../../../.env'),
  path.resolve(__dirname, '../../.env'),
];
for (const envPath of new Set(envCandidates)) {
  dotenv.config({ path: envPath, override: false });
}

function resolveStorageDir(rawValue: string | undefined): string {
  const value = (rawValue || '').trim();
  if (!value) {
    return path.resolve(process.cwd(), 'data/storage');
  }
  if (value === '~') {
    return os.homedir();
  }
  if (value.startsWith('~/') || value.startsWith('~\\')) {
    return path.resolve(os.homedir(), value.slice(2));
  }
  // Relative paths are resolved by Node against process.cwd() on every OS
  return path.resolve(value);
}

function parseTrustProxy(rawValue: string | undefined): boolean | number | string {
  const value = (rawValue || '').trim();
  if (!value || value === 'false' || value === '0') return false;
  if (value === 'true') return true;
  if (/^\d+$/.test(value)) return Number(value);
  // Express accepts comma-separated subnet / loopback expressions as well
  return value;
}

function parsePositiveInt(rawValue: string | undefined, fallback: number): number {
  const parsed = parseInt(rawValue || '', 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

export const config = {
  appVersion: process.env.APP_VERSION || readPackageVersion(),
  port: parseInt(process.env.PORT || '3000', 10),
  host: process.env.HOST || '0.0.0.0',
  nodeEnv: process.env.NODE_ENV || 'development',
  db: {
    host: process.env.DB_HOST || 'localhost',
    port: parseInt(process.env.DB_PORT || '5432', 10),
    database: process.env.DB_NAME || 'antigravity_notes',
    user: process.env.DB_USER || 'notes_admin',
    password: process.env.DB_PASSWORD || 'notes_dev_pass_secure_123',
    ssl: process.env.DB_SSL === 'true' ? { rejectUnauthorized: false } : false,
  },
  jwt: {
    secret: process.env.JWT_SECRET || 'super_secret_jwt_signing_key_replace_in_production_min32chars',
    expiresIn: process.env.JWT_EXPIRES_IN || '7d',
  },
  storage: {
    dir: resolveStorageDir(process.env.STORAGE_DIR),
    maxUploadSizeMb: parseInt(process.env.MAX_UPLOAD_SIZE_MB || '50', 10),
  },
  security: {
    // Only enable behind a trusted reverse proxy (Nginx / Ingress), otherwise clients could spoof X-Forwarded-For
    trustProxy: parseTrustProxy(process.env.TRUST_PROXY),
    authRateLimit: {
      windowMs: parsePositiveInt(process.env.AUTH_RATE_LIMIT_WINDOW_MS, 15 * 60 * 1000),
      max: parsePositiveInt(process.env.AUTH_RATE_LIMIT_MAX, 30),
    },
  },
  azureAd: {
    clientId: process.env.AZURE_AD_CLIENT_ID || '',
    clientSecret: process.env.AZURE_AD_CLIENT_SECRET || '',
    tenantId: process.env.AZURE_AD_TENANT_ID || 'common',
    redirectUri: process.env.AZURE_AD_REDIRECT_URI || 'http://localhost:3000/api/auth/microsoft/callback',
    enabled: Boolean(process.env.AZURE_AD_CLIENT_ID && process.env.AZURE_AD_CLIENT_SECRET),
  },
  ai: {
    defaultProvider: process.env.AI_DEFAULT_PROVIDER || 'local',
    local: {
      endpoint: process.env.AI_LOCAL_ENDPOINT || 'http://localhost:11434/v1',
      model: process.env.AI_LOCAL_MODEL || 'llama3.2',
    },
    cloud: {
      endpoint: process.env.AI_CLOUD_ENDPOINT || 'https://api.openai.com/v1',
      apiKey: process.env.AI_CLOUD_API_KEY || '',
      model: process.env.AI_CLOUD_MODEL || 'gpt-4o-mini',
    },
    timeoutMs: parseInt(process.env.AI_TIMEOUT_MS || '15000', 10),
    rateLimitPerMinute: parseInt(process.env.AI_RATE_LIMIT_PER_MINUTE || '20', 10),
  },
};
