-- Migration 011: Enterprise AI Providers Configuration & Web Clipper Support

-- 1. Organization AI Provider Configuration Table
CREATE TABLE IF NOT EXISTS org_ai_configs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    org_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    provider_type VARCHAR(50) NOT NULL DEFAULT 'local', -- 'local' | 'openai_compatible' | 'azure_openai'
    base_url VARCHAR(500) NOT NULL DEFAULT 'http://localhost:11434/v1',
    api_key_ciphertext TEXT,
    model VARCHAR(150) NOT NULL DEFAULT 'llama3.2',
    enabled BOOLEAN NOT NULL DEFAULT true,
    timeout_ms INT NOT NULL DEFAULT 15000,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT uq_org_ai_configs_org UNIQUE (org_id)
);

CREATE INDEX IF NOT EXISTS idx_org_ai_configs_org ON org_ai_configs(org_id);

-- 2. Add source_url and metadata to notes for Web Clipper
ALTER TABLE notes ADD COLUMN IF NOT EXISTS source_url TEXT;
ALTER TABLE notes ADD COLUMN IF NOT EXISTS metadata JSONB DEFAULT '{}'::jsonb;

-- 3. Grant ai.manage to existing system admin roles if roles table exists
INSERT INTO role_permissions (role_id, permission_key)
SELECT r.id, 'ai.manage'
FROM roles r
WHERE r.is_system = true AND r.name = '管理员'
ON CONFLICT (role_id, permission_key) DO NOTHING;
