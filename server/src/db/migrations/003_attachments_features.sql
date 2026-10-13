-- 003_attachments_features.sql: Add download tracking to attachments

ALTER TABLE attachments 
ADD COLUMN IF NOT EXISTS download_count INT NOT NULL DEFAULT 0,
ADD COLUMN IF NOT EXISTS max_downloads INT DEFAULT NULL;
