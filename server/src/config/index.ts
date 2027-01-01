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

export const DEFAULT_JWT_SECRET = 'super_secret_jwt_signing_key_replace_in_production_min32chars';
export const DEFAULT_DB_PASSWORD = 'notes_dev_pass_secure_123';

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

function parseStringList(rawValue: string | undefined): string[] {
  return (rawValue || '')
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);
}

function normalizeLogFormat(rawValue: string | undefined, isProduction: boolean): 'json' | 'pretty' {
  const value = (rawValue || '').trim().toLowerCase();
  if (value === 'json' || value === 'pretty') return value;
  return isProduction ? 'json' : 'pretty';
}

const NODE_ENV = process.env.NODE_ENV || 'development';
const IS_PRODUCTION = NODE_ENV === 'production';

export const config = {
  appVersion: process.env.APP_VERSION || readPackageVersion(),
  port: parseInt(process.env.PORT || '3000', 10),
  host: process.env.HOST || '0.0.0.0',
  nodeEnv: NODE_ENV,
  isProduction: IS_PRODUCTION,
  log: {
    level: (process.env.LOG_LEVEL || (IS_PRODUCTION ? 'info' : 'debug')).toLowerCase(),
    format: normalizeLogFormat(process.env.LOG_FORMAT, IS_PRODUCTION),
  },
  http: {
    /** Upper bound for a single API request before the server answers 503. */
    requestTimeoutMs: parsePositiveInt(process.env.REQUEST_TIMEOUT_MS, 120_000),
    /** Node keep-alive timeout; kept above Nginx's upstream keepalive (60s). */
    keepAliveTimeoutMs: parsePositiveInt(process.env.KEEP_ALIVE_TIMEOUT_MS, 65_000),
    /** Hard cap for receiving a complete request (uploads included). */
    serverRequestTimeoutMs: parsePositiveInt(process.env.SERVER_REQUEST_TIMEOUT_MS, 300_000),
  },
  db: {
    host: process.env.DB_HOST || 'localhost',
    port: parseInt(process.env.DB_PORT || '5432', 10),
    database: process.env.DB_NAME || 'antigravity_notes',
    user: process.env.DB_USER || 'notes_admin',
    password: process.env.DB_PASSWORD || 'notes_dev_pass_secure_123',
    ssl: process.env.DB_SSL === 'true' ? { rejectUnauthorized: false } : false,
    poolMax: parsePositiveInt(process.env.DB_POOL_MAX, 20),
    idleTimeoutMs: parsePositiveInt(process.env.DB_POOL_IDLE_TIMEOUT_MS, 30_000),
    connectionTimeoutMs: parsePositiveInt(process.env.DB_CONNECTION_TIMEOUT_MS, 5_000),
    statementTimeoutMs: parsePositiveInt(process.env.DB_STATEMENT_TIMEOUT_MS, 60_000),
  },
  jwt: {
    secret: process.env.JWT_SECRET || DEFAULT_JWT_SECRET,
    expiresIn: process.env.JWT_EXPIRES_IN || '7d',
    issuer: 'zhisu',
    audience: 'zhisu-api',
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
    apiRateLimit: {
      windowMs: parsePositiveInt(process.env.API_RATE_LIMIT_WINDOW_MS, 60 * 1000),
      max: parsePositiveInt(process.env.API_RATE_LIMIT_MAX, 1200),
    },
    /**
     * Comma separated list of allowed browser origins. Empty means same-origin
     * only in production, and the local Vite dev server origins in development.
     */
    corsOrigins: parseStringList(process.env.CORS_ORIGINS),
    /** Token required to scrape /api/metrics. Empty disables the endpoint. */
    metricsToken: (process.env.METRICS_TOKEN || '').trim(),
    /** Explicit escape hatch for local/docker-compose development only. */
    allowInsecureDefaults: process.env.ALLOW_INSECURE_DEFAULTS === 'true',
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

export interface ConfigIssue {
  level: 'error' | 'warn';
  key: string;
  message: string;
}

/**
 * Startup configuration validation (pure: reads only the provided env map).
 * Production refuses to boot with well-known default secrets unless the
 * operator explicitly opts into insecure defaults for local environments.
 */
export function validateEnv(env: Record<string, string | undefined> = process.env): {
  errors: ConfigIssue[];
  warnings: ConfigIssue[];
} {
  const errors: ConfigIssue[] = [];
  const warnings: ConfigIssue[] = [];
  const isProd = (env.NODE_ENV || 'development') === 'production';
  const allowInsecure = env.ALLOW_INSECURE_DEFAULTS === 'true';

  const port = Number(env.PORT || '3000');
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    errors.push({ level: 'error', key: 'PORT', message: `配置项 PORT 无效: "${env.PORT}"（需为 1-65535 的整数）` });
  }
  const dbPort = Number(env.DB_PORT || '5432');
  if (!Number.isInteger(dbPort) || dbPort < 1 || dbPort > 65535) {
    errors.push({ level: 'error', key: 'DB_PORT', message: `配置项 DB_PORT 无效: "${env.DB_PORT}"（需为 1-65535 的整数）` });
  }

  const logFormat = (env.LOG_FORMAT || '').toLowerCase();
  if (logFormat && logFormat !== 'json' && logFormat !== 'pretty') {
    warnings.push({ level: 'warn', key: 'LOG_FORMAT', message: `LOG_FORMAT="${env.LOG_FORMAT}" 无效，已回退为默认值 (json/pretty)` });
  }
  const logLevel = (env.LOG_LEVEL || '').toLowerCase();
  if (logLevel && !['debug', 'info', 'warn', 'error', 'silent'].includes(logLevel)) {
    warnings.push({ level: 'warn', key: 'LOG_LEVEL', message: `LOG_LEVEL="${env.LOG_LEVEL}" 无效，可用值: debug/info/warn/error/silent` });
  }

  if (isProd) {
    const jwtSecret = env.JWT_SECRET || '';
    const weakJwt = !jwtSecret || jwtSecret === DEFAULT_JWT_SECRET || jwtSecret.length < 32;
    if (weakJwt) {
      const issue: ConfigIssue = {
        level: allowInsecure ? 'warn' : 'error',
        key: 'JWT_SECRET',
        message: allowInsecure
          ? '正在使用不安全的默认 JWT_SECRET（仅限本地开发，ALLOW_INSECURE_DEFAULTS=true）'
          : '生产环境必须设置 JWT_SECRET（至少 32 位随机字符串），不能使用默认值',
      };
      (allowInsecure ? warnings : errors).push(issue);
    }

    const dbPassword = env.DB_PASSWORD || '';
    const weakDbPassword = !dbPassword || dbPassword === DEFAULT_DB_PASSWORD;
    if (weakDbPassword) {
      const issue: ConfigIssue = {
        level: allowInsecure ? 'warn' : 'error',
        key: 'DB_PASSWORD',
        message: allowInsecure
          ? '正在使用不安全的默认 DB_PASSWORD（仅限本地开发，ALLOW_INSECURE_DEFAULTS=true）'
          : '生产环境必须设置强 DB_PASSWORD，不能使用默认密码',
      };
      (allowInsecure ? warnings : errors).push(issue);
    }
  }

  const corsOrigins = parseStringList(env.CORS_ORIGINS);
  if (corsOrigins.includes('*')) {
    warnings.push({ level: 'warn', key: 'CORS_ORIGINS', message: 'CORS_ORIGINS 包含通配符 *，任何网站都可跨域调用 API，请谨慎使用' });
  }

  const expiresIn = env.JWT_EXPIRES_IN || '7d';
  if (!/^\d+[smhd]?$/.test(expiresIn.trim())) {
    warnings.push({ level: 'warn', key: 'JWT_EXPIRES_IN', message: `JWT_EXPIRES_IN="${expiresIn}" 格式可疑，建议使用如 7d / 12h / 30m` });
  }

  const uploadMb = env.MAX_UPLOAD_SIZE_MB;
  if (uploadMb !== undefined && (!/^\d+$/.test(uploadMb) || Number(uploadMb) < 1)) {
    warnings.push({ level: 'warn', key: 'MAX_UPLOAD_SIZE_MB', message: `MAX_UPLOAD_SIZE_MB="${uploadMb}" 无效，已回退为 50` });
  }

  if (Boolean(env.AZURE_AD_CLIENT_ID) !== Boolean(env.AZURE_AD_CLIENT_SECRET)) {
    warnings.push({ level: 'warn', key: 'AZURE_AD_CLIENT_ID', message: 'AZURE_AD_CLIENT_ID 与 AZURE_AD_CLIENT_SECRET 需同时配置，当前 SSO 未启用' });
  }

  if ((env.AI_DEFAULT_PROVIDER || '') === 'cloud' && !env.AI_CLOUD_API_KEY) {
    warnings.push({ level: 'warn', key: 'AI_CLOUD_API_KEY', message: 'AI_DEFAULT_PROVIDER=cloud 但未配置 AI_CLOUD_API_KEY，云端 AI 调用将失败' });
  }

  if (!env.STORAGE_DIR) {
    warnings.push({ level: 'warn', key: 'STORAGE_DIR', message: '未设置 STORAGE_DIR，将使用当前工作目录下的 data/storage' });
  }

  return { errors, warnings };
}
