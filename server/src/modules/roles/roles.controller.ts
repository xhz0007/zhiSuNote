import { Response } from 'express';
import { AuthenticatedRequest } from '../../middleware/auth';
import * as rolesService from './roles.service';

export async function listRoles(req: AuthenticatedRequest, res: Response): Promise<void> {
  try {
    const roles = await rolesService.listRoles(req.user!.id, (req as any).orgId);
    res.json(roles);
  } catch (err: any) {
    const status = err.status || 500;
    res.status(status).json({ error: err.message });
  }
}

export async function getRole(req: AuthenticatedRequest, res: Response): Promise<void> {
  try {
    const roleId = String(req.params.id);
    const role = await rolesService.getRole(req.user!.id, roleId, (req as any).orgId);
    res.json(role);
  } catch (err: any) {
    const status = err.status || (err.name === 'NotFoundError' ? 404 : 500);
    res.status(status).json({ error: err.message });
  }
}

export async function createRole(req: AuthenticatedRequest, res: Response): Promise<void> {
  try {
    const newRole = await rolesService.createRole(req.user!.id, req.body, (req as any).orgId);
    res.status(201).json(newRole);
  } catch (err: any) {
    const status = err.status || (err.name === 'BadRequestError' ? 400 : 500);
    res.status(status).json({ error: err.message });
  }
}

export async function updateRole(req: AuthenticatedRequest, res: Response): Promise<void> {
  try {
    const roleId = String(req.params.id);
    const updated = await rolesService.updateRole(
      req.user!.id,
      roleId,
      req.body,
      (req as any).orgId
    );
    res.json(updated);
  } catch (err: any) {
    const status = err.status || (err.name === 'BadRequestError' ? 400 : err.name === 'NotFoundError' ? 404 : 500);
    res.status(status).json({ error: err.message });
  }
}

export async function updateRolePermissions(req: AuthenticatedRequest, res: Response): Promise<void> {
  try {
    const roleId = String(req.params.id);
    const permissions = Array.isArray(req.body.permissions) ? req.body.permissions : [];
    const updated = await rolesService.updateRolePermissions(
      req.user!.id,
      roleId,
      permissions,
      (req as any).orgId
    );
    res.json(updated);
  } catch (err: any) {
    const status = err.status || (err.name === 'ForbiddenError' ? 403 : err.name === 'NotFoundError' ? 404 : 500);
    res.status(status).json({ error: err.message });
  }
}

export async function deleteRole(req: AuthenticatedRequest, res: Response): Promise<void> {
  try {
    const roleId = String(req.params.id);
    const result = await rolesService.deleteRole(req.user!.id, roleId, (req as any).orgId);
    res.json(result);
  } catch (err: any) {
    const status = err.status || (err.name === 'BadRequestError' ? 400 : err.name === 'ForbiddenError' ? 403 : 500);
    res.status(status).json({ error: err.message });
  }
}

export async function getPermissionCatalog(_req: AuthenticatedRequest, res: Response): Promise<void> {
  try {
    const catalog = rolesService.getPermissionCatalog();
    res.json(catalog);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
}
