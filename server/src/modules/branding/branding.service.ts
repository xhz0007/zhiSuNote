import fs from 'fs';
import path from 'path';
import { pool } from '../../db';
import { config } from '../../config';
import { ForbiddenError, NotFoundError } from '../notes/notes.service';

export const DEFAULT_BRAND_NAME = '知序';
export const DEFAULT_BRAND_SUBTITLE = '企业知识库';
export const DEFAULT_BRAND_EN_NAME = 'Zhisu';

export interface EffectiveBranding {
  orgId: string | null;
  brandName: string;
  brandLogoUrl: string | null;
  isCustom: boolean;
  updatedAt: string | null;
}

/**
 * Resolve user's organization and verify membership.
 * If requestedOrgId is provided, verifies user belongs to that organization.
 */
export async function getUserOrg(
  userId: string,
  requestedOrgId?: string
): Promise<{ orgId: string; role: string }> {
  let query = `
    SELECT om.org_id, om.role
    FROM org_members om
    WHERE om.user_id = $1
  `;
  const params: any[] = [userId];

  if (requestedOrgId) {
    query += ' AND om.org_id = $2';
    params.push(requestedOrgId);
  }

  query += ' ORDER BY CASE WHEN om.role = \'owner\' THEN 1 WHEN om.role = \'admin\' THEN 2 ELSE 3 END LIMIT 1';

  const { rows } = await pool.query(query, params);
  if (rows.length === 0) {
    throw new ForbiddenError('Access denied: You do not have access to this organization.');
  }

  return { orgId: rows[0].org_id, role: rows[0].role };
}

/**
 * Returns the effective branding for an organization, merging tenant custom settings with factory defaults.
 */
export async function getEffectiveBranding(
  userId?: string,
  requestedOrgId?: string
): Promise<EffectiveBranding> {
  if (!userId) {
    return {
      orgId: null,
      brandName: DEFAULT_BRAND_NAME,
      brandLogoUrl: null,
      isCustom: false,
      updatedAt: null,
    };
  }

  const { orgId } = await getUserOrg(userId, requestedOrgId);

  const { rows } = await pool.query(
    'SELECT id, name, brand_name, brand_logo_url, brand_logo_updated_at FROM organizations WHERE id = $1',
    [orgId]
  );

  if (rows.length === 0) {
    throw new NotFoundError('Organization not found.');
  }

  const org = rows[0];
  const hasCustomName = Boolean(org.brand_name && org.brand_name.trim());
  const hasCustomLogo = Boolean(org.brand_logo_url && org.brand_logo_url.trim());

  return {
    orgId: org.id,
    brandName: hasCustomName ? org.brand_name.trim() : DEFAULT_BRAND_NAME,
    brandLogoUrl: hasCustomLogo ? org.brand_logo_url : null,
    isCustom: hasCustomName || hasCustomLogo,
    updatedAt: org.brand_logo_updated_at ? new Date(org.brand_logo_updated_at).toISOString() : null,
  };
}

import { getUserOrgPermissionContext } from '../roles/roles.service';

/**
 * Updates the organization brand name. (requires branding.manage)
 * If brandName is null, empty string, or undefined, it clears the custom name, reverting to "知序".
 */
export async function updateBrandName(
  userId: string,
  brandName: string | null | undefined,
  requestedOrgId?: string
): Promise<EffectiveBranding> {
  const permCtx = await getUserOrgPermissionContext(userId, requestedOrgId);
  if (!permCtx.hasPermission('branding.manage')) {
    throw new ForbiddenError('Only members with branding.manage permission can modify enterprise branding.');
  }
  const orgId = permCtx.orgId;


  const cleanName = brandName && brandName.trim() ? brandName.trim().slice(0, 100) : null;

  await pool.query(
    `UPDATE organizations
     SET brand_name = $1, updated_at = CURRENT_TIMESTAMP
     WHERE id = $2`,
    [cleanName, orgId]
  );

  return getEffectiveBranding(userId, orgId);
}

/**
 * Uploads an organization custom logo file. (Admin only)
 * Supported formats: png, jpg, jpeg, svg, webp. Max 2MB.
 */
export async function uploadBrandLogo(
  userId: string,
  file: Express.Multer.File,
  requestedOrgId?: string
): Promise<EffectiveBranding> {
  const permCtx = await getUserOrgPermissionContext(userId, requestedOrgId);
  if (!permCtx.hasPermission('branding.manage')) {
    throw new ForbiddenError('Only members with branding.manage permission can upload an enterprise logo.');
  }
  const orgId = permCtx.orgId;

  const allowedMimeTypes: Record<string, string> = {
    'image/png': 'png',
    'image/jpeg': 'jpg',
    'image/jpg': 'jpg',
    'image/svg+xml': 'svg',
    'image/webp': 'webp',
  };

  const ext = allowedMimeTypes[file.mimetype.toLowerCase()];
  if (!ext) {
    throw new Error('Unsupported logo format. Allowed: PNG, JPG, JPEG, SVG, WebP.');
  }

  if (file.size > 2 * 1024 * 1024) {
    throw new Error('Logo file size must be less than 2MB.');
  }

  const brandingDir = path.join(config.storage.dir, 'branding');
  if (!fs.existsSync(brandingDir)) {
    fs.mkdirSync(brandingDir, { recursive: true });
  }

  // Remove existing logo files for this org if any
  const existingFiles = fs.readdirSync(brandingDir).filter((f) => f.startsWith(`${orgId}_logo.`));
  for (const ef of existingFiles) {
    try {
      fs.unlinkSync(path.join(brandingDir, ef));
    } catch {
      // ignore
    }
  }

  const filename = `${orgId}_logo.${ext}`;
  const targetPath = path.join(brandingDir, filename);
  fs.writeFileSync(targetPath, file.buffer);

  const timestamp = Date.now();
  const logoUrl = `/api/org/branding/logo/${orgId}?t=${timestamp}`;

  await pool.query(
    `UPDATE organizations
     SET brand_logo_url = $1, brand_logo_updated_at = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP
     WHERE id = $2`,
    [logoUrl, orgId]
  );

  return getEffectiveBranding(userId, orgId);
}

/**
 * Resets the organization logo to the default SVG mark. (requires branding.manage)
 */
export async function deleteBrandLogo(
  userId: string,
  requestedOrgId?: string
): Promise<EffectiveBranding> {
  const permCtx = await getUserOrgPermissionContext(userId, requestedOrgId);
  if (!permCtx.hasPermission('branding.manage')) {
    throw new ForbiddenError('Only members with branding.manage permission can reset the enterprise logo.');
  }
  const orgId = permCtx.orgId;

  const brandingDir = path.join(config.storage.dir, 'branding');
  if (fs.existsSync(brandingDir)) {
    const existingFiles = fs.readdirSync(brandingDir).filter((f) => f.startsWith(`${orgId}_logo.`));
    for (const ef of existingFiles) {
      try {
        fs.unlinkSync(path.join(brandingDir, ef));
      } catch {
        // ignore
      }
    }
  }

  await pool.query(
    `UPDATE organizations
     SET brand_logo_url = NULL, brand_logo_updated_at = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP
     WHERE id = $1`,
    [orgId]
  );

  return getEffectiveBranding(userId, orgId);
}

/**
 * Retrieves the logo file for a given organization ID on disk.
 */
export function getBrandLogoFile(orgId: string): { filePath: string; mimeType: string } | null {
  const brandingDir = path.join(config.storage.dir, 'branding');
  if (!fs.existsSync(brandingDir)) {
    return null;
  }

  const mimeMap: Record<string, string> = {
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.svg': 'image/svg+xml',
    '.webp': 'image/webp',
  };

  const files = fs.readdirSync(brandingDir).filter((f) => f.startsWith(`${orgId}_logo.`));
  if (files.length === 0) {
    return null;
  }

  const filePath = path.join(brandingDir, files[0]);
  const ext = path.extname(files[0]).toLowerCase();
  const mimeType = mimeMap[ext] || 'application/octet-stream';

  return { filePath, mimeType };
}
