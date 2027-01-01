import fs from 'fs';
import path from 'path';
import bcrypt from 'bcryptjs';
import { pool } from '../../db';
import { config } from '../../config';
import { resolveStoragePath } from '../../utils/storage';
import { ForbiddenError, NotFoundError } from '../notes/notes.service';
import { recordSystemAuditLog } from './audit.service';

export async function getAdminOrg(userId: string, requestedOrgId?: string): Promise<string> {
  let query = 'SELECT org_id, role FROM org_members WHERE user_id = $1';
  const params: any[] = [userId];

  if (requestedOrgId) {
    query += ' AND org_id = $2';
    params.push(requestedOrgId);
  }

  query += ` ORDER BY CASE WHEN role = 'owner' THEN 1 WHEN role = 'admin' THEN 2 ELSE 3 END LIMIT 1`;

  const { rows } = await pool.query(query, params);
  if (rows.length === 0) {
    throw new ForbiddenError('Access denied: organization membership required.');
  }

  return rows[0].org_id;
}

export async function listMembers(adminUserId: string, requestedOrgId?: string) {
  const orgId = await getAdminOrg(adminUserId, requestedOrgId);

  const { rows } = await pool.query(
    `SELECT u.id, u.email, u.display_name as "displayName", u.status,
            om.role as "orgRole", om.role_id as "roleId",
            coalesce(r.name, CASE WHEN om.role = 'owner' THEN '所有者' WHEN om.role = 'admin' THEN '管理员' ELSE '标准成员' END) as "roleName",
            coalesce(r.is_system, true) as "roleIsSystem",
            coalesce(r.description, '') as "roleDescription",
            om.created_at as "joinedAt", om.org_id as "orgId",
            o.name as "orgName", om.dept_id as "deptId", d.name as "deptName"
     FROM org_members om
     JOIN users u ON om.user_id = u.id
     JOIN organizations o ON om.org_id = o.id
     LEFT JOIN roles r ON om.role_id = r.id
     LEFT JOIN departments d ON om.dept_id = d.id
     WHERE om.org_id = $1
     ORDER BY CASE WHEN om.role = 'owner' THEN 1 WHEN r.name = '管理员' OR om.role = 'admin' THEN 2 ELSE 3 END, u.display_name ASC`,
    [orgId]
  );
  return rows;
}

export async function updateMemberStatus(
  adminUserId: string,
  targetUserId: string,
  status: 'active' | 'disabled',
  requestedOrgId?: string
) {
  const orgId = await getAdminOrg(adminUserId, requestedOrgId);

  if (adminUserId === targetUserId) {
    throw new ForbiddenError('Cannot change status of your own administrator account.');
  }

  // Verify target is in the same organization
  const memberCheck = await pool.query(
    `SELECT om.user_id, om.role, om.role_id, r.name as role_name
     FROM org_members om
     LEFT JOIN roles r ON om.role_id = r.id
     WHERE om.org_id = $1 AND om.user_id = $2`,
    [orgId, targetUserId]
  );
  if (memberCheck.rows.length === 0) {
    throw new NotFoundError('Member not found in this organization.');
  }

  const targetMember = memberCheck.rows[0];

  // Safety rule: if disabling an admin with roles.manage, ensure they are not the last active administrator
  if (status === 'disabled') {
    const curPermsRes = await pool.query(
      'SELECT permission_key FROM role_permissions WHERE role_id = $1',
      [targetMember.role_id]
    );
    const curPerms = curPermsRes.rows.map((r: any) => r.permission_key);
    const hasRoleManage = curPerms.includes('roles.manage') || targetMember.role === 'admin' || targetMember.role === 'owner';

    if (hasRoleManage) {
      const otherAdminsRes = await pool.query(
        `SELECT count(om.id)::int as count
         FROM org_members om
         JOIN users u ON om.user_id = u.id
         LEFT JOIN role_permissions rp ON om.role_id = rp.role_id
         WHERE om.org_id = $1 
           AND u.status = 'active'
           AND om.user_id != $2
           AND (rp.permission_key = 'roles.manage' OR om.role IN ('owner', 'admin'))`,
        [orgId, targetUserId]
      );
      if ((otherAdminsRes.rows[0]?.count || 0) === 0) {
        throw new ForbiddenError('安全策略限制：无法停用该账号。组织内必须至少保留一名具有角色治理权限的活跃管理员。');
      }
    }
  }

  const { rows } = await pool.query(
    `UPDATE users
     SET status = $1, updated_at = CURRENT_TIMESTAMP
     WHERE id = $2
     RETURNING id, email, display_name as "displayName", status, updated_at as "updatedAt"`,
    [status, targetUserId]
  );

  const updatedUser = rows[0];
  await recordSystemAuditLog({
    userId: adminUserId,
    action: 'USER_STATUS_CHANGE',
    targetType: 'user',
    targetId: targetUserId,
    details: { targetEmail: updatedUser.email, newStatus: status },
  });

  return updatedUser;
}

export async function updateMemberRole(
  adminUserId: string,
  targetUserId: string,
  data: { roleId?: string; role?: 'admin' | 'member' },
  requestedOrgId?: string
) {
  const orgId = await getAdminOrg(adminUserId, requestedOrgId);

  // Check target member existence
  const memberCheck = await pool.query(
    `SELECT om.id, om.role, om.role_id, r.name as role_name
     FROM org_members om
     LEFT JOIN roles r ON om.role_id = r.id
     WHERE om.org_id = $1 AND om.user_id = $2`,
    [orgId, targetUserId]
  );
  if (memberCheck.rows.length === 0) {
    throw new NotFoundError('Member not found in this organization.');
  }
  const currentMember = memberCheck.rows[0];

  if (currentMember.role === 'owner') {
    throw new ForbiddenError('无法修改组织所有者 (Owner) 的角色。');
  }

  // Find target role
  let targetRole: any = null;
  if (data.roleId) {
    const roleRes = await pool.query(
      `SELECT r.id, r.name,
              coalesce((SELECT array_agg(rp.permission_key) FROM role_permissions rp WHERE rp.role_id = r.id), '{}') as permissions
       FROM roles r
       WHERE r.id = $1 AND r.org_id = $2`,
      [data.roleId, orgId]
    );
    if (roleRes.rows.length === 0) {
      throw new NotFoundError('指定的目标角色不存在。');
    }
    targetRole = roleRes.rows[0];
  } else if (data.role) {
    const roleName = data.role === 'admin' ? '管理员' : '标准成员';
    const roleRes = await pool.query(
      `SELECT r.id, r.name,
              coalesce((SELECT array_agg(rp.permission_key) FROM role_permissions rp WHERE rp.role_id = r.id), '{}') as permissions
       FROM roles r
       WHERE r.name = $1 AND r.org_id = $2 LIMIT 1`,
      [roleName, orgId]
    );
    if (roleRes.rows.length > 0) {
      targetRole = roleRes.rows[0];
    } else {
      const anyRoleRes = await pool.query('SELECT r.id, r.name FROM roles WHERE org_id = $1 LIMIT 1', [orgId]);
      targetRole = anyRoleRes.rows[0];
      targetRole.permissions = [];
    }
  }

  if (!targetRole) {
    throw new Error('必须指定有效的目标角色 (roleId)。');
  }

  const targetRoleHasManage = (targetRole.permissions || []).includes('roles.manage') || targetRole.name === '管理员';

  // Safety rule:
  // If target member currently has roles.manage and new role does NOT:
  const currentPermissionsRes = await pool.query(
    'SELECT permission_key FROM role_permissions WHERE role_id = $1',
    [currentMember.role_id]
  );
  const curPermissions = currentPermissionsRes.rows.map((r: any) => r.permission_key);
  const curHasManage = curPermissions.includes('roles.manage') || currentMember.role === 'admin';

  if (curHasManage && !targetRoleHasManage) {
    const otherAdminMembersRes = await pool.query(
      `SELECT count(om.id)::int as count
       FROM org_members om
       JOIN users u ON om.user_id = u.id
       LEFT JOIN role_permissions rp ON om.role_id = rp.role_id
       WHERE om.org_id = $1 
         AND u.status = 'active'
         AND om.user_id != $2
         AND (rp.permission_key = 'roles.manage' OR om.role IN ('owner', 'admin'))`,
      [orgId, targetUserId]
    );

    if ((otherAdminMembersRes.rows[0]?.count || 0) === 0) {
      throw new ForbiddenError(
        '安全策略限制：无法改派该成员角色。组织内必须至少保留一名具有角色治理权限的活跃管理员。'
      );
    }
  }

  const newOrgRole = targetRoleHasManage ? 'admin' : 'member';

  const { rows } = await pool.query(
    `UPDATE org_members
     SET role_id = $1, role = $2
     WHERE org_id = $3 AND user_id = $4
     RETURNING id, org_id as "orgId", user_id as "userId", role, role_id as "roleId"`,
    [targetRole.id, newOrgRole, orgId, targetUserId]
  );

  const updatedMember = rows[0];

  await recordSystemAuditLog({
    userId: adminUserId,
    action: 'MEMBER_ROLE_CHANGE',
    targetType: 'user',
    targetId: targetUserId,
    details: {
      targetUserId,
      newRoleId: targetRole.id,
      newRoleName: targetRole.name,
      previousRoleId: currentMember.role_id,
      previousRoleName: currentMember.role_name,
      orgId,
    },
  });

  return {
    ...updatedMember,
    roleName: targetRole.name,
  };
}

export async function listWorkspaces(adminUserId: string, requestedOrgId?: string) {
  const orgId = await getAdminOrg(adminUserId, requestedOrgId);

  const { rows } = await pool.query(
    `SELECT w.id, w.name, w.description, w.is_private as "isPrivate", w.owner_id as "ownerId",
            u.display_name as "ownerName", w.created_at as "createdAt",
            (SELECT count(*)::int FROM workspace_members wm WHERE wm.workspace_id = w.id) as "memberCount",
            (SELECT count(*)::int FROM notebooks nb WHERE nb.workspace_id = w.id) as "notebookCount",
            (SELECT count(*)::int FROM notes n JOIN notebooks nb ON n.notebook_id = nb.id WHERE nb.workspace_id = w.id AND n.is_trashed = false) as "noteCount"
     FROM workspaces w
     JOIN users u ON w.owner_id = u.id
     WHERE w.org_id = $1
     ORDER BY w.name ASC`,
    [orgId]
  );
  return rows;
}

export async function listAuditLogs(adminUserId: string, limit = 50, offset = 0) {
  await getAdminOrg(adminUserId);

  const { rows } = await pool.query(
    `SELECT a.id, a.user_id as "userId", u.email, u.display_name as "userName",
            a.note_id as "noteId", n.title as "noteTitle", a.provider, a.model, a.action,
            a.prompt_tokens as "promptTokens", a.completion_tokens as "completionTokens",
            a.total_tokens as "totalTokens", a.latency_ms as "latencyMs", a.status,
            a.cost_estimate_usd as "costEstimateUsd", a.created_at as "createdAt"
     FROM ai_audit_logs a
     JOIN users u ON a.user_id = u.id
     LEFT JOIN notes n ON a.note_id = n.id
     ORDER BY a.created_at DESC
     LIMIT $1 OFFSET $2`,
    [limit, offset]
  );

  const countRes = await pool.query('SELECT count(*) as total FROM ai_audit_logs');

  return {
    total: parseInt(countRes.rows[0]?.total || '0', 10),
    items: rows,
    limit,
    offset,
  };
}

export async function getStorageUsage(adminUserId: string) {
  await getAdminOrg(adminUserId);

  const [notesCountRes, trashedCountRes, versionsCountRes, commentsCountRes, attRes, typesRes] = await Promise.all([
    pool.query('SELECT count(*)::int as total FROM notes WHERE is_trashed = false'),
    pool.query('SELECT count(*)::int as total FROM notes WHERE is_trashed = true'),
    pool.query('SELECT count(*)::int as total FROM note_versions'),
    pool.query('SELECT count(*)::int as total FROM note_comments'),
    pool.query('SELECT count(*)::int as total_attachments, coalesce(sum(byte_size), 0)::bigint as total_bytes FROM attachments'),
    pool.query(`
      SELECT mime_type as "mimeType", count(*)::int as count, coalesce(sum(byte_size), 0)::bigint as bytes
      FROM attachments
      GROUP BY mime_type
      ORDER BY bytes DESC
      LIMIT 10
    `),
  ]);

  const totalNotes = notesCountRes.rows[0]?.total || 0;
  const trashedNotes = trashedCountRes.rows[0]?.total || 0;
  const totalVersions = versionsCountRes.rows[0]?.total || 0;
  const totalComments = commentsCountRes.rows[0]?.total || 0;
  const totalAttachments = attRes.rows[0]?.total_attachments || 0;
  const totalBytes = Number(attRes.rows[0]?.total_bytes || 0);
  const totalMegabytes = Math.round((totalBytes / (1024 * 1024)) * 100) / 100;
  const quotaBytes = 10 * 1024 * 1024 * 1024; // 10 GB
  const usagePercentage = Math.round((totalBytes / quotaBytes) * 10000) / 100;

  return {
    totalNotes,
    trashedNotes,
    totalVersions,
    totalComments,
    totalAttachments,
    totalBytes,
    totalMegabytes,
    quotaBytes,
    quotaMegabytes: 10240,
    usagePercentage,
    types: typesRes.rows,
  };
}

export async function listDownloadResources(adminUserId: string, requestedOrgId?: string) {
  const orgId = await getAdminOrg(adminUserId, requestedOrgId);

  const [notesRes, attRes] = await Promise.all([
    pool.query(`
      SELECT n.id, 'note' as "resourceType", n.title as "resourceName", n.title as "noteTitle",
             u.display_name as "ownerName", u.email as "ownerEmail",
             coalesce(n.allow_download, true) as "allowDownload",
             coalesce(n.download_count, 0) as "downloadCount",
             n.max_downloads as "maxDownloads",
             octet_length(coalesce(n.content, '')) as "byteSize",
             n.created_at as "createdAt"
      FROM notes n
      JOIN notebooks nb ON n.notebook_id = nb.id
      JOIN workspaces w ON nb.workspace_id = w.id
      JOIN users u ON n.owner_id = u.id
      WHERE w.org_id = $1 AND n.is_trashed = false
      ORDER BY n.updated_at DESC
      LIMIT 100
    `, [orgId]),
    pool.query(`
      SELECT a.id, 'attachment' as "resourceType", a.filename as "resourceName",
             coalesce(n.title, '未关联笔记') as "noteTitle",
             u.display_name as "ownerName", u.email as "ownerEmail",
             coalesce(a.allow_download, true) as "allowDownload",
             coalesce(a.download_count, 0) as "downloadCount",
             a.max_downloads as "maxDownloads",
             a.byte_size as "byteSize",
             a.created_at as "createdAt"
      FROM attachments a
      LEFT JOIN notes n ON a.note_id = n.id
      LEFT JOIN notebooks nb ON n.notebook_id = nb.id
      LEFT JOIN workspaces w ON nb.workspace_id = w.id
      LEFT JOIN users u ON a.created_by = u.id
      WHERE (w.org_id = $1 OR (a.note_id IS NULL AND a.created_by IN (SELECT user_id FROM org_members WHERE org_id = $1)))
      ORDER BY a.created_at DESC
      LIMIT 100
    `, [orgId]),
  ]);

  return [...notesRes.rows, ...attRes.rows];
}

export async function updateDownloadPolicy(
  adminUserId: string,
  type: 'note' | 'attachment',
  id: string,
  policy: { allowDownload?: boolean; maxDownloads?: number | null; resetCount?: boolean },
  requestedOrgId?: string
) {
  const orgId = await getAdminOrg(adminUserId, requestedOrgId);

  // Cross-tenant verification: verify resource belongs to admin's organization
  if (type === 'note') {
    const checkRes = await pool.query(
      `SELECT n.id
       FROM notes n
       JOIN notebooks nb ON n.notebook_id = nb.id
       JOIN workspaces w ON nb.workspace_id = w.id
       WHERE n.id = $1 AND w.org_id = $2`,
      [id, orgId]
    );
    if (checkRes.rows.length === 0) {
      throw new ForbiddenError('Access denied: note not found in your organization or you lack permission.');
    }
  } else {
    const checkRes = await pool.query(
      `SELECT a.id
       FROM attachments a
       LEFT JOIN notes n ON a.note_id = n.id
       LEFT JOIN notebooks nb ON n.notebook_id = nb.id
       LEFT JOIN workspaces w ON nb.workspace_id = w.id
       WHERE a.id = $1 AND (w.org_id = $2 OR (a.note_id IS NULL AND a.created_by IN (SELECT user_id FROM org_members WHERE org_id = $2)))`,
      [id, orgId]
    );
    if (checkRes.rows.length === 0) {
      throw new ForbiddenError('Access denied: attachment not found in your organization or you lack permission.');
    }
  }

  let updated: any;
  if (type === 'note') {
    const sets: string[] = [];
    const params: any[] = [id];
    if (policy.allowDownload !== undefined) {
      params.push(policy.allowDownload);
      sets.push(`allow_download = $${params.length}`);
    }
    if (policy.maxDownloads !== undefined) {
      params.push(policy.maxDownloads);
      sets.push(`max_downloads = $${params.length}`);
    }
    if (policy.resetCount) {
      sets.push(`download_count = 0`);
    }
    if (sets.length === 0) return { success: true };

    const { rows } = await pool.query(
      `UPDATE notes
       SET ${sets.join(', ')}
       WHERE id = $1
       RETURNING id, title, allow_download as "allowDownload", max_downloads as "maxDownloads", download_count as "downloadCount"`,
      params
    );
    if (rows.length === 0) throw new NotFoundError('Note not found');
    updated = rows[0];
  } else {
    const sets: string[] = [];
    const params: any[] = [id];
    if (policy.allowDownload !== undefined) {
      params.push(policy.allowDownload);
      sets.push(`allow_download = $${params.length}`);
    }
    if (policy.maxDownloads !== undefined) {
      params.push(policy.maxDownloads);
      sets.push(`max_downloads = $${params.length}`);
    }
    if (policy.resetCount) {
      sets.push(`download_count = 0`);
    }
    if (sets.length === 0) return { success: true };

    const { rows } = await pool.query(
      `UPDATE attachments
       SET ${sets.join(', ')}
       WHERE id = $1
       RETURNING id, filename, allow_download as "allowDownload", max_downloads as "maxDownloads", download_count as "downloadCount"`,
      params
    );
    if (rows.length === 0) throw new NotFoundError('Attachment not found');
    updated = rows[0];
  }

  await recordSystemAuditLog({
    userId: adminUserId,
    action: 'DOWNLOAD_POLICY_UPDATE',
    targetType: type,
    targetId: id,
    details: { policy, updated },
  });

  return { success: true, updated };
}

export async function listDownloadLogs(
  adminUserId: string,
  params: { q?: string; status?: string; startDate?: string; endDate?: string; limit?: number; offset?: number } = {}
) {
  await getAdminOrg(adminUserId);

  const limit = params.limit || 50;
  const offset = params.offset || 0;
  const conditions: string[] = ['1=1'];
  const values: any[] = [];

  if (params.status && params.status !== 'all') {
    values.push(params.status);
    conditions.push(`status = $${values.length}`);
  }

  if (params.startDate) {
    values.push(params.startDate);
    conditions.push(`created_at >= $${values.length}::timestamptz`);
  }

  if (params.endDate) {
    values.push(params.endDate);
    conditions.push(`created_at <= $${values.length}::timestamptz`);
  }

  if (params.q) {
    values.push(params.q);
    conditions.push(`(
      user_email ILIKE '%' || $${values.length} || '%'
      OR user_name ILIKE '%' || $${values.length} || '%'
      OR resource_name ILIKE '%' || $${values.length} || '%'
    )`);
  }

  const countSql = `SELECT count(*) as total FROM download_logs WHERE ${conditions.join(' AND ')}`;
  const countRes = await pool.query(countSql, values);

  values.push(limit);
  values.push(offset);
  const itemSql = `
    SELECT id, user_id as "userId", user_email as "userEmail", user_name as "userName",
           note_id as "noteId", attachment_id as "attachmentId",
           resource_type as "resourceType", resource_name as "resourceName",
           byte_size as "byteSize", ip_address as "ipAddress", status, reason,
           created_at as "createdAt"
    FROM download_logs
    WHERE ${conditions.join(' AND ')}
    ORDER BY created_at DESC
    LIMIT $${values.length - 1} OFFSET $${values.length}
  `;
  const itemRes = await pool.query(itemSql, values);

  return {
    total: parseInt(countRes.rows[0]?.total || '0', 10),
    items: itemRes.rows,
    limit,
    offset,
  };
}

export async function listSystemAuditLogs(
  adminUserId: string,
  params: { q?: string; action?: string; startDate?: string; endDate?: string; limit?: number; offset?: number } = {}
) {
  await getAdminOrg(adminUserId);

  const limit = params.limit || 50;
  const offset = params.offset || 0;
  const conditions: string[] = ['1=1'];
  const values: any[] = [];

  if (params.action && params.action !== 'all') {
    values.push(params.action);
    conditions.push(`action = $${values.length}`);
  }

  if (params.startDate) {
    values.push(params.startDate);
    conditions.push(`created_at >= $${values.length}::timestamptz`);
  }

  if (params.endDate) {
    values.push(params.endDate);
    conditions.push(`created_at <= $${values.length}::timestamptz`);
  }

  if (params.q) {
    values.push(params.q);
    conditions.push(`(
      user_email ILIKE '%' || $${values.length} || '%'
      OR user_name ILIKE '%' || $${values.length} || '%'
      OR action ILIKE '%' || $${values.length} || '%'
      OR target_type ILIKE '%' || $${values.length} || '%'
    )`);
  }

  const countSql = `SELECT count(*) as total FROM system_audit_logs WHERE ${conditions.join(' AND ')}`;
  const countRes = await pool.query(countSql, values);

  values.push(limit);
  values.push(offset);
  const itemSql = `
    SELECT id, user_id as "userId", user_email as "userEmail", user_name as "userName",
           action, target_type as "targetType", target_id as "targetId",
           details, ip_address as "ipAddress", created_at as "createdAt"
    FROM system_audit_logs
    WHERE ${conditions.join(' AND ')}
    ORDER BY created_at DESC
    LIMIT $${values.length - 1} OFFSET $${values.length}
  `;
  const itemRes = await pool.query(itemSql, values);

  return {
    total: parseInt(countRes.rows[0]?.total || '0', 10),
    items: itemRes.rows,
    limit,
    offset,
  };
}

export async function getGovernanceSettings(adminUserId: string) {
  await getAdminOrg(adminUserId);

  const { rows } = await pool.query(
    `SELECT value FROM system_settings WHERE key = 'trash_retention_days'`
  );
  const days = rows[0]?.value?.days ?? 30;

  return {
    trashRetentionDays: Number(days),
  };
}

export async function updateGovernanceSettings(
  adminUserId: string,
  settings: { trashRetentionDays: number }
) {
  await getAdminOrg(adminUserId);

  const days = Math.max(1, Math.min(3650, Math.floor(Number(settings.trashRetentionDays) || 30)));

  await pool.query(
    `INSERT INTO system_settings (key, value, updated_at)
     VALUES ('trash_retention_days', $1, CURRENT_TIMESTAMP)
     ON CONFLICT (key) DO UPDATE
     SET value = EXCLUDED.value, updated_at = CURRENT_TIMESTAMP`,
    [JSON.stringify({ days })]
  );

  await recordSystemAuditLog({
    userId: adminUserId,
    action: 'GOVERNANCE_SETTINGS_UPDATE',
    targetType: 'system_settings',
    targetId: 'trash_retention_days',
    details: { trashRetentionDays: days },
  });

  return {
    success: true,
    trashRetentionDays: days,
  };
}

export async function purgeExpiredTrash(adminUserId: string, retentionDaysOverride?: number) {
  await getAdminOrg(adminUserId);

  let days = retentionDaysOverride;
  if (days === undefined || days === null || days < 0) {
    const gov = await getGovernanceSettings(adminUserId);
    days = gov.trashRetentionDays;
  }

  // Find trashed notes updated_at older than or equal to `days` days
  const candidateRes = await pool.query(
    `SELECT id, title FROM notes
     WHERE is_trashed = true
       AND updated_at <= NOW() - ($1 || ' days')::interval`,
    [days.toString()]
  );

  const expiredNotes = candidateRes.rows;
  if (expiredNotes.length === 0) {
    return {
      success: true,
      purgedCount: 0,
      retentionDays: days,
    };
  }

  const expiredNoteIds = expiredNotes.map((n: any) => n.id);

  // Find all attachments of these notes for storage cleanup
  const attRes = await pool.query(
    'SELECT storage_path FROM attachments WHERE note_id = ANY($1)',
    [expiredNoteIds]
  );
  const storagePaths = attRes.rows.map((r: any) => r.storage_path);

  // Delete notes from DB (cascade deletes tags, versions, attachments, comments, permissions)
  await pool.query(
    'DELETE FROM notes WHERE id = ANY($1)',
    [expiredNoteIds]
  );

  // For each storagePath, unlink physical file if no remaining attachments use it
  for (const sp of storagePaths) {
    if (!sp) continue;
    const refRes = await pool.query(
      'SELECT count(id) as count FROM attachments WHERE storage_path = $1',
      [sp]
    );
    const count = parseInt(refRes.rows[0]?.count || '0', 10);
    if (count === 0) {
      const fullPath = resolveStoragePath(sp);
      if (fs.existsSync(fullPath)) {
        try {
          fs.unlinkSync(fullPath);
        } catch (err) {
          console.warn(`[Storage] Failed to unlink file ${fullPath}:`, err);
        }
      }
    }
  }

  await recordSystemAuditLog({
    userId: adminUserId,
    action: 'TRASH_RETENTION_PURGE',
    targetType: 'notes',
    targetId: 'batch',
    details: { purgedCount: expiredNotes.length, retentionDays: days, noteIds: expiredNoteIds },
  });

  return {
    success: true,
    purgedCount: expiredNotes.length,
    retentionDays: days,
  };
}

export async function inviteMember(
  adminUserId: string,
  data: { email: string; roleId?: string; role?: 'admin' | 'member'; deptId?: string; displayName?: string },
  requestedOrgId?: string
) {
  const orgId = await getAdminOrg(adminUserId, requestedOrgId);
  const email = data.email.toLowerCase().trim();

  // Find target role
  let targetRole: any = null;
  if (data.roleId) {
    const roleRes = await pool.query(
      `SELECT r.id, r.name,
              coalesce((SELECT array_agg(rp.permission_key) FROM role_permissions rp WHERE rp.role_id = r.id), '{}') as permissions
       FROM roles r
       WHERE r.id = $1 AND r.org_id = $2`,
      [data.roleId, orgId]
    );
    if (roleRes.rows.length > 0) {
      targetRole = roleRes.rows[0];
    }
  }

  if (!targetRole) {
    const roleName = data.role === 'admin' ? '管理员' : '标准成员';
    const roleRes = await pool.query(
      `SELECT r.id, r.name,
              coalesce((SELECT array_agg(rp.permission_key) FROM role_permissions rp WHERE rp.role_id = r.id), '{}') as permissions
       FROM roles r
       WHERE r.name = $1 AND r.org_id = $2 LIMIT 1`,
      [roleName, orgId]
    );
    if (roleRes.rows.length > 0) {
      targetRole = roleRes.rows[0];
    } else {
      const anyRoleRes = await pool.query('SELECT r.id, r.name FROM roles WHERE org_id = $1 LIMIT 1', [orgId]);
      targetRole = anyRoleRes.rows[0];
      targetRole.permissions = [];
    }
  }

  const targetRoleHasManage = (targetRole.permissions || []).includes('roles.manage') || targetRole.name === '管理员';
  const role = targetRoleHasManage ? 'admin' : 'member';

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    // 1. Check if user already exists
    let userRes = await client.query('SELECT id, email, display_name, status FROM users WHERE email = $1', [email]);
    let user = userRes.rows[0];

    if (user) {
      // Check if already in org
      const memCheck = await client.query('SELECT id FROM org_members WHERE org_id = $1 AND user_id = $2', [orgId, user.id]);
      if (memCheck.rows.length > 0) {
        throw new Error('该用户已是当前组织的成员，无需重复邀请。');
      }
    } else {
      // Create user
      const displayName = data.displayName || email.split('@')[0];
      const tempPasswordHash = await bcrypt.hash('Welcome123!', 10);
      const newUserRes = await client.query(
        `INSERT INTO users (email, password_hash, display_name, status)
         VALUES ($1, $2, $3, 'active')
         RETURNING id, email, display_name as "displayName", status`,
        [email, tempPasswordHash, displayName]
      );
      user = newUserRes.rows[0];
    }

    // 2. Add to org_members
    await client.query(
      `INSERT INTO org_members (org_id, user_id, role, role_id, dept_id)
       VALUES ($1, $2, $3, $4, $5)`,
      [orgId, user.id, role, targetRole.id, data.deptId || null]
    );

    // 3. Add to default workspace
    const wsRes = await client.query('SELECT id FROM workspaces WHERE org_id = $1 AND is_private = false LIMIT 1', [orgId]);
    if (wsRes.rows.length > 0) {
      await client.query(
        `INSERT INTO workspace_members (workspace_id, user_id, role)
         VALUES ($1, $2, $3)
         ON CONFLICT DO NOTHING`,
        [wsRes.rows[0].id, user.id, role === 'admin' ? 'admin' : 'editor']
      );
    }

    await client.query('COMMIT');

    await recordSystemAuditLog({
      userId: adminUserId,
      action: 'USER_INVITED',
      targetType: 'user',
      targetId: user.id,
      details: { email, role, roleId: targetRole.id, roleName: targetRole.name, orgId },
    });

    return {
      id: user.id,
      email: user.email,
      displayName: user.displayName || user.display_name,
      role,
      roleId: targetRole.id,
      roleName: targetRole.name,
      status: user.status || 'active',
      defaultPassword: 'Welcome123!',
    };
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

export async function removeMember(
  adminUserId: string,
  targetUserId: string,
  requestedOrgId?: string
) {
  const orgId = await getAdminOrg(adminUserId, requestedOrgId);

  if (adminUserId === targetUserId) {
    throw new ForbiddenError('Cannot remove yourself from the organization.');
  }

  // Check target user role
  const checkRes = await pool.query(
    'SELECT role FROM org_members WHERE org_id = $1 AND user_id = $2',
    [orgId, targetUserId]
  );
  if (checkRes.rows.length === 0) {
    throw new NotFoundError('Member not found in this organization.');
  }

  if (checkRes.rows[0].role === 'owner') {
    throw new ForbiddenError('Cannot remove organization owner.');
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    // Remove from workspace_members
    await client.query(
      `DELETE FROM workspace_members
       WHERE user_id = $1 AND workspace_id IN (SELECT id FROM workspaces WHERE org_id = $2)`,
      [targetUserId, orgId]
    );

    // Remove from org_members
    await client.query(
      'DELETE FROM org_members WHERE org_id = $1 AND user_id = $2',
      [orgId, targetUserId]
    );

    await client.query('COMMIT');

    await recordSystemAuditLog({
      userId: adminUserId,
      action: 'USER_REMOVED',
      targetType: 'user',
      targetId: targetUserId,
      details: { targetUserId, orgId },
    });

    return { success: true, removedUserId: targetUserId };
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

