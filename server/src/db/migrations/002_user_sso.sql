-- 002_user_sso.sql: Support Microsoft Entra ID / Azure AD SSO & External Auth Providers

ALTER TABLE users ALTER COLUMN password_hash DROP NOT NULL;

ALTER TABLE users 
ADD COLUMN IF NOT EXISTS microsoft_oid VARCHAR(255) UNIQUE,
ADD COLUMN IF NOT EXISTS auth_provider VARCHAR(50) NOT NULL DEFAULT 'local';

CREATE INDEX IF NOT EXISTS idx_users_microsoft_oid ON users(microsoft_oid);
CREATE INDEX IF NOT EXISTS idx_users_email ON users(email);
