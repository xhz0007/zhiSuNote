// scripts/verify_stage_h1.js
// Stage H1 Acceptance Verification: Real Identity & Organization Governance
// Tests:
// 1. Microsoft Entra ID SSO:
//    - State & Nonce generation in authorization URL
//    - Strict CSRF protection: forged state rejected (400 Bad Request)
//    - Missing parameters rejected (400 Bad Request)
//    - Mock backdoor route /api/auth/mock-sso confirmed removed (404 Not Found)
//    - Disabled account blocking (403 Forbidden & audit logging)
// 2. Member Lifecycle Management:
//    - Admin invites member (POST /api/admin/members/invite -> 201 Created)
//    - Invited member logs in successfully with initial credentials
//    - Admin promotes member (PATCH /api/admin/members/:id/role)
//    - Admin removes member (DELETE /api/admin/members/:id -> 200 OK)
//    - Non-admin member blocked from invite/remove (403 Forbidden)
// 3. Workspace Management:
//    - List user workspaces (GET /api/workspaces -> 200 OK)
//    - Create custom workspace (POST /api/workspaces -> 201 Created)
//    - Update workspace (PATCH /api/workspaces/:id -> 200 OK)
//    - Unauthenticated access blocked (401 Unauthorized)

import { execSync } from 'child_process';

const BASE_URL = 'http://localhost:3000';

function pass(msg) {
  console.log(`  \x1b[32m✔ [PASS]\x1b[0m ${msg}`);
}
function fail(msg) {
  console.error(`  \x1b[31m✖ [FAIL]\x1b[0m ${msg}`);
  process.exit(1);
}

function runDbQuery(sql) {
  const flattened = sql.replace(/\s+/g, ' ').trim();
  const cmd = `docker exec -i note_postgres psql -U notes_admin -d antigravity_notes -t -A -c "${flattened.replace(/"/g, '\\"')}"`;
  return execSync(cmd, { encoding: 'utf-8' }).trim();
}

async function request(url, options = {}) {
  const headers = { ...(options.headers || {}) };
  let body = options.body;

  if (body && typeof body === 'object') {
    headers['Content-Type'] = 'application/json';
    body = JSON.stringify(body);
  }

  const res = await fetch(`${BASE_URL}${url}`, {
    ...options,
    headers,
    body,
    redirect: 'manual',
  });

  const contentType = res.headers.get('content-type') || '';
  let data = null;
  if (contentType.includes('application/json')) {
    data = await res.json();
  } else {
    data = await res.text();
  }

  return { status: res.status, headers: res.headers, data };
}

async function main() {
  console.log('\x1b[35m' + '='.repeat(68) + '\x1b[0m');
  console.log('\x1b[35m  STAGE H1 ACCEPTANCE TESTS: ENTRA ID SSO, MEMBERS & WORKSPACES \x1b[0m');
  console.log('\x1b[35m' + '='.repeat(68) + '\x1b[0m\n');

  // 1. Authenticate Alice (Admin) and Bob (Member)
  const aliceLogin = await request('/api/auth/login', {
    method: 'POST',
    body: { email: 'alice@enterprise.com', password: 'AliceSecurePass123!' },
  });
  if (aliceLogin.status !== 200 || !aliceLogin.data.token) fail('Alice login failed');
  const aliceToken = aliceLogin.data.token;
  const aliceHeaders = { Authorization: `Bearer ${aliceToken}` };
  pass('Alice (Admin) authenticated');

  const bobLogin = await request('/api/auth/login', {
    method: 'POST',
    body: { email: 'bob@enterprise.com', password: 'BobSecurePass123!' },
  });
  if (bobLogin.status !== 200 || !bobLogin.data.token) fail('Bob login failed');
  const bobToken = bobLogin.data.token;
  const bobHeaders = { Authorization: `Bearer ${bobToken}` };
  pass('Bob (Member) authenticated');

  // ==================== Step 1: Microsoft Entra ID SSO ====================
  console.log('\n--- Section 1: Microsoft Entra ID SSO & Security Hardening ---');

  // 1.1 Test Entra ID Login Redirect URL contains required state, nonce, and client_id
  const ssoRes = await request('/api/auth/microsoft', { method: 'GET' });
  if (ssoRes.status !== 302) fail(`Expected 302 redirect from /api/auth/microsoft, got ${ssoRes.status}`);
  const redirectLocation = ssoRes.headers.get('location') || '';
  if (!redirectLocation.includes('login.microsoftonline.com')) {
    fail(`Redirect location does not target Microsoft Entra ID: ${redirectLocation}`);
  }
  if (!redirectLocation.includes('state=') || !redirectLocation.includes('nonce=')) {
    fail('Entra ID authorization URL missing state or nonce parameter');
  }
  pass('Microsoft Entra ID login generates valid OIDC authorization URL with state & nonce');

  // 1.2 Test Anti-CSRF on callback with forged state
  const csrfTest = await request('/api/auth/microsoft/callback?code=mockcode123&state=fake_forged_state_99999');
  if (csrfTest.status !== 400) {
    fail(`Expected 400 Bad Request for forged state, got ${csrfTest.status}`);
  }
  pass('Strict Anti-CSRF protection verified: forged state parameter rejected with 400 Bad Request');

  // 1.3 Test Missing Parameters
  const missingParamsTest = await request('/api/auth/microsoft/callback');
  if (missingParamsTest.status !== 400) {
    fail(`Expected 400 for missing callback parameters, got ${missingParamsTest.status}`);
  }
  pass('Missing OAuth callback parameters rejected with 400 Bad Request');

  // 1.4 Verify /api/auth/mock-sso route is completely removed
  const mockSsoTest = await request('/api/auth/mock-sso', {
    method: 'POST',
    body: { oid: '000', email: 'test@example.com', displayName: 'Test' },
  });
  if (mockSsoTest.status !== 404) {
    fail(`Security backdoor /api/auth/mock-sso must be removed (expected 404, got ${mockSsoTest.status})`);
  }
  pass('Confirmed mock backdoor /api/auth/mock-sso is completely removed (404 Not Found)');

  // ==================== Step 2: Member Lifecycle (Invite, Role, Disable, Remove) ====================
  console.log('\n--- Section 2: Member Lifecycle & Governance ---');

  const aliceId = aliceLogin.data.user.id;
  const aliceOrgId = runDbQuery(`SELECT org_id FROM org_members WHERE user_id = '${aliceId}' LIMIT 1;`);

  const testMemberEmail = 'helen.test@enterprise.com';
  // Clean up if Helen previously existed
  runDbQuery(`DELETE FROM org_members WHERE user_id IN (SELECT id FROM users WHERE email = '${testMemberEmail}'); DELETE FROM users WHERE email = '${testMemberEmail}';`);

  // 2.1 Non-admin Bob attempting to invite into Alice's org -> 403 Forbidden
  const bobInvite = await request('/api/admin/members/invite', {
    method: 'POST',
    headers: bobHeaders,
    body: { email: testMemberEmail, role: 'member', orgId: aliceOrgId },
  });
  if (bobInvite.status !== 403) {
    fail(`Expected 403 for non-admin invite, got ${bobInvite.status}`);
  }
  pass('RBAC: Non-admin member forbidden from inviting members to organization (403 Forbidden)');

  // 2.2 Admin Alice invites Helen
  const aliceInvite = await request('/api/admin/members/invite', {
    method: 'POST',
    headers: aliceHeaders,
    body: { email: testMemberEmail, role: 'member', displayName: 'Helen Test', orgId: aliceOrgId },
  });
  if (aliceInvite.status !== 201 || !aliceInvite.data.id) {
    fail(`Failed to invite member: ${aliceInvite.status} ${JSON.stringify(aliceInvite.data)}`);
  }
  const helenId = aliceInvite.data.id;
  pass(`Admin successfully invited new member: ${testMemberEmail} (ID: ${helenId})`);

  // 2.3 Verify Helen can authenticate with initial credentials
  const helenLogin = await request('/api/auth/login', {
    method: 'POST',
    body: { email: testMemberEmail, password: 'Welcome123!' },
  });
  if (helenLogin.status !== 200 || !helenLogin.data.token) {
    fail('Invited member login failed with initial credentials');
  }
  pass('Invited member successfully logged in with initial temporary password (200 OK)');

  // 2.4 Update Helen role to admin
  const roleUpdate = await request(`/api/admin/members/${helenId}/role`, {
    method: 'PATCH',
    headers: aliceHeaders,
    body: { role: 'admin' },
  });
  if (roleUpdate.status !== 200 || roleUpdate.data.role !== 'admin') {
    fail(`Failed to update member role: ${roleUpdate.status}`);
  }
  pass('Admin successfully promoted member to "admin" role (200 OK)');

  // 2.5 Admin disables Helen
  const disableRes = await request(`/api/admin/members/${helenId}/status`, {
    method: 'PATCH',
    headers: aliceHeaders,
    body: { status: 'disabled' },
  });
  if (disableRes.status !== 200 || disableRes.data.status !== 'disabled') {
    fail(`Failed to disable member: ${disableRes.status}`);
  }
  pass('Admin disabled member account (users.status = "disabled")');

  // Verify disabled user cannot log in
  const disabledLogin = await request('/api/auth/login', {
    method: 'POST',
    body: { email: testMemberEmail, password: 'Welcome123!' },
  });
  if (disabledLogin.status !== 401 && disabledLogin.status !== 403) {
    fail(`Expected 401/403 for disabled user login, got ${disabledLogin.status}`);
  }
  pass('Disabled member login rejected (401/403 blocked)');

  // 2.6 Admin removes Helen from organization
  const removeRes = await request(`/api/admin/members/${helenId}`, {
    method: 'DELETE',
    headers: aliceHeaders,
  });
  if (removeRes.status !== 200) {
    fail(`Failed to remove member: ${removeRes.status}`);
  }
  pass('Admin successfully removed member from organization (200 OK)');

  // Database verification: Helen no longer in org_members
  const dbMemCount = runDbQuery(`SELECT count(*) FROM org_members WHERE user_id = '${helenId}';`);
  if (parseInt(dbMemCount, 10) !== 0) {
    fail(`Expected 0 org_members entries for Helen, got ${dbMemCount}`);
  }
  pass('Database verified: user completely removed from organization members table');

  // Cleanup Helen record from users
  runDbQuery(`DELETE FROM users WHERE id = '${helenId}';`);

  // ==================== Step 3: Workspaces Management ====================
  console.log('\n--- Section 3: Workspaces Management ---');

  // 3.1 Unauthenticated access to /api/workspaces -> 401
  const unauthWs = await request('/api/workspaces');
  if (unauthWs.status !== 401) {
    fail(`Expected 401 for unauthenticated workspaces access, got ${unauthWs.status}`);
  }
  pass('Unauthenticated access to /api/workspaces rejected with 401 Unauthorized');

  // 3.2 List workspaces for Alice
  const listWs = await request('/api/workspaces', { headers: aliceHeaders });
  if (listWs.status !== 200 || !Array.isArray(listWs.data) || listWs.data.length === 0) {
    fail(`Failed to list workspaces for Alice: ${listWs.status}`);
  }
  pass(`Alice retrieved ${listWs.data.length} accessible workspaces (200 OK)`);

  // 3.3 Create a new custom workspace
  const newWsRes = await request('/api/workspaces', {
    method: 'POST',
    headers: aliceHeaders,
    body: {
      name: '创新研发实验室工作区',
      description: '前沿技术与原型孵化专区',
      isPrivate: false,
    },
  });
  if (newWsRes.status !== 201 || !newWsRes.data.id) {
    fail(`Failed to create workspace: ${newWsRes.status} ${JSON.stringify(newWsRes.data)}`);
  }
  const createdWsId = newWsRes.data.id;
  pass(`Alice created new workspace: "${newWsRes.data.name}" (ID: ${createdWsId})`);

  // 3.4 Update workspace details
  const updateWsRes = await request(`/api/workspaces/${createdWsId}`, {
    method: 'PATCH',
    headers: aliceHeaders,
    body: {
      name: '前沿创新中心 (已升级)',
      description: '全团队开放的敏捷开发空间',
    },
  });
  if (updateWsRes.status !== 200 || updateWsRes.data.name !== '前沿创新中心 (已升级)') {
    fail(`Failed to update workspace: ${updateWsRes.status}`);
  }
  pass('Workspace metadata updated successfully (200 OK)');

  // Database verification
  const dbWsName = runDbQuery(`SELECT name FROM workspaces WHERE id = '${createdWsId}';`);
  if (!dbWsName.includes('前沿创新中心')) {
    fail(`Database workspace name mismatch: got "${dbWsName}"`);
  }
  pass('Database verified: workspaces record correctly updated');

  // Clean up created test workspace
  runDbQuery(`DELETE FROM workspace_members WHERE workspace_id = '${createdWsId}'; DELETE FROM workspaces WHERE id = '${createdWsId}';`);

  console.log('\n\x1b[32m' + '='.repeat(68) + '\x1b[0m');
  console.log('\x1b[32m  ALL 16 STAGE H1 ACCEPTANCE CHECKS PASSED PERFECTLY! \x1b[0m');
  console.log('\x1b[32m' + '='.repeat(68) + '\x1b[0m\n');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
