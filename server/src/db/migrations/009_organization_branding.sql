-- 009_organization_branding.sql: Enterprise White-Label Branding Support

ALTER TABLE organizations
  ADD COLUMN IF NOT EXISTS brand_name VARCHAR(100),
  ADD COLUMN IF NOT EXISTS brand_logo_url TEXT,
  ADD COLUMN IF NOT EXISTS brand_logo_updated_at TIMESTAMPTZ;
