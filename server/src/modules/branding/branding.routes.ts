import { Router } from 'express';
import multer from 'multer';
import { requireAuth, optionalAuth } from '../../middleware/auth';
import { requirePermission } from '../../middleware/permission';
import {
  getBranding,
  updateBranding,
  uploadLogo,
  deleteLogo,
  serveLogo,
} from './branding.controller';

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 2 * 1024 * 1024, // 2MB limit for brand logo
  },
});

export const brandingRouter = Router();

// Retrieve effective branding for current context (public default fallback if unauthenticated)
brandingRouter.get('/', optionalAuth, getBranding);

// Update brand name (requires branding.manage permission)
brandingRouter.put('/', requireAuth, requirePermission('branding.manage'), updateBranding);

// Upload organization logo (requires branding.manage permission, max 2MB)
brandingRouter.post('/logo', requireAuth, requirePermission('branding.manage'), upload.single('file'), uploadLogo);

// Reset organization logo to default (requires branding.manage permission)
brandingRouter.delete('/logo', requireAuth, requirePermission('branding.manage'), deleteLogo);


// Serve raw logo image file (Public / Direct HTTP GET)
brandingRouter.get('/logo/:orgId', serveLogo);
