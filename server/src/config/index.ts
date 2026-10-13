import dotenv from 'dotenv';
import path from 'path';

// Load .env from root or server
dotenv.config({ path: path.resolve(__dirname, '../../../.env') });
dotenv.config(); // fallback

export const config = {
  port: parseInt(process.env.PORT || '3000', 10),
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
    dir: process.env.STORAGE_DIR || path.resolve(process.cwd(), 'data/storage'),
    maxUploadSizeMb: parseInt(process.env.MAX_UPLOAD_SIZE_MB || '50', 10),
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
