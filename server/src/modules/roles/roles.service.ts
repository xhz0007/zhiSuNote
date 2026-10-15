import { PoolClient, Pool } from 'pg';
import { pool } from '../../db';
import { ForbiddenError, NotFoundError } from '../notes/notes.service';
import { recordSystemAuditLog } from '../admin/audit.service';
import {
  PERMISSION_CATALOG,
  PERMISSION_GROUPS,
  ALL_PERMISSION_KEYS,
  SYSTEM_ROLE_ADMIN_PERMISSIONS,
  SYSTEM_ROLE_MEMBER_PERMISSIONS,
  SYSTEM_ROLE_READONLY_PERMISSIONS,
} from './roles.constants';

export class BadRequestError extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.name = 'BadRequestError';
    this.status = status;
  }
}

export interface UserPermissionContext {
  orgId: string;
  memberRole: string; // 'owner' | 'admin' | 'member'
  roleId: string | null;
  roleName: string;
  roleIsSystem: boolean;
  isOwner: boolean;
  permissions: string[];
  hasPermission: (key: string) => boolean;
}

/**
 * Retrieve user permission context for an organization.
 */
export async function getUserOrgPermissionContext(
  userId: string,
  requestedOrgId?: string
): Promise<UserPermissionContext> {
  let query = `
    SELECT om.org_id, om.role as member_role, om.role_id,
           r.name as role_name, r.is_system as role_is_system,
           u.status as user_status
    FROM org_members om
    JOIN users u ON om.user_id = u.id
    LEFT JOIN roles r ON om.role_id = r.id
    WHERE om.user_id = $1
  `;
  const params: any[] = [userId];

  if (requestedOrgId) {
    query += ' AND om.org_id = $2';
    params.push(requestedOrgId);
  }

  query += ` ORDER BY CASE WHEN om.role = 'owner' THEN 1 WHEN om.role = 'admin' THEN 2 ELSE 3 END LIMIT 1`;

  const { rows } = await pool.query(query, params);
  if (rows.length === 0) {
    throw new ForbiddenError('Access denied: You are not a member of this organization.');
  }

  const membership = rows[0];
  if (membership.user_status === 'disabled') {
    throw new ForbiddenError('Access denied: Account is disabled.');
  }

  const orgId = membership.org_id;
  const isOwner = membership.member_role === 'owner';
  let permissions: string[] = [];

  if (isOwner) {
    // Organization Owner inherently possesses all permissions
    permissions = [...ALL_PERMISSION_KEYS];
  } else if (membership.role_id) {
    const permRes = await pool.query(
      'SELECT permission_key FROM role_permissions WHERE role_id = $1',
      [membership.role_id]
    );
    permissions = permRes.rows.map((r: any) => r.permission_key);
  } else if (membership.member_role === 'admin') {
    // Fallback for admin if role_id not linked
    permissions = [...ALL_PERMISSION_KEYS];
  } else {
    // Default member fallback
    permissions = [...SYSTEM_ROLE_MEMBER_PERMISSIONS];
  }

  const permSet = new Set(permissions);

  return {
    orgId,
    memberRole: membership.member_role,
    roleId: membership.role_id || null,
    roleName: membership.role_name || (isOwner ? '所有者' : membership.member_role === 'admin' ? '管理员' : '标准成员'),
    roleIsSystem: membership.role_is_system ?? true,
    isOwner,
    permissions,
    hasPermission: (key: string) => isOwner || permSet.has(key),
  };
}

/**
 * Seed initial system roles for a newly created organization.
 */
export async function seedOrgRoles(
  db: PoolClient | Pool,
  orgId: string
): Promise<{ adminRoleId: string; memberRoleId: string; readonlyRoleId: string }> {
  // 1. 管理员
  let adminRes = await db.query('SELECT id FROM roles WHERE org_id = $1 AND name = $2', [orgId, '管理员']);
  let adminRoleId: string;
  if (adminRes.rows.length === 0) {
    const res = await db.query(
      `INSERT INTO roles (org_id, name, description, is_system)
       VALUES ($1, '管理员', '系统管理员，拥有组织全量治理与配置权限', true)
       RETURNING id`,
      [orgId]
    );
    adminRoleId = res.rows[0].id;
    for (const key of SYSTEM_ROLE_ADMIN_PERMISSIONS) {
      await db.query(
        'INSERT INTO role_permissions (role_id, permission_key) VALUES ($1, $2) ON CONFLICT DO NOTHING',
        [adminRoleId, key]
      );
    }
  } else {
    adminRoleId = adminRes.rows[0].id;
  }

  // 2. 标准成员
  let memberRes = await db.query('SELECT id FROM roles WHERE org_id = $1 AND name = $2', [orgId, '标准成员']);
  let memberRoleId: string;
  if (memberRes.rows.length === 0) {
    const res = await db.query(
      `INSERT INTO roles (org_id, name, description, is_system)
       VALUES ($1, '标准成员', '标准知识库成员，具有笔记与笔记本协作创作能力，无后台治理权限', true)
       RETURNING id`,
      [orgId]
    );
    memberRoleId = res.rows[0].id;
    for (const key of SYSTEM_ROLE_MEMBER_PERMISSIONS) {
      await db.query(
        'INSERT INTO role_permissions (role_id, permission_key) VALUES ($1, $2) ON CONFLICT DO NOTHING',
        [memberRoleId, key]
      );
    }
  } else {
    memberRoleId = memberRes.rows[0].id;
  }

  // 3. 只读成员
  let readonlyRes = await db.query('SELECT id FROM roles WHERE org_id = $1 AND name = $2', [orgId, '只读成员']);
  let readonlyRoleId: string;
  if (readonlyRes.rows.length === 0) {
    const res = await db.query(
      `INSERT INTO roles (org_id, name, description, is_system)
       VALUES ($1, '只读成员', '只读查阅成员，仅具有知识库阅读与导出权限，无法进行创作或管理', true)
       RETURNING id`,
      [orgId]
    );
    readonlyRoleId = res.rows[0].id;
    for (const key of SYSTEM_ROLE_READONLY_PERMISSIONS) {
      await db.query(
        'INSERT INTO role_permissions (role_id, permission_key) VALUES ($1, $2) ON CONFLICT DO NOTHING',
        [readonlyRoleId, key]
      );
    }
  } else {
    readonlyRoleId = readonlyRes.rows[0].id;
  }

  return { adminRoleId, memberRoleId, readonlyRoleId };
}

/**
 * List all roles for the current user's organization with member count and permissions.
 */
export async function listRoles(userId: string, requestedOrgId?: string) {
  const permCtx = await getUserOrgPermissionContext(userId, requestedOrgId);
  const orgId = permCtx.orgId;

  const { rows } = await pool.query(
    `SELECT r.id, r.org_id as "orgId", r.name, r.description, r.is_system as "isSystem",
            r.created_at as "createdAt", r.updated_at as "updatedAt",
            (SELECT count(*)::int FROM org_members om WHERE om.role_id = r.id) as "memberCount",
            coalesce(
              (SELECT json_agg(rp.permission_key ORDER BY rp.permission_key)
               FROM role_permissions rp
               WHERE rp.role_id = r.id),
              '[]'::json
            ) as "permissions"
     FROM roles r
     WHERE r.org_id = $1
     ORDER BY r.is_system DESC, r.created_at ASC`,
    [orgId]
  );

  return rows;
}

/**
 * Get single role details by ID.
 */
export async function getRole(userId: string, roleId: string, requestedOrgId?: string) {
  const permCtx = await getUserOrgPermissionContext(userId, requestedOrgId);
  const orgId = permCtx.orgId;

  const { rows } = await pool.query(
    `SELECT r.id, r.org_id as "orgId", r.name, r.description, r.is_system as "isSystem",
            r.created_at as "createdAt", r.updated_at as "updatedAt",
            (SELECT count(*)::int FROM org_members om WHERE om.role_id = r.id) as "memberCount",
            coalesce(
              (SELECT json_agg(rp.permission_key ORDER BY rp.permission_key)
               FROM role_permissions rp
               WHERE rp.role_id = r.id),
              '[]'::json
            ) as "permissions"
     FROM roles r
     WHERE r.org_id = $1 AND r.id = $2`,
    [orgId, roleId]
  );

  if (rows.length === 0) {
    throw new NotFoundError('Role not found.');
  }

  return rows[0];
}

/**
 * Create a new custom role.
 */
export async function createRole(
  userId: string,
  data: {
    name: string;
    description?: string;
    permissions?: string[];
    copyFromRoleId?: string;
  },
  requestedOrgId?: string
) {
  const permCtx = await getUserOrgPermissionContext(userId, requestedOrgId);
  const orgId = permCtx.orgId;

  const name = (data.name || '').trim();
  if (!name) {
    throw new BadRequestError('角色名称不能为空。');
  }

  // Check name uniqueness in organization
  const nameCheck = await pool.query(
    'SELECT id FROM roles WHERE org_id = $1 AND name = $2',
    [orgId, name]
  );
  if (nameCheck.rows.length > 0) {
    throw new BadRequestError(`角色名称 "${name}" 已存在，请使用其他名称。`);
  }

  // Determine permissions
  let targetPermissions: string[] = [];
  if (data.permissions && Array.isArray(data.permissions)) {
    targetPermissions = data.permissions.filter((p) => ALL_PERMISSION_KEYS.includes(p));
  } else if (data.copyFromRoleId) {
    const copyRes = await pool.query(
      `SELECT rp.permission_key
       FROM role_permissions rp
       JOIN roles r ON rp.role_id = r.id
       WHERE r.id = $1 AND r.org_id = $2`,
      [data.copyFromRoleId, orgId]
    );
    targetPermissions = copyRes.rows.map((r: any) => r.permission_key);
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const roleRes = await client.query(
      `INSERT INTO roles (org_id, name, description, is_system)
       VALUES ($1, $2, $3, false)
       RETURNING id, org_id as "orgId", name, description, is_system as "isSystem", created_at as "createdAt", updated_at as "updatedAt"`,
      [orgId, name, (data.description || '').trim()]
    );
    const newRole = roleRes.rows[0];

    for (const key of targetPermissions) {
      await client.query(
        'INSERT INTO role_permissions (role_id, permission_key) VALUES ($1, $2) ON CONFLICT DO NOTHING',
        [newRole.id, key]
      );
    }

    await client.query('COMMIT');

    await recordSystemAuditLog({
      userId,
      action: 'ROLE_CREATE',
      targetType: 'role',
      targetId: newRole.id,
      details: {
        roleId: newRole.id,
        roleName: newRole.name,
        permissions: targetPermissions,
        orgId,
      },
    });

    return {
      ...newRole,
      memberCount: 0,
      permissions: targetPermissions,
    };
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

/**
 * Update role metadata (name, description). System role name cannot be modified.
 */
export async function updateRole(
  userId: string,
  roleId: string,
  data: { name?: string; description?: string },
  requestedOrgId?: string
) {
  const permCtx = await getUserOrgPermissionContext(userId, requestedOrgId);
  const orgId = permCtx.orgId;

  const currentRole = await getRole(userId, roleId, requestedOrgId);

  let newName = currentRole.name;
  if (data.name !== undefined) {
    const trimmed = data.name.trim();
    if (!trimmed) {
      throw new BadRequestError('角色名称不能为空。');
    }
    if (currentRole.isSystem && trimmed !== currentRole.name) {
      throw new BadRequestError('系统预置角色名称不可修改。');
    }
    if (trimmed !== currentRole.name) {
      const dupCheck = await pool.query(
        'SELECT id FROM roles WHERE org_id = $1 AND name = $2 AND id != $3',
        [orgId, trimmed, roleId]
      );
      if (dupCheck.rows.length > 0) {
        throw new BadRequestError(`角色名称 "${trimmed}" 已存在。`);
      }
      newName = trimmed;
    }
  }

  const newDescription = data.description !== undefined ? data.description.trim() : currentRole.description;

  const { rows } = await pool.query(
    `UPDATE roles
     SET name = $1, description = $2, updated_at = CURRENT_TIMESTAMP
     WHERE id = $3 AND org_id = $4
     RETURNING id, org_id as "orgId", name, description, is_system as "isSystem", created_at as "createdAt", updated_at as "updatedAt"`,
    [newName, newDescription, roleId, orgId]
  );

  const updatedRole = rows[0];

  await recordSystemAuditLog({
    userId,
    action: 'ROLE_UPDATE',
    targetType: 'role',
    targetId: roleId,
    details: {
      roleId,
      oldName: currentRole.name,
      newName,
      description: newDescription,
      orgId,
    },
  });

  return {
    ...updatedRole,
    memberCount: currentRole.memberCount,
    permissions: currentRole.permissions,
  };
}

/**
 * Update role permissions.
 * Safety Boundary: Prevent removing 'roles.manage' if no other active member possesses roles.manage or owner.
 */
export async function updateRolePermissions(
  userId: string,
  roleId: string,
  permissions: string[],
  requestedOrgId?: string
) {
  const permCtx = await getUserOrgPermissionContext(userId, requestedOrgId);
  const orgId = permCtx.orgId;

  const currentRole = await getRole(userId, roleId, requestedOrgId);
  const curPermissions: string[] = currentRole.permissions || [];

  // Filter valid permission keys
  const validPermissions = Array.from(new Set(permissions.filter((p) => ALL_PERMISSION_KEYS.includes(p))));

  // Safety rule: If role currently has 'roles.manage' and new permissions omit it:
  if (curPermissions.includes('roles.manage') && !validPermissions.includes('roles.manage')) {
    // Check if there are other active members in the org with roles.manage or owner
    const otherAdminMembersRes = await pool.query(
      `SELECT count(om.id)::int as count
       FROM org_members om
       JOIN users u ON om.user_id = u.id
       JOIN role_permissions rp ON om.role_id = rp.role_id
       WHERE om.org_id = $1 
         AND u.status = 'active'
         AND rp.permission_key = 'roles.manage'
         AND om.role_id != $2`,
      [orgId, roleId]
    );
    const ownerRes = await pool.query(
      `SELECT count(om.id)::int as count
       FROM org_members om
       JOIN users u ON om.user_id = u.id
       WHERE om.org_id = $1 AND u.status = 'active' AND om.role = 'owner'`,
      [orgId]
    );

    const otherAdmins = (otherAdminMembersRes.rows[0]?.count || 0) + (ownerRes.rows[0]?.count || 0);
    if (otherAdmins === 0) {
      throw new ForbiddenError(
        '安全策略限制：无法移除该角色的管理权限。组织内必须至少保留一个具有角色治理权限的角色与活跃成员。'
      );
    }
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    await client.query('DELETE FROM role_permissions WHERE role_id = $1', [roleId]);

    for (const key of validPermissions) {
      await client.query(
        'INSERT INTO role_permissions (role_id, permission_key) VALUES ($1, $2) ON CONFLICT DO NOTHING',
        [roleId, key]
      );
    }

    await client.query(
      'UPDATE roles SET updated_at = CURRENT_TIMESTAMP WHERE id = $1',
      [roleId]
    );

    await client.query('COMMIT');

    await recordSystemAuditLog({
      userId,
      action: 'ROLE_PERMISSIONS_UPDATE',
      targetType: 'role',
      targetId: roleId,
      details: {
        roleId,
        roleName: currentRole.name,
        oldPermissions: curPermissions,
        newPermissions: validPermissions,
        orgId,
      },
    });

    return {
      ...currentRole,
      permissions: validPermissions,
    };
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

/**
 * Delete a custom role.
 * Restrictions:
 * 1. System roles cannot be deleted.
 * 2. Cannot delete role if active members are assigned to it (must reassign first).
 * 3. Cannot delete if it is the only role with roles.manage and no owner.
 */
export async function deleteRole(userId: string, roleId: string, requestedOrgId?: string) {
  const permCtx = await getUserOrgPermissionContext(userId, requestedOrgId);
  const orgId = permCtx.orgId;

  const currentRole = await getRole(userId, roleId, requestedOrgId);

  if (currentRole.isSystem) {
    throw new BadRequestError('系统预置角色不可删除。');
  }

  if (currentRole.memberCount > 0) {
    throw new BadRequestError(
      `该角色下仍有 ${currentRole.memberCount} 名成员，请先在成员管理中改派其角色后再行删除。`,
      400
    );
  }

  // Safety check on roles.manage
  if ((currentRole.permissions || []).includes('roles.manage')) {
    const otherAdminMembersRes = await pool.query(
      `SELECT count(om.id)::int as count
       FROM org_members om
       JOIN users u ON om.user_id = u.id
       JOIN role_permissions rp ON om.role_id = rp.role_id
       WHERE om.org_id = $1 
         AND u.status = 'active'
         AND rp.permission_key = 'roles.manage'
         AND om.role_id != $2`,
      [orgId, roleId]
    );
    const ownerRes = await pool.query(
      `SELECT count(om.id)::int as count
       FROM org_members om
       JOIN users u ON om.user_id = u.id
       WHERE om.org_id = $1 AND u.status = 'active' AND om.role = 'owner'`,
      [orgId]
    );

    const otherAdmins = (otherAdminMembersRes.rows[0]?.count || 0) + (ownerRes.rows[0]?.count || 0);
    if (otherAdmins === 0) {
      throw new ForbiddenError(
        '安全策略限制：该角色拥有角色管理权限且为组织内唯一有效管理配置，禁止删除。'
      );
    }
  }

  await pool.query('DELETE FROM roles WHERE id = $1 AND org_id = $2', [roleId, orgId]);

  await recordSystemAuditLog({
    userId,
    action: 'ROLE_DELETE',
    targetType: 'role',
    targetId: roleId,
    details: {
      roleId,
      roleName: currentRole.name,
      orgId,
    },
  });

  return { success: true, deletedRoleId: roleId };
}

/**
 * Return permission catalog definitions grouped by category.
 */
export function getPermissionCatalog() {
  const groups = PERMISSION_GROUPS.map((g) => ({
    ...g,
    permissions: PERMISSION_CATALOG.filter((p) => p.category === g.id),
  }));

  return {
    groups,
    catalog: PERMISSION_CATALOG,
  };
}
