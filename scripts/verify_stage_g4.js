// Stage G4 Verification: Organization Admin Console & Governance
// Validates:
// 1. Unauthenticated requests to /api/admin/* return 401 Unauthorized
// 2. Regular member (Frank) attempting admin endpoints returns 403 Forbidden
// 3. Admin (Alice) lists organization members (GET /api/admin/members -> 200 OK)
// 4. Admin updates member role (PATCH /api/admin/members/:id/role -> 200 OK)
// 5. Admin attempts self-disable -> 403 Forbidden
// 6. Admin disables member account (PATCH /api/admin/members/:id/status -> 200 OK)
// 7. Database verification: users.status = 'disabled'
// 8. Disabled user's existing token rejected with 403 Forbidden
// 9. Disabled user's login attempt rejected with 403 Forbidden
// 10. Admin re-enables member account (PATCH /api/admin/members/:id/status -> 200 OK)
// 11. Database verification: users.status = 'active'
// 12. Re-enabled user can authenticate and access API again (200 OK)
// 13. Admin views workspace topology (GET /api/admin/workspaces -> 200 OK)
// 14. Admin views AI audit logs (GET /api/admin/audit-logs -> 200 OK)
// 15. Admin views storage usage & quota (GET /api/admin/storage-usage -> 200 OK)
// 16. Regular member access to workspaces/audit/storage returns 403 Forbidden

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
  console.log('\x1b[35m  STAGE G4 ACCEPTANCE TESTS: ORGANIZATION ADMIN CONSOLE & GOVERNANCE \x1b[0m');
  console.log('\x1b[35m' + '='.repeat(68) + '\x1b[0m\n');

  // 1. Authenticate Alice (Admin)
  const aliceLogin = await request('/api/auth/login', {
    method: 'POST',
    body: { email: 'alice@enterprise.com', password: 'AliceSecurePass123!' },
  });
  if (aliceLogin.status !== 200) fail(`Alice login failed: ${aliceLogin.status}`);
  const aliceToken = aliceLogin.data.token;
  const aliceId = aliceLogin.data.user.id;
  const aliceHeaders = { Authorization: `Bearer ${aliceToken}` };
  pass(`Alice authenticated as Admin (ID: ${aliceId})`);

  // Query Alice's organization ID
  const aliceOrgId = runDbQuery(`SELECT org_id FROM org_members WHERE user_id = '${aliceId}' LIMIT 1;`);
  if (!aliceOrgId) fail('Could not find Alice org_id in DB');
  console.log(`    Alice Org ID: ${aliceOrgId}`);

  // Ensure a test member (Frank) exists in Alice's organization
  let frankUser = runDbQuery(`SELECT id FROM users WHERE email = 'frank_test@enterprise.com';`);
  let frankId = frankUser;
  if (!frankId) {
    // Register Frank
    const regRes = await request('/api/auth/register', {
      method: 'POST',
      body: {
        email: 'frank_test@enterprise.com',
        password: 'FrankPassword123!',
        displayName: 'Frank Member',
      },
    });
    if (regRes.status !== 201) fail(`Frank registration failed: ${regRes.status}`);
    frankId = regRes.data.user.id;
  }

  // Ensure Frank is a regular 'member' and has no admin roles
  runDbQuery(`UPDATE org_members SET role = 'member' WHERE user_id = '${frankId}';`);
  runDbQuery(`
    INSERT INTO org_members (org_id, user_id, role)
    VALUES ('${aliceOrgId}', '${frankId}', 'member')
    ON CONFLICT (org_id, user_id) DO UPDATE SET role = 'member';
  `);
  // Ensure Frank's status is active
  runDbQuery(`UPDATE users SET status = 'active' WHERE id = '${frankId}';`);

  // Login as Frank
  const frankLogin = await request('/api/auth/login', {
    method: 'POST',
    body: { email: 'frank_test@enterprise.com', password: 'FrankPassword123!' },
  });
  if (frankLogin.status !== 200) fail(`Frank login failed: ${frankLogin.status}`);
  const frankToken = frankLogin.data.token;
  const frankHeaders = { Authorization: `Bearer ${frankToken}` };
  pass(`Frank authenticated as standard member (ID: ${frankId})`);

  // 2. Unauthenticated check -> 401
  const unauthRes = await request('/api/admin/members');
  if (unauthRes.status !== 401) fail(`Expected 401 for unauthenticated /api/admin/members, got ${unauthRes.status}`);
  pass('Unauthenticated request to /api/admin/members returned 401 Unauthorized');

  // 3. Regular member (Frank) check -> 403
  const forbiddenRes = await request('/api/admin/members', { headers: frankHeaders });
  if (forbiddenRes.status !== 403) fail(`Expected 403 for member accessing /api/admin/members, got ${forbiddenRes.status}`);
  pass('Regular member Frank forbidden from /api/admin/members (403 Forbidden)');

  // 4. Admin (Alice) lists members -> 200
  const membersRes = await request('/api/admin/members', { headers: aliceHeaders });
  if (membersRes.status !== 200 || !Array.isArray(membersRes.data)) {
    fail(`Admin failed to list members: ${membersRes.status}`);
  }
  const foundFrank = membersRes.data.find((m) => m.id === frankId);
  if (!foundFrank) fail('Frank not found in organization members list');
  pass(`Admin successfully listed ${membersRes.data.length} organization members (200 OK)`);

  // 5. Admin updates member role to 'admin', then back to 'member'
  const promoteRes = await request(`/api/admin/members/${frankId}/role`, {
    method: 'PATCH',
    headers: aliceHeaders,
    body: { role: 'admin' },
  });
  if (promoteRes.status !== 200) fail(`Failed to promote member: ${promoteRes.status}`);
  pass(`Admin promoted Frank to admin role (200 OK)`);

  const demoteRes = await request(`/api/admin/members/${frankId}/role`, {
    method: 'PATCH',
    headers: aliceHeaders,
    body: { role: 'member' },
  });
  if (demoteRes.status !== 200) fail(`Failed to demote member: ${demoteRes.status}`);
  pass(`Admin restored Frank to member role (200 OK)`);

  // 6. Admin attempts self-disable -> 403 Forbidden
  const selfDisableRes = await request(`/api/admin/members/${aliceId}/status`, {
    method: 'PATCH',
    headers: aliceHeaders,
    body: { status: 'disabled' },
  });
  if (selfDisableRes.status !== 403) {
    fail(`Expected 403 for admin self-disable, got ${selfDisableRes.status}`);
  }
  pass('Admin self-disable rejected with 403 Forbidden');

  // 7. Admin disables Frank's account
  const disableRes = await request(`/api/admin/members/${frankId}/status`, {
    method: 'PATCH',
    headers: aliceHeaders,
    body: { status: 'disabled' },
  });
  if (disableRes.status !== 200) fail(`Failed to disable member: ${disableRes.status}`);
  pass(`Admin disabled Frank account (200 OK)`);

  // 8. Database verification of status = 'disabled'
  const dbStatusAfterDisable = runDbQuery(`SELECT status FROM users WHERE id = '${frankId}';`);
  if (dbStatusAfterDisable !== 'disabled') fail(`Expected db status 'disabled', got '${dbStatusAfterDisable}'`);
  pass(`Database verified: users.status = 'disabled' for Frank`);

  // 9. Frank attempts API call with existing token -> 403 Forbidden
  const disabledApiRes = await request('/api/notes', { headers: frankHeaders });
  if (disabledApiRes.status !== 403) {
    fail(`Expected 403 for disabled user API call, got ${disabledApiRes.status}`);
  }
  pass('Disabled user request with existing token blocked with 403 Forbidden');

  // 10. Frank attempts login -> 403 Forbidden
  const disabledLoginRes = await request('/api/auth/login', {
    method: 'POST',
    body: { email: 'frank_test@enterprise.com', password: 'FrankPassword123!' },
  });
  if (disabledLoginRes.status !== 403) {
    fail(`Expected 403 for disabled user login, got ${disabledLoginRes.status}`);
  }
  pass('Disabled user login blocked with 403 Forbidden');

  // 11. Admin re-enables Frank
  const enableRes = await request(`/api/admin/members/${frankId}/status`, {
    method: 'PATCH',
    headers: aliceHeaders,
    body: { status: 'active' },
  });
  if (enableRes.status !== 200) fail(`Failed to re-enable member: ${enableRes.status}`);
  pass(`Admin re-enabled Frank account (200 OK)`);

  // 12. Database verification of status = 'active'
  const dbStatusAfterEnable = runDbQuery(`SELECT status FROM users WHERE id = '${frankId}';`);
  if (dbStatusAfterEnable !== 'active') fail(`Expected db status 'active', got '${dbStatusAfterEnable}'`);
  pass(`Database verified: users.status = 'active' for Frank`);

  // 13. Frank can login and call API again
  const reLoginRes = await request('/api/auth/login', {
    method: 'POST',
    body: { email: 'frank_test@enterprise.com', password: 'FrankPassword123!' },
  });
  if (reLoginRes.status !== 200) fail(`Frank re-login failed: ${reLoginRes.status}`);
  const frankNewHeaders = { Authorization: `Bearer ${reLoginRes.data.token}` };
  const frankNotesRes = await request('/api/notes', { headers: frankNewHeaders });
  if (frankNotesRes.status !== 200) fail(`Frank API call failed after re-enable: ${frankNotesRes.status}`);
  pass('Re-enabled member successfully logged in and accessed API (200 OK)');

  // 14. Admin views Workspaces topology
  const wsRes = await request('/api/admin/workspaces', { headers: aliceHeaders });
  if (wsRes.status !== 200 || !Array.isArray(wsRes.data)) {
    fail(`Failed to get admin workspaces: ${wsRes.status}`);
  }
  pass(`Admin retrieved ${wsRes.data.length} organization workspaces (200 OK)`);

  // 15. Admin views AI Audit Logs
  const auditRes = await request('/api/admin/audit-logs', { headers: aliceHeaders });
  if (auditRes.status !== 200 || !auditRes.data || !Array.isArray(auditRes.data.items)) {
    fail(`Failed to get admin audit logs: ${auditRes.status}`);
  }
  pass(`Admin retrieved ${auditRes.data.total} AI audit log entries (200 OK)`);

  // 16. Admin views Storage Usage & Quota stats
  const storageRes = await request('/api/admin/storage-usage', { headers: aliceHeaders });
  if (storageRes.status !== 200 || !storageRes.data) {
    fail(`Failed to get admin storage usage: ${storageRes.status}`);
  }
  const s = storageRes.data;
  if (typeof s.totalNotes !== 'number' || typeof s.totalAttachments !== 'number' || typeof s.quotaBytes !== 'number') {
    fail(`Storage response missing expected fields: ${JSON.stringify(s)}`);
  }
  pass(`Admin retrieved storage metrics (Notes: ${s.totalNotes}, Attachments: ${s.totalAttachments}, Usage: ${s.usagePercentage}%, Quota: ${(s.quotaBytes / (1024*1024*1024)).toFixed(0)}GB) (200 OK)`);

  // 17. Frank attempts admin workspaces / audit / storage -> all 403 Forbidden
  const frankWs = await request('/api/admin/workspaces', { headers: frankNewHeaders });
  const frankAudit = await request('/api/admin/audit-logs', { headers: frankNewHeaders });
  const frankStorage = await request('/api/admin/storage-usage', { headers: frankNewHeaders });
  if (frankWs.status !== 403 || frankAudit.status !== 403 || frankStorage.status !== 403) {
    fail(`Expected 403 for member accessing admin sub-resources, got: ws=${frankWs.status}, audit=${frankAudit.status}, storage=${frankStorage.status}`);
  }
  pass('Regular member forbidden from workspaces, audit-logs, and storage-usage (403 Forbidden across all endpoints)');

  console.log('\n\x1b[32m' + '='.repeat(68) + '\x1b[0m');
  console.log('\x1b[32m  ALL 17 STAGE G4 ACCEPTANCE CHECKS PASSED PERFECTLY! \x1b[0m');
  console.log('\x1b[32m' + '='.repeat(68) + '\x1b[0m\n');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
