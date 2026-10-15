import fs from 'fs';
import { Request, Response } from 'express';
import { AuthenticatedRequest } from '../../middleware/auth';
import * as brandingService from './branding.service';

function handleError(err: any, res: Response) {
  if (err.name === 'ForbiddenError') {
    return res.status(403).json({ error: err.message });
  }
  if (err.name === 'NotFoundError') {
    return res.status(404).json({ error: err.message });
  }
  console.error('[BrandingController] Error:', err);
  return res.status(400).json({ error: err.message || 'Operation failed' });
}

export async function getBranding(req: AuthenticatedRequest, res: Response) {
  try {
    const userId = req.user?.id;
    const requestedOrgId = req.query.orgId as string | undefined;
    const result = await brandingService.getEffectiveBranding(userId, requestedOrgId);
    return res.status(200).json(result);
  } catch (err) {
    return handleError(err, res);
  }
}

export async function updateBranding(req: AuthenticatedRequest, res: Response) {
  try {
    const userId = req.user?.id;
    if (!userId) {
      return res.status(401).json({ error: 'Authentication required' });
    }

    const { brandName, orgId } = req.body;
    const result = await brandingService.updateBrandName(userId, brandName, orgId);
    return res.status(200).json(result);
  } catch (err) {
    return handleError(err, res);
  }
}

export async function uploadLogo(req: AuthenticatedRequest, res: Response) {
  try {
    const userId = req.user?.id;
    if (!userId) {
      return res.status(401).json({ error: 'Authentication required' });
    }

    const file = req.file;
    if (!file) {
      return res.status(400).json({ error: 'No logo file provided in "file" field.' });
    }

    const orgId = req.body.orgId as string | undefined;
    const result = await brandingService.uploadBrandLogo(userId, file, orgId);
    return res.status(200).json(result);
  } catch (err) {
    return handleError(err, res);
  }
}

export async function deleteLogo(req: AuthenticatedRequest, res: Response) {
  try {
    const userId = req.user?.id;
    if (!userId) {
      return res.status(401).json({ error: 'Authentication required' });
    }

    const orgId = req.query.orgId as string | undefined;
    const result = await brandingService.deleteBrandLogo(userId, orgId);
    return res.status(200).json(result);
  } catch (err) {
    return handleError(err, res);
  }
}

export async function serveLogo(req: Request, res: Response) {
  try {
    const orgId = String(req.params.orgId);
    if (!orgId) {
      return res.status(400).json({ error: 'Organization ID is required' });
    }

    const logoInfo = brandingService.getBrandLogoFile(orgId);
    if (!logoInfo || !fs.existsSync(logoInfo.filePath)) {
      return res.status(404).json({ error: 'Logo not found' });
    }

    res.setHeader('Content-Type', logoInfo.mimeType);
    res.setHeader('Cache-Control', 'public, max-age=86400, must-revalidate');
    const stream = fs.createReadStream(logoInfo.filePath);
    return stream.pipe(res);
  } catch (err: any) {
    console.error('[BrandingController] Serve logo error:', err);
    return res.status(500).json({ error: 'Failed to serve logo' });
  }
}
