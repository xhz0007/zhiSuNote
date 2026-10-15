import { Router } from 'express';
import { requireAuth } from '../../middleware/auth';
import { requirePermission, requireAnyPermission } from '../../middleware/permission';
import {
  listMembers,
  updateMemberStatus,
  updateMemberRole,
  inviteMember,
  removeMember,
  listWorkspaces,
  listAuditLogs,
  getStorageUsage,
  listDownloadResources,
  updateDownloadPolicy,
  listDownloadLogs,
  listSystemAuditLogs,
  getGovernanceSettings,
  updateGovernanceSettings,
  purgeExpiredTrash,
} from './admin.controller';

export const adminRouter = Router();

// Member governance
adminRouter.get('/members', requireAuth, requirePermission('members.manage'), listMembers);
adminRouter.post('/members/invite', requireAuth, requirePermission('members.manage'), inviteMember);
adminRouter.patch('/members/:id/status', requireAuth, requirePermission('members.manage'), updateMemberStatus);
adminRouter.patch('/members/:id/role', requireAuth, requirePermission('members.manage'), updateMemberRole);
adminRouter.delete('/members/:id', requireAuth, requirePermission('members.manage'), removeMember);
adminRouter.get('/workspaces', requireAuth, requireAnyPermission(['members.manage', 'roles.manage']), listWorkspaces);

// Audit logs
adminRouter.get('/audit-logs', requireAuth, requirePermission('audit.read'), listAuditLogs);
adminRouter.get('/system-logs', requireAuth, requirePermission('audit.read'), listSystemAuditLogs);
adminRouter.get('/downloads/logs', requireAuth, requirePermission('audit.read'), listDownloadLogs);

// Storage governance & retention settings
adminRouter.get('/storage-usage', requireAuth, requirePermission('storage.manage'), getStorageUsage);
adminRouter.get('/governance/settings', requireAuth, requirePermission('storage.manage'), getGovernanceSettings);
adminRouter.patch('/governance/settings', requireAuth, requirePermission('storage.manage'), updateGovernanceSettings);
adminRouter.post('/trash/purge-expired', requireAuth, requirePermission('storage.manage'), purgeExpiredTrash);

// Download governance & controls
adminRouter.get('/downloads/resources', requireAuth, requirePermission('download_policy.manage'), listDownloadResources);
adminRouter.patch('/downloads/resources/:type/:id', requireAuth, requirePermission('download_policy.manage'), updateDownloadPolicy);


