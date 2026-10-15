import { Response, NextFunction } from 'express';
import { pool } from '../db';
import { AuthenticatedRequest } from './auth';
import { getUserOrgPermissionContext } from '../modules/roles/roles.service';

export type PermissionAction = 'read' | 'write' | 'delete' | 'manage';

/**
 * Check if a user has the required permission action on a workspace.
 * Roles:
 * - owner: read, write, delete, manage
 * - editor: read, write
 * - viewer: read
 */
export async function canAccessWorkspace(
  userId: string,
  workspaceId: string,
  action: PermissionAction
): Promise<boolean> {
  const { rows } = await pool.query(
    `SELECT wm.role, w.owner_id, w.is_private, om.role as org_role
     FROM workspaces w
     LEFT JOIN workspace_members wm ON w.id = wm.workspace_id AND wm.user_id = $1
     LEFT JOIN org_members om ON w.org_id = om.org_id AND om.user_id = $1
     WHERE w.id = $2`,
    [userId, workspaceId]
  );

  if (rows.length === 0) {
    return false;
  }

  const { role, owner_id, is_private, org_role } = rows[0];

  // Direct workspace owner has full permissions
  if (owner_id === userId) {
    return true;
  }

  // Org admin has manage access unless workspace is strictly private
  if ((org_role === 'admin' || org_role === 'owner') && !is_private) {
    return true;
  }

  // Explicit workspace member role
  if (role === 'owner') {
    return true;
  }
  if (role === 'editor' && (action === 'read' || action === 'write')) {
    return true;
  }
  if (role === 'viewer' && action === 'read') {
    return true;
  }

  return false;
}

/**
 * Check if a user has the required permission action on a notebook.
 */
export async function canAccessNotebook(
  userId: string,
  notebookId: string,
  action: PermissionAction
): Promise<boolean> {
  const { rows } = await pool.query(
    `SELECT n.id, n.workspace_id, n.owner_id
     FROM notebooks n
     WHERE n.id = $1`,
    [notebookId]
  );

  if (rows.length === 0) {
    return false;
  }

  const notebook = rows[0];
  if (notebook.owner_id === userId) {
    return true;
  }

  return await canAccessWorkspace(userId, notebook.workspace_id, action);
}

/**
 * Check if a user has the required permission action on a note.
 * Resolves:
 * 1. Direct note ownership -> full permissions
 * 2. Note-level permissions (note_permissions)
 * 3. Parent workspace & notebook membership
 */
export async function canAccessNote(
  userId: string,
  noteId: string,
  action: PermissionAction
): Promise<boolean> {
  // 1. Fetch note and its notebook / workspace
  const noteRes = await pool.query(
    `SELECT n.id, n.owner_id, n.notebook_id, nb.workspace_id, n.is_trashed
     FROM notes n
     JOIN notebooks nb ON n.notebook_id = nb.id
     WHERE n.id = $1`,
    [noteId]
  );

  if (noteRes.rows.length === 0) {
    return false;
  }

  const note = noteRes.rows[0];

  // Note owner has full permissions
  if (note.owner_id === userId) {
    return true;
  }

  // 2. Check note-level explicit permissions (note_permissions table)
  const permRes = await pool.query(
    `SELECT np.role 
     FROM note_permissions np
     WHERE np.note_id = $1 AND (
       np.user_id = $2 OR 
       np.dept_id IN (SELECT dept_id FROM org_members WHERE user_id = $2 AND dept_id IS NOT NULL)
     )`,
    [noteId, userId]
  );

  if (permRes.rows.length > 0) {
    const roles = permRes.rows.map((r: any) => r.role);
    if (roles.includes('editor')) {
      return true;
    }
    if (roles.includes('viewer')) {
      return action === 'read';
    }
  }

  // 3. Fallback to Workspace level permissions
  return await canAccessWorkspace(userId, note.workspace_id, action);
}

/**
 * Check if user is an administrator for an organization.
 */
export async function isUserAdmin(userId: string, orgId?: string): Promise<boolean> {
  let query = `
    SELECT om.role, rp.permission_key
    FROM org_members om
    LEFT JOIN role_permissions rp ON om.role_id = rp.role_id
    WHERE om.user_id = $1
  `;
  const params: any[] = [userId];
  if (orgId) {
    query += ' AND om.org_id = $2';
    params.push(orgId);
  }

  const { rows } = await pool.query(query, params);
  if (rows.length === 0) return false;

  return rows.some(
    (r: any) =>
      r.role === 'owner' ||
      r.role === 'admin' ||
      r.permission_key === 'roles.manage' ||
      r.permission_key === 'download_policy.manage'
  );
}

/**
 * Check if user is an administrator for a note's organization.
 */
export async function isUserAdminForNote(userId: string, noteId: string): Promise<boolean> {
  const { rows } = await pool.query(
    `SELECT w.org_id
     FROM notes n
     JOIN notebooks nb ON n.notebook_id = nb.id
     JOIN workspaces w ON nb.workspace_id = w.id
     WHERE n.id = $1`,
    [noteId]
  );

  if (rows.length === 0) return false;
  return await isUserAdmin(userId, rows[0].org_id);
}

/**
 * Check if user is an administrator for an attachment's organization.
 */
export async function isUserAdminForAttachment(userId: string, attachmentId: string): Promise<boolean> {
  const { rows } = await pool.query(
    `SELECT coalesce(w.org_id, om.org_id) as org_id
     FROM attachments a
     LEFT JOIN notes n ON a.note_id = n.id
     LEFT JOIN notebooks nb ON n.notebook_id = nb.id
     LEFT JOIN workspaces w ON nb.workspace_id = w.id
     LEFT JOIN org_members om ON a.created_by = om.user_id
     WHERE a.id = $1`,
    [attachmentId]
  );

  if (rows.length === 0 || !rows[0].org_id) return false;
  return await isUserAdmin(userId, rows[0].org_id);
}

/**
 * Middleware ensuring current authenticated user has a specific organization permission key.
 */
export function requirePermission(permissionKey: string) {
  return async (req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> => {
    if (!req.user) {
      res.status(401).json({ error: 'Authentication required' });
      return;
    }

    const requestedOrgId = (req.headers['x-org-id'] as string) || (req.query.orgId as string);

    try {
      const permCtx = await getUserOrgPermissionContext(req.user.id, requestedOrgId);
      if (!permCtx.hasPermission(permissionKey)) {
        res.status(403).json({
          error: `操作权限不足：执行此操作需要 "${permissionKey}" 治理权限。`,
          requiredPermission: permissionKey,
        });
        return;
      }

      (req as any).orgId = permCtx.orgId;
      (req as any).permContext = permCtx;
      next();
    } catch (err: any) {
      const status = err.status || 403;
      res.status(status).json({ error: err.message || 'Forbidden' });
    }
  };
}

/**
 * Middleware ensuring current authenticated user has AT LEAST ONE of the specified permission keys.
 */
export function requireAnyPermission(permissionKeys: string[]) {
  return async (req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> => {
    if (!req.user) {
      res.status(401).json({ error: 'Authentication required' });
      return;
    }

    const requestedOrgId = (req.headers['x-org-id'] as string) || (req.query.orgId as string);

    try {
      const permCtx = await getUserOrgPermissionContext(req.user.id, requestedOrgId);
      const hasAny = permissionKeys.some((key) => permCtx.hasPermission(key));
      if (!hasAny) {
        res.status(403).json({
          error: `操作权限不足：执行此操作需要具备以下任一权限 [${permissionKeys.join(', ')}]。`,
          requiredPermissions: permissionKeys,
        });
        return;
      }

      (req as any).orgId = permCtx.orgId;
      (req as any).permContext = permCtx;
      next();
    } catch (err: any) {
      const status = err.status || 403;
      res.status(status).json({ error: err.message || 'Forbidden' });
    }
  };
}
