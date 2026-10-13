import { pool } from '../db';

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
  if (org_role === 'admin' && !is_private) {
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
    if (roles.includes('editor') && (action === 'read' || action === 'write')) {
      return true;
    }
    if (roles.includes('viewer') && action === 'read') {
      return true;
    }
  }

  // 3. Fallback to Workspace level permissions
  return await canAccessWorkspace(userId, note.workspace_id, action);
}
