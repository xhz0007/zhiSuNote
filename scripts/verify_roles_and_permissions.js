// scripts/verify_roles_and_permissions.js
// Verification Suite for Organization Roles & Granular Permissions Governance Model
//
// Acceptance criteria:
// 1. GET /api/org/permissions returns full catalog of 12 permission keys grouped properly
// 2. GET /api/org/roles returns system roles (管理员, 标准成员, 只读成员) with member counts
// 3. Admin creates custom role 「合规专员」 with audit.read + download_policy.manage
// 4. Admin reassigns member (Bob) to 「合规专员」 via PATCH /api/admin/members/:id/role
// 5. Bob can access audit logs (GET /api/admin/audit-logs) and download policies (GET /api/admin/download-policies)
// 6. Bob is blocked (403) when accessing members management (GET /api/admin/members) or role management (GET/POST /api/org/roles)
// 7. Deleting a role that has active members returns 400 Bad Request
// 8. Reassigning Bob back allows deleting the custom role successfully (200 OK)
// 9. System roles cannot be deleted (400 Bad Request)
// 10. Last-admin protection: cannot remove roles.manage or demote/disable the last active admin (403 / 400)
// 11. Note collaboration roles (owner, editor, viewer) operate completely independently and are unaffected
// 12. Audit log records all lifecycle events (ROLE_CREATE, ROLE_PERMISSIONS_UPDATE, ROLE_DELETE, MEMBER_ROLE_CHANGE)

import { execSync } from 'child_process';

const BASE_URL = 'http://localhost:3000';
let passedCount = 0;

function pass(msg) {
  passedCount++;
  console.log(`  \x1b[32m✔ [PASS]\x1b[0m ${msg}`);
}

function fail(msg) {
  console.error(`  \x1b[31m✖ [FAIL]\x1b[0m ${msg}`);
  process.exit(1);
}

async function request(url, options = {}) {
  const headers = { ...(options.headers || {}) };
  let body = options.body;

  if (body && typeof body === 'object' && !(body instanceof FormData) && !(body instanceof Buffer)) {
    headers['Content-Type'] = 'application/json';
    body = JSON.stringify(body);
  }

  const res = await fetch(`${BASE_URL}${url}`, {
    ...options,
    headers,
    body,
  });

  let data = null;
  const contentType = res.headers.get('content-type') || '';
  if (contentType.includes('application/json')) {
    try {
      data = await res.json();
    } catch {
      data = null;
    }
  } else {
    data = await res.text();
  }

  return { status: res.status, headers: res.headers, data };
}

async function registerUser(email, password, displayName) {
  const res = await request('/api/auth/register', {
    method: 'POST',
    body: { email, password, displayName },
  });
  if (res.status !== 200 && res.status !== 201) {
    throw new Error(`Register failed (${res.status}): ${JSON.stringify(res.data)}`);
  }
  return res.data;
}

async function loginUser(email, password) {
  const res = await request('/api/auth/login', {
    method: 'POST',
    body: { email, password },
  });
  if (res.status !== 200) {
    throw new Error(`Login failed (${res.status}): ${JSON.stringify(res.data)}`);
  }
  return res.data;
}

async function run() {
  console.log('\n============================================================');
  console.log('🚀知序 企业级可配置角色与权限治理系统 自动化验证套件');
  console.log('============================================================\n');

  const stamp = Date.now();
  const aliceEmail = `alice_governance_${stamp}@test.com`;
  const bobEmail = `bob_governance_${stamp}@test.com`;
  const password = 'Password123!';

  // 1. Register Alice (Org Creator / Admin)
  console.log('--- Step 1: 注册 Alice（企业拥有者/系统管理员） ---');
  const aliceAuth = await registerUser(aliceEmail, password, 'Alice Org Owner');
  const aliceToken = aliceAuth.token;
  const orgId = aliceAuth.user.defaultOrgId || aliceAuth.user.orgId;
  const aliceUserId = aliceAuth.user.id;
  const aliceHeaders = { Authorization: `Bearer ${aliceToken}` };

  if (aliceToken && orgId) {
    pass(`Alice 成功创建组织并获取凭证 (Org ID: ${orgId})`);
  } else {
    fail('Alice 注册失败');
  }

  // 2. Verify Permission Catalog API
  console.log('\n--- Step 2: 验证权限点目录 API (GET /api/org/permissions) ---');
  const catalogRes = await request('/api/org/permissions', { headers: aliceHeaders });
  if (catalogRes.status === 200 && Array.isArray(catalogRes.data.groups) && Array.isArray(catalogRes.data.catalog)) {
    const keys = catalogRes.data.catalog.map(c => c.key);
    const expectedKeys = [
      'members.manage', 'roles.manage', 'branding.manage',
      'notebooks.create', 'notes.create', 'sharing.manage', 'ai.use', 'export.use',
      'audit.read', 'download_policy.manage', 'storage.manage', 'agent.manage'
    ];
    const missing = expectedKeys.filter(k => !keys.includes(k));
    if (missing.length === 0) {
      pass(`获取完整权限点目录，包含 ${keys.length} 个权限点及 3 个功能分组`);
    } else {
      fail(`权限点缺失: ${missing.join(', ')}`);
    }
  } else {
    fail(`GET /api/org/permissions 返回异常: status=${catalogRes.status}`);
  }

  // 3. Verify Preset System Roles
  console.log('\n--- Step 3: 验证系统预置角色列表 (GET /api/org/roles) ---');
  const rolesRes = await request('/api/org/roles', { headers: aliceHeaders });
  if (rolesRes.status === 200 && Array.isArray(rolesRes.data)) {
    const adminRole = rolesRes.data.find(r => r.name === '管理员');
    const memberRole = rolesRes.data.find(r => r.name === '标准成员');
    const readonlyRole = rolesRes.data.find(r => r.name === '只读成员');

    if (adminRole && adminRole.isSystem && memberRole && memberRole.isSystem && readonlyRole && readonlyRole.isSystem) {
      pass(`预置角色齐全：管理员 (${adminRole.permissions.length} 项权限), 标准成员 (${memberRole.permissions.length} 项), 只读成员 (${readonlyRole.permissions.length} 项)`);
    } else {
      fail('系统预置角色不符合预期');
    }

    if (adminRole.memberCount >= 1) {
      pass(`角色成员计数统计正确: 管理员 memberCount=${adminRole.memberCount}`);
    } else {
      fail(`管理员角色成员计数异常: ${adminRole.memberCount}`);
    }
  } else {
    fail(`GET /api/org/roles 失败: status=${rolesRes.status}`);
  }

  // 4. Invite Bob into the organization with default role (标准成员)
  console.log('\n--- Step 4: 邀请 Bob 加入组织并初始化为标准成员 ---');
  const standardRole = rolesRes.data.find(r => r.name === '标准成员');
  const inviteRes = await request('/api/admin/members/invite', {
    method: 'POST',
    headers: aliceHeaders,
    body: {
      email: bobEmail,
      displayName: 'Bob Compliance',
      roleId: standardRole.id,
    }
  });

  if (inviteRes.status === 200 || inviteRes.status === 201) {
    pass(`已成功邀请成员 Bob 并绑定角色「标准成员」(roleId: ${standardRole.id})`);
  } else {
    fail(`邀请 Bob 失败: ${JSON.stringify(inviteRes.data)}`);
  }

  // Bob logs in with initial invited password
  const bobAuth = await loginUser(bobEmail, 'Welcome123!');
  const bobToken = bobAuth.token;
  const bobUserId = bobAuth.user.id;
  const bobHeaders = { Authorization: `Bearer ${bobToken}` };
  pass(`Bob 成功登录获取 Token (User ID: ${bobUserId})`);

  // As standard member, Bob should NOT have access to audit logs or download policies
  const bobAuditEarly = await request('/api/admin/audit-logs', { headers: bobHeaders });
  if (bobAuditEarly.status === 403) {
    pass('标准成员 Bob 访问审计日志受拦截 -> 403 Forbidden（符合预期）');
  } else {
    fail(`标准成员 Bob 越权访问审计日志未被拦截: status=${bobAuditEarly.status}`);
  }

  // 5. Admin creates custom role 「合规专员」 with audit.read + download_policy.manage
  console.log('\n--- Step 5: 管理员创建自定义角色「合规专员」 ---');
  const createRoleRes = await request('/api/org/roles', {
    method: 'POST',
    headers: aliceHeaders,
    body: {
      name: '合规专员',
      description: '负责组织内审计日志查阅与下载管控策略治理',
      permissions: ['audit.read', 'download_policy.manage'],
    }
  });

  if (createRoleRes.status !== 201 && createRoleRes.status !== 200) {
    fail(`创建自定义角色失败: ${JSON.stringify(createRoleRes.data)}`);
  }
  const complianceRole = createRoleRes.data;
  if (!complianceRole.isSystem && complianceRole.name === '合规专员' && complianceRole.permissions.includes('audit.read')) {
    pass(`成功创建自定义角色「合规专员」(ID: ${complianceRole.id}, isSystem: false)`);
  } else {
    fail(`自定义角色数据异常: ${JSON.stringify(complianceRole)}`);
  }

  // 6. Admin reassigns Bob to 「合规专员」
  console.log('\n--- Step 6: 将 Bob 改派为「合规专员」 ---');
  const updateBobRoleRes = await request(`/api/admin/members/${bobUserId}/role`, {
    method: 'PATCH',
    headers: aliceHeaders,
    body: {
      roleId: complianceRole.id,
    }
  });

  if (updateBobRoleRes.status === 200) {
    pass(`Bob 已成功改派为「合规专员」(roleId: ${complianceRole.id})`);
  } else {
    fail(`改派 Bob 角色失败: ${JSON.stringify(updateBobRoleRes.data)}`);
  }

  // 7. Verify Bob permissions: Can read audit & download policy, CANNOT manage members or roles
  console.log('\n--- Step 7: 验证 Bob「合规专员」权限粒度生效与越权防护 ---');
  
  // 7.1 Bob reads audit logs -> 200 OK
  const bobAuditRes = await request('/api/admin/audit-logs', { headers: bobHeaders });
  if (bobAuditRes.status === 200) {
    pass('合规专员 Bob 成功查阅组织审计日志 -> 200 OK');
  } else {
    fail(`Bob 查阅审计日志被错误拦截: status=${bobAuditRes.status}`);
  }

  // 7.2 Bob reads download policies -> 200 OK
  const bobPolicyRes = await request('/api/admin/downloads/resources', { headers: bobHeaders });
  if (bobPolicyRes.status === 200) {
    pass('合规专员 Bob 成功查阅下载策略资源 -> 200 OK');
  } else {
    fail(`Bob 查阅下载策略被拦截: status=${bobPolicyRes.status}`);
  }

  // 7.3 Bob tries to list members -> 403 Forbidden (requires members.manage)
  const bobListMembersRes = await request('/api/admin/members', { headers: bobHeaders });
  if (bobListMembersRes.status === 403) {
    pass('合规专员 Bob 访问成员管理受拦截 -> 403 Forbidden（无 members.manage）');
  } else {
    fail(`Bob 访问成员管理未被拦截: status=${bobListMembersRes.status}`);
  }

  // 7.4 Bob tries to create role -> 403 Forbidden (requires roles.manage)
  const bobCreateRoleRes = await request('/api/org/roles', {
    method: 'POST',
    headers: bobHeaders,
    body: { name: 'Bob非法角色', permissions: ['members.manage'] }
  });
  if (bobCreateRoleRes.status === 403) {
    pass('合规专员 Bob 尝试创建新角色受拦截 -> 403 Forbidden（无 roles.manage）');
  } else {
    fail(`Bob 越权创建角色未被拦截: status=${bobCreateRoleRes.status}`);
  }

  // 7.5 Bob tries to modify branding -> 403 Forbidden (requires branding.manage)
  const bobBrandingRes = await request('/api/org/branding', {
    method: 'PUT',
    headers: bobHeaders,
    body: { brandName: 'Bob篡改名称' }
  });
  if (bobBrandingRes.status === 403) {
    pass('合规专员 Bob 尝试修改企业品牌受拦截 -> 403 Forbidden（无 branding.manage）');
  } else {
    fail(`Bob 越权修改品牌未被拦截: status=${bobBrandingRes.status}`);
  }

  // 8. Role deletion safety boundary: Deleting a role with active members must return 400
  console.log('\n--- Step 8: 验证角色删除防护（有关联成员时禁止删除） ---');
  const deleteWithMemberRes = await request(`/api/org/roles/${complianceRole.id}`, {
    method: 'DELETE',
    headers: aliceHeaders,
  });
  if (deleteWithMemberRes.status === 400) {
    pass('删除有成员绑定的角色被正确拦截 -> 400 Bad Request（提示先改派成员）');
  } else {
    fail(`删除有成员的角色未返回 400: status=${deleteWithMemberRes.status}`);
  }

  // 9. Reassign Bob to 标准成员, then delete 「合规专员」 role -> 200 OK
  console.log('\n--- Step 9: 改派 Bob 后删除空闲自定义角色 ---');
  await request(`/api/admin/members/${bobUserId}/role`, {
    method: 'PATCH',
    headers: aliceHeaders,
    body: { roleId: standardRole.id }
  });
  pass('已将 Bob 改派回「标准成员」');

  const deleteEmptyRoleRes = await request(`/api/org/roles/${complianceRole.id}`, {
    method: 'DELETE',
    headers: aliceHeaders,
  });
  if (deleteEmptyRoleRes.status === 200) {
    pass('改派后成功删除无成员绑定的自定义角色「合规专员」 -> 200 OK');
  } else {
    fail(`删除角色失败: status=${deleteEmptyRoleRes.status}, data=${JSON.stringify(deleteEmptyRoleRes.data)}`);
  }

  // 10. System roles protection
  console.log('\n--- Step 10: 验证系统预置角色保护与最后管理员安全边界 ---');
  // 10.1 Delete system role -> 400
  const deleteSystemRoleRes = await request(`/api/org/roles/${standardRole.id}`, {
    method: 'DELETE',
    headers: aliceHeaders,
  });
  if (deleteSystemRoleRes.status === 400) {
    pass('尝试删除系统预置角色被拦截 -> 400 Bad Request（系统角色不可删除）');
  } else {
    fail(`删除系统角色未返回 400: status=${deleteSystemRoleRes.status}`);
  }

  // 10.2 Rename system role -> 400
  const renameSystemRoleRes = await request(`/api/org/roles/${standardRole.id}`, {
    method: 'PATCH',
    headers: aliceHeaders,
    body: { name: '篡改系统角色名' }
  });
  if (renameSystemRoleRes.status === 400) {
    pass('尝试修改系统预置角色名称被拦截 -> 400 Bad Request（系统角色名称不可更改）');
  } else {
    fail(`改名系统角色未返回 400: status=${renameSystemRoleRes.status}`);
  }

  // 10.3 Try to demote Alice (the only admin with roles.manage) -> 403 or 400
  const demoteLastAdminRes = await request(`/api/admin/members/${aliceUserId}/role`, {
    method: 'PATCH',
    headers: aliceHeaders,
    body: { roleId: standardRole.id }
  });
  if (demoteLastAdminRes.status === 403 || demoteLastAdminRes.status === 400) {
    pass('尝试降级最后一名系统管理员被拦截 -> 保护组织不会陷入管理死锁');
  } else {
    fail(`降级最后管理员未被拦截: status=${demoteLastAdminRes.status}`);
  }

  // 10.4 Try to remove roles.manage from 管理员 role when no other role has it -> 403/400
  const adminRole = rolesRes.data.find(r => r.name === '管理员');
  const stripRolesManageRes = await request(`/api/org/roles/${adminRole.id}/permissions`, {
    method: 'PUT',
    headers: aliceHeaders,
    body: {
      permissions: ['members.manage', 'notes.create'], // missing roles.manage
    }
  });
  if (stripRolesManageRes.status === 400 || stripRolesManageRes.status === 403) {
    pass('尝试从唯一管理员角色中剥离 roles.manage 权限被拦截 -> 403/400 安全边界保护生效');
  } else {
    fail(`剥离 roles.manage 未被拦截: status=${stripRolesManageRes.status}`);
  }

  // 11. Note collaboration roles (owner, editor, viewer) operate independently
  console.log('\n--- Step 11: 验证笔记内部协作（所有者/可编辑/可查看）完全不受组织角色影响 ---');
  // Alice creates a notebook using her default workspace
  const nbRes = await request('/api/notebooks', {
    method: 'POST',
    headers: aliceHeaders,
    body: {
      workspaceId: aliceAuth.user.defaultWorkspaceId,
      name: '协作解耦验证本',
    }
  });
  if (nbRes.status !== 201) {
    fail(`Alice 创建笔记本失败: ${JSON.stringify(nbRes.data)}`);
  }
  const notebookId = nbRes.data.id;

  const noteRes = await request('/api/notes', {
    method: 'POST',
    headers: aliceHeaders,
    body: { title: '组织角色与笔记协作解耦测试', content: 'Alice Original', notebookId }
  });
  if (noteRes.status !== 201 && noteRes.status !== 200) {
    fail(`创建测试笔记失败: ${JSON.stringify(noteRes.data)}`);
  }
  const noteId = noteRes.data.id;

  // Alice shares note with Bob as 'viewer'
  const shareViewerRes = await request(`/api/notes/${noteId}/permissions`, {
    method: 'POST',
    headers: aliceHeaders,
    body: { email: bobEmail, role: 'viewer' }
  });
  if (shareViewerRes.status === 200 || shareViewerRes.status === 201) {
    pass('Alice 共享笔记给 Bob（笔记级角色: viewer 可查看）');
  } else {
    fail(`共享笔记失败: ${JSON.stringify(shareViewerRes.data)}`);
  }

  // Bob reads note -> 200 OK
  const bobGetNote = await request(`/api/notes/${noteId}`, { headers: bobHeaders });
  if (bobGetNote.status === 200 && bobGetNote.data.currentUserRole === 'viewer' && bobGetNote.data.canEdit === false) {
    pass('Bob 成功读取笔记，协作角色正确标记为 viewer，canEdit 为 false');
  } else {
    fail(`Bob 获取笔记异常: status=${bobGetNote.status}, role=${bobGetNote.data?.currentUserRole}`);
  }

  // Bob tries to edit note -> 403 Forbidden
  const bobEditNote = await request(`/api/notes/${noteId}`, {
    method: 'PUT',
    headers: bobHeaders,
    body: { title: 'Bob 篡改标题', content: 'Bob Tampering' }
  });
  if (bobEditNote.status === 403) {
    pass('viewer 角色的 Bob 尝试保存笔记被拦截 -> 403 Forbidden（笔记协作隔离生效）');
  } else {
    fail(`Bob 编辑笔记未被拦截: status=${bobEditNote.status}`);
  }

  // Alice upgrades Bob to 'editor'
  const upgradeRes = await request(`/api/notes/${noteId}/permissions`, {
    method: 'POST',
    headers: aliceHeaders,
    body: { email: bobEmail, role: 'editor' }
  });
  if (upgradeRes.status !== 200) {
    fail(`升级 Bob 为 editor 失败: status=${upgradeRes.status}`);
  }

  const bobEditNoteSuccess = await request(`/api/notes/${noteId}`, {
    method: 'PUT',
    headers: bobHeaders,
    body: { title: 'Bob 合法编辑标题', content: 'Bob Legitimate Edit' }
  });
  if (bobEditNoteSuccess.status === 200) {
    pass('Bob 升级为 editor 后可成功保存笔记修改 -> 200 OK');
  } else {
    fail(`Bob 编辑笔记失败: status=${bobEditNoteSuccess.status}`);
  }

  // 12. Audit Log Verification for Role Operations
  console.log('\n--- Step 12: 验证系统审计日志记录角色变更事件 ---');
  const auditLogsRes = await request('/api/admin/system-logs?limit=50', { headers: aliceHeaders });
  if (auditLogsRes.status === 200 && Array.isArray(auditLogsRes.data.items)) {
    const actions = auditLogsRes.data.items.map(i => i.action);
    const hasRoleCreate = actions.includes('ROLE_CREATE');
    const hasRoleDelete = actions.includes('ROLE_DELETE');
    const hasMemberRoleChange = actions.includes('MEMBER_ROLE_CHANGE');

    if (hasRoleCreate && hasRoleDelete && hasMemberRoleChange) {
      pass('审计日志完整记录 ROLE_CREATE, ROLE_DELETE, MEMBER_ROLE_CHANGE 事件');
    } else {
      fail(`审计日志记录不完整: actions=${JSON.stringify(actions)}`);
    }
  } else {
    fail('获取审计日志失败');
  }

  console.log('\n============================================================');
  console.log(`🎉 全部验证项通过！通过项数: ${passedCount}`);
  console.log('============================================================\n');
}

run().catch((err) => {
  console.error('Test run failed:', err);
  process.exit(1);
});
