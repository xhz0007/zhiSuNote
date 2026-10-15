import { Router } from 'express';
import { requireAuth } from '../../middleware/auth';
import { requirePermission, requireAnyPermission } from '../../middleware/permission';
import {
  listRoles,
  getRole,
  createRole,
  updateRole,
  updateRolePermissions,
  deleteRole,
  getPermissionCatalog,
} from './roles.controller';

export const rolesRouter = Router();

// Permission catalog metadata (accessible to all authenticated users)
rolesRouter.get('/permissions', requireAuth, getPermissionCatalog);

// Roles management endpoints
rolesRouter.get('/roles', requireAuth, requireAnyPermission(['roles.manage', 'members.manage']), listRoles);
rolesRouter.post('/roles', requireAuth, requirePermission('roles.manage'), createRole);
rolesRouter.get('/roles/:id', requireAuth, requireAnyPermission(['roles.manage', 'members.manage']), getRole);
rolesRouter.patch('/roles/:id', requireAuth, requirePermission('roles.manage'), updateRole);
rolesRouter.delete('/roles/:id', requireAuth, requirePermission('roles.manage'), deleteRole);
rolesRouter.put('/roles/:id/permissions', requireAuth, requirePermission('roles.manage'), updateRolePermissions);
