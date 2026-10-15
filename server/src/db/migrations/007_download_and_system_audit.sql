-- Migration 007: Download Control, Download Logs, and System Audit Logs

-- 1. Add download controls to attachments
ALTER TABLE attachments
ADD COLUMN IF NOT EXISTS allow_download BOOLEAN NOT NULL DEFAULT true;

-- 2. Add download controls to notes
ALTER TABLE notes
ADD COLUMN IF NOT EXISTS allow_download BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN IF NOT EXISTS max_downloads INT DEFAULT NULL,
ADD COLUMN IF NOT EXISTS download_count INT NOT NULL DEFAULT 0;

-- 3. Create download_logs table for audit trail
CREATE TABLE IF NOT EXISTS download_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID REFERENCES users(id) ON DELETE SET NULL,
    user_email VARCHAR(255),
    user_name VARCHAR(255),
    note_id UUID REFERENCES notes(id) ON DELETE SET NULL,
    attachment_id UUID REFERENCES attachments(id) ON DELETE SET NULL,
    resource_type VARCHAR(50) NOT NULL, -- 'attachment', 'note_markdown', 'note_zip'
    resource_name VARCHAR(255) NOT NULL,
    byte_size BIGINT DEFAULT 0,
    ip_address VARCHAR(100),
    status VARCHAR(50) NOT NULL DEFAULT 'success', -- 'success', 'limit_exceeded', 'permission_denied'
    reason TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_download_logs_user ON download_logs(user_id);
CREATE INDEX IF NOT EXISTS idx_download_logs_created ON download_logs(created_at);
CREATE INDEX IF NOT EXISTS idx_download_logs_type ON download_logs(resource_type);

-- 4. Create system_audit_logs table for security & operations
CREATE TABLE IF NOT EXISTS system_audit_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID REFERENCES users(id) ON DELETE SET NULL,
    user_email VARCHAR(255),
    user_name VARCHAR(255),
    action VARCHAR(100) NOT NULL,
    target_type VARCHAR(50),
    target_id VARCHAR(100),
    details JSONB DEFAULT '{}'::jsonb,
    ip_address VARCHAR(100),
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_sys_audit_user ON system_audit_logs(user_id);
CREATE INDEX IF NOT EXISTS idx_sys_audit_action ON system_audit_logs(action);
CREATE INDEX IF NOT EXISTS idx_sys_audit_created ON system_audit_logs(created_at);
