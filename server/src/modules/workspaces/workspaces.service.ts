import { pool } from '../../db';
import { ForbiddenError, NotFoundError } from '../notes/notes.service';

export async function listUserWorkspaces(userId: string) {
  const { rows } = await pool.query(
    `SELECT w.id, w.name, w.description, w.is_private as "isPrivate", wm.role, w.org_id as "orgId",
            o.name as "orgName", w.created_at as "createdAt",
            (SELECT count(*)::int FROM notebooks nb WHERE nb.workspace_id = w.id) as "notebookCount",
            (SELECT count(*)::int FROM notes n JOIN notebooks nb ON n.notebook_id = nb.id WHERE nb.workspace_id = w.id AND n.is_trashed = false) as "noteCount"
     FROM workspaces w
     JOIN workspace_members wm ON w.id = wm.workspace_id
     JOIN organizations o ON w.org_id = o.id
     WHERE wm.user_id = $1
     ORDER BY w.created_at ASC`,
    [userId]
  );
  return rows;
}

export async function createWorkspace(
  userId: string,
  data: { name: string; description?: string; isPrivate?: boolean; orgId?: string }
) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    // Find user's org if not specified
    let targetOrgId = data.orgId;
    if (!targetOrgId) {
      const orgRes = await client.query('SELECT org_id FROM org_members WHERE user_id = $1 LIMIT 1', [userId]);
      if (orgRes.rows.length === 0) {
        throw new ForbiddenError('User does not belong to any organization.');
      }
      targetOrgId = orgRes.rows[0].org_id;
    }

    const { rows } = await client.query(
      `INSERT INTO workspaces (org_id, name, description, is_private, owner_id)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING id, org_id as "orgId", name, description, is_private as "isPrivate", owner_id as "ownerId", created_at as "createdAt"`,
      [targetOrgId, data.name, data.description || '', data.isPrivate || false, userId]
    );
    const workspace = rows[0];

    // Add user as owner in workspace_members
    await client.query(
      'INSERT INTO workspace_members (workspace_id, user_id, role) VALUES ($1, $2, $3)',
      [workspace.id, userId, 'owner']
    );

    await client.query('COMMIT');
    return workspace;
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

export async function updateWorkspace(
  userId: string,
  workspaceId: string,
  data: { name?: string; description?: string }
) {
  const memberCheck = await pool.query(
    'SELECT role FROM workspace_members WHERE workspace_id = $1 AND user_id = $2',
    [workspaceId, userId]
  );
  if (memberCheck.rows.length === 0 || !['owner', 'admin'].includes(memberCheck.rows[0].role)) {
    throw new ForbiddenError('Only workspace owner or admin can update workspace details.');
  }

  const fields: string[] = [];
  const values: any[] = [];
  let idx = 1;

  if (data.name !== undefined) {
    fields.push(`name = $${idx++}`);
    values.push(data.name);
  }
  if (data.description !== undefined) {
    fields.push(`description = $${idx++}`);
    values.push(data.description);
  }

  if (fields.length === 0) {
    const { rows } = await pool.query('SELECT * FROM workspaces WHERE id = $1', [workspaceId]);
    return rows[0];
  }

  fields.push('updated_at = CURRENT_TIMESTAMP');
  values.push(workspaceId);

  const { rows } = await pool.query(
    `UPDATE workspaces SET ${fields.join(', ')} WHERE id = $${idx} RETURNING id, org_id as "orgId", name, description, is_private as "isPrivate", updated_at as "updatedAt"`,
    values
  );

  return rows[0];
}
