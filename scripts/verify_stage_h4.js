/**
 * Stage H4 Automated Verification Suite
 * Verifies:
 * 1. Storage usage breakdown (active notes, trashed notes, versions, comments, attachments)
 * 2. Governance settings (retention days read & write)
 * 3. Expired trash purge mechanism & physical cleanup
 * 4. Audit filtering by action and date range
 * 5. Strict RBAC enforcement on governance endpoints with real non-admin member
 */

const BASE_URL = process.env.TEST_BASE_URL || 'http://localhost:3000';

async function request(path, options = {}) {
  const headers = {
    'Content-Type': 'application/json',
    ...(options.headers || {}),
  };
  let body = options.body;
  if (body && typeof body === 'object') {
    body = JSON.stringify(body);
  }

  const url = `${BASE_URL}${path}`;
  const res = await fetch(url, {
    ...options,
    headers,
    body,
  });
  let data;
  try {
    data = await res.json();
  } catch {
    data = null;
  }
  return { status: res.status, headers: res.headers, data };
}

let passed = 0;
let failed = 0;

function assert(condition, message) {
  if (condition) {
    console.log(`  ✅ [PASS] ${message}`);
    passed++;
  } else {
    console.error(`  ❌ [FAIL] ${message}`);
    failed++;
  }
}

async function run() {
  console.log('====================================================');
  console.log('🚀 Stage H4: Governance, Storage & Audit Verification');
  console.log('====================================================\n');

  // 1. Authenticate Alice (Admin)
  console.log('Step 1: Authenticating Alice (Admin)...');
  const aliceLogin = await request('/api/auth/login', {
    method: 'POST',
    body: { email: 'alice@enterprise.com', password: 'AliceSecurePass123!' },
  });
  assert(aliceLogin.status === 200 && aliceLogin.data?.token, 'Alice (Admin) logged in successfully');
  const aliceToken = aliceLogin.data?.token;
  const aliceHeaders = { Authorization: `Bearer ${aliceToken}` };

  // 2. Invite a non-admin member to test pure RBAC
  console.log('\nStep 2: Inviting a non-admin member to verify RBAC security isolation...');
  const testMemberEmail = `member_h4_${Date.now()}@enterprise.com`;
  const inviteRes = await request('/api/admin/members/invite', {
    method: 'POST',
    headers: aliceHeaders,
    body: {
      email: testMemberEmail,
      role: 'member',
      displayName: 'H4 NonAdmin Member',
    },
  });
  assert(inviteRes.status === 201 && inviteRes.data?.id, 'Invited non-admin member into organization');
  const memberId = inviteRes.data?.id;

  const memberLogin = await request('/api/auth/login', {
    method: 'POST',
    body: { email: testMemberEmail, password: 'Welcome123!' },
  });
  assert(memberLogin.status === 200 && memberLogin.data?.token, 'Non-admin member authenticated with initial password');
  const memberToken = memberLogin.data?.token;
  const memberHeaders = { Authorization: `Bearer ${memberToken}` };

  // 2.1 Test non-admin RBAC blocking
  const nonAdminGovGet = await request('/api/admin/governance/settings', { headers: memberHeaders });
  assert(nonAdminGovGet.status === 403, 'Non-admin GET /api/admin/governance/settings blocked with 403 Forbidden');

  const nonAdminGovPatch = await request('/api/admin/governance/settings', {
    method: 'PATCH',
    headers: memberHeaders,
    body: { trashRetentionDays: 15 },
  });
  assert(nonAdminGovPatch.status === 403, 'Non-admin PATCH /api/admin/governance/settings blocked with 403 Forbidden');

  const nonAdminPurge = await request('/api/admin/trash/purge-expired', {
    method: 'POST',
    headers: memberHeaders,
    body: { days: 30 },
  });
  assert(nonAdminPurge.status === 403, 'Non-admin POST /api/admin/trash/purge-expired blocked with 403 Forbidden');

  // Clean up non-admin member
  await request(`/api/admin/members/${memberId}`, {
    method: 'DELETE',
    headers: aliceHeaders,
  });

  // 3. Storage Usage Breakdown Verification
  console.log('\nStep 3: Admin (Alice) retrieves storage usage breakdown...');
  const storageRes = await request('/api/admin/storage-usage', { headers: aliceHeaders });
  assert(storageRes.status === 200, 'Alice GET /api/admin/storage-usage succeeded with 200');
  const usage = storageRes.data;
  assert(typeof usage.totalNotes === 'number', `totalNotes is present (${usage.totalNotes})`);
  assert(typeof usage.trashedNotes === 'number', `trashedNotes is present (${usage.trashedNotes})`);
  assert(typeof usage.totalVersions === 'number', `totalVersions is present (${usage.totalVersions})`);
  assert(typeof usage.totalComments === 'number', `totalComments is present (${usage.totalComments})`);
  assert(typeof usage.totalAttachments === 'number', `totalAttachments is present (${usage.totalAttachments})`);
  assert(typeof usage.totalMegabytes === 'number', `totalMegabytes is present (${usage.totalMegabytes} MB)`);
  assert(usage.quotaBytes === 10 * 1024 * 1024 * 1024, 'Storage quota is 10 GB (10,737,418,240 bytes)');

  // 4. Governance Retention Settings Configuration
  console.log('\nStep 4: Admin retrieves and updates retention settings...');
  const govGet = await request('/api/admin/governance/settings', { headers: aliceHeaders });
  assert(govGet.status === 200 && typeof govGet.data?.trashRetentionDays === 'number', 'GET governance settings returns current days');

  const govPatch = await request('/api/admin/governance/settings', {
    method: 'PATCH',
    headers: aliceHeaders,
    body: { trashRetentionDays: 60 },
  });
  assert(govPatch.status === 200 && govPatch.data?.trashRetentionDays === 60, 'PATCH governance settings updated to 60 days');

  // Verify updated in GET
  const govGet2 = await request('/api/admin/governance/settings', { headers: aliceHeaders });
  assert(govGet2.data?.trashRetentionDays === 60, 'Verified retention policy persisted in database as 60 days');

  // 5. Expired Trash Purge Execution
  console.log('\nStep 5: Admin runs expired trash purge...');
  // First create a note and trash it
  const nbRes = await request('/api/notebooks', { headers: aliceHeaders });
  const nbId = nbRes.data?.[0]?.id;
  assert(!!nbId, 'Found notebook for trash purge test');

  const testTitle = `Purge Candidate Note ${Date.now()}`;
  const createNoteRes = await request('/api/notes', {
    method: 'POST',
    headers: aliceHeaders,
    body: {
      notebookId: nbId,
      title: testTitle,
      content: 'This note will be trashed and tested for purge.',
    },
  });
  const noteId = createNoteRes.data?.id;
  assert(createNoteRes.status === 201 && !!noteId, 'Created test note for trash purge');

  // Trash the note
  const trashRes = await request(`/api/notes/${noteId}`, {
    method: 'DELETE',
    headers: aliceHeaders,
  });
  assert(trashRes.status === 200, 'Note moved to trash');

  // Purge with days = 0 (purges notes older than or equal to 0 days, i.e. now)
  const purgeRes = await request('/api/admin/trash/purge-expired', {
    method: 'POST',
    headers: aliceHeaders,
    body: { days: 0 },
  });
  assert(purgeRes.status === 200 && purgeRes.data?.success === true, 'Purge executed successfully');
  assert(purgeRes.data?.purgedCount >= 1, `Purged ${purgeRes.data?.purgedCount} expired note(s)`);

  // Verify note is gone from trash
  const checkNote = await request(`/api/notes/${noteId}`, { headers: aliceHeaders });
  assert(checkNote.status === 404, 'Purged note confirmed permanently erased from database');

  // 6. Audit Logging and Filtering by Action & Date Range
  console.log('\nStep 6: Verifying audit logs and filtering capabilities...');
  const sysLogsRes = await request('/api/admin/system-logs?action=GOVERNANCE_SETTINGS_UPDATE', { headers: aliceHeaders });
  assert(sysLogsRes.status === 200, 'GET /api/admin/system-logs with action filter succeeded');
  const govLogs = sysLogsRes.data?.items || [];
  assert(govLogs.length > 0, 'Found GOVERNANCE_SETTINGS_UPDATE audit log entry');
  assert(govLogs[0]?.details?.trashRetentionDays === 60, 'Audit log records correct details');

  const purgeLogsRes = await request('/api/admin/system-logs?action=TRASH_RETENTION_PURGE', { headers: aliceHeaders });
  assert(purgeLogsRes.status === 200, 'GET /api/admin/system-logs for TRASH_RETENTION_PURGE succeeded');
  const purgeLogs = purgeLogsRes.data?.items || [];
  assert(purgeLogs.length > 0, 'Found TRASH_RETENTION_PURGE audit log entry');

  // Date range filtering test
  const today = new Date().toISOString().split('T')[0];
  const dateLogsRes = await request(`/api/admin/system-logs?startDate=${today}&limit=10`, { headers: aliceHeaders });
  assert(dateLogsRes.status === 200, 'GET /api/admin/system-logs with startDate filter succeeded');
  assert(dateLogsRes.data?.items?.length > 0, 'Date filtered system logs returned entries');

  const dlLogsDateRes = await request(`/api/admin/downloads/logs?startDate=${today}&limit=10`, { headers: aliceHeaders });
  assert(dlLogsDateRes.status === 200, 'GET /api/admin/downloads/logs with startDate filter succeeded');

  // Clean up: restore retention days back to 30
  await request('/api/admin/governance/settings', {
    method: 'PATCH',
    headers: aliceHeaders,
    body: { trashRetentionDays: 30 },
  });

  console.log('\n====================================================');
  console.log(`🏁 Stage H4 Verification Complete: ${passed} Passed, ${failed} Failed`);
  console.log('====================================================');

  if (failed > 0) {
    process.exit(1);
  }
}

run().catch((err) => {
  console.error('Fatal error running H4 verification:', err);
  process.exit(1);
});
