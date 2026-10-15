/**
 * Comprehensive verification for:
 * 1. Admin download permissions & download count control on notes & attachments
 * 2. Download audit trail (download_logs)
 * 3. System operation audit trail (system_audit_logs)
 * 4. RBAC security enforcement (403 for non-admins & cross-tenant tampering)
 */

import { execSync } from 'child_process';

const BASE_URL = 'http://localhost:3000';

function runDbQuery(sql) {
  const flattened = sql.replace(/\s+/g, ' ').trim();
  const cmd = `docker exec -i note_postgres psql -U notes_admin -d antigravity_notes -t -A -c "${flattened.replace(/"/g, '\\"')}"`;
  return execSync(cmd, { encoding: 'utf-8' }).trim();
}

async function request(path, options = {}) {
  const res = await fetch(`${BASE_URL}${path}`, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...options.headers,
    },
  });
  const contentType = res.headers.get('content-type') || '';
  let data;
  if (contentType.includes('application/json')) {
    data = await res.json();
  } else {
    data = await res.text();
  }
  return { status: res.status, headers: res.headers, data };
}

async function run() {
  console.log('================================================================');
  console.log('🚀 Starting Verification: Admin Download Controls & Audit Logs');
  console.log('================================================================\n');

  let passed = 0;
  let failed = 0;

  function assert(condition, desc) {
    if (condition) {
      console.log(`  ✅ [PASS] ${desc}`);
      passed++;
    } else {
      console.error(`  ❌ [FAIL] ${desc}`);
      failed++;
    }
  }

  // 1. Authenticate Alice (Admin), Bob (Collaborator), and Frank (Regular Member)
  console.log('--- Step 1: Authentication & Auth Audit ---');
  const aliceLogin = await request('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({ email: 'alice@enterprise.com', password: 'AliceSecurePass123!' }),
  });
  assert(aliceLogin.status === 200 && aliceLogin.data.token, 'Alice (Admin) login successful');
  const aliceToken = aliceLogin.data.token;
  const aliceUser = aliceLogin.data.user;

  const bobLogin = await request('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({ email: 'bob@enterprise.com', password: 'BobSecurePass123!' }),
  });
  assert(bobLogin.status === 200 && bobLogin.data.token, 'Bob (Collaborator) login successful');
  const bobToken = bobLogin.data.token;
  const bobUser = bobLogin.data.user;

  // Frank Member
  const frankLogin = await request('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({ email: 'frank_test@enterprise.com', password: 'FrankPassword123!' }),
  });
  assert(frankLogin.status === 200 && frankLogin.data.token, 'Frank (Standard Member) login successful');
  const frankToken = frankLogin.data.token;

  // Get Alice's Organization ID
  const aliceOrgId = runDbQuery(`SELECT org_id FROM org_members WHERE user_id = '${aliceUser.id}' LIMIT 1;`);
  console.log(`  ℹ️ Alice Org ID: ${aliceOrgId}`);

  // 2. RBAC check: Standard Member Frank cannot access Admin Endpoints
  console.log('\n--- Step 2: RBAC Protection on Admin Endpoints ---');
  const frankResources = await request('/api/admin/downloads/resources', {
    headers: { Authorization: `Bearer ${frankToken}` },
  });
  assert(frankResources.status === 403, 'Regular member Frank accessing /api/admin/downloads/resources returns 403 Forbidden');

  const frankDownloadLogs = await request('/api/admin/downloads/logs', {
    headers: { Authorization: `Bearer ${frankToken}` },
  });
  assert(frankDownloadLogs.status === 403, 'Regular member Frank accessing /api/admin/downloads/logs returns 403 Forbidden');

  const frankSystemLogs = await request('/api/admin/system-logs', {
    headers: { Authorization: `Bearer ${frankToken}` },
  });
  assert(frankSystemLogs.status === 403, 'Regular member Frank accessing /api/admin/system-logs returns 403 Forbidden');

  // Bob trying to access Alice's org admin resources returns 403 Forbidden
  const bobAliceOrgRes = await request(`/api/admin/downloads/resources?orgId=${aliceOrgId}`, {
    headers: { Authorization: `Bearer ${bobToken}` },
  });
  assert(bobAliceOrgRes.status === 403, 'Bob accessing Alice org download resources returns 403 Forbidden');

  // 3. Admin Alice lists download resources
  console.log('\n--- Step 3: Admin Alice Lists Download Resources ---');
  const aliceResources = await request('/api/admin/downloads/resources', {
    headers: { Authorization: `Bearer ${aliceToken}` },
  });
  assert(aliceResources.status === 200 && Array.isArray(aliceResources.data), 'Alice gets download resources list (200 OK)');
  console.log(`  ℹ️ Alice organization downloadable resources count: ${aliceResources.data.length}`);

  // 4. Create a fresh note with an attachment for testing
  console.log('\n--- Step 4: Create Test Note & Attachment ---');
  const nbRes = await request('/api/notebooks', {
    headers: { Authorization: `Bearer ${aliceToken}` },
  });
  let notebookId = nbRes.data[0]?.id;
  if (!notebookId) {
    const createNb = await request('/api/notebooks', {
      method: 'POST',
      headers: { Authorization: `Bearer ${aliceToken}` },
      body: JSON.stringify({ name: 'Audit Test Notebook' }),
    });
    notebookId = createNb.data.id;
  }

  const createNote = await request('/api/notes', {
    method: 'POST',
    headers: { Authorization: `Bearer ${aliceToken}` },
    body: JSON.stringify({
      notebookId,
      title: 'Confidential Strategy Report - Download Controlled',
      content: '# Confidential Strategy 2026\n\nThis document is strictly audit-controlled.',
    }),
  });
  assert(createNote.status === 201, 'Created test note for download governance');
  const testNoteId = createNote.data.id;

  // Upload an attachment to this note using FormData
  const formData = new FormData();
  formData.append('file', new Blob(['CONFIDENTIAL_PAYLOAD_FOR_AUDIT_LOG_TEST'], { type: 'application/pdf' }), 'strategy_plan.pdf');

  const uploadRes = await fetch(`${BASE_URL}/api/notes/${testNoteId}/attachments`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${aliceToken}`,
    },
    body: formData,
  });
  const uploadData = await uploadRes.json();
  const testAttachmentId = uploadData.attachment?.id || uploadData.id;
  assert(uploadRes.status === 201 && testAttachmentId, 'Uploaded attachment to test note');

  // Share note with Bob so Bob has read permissions (viewer)
  const shareRes = await request(`/api/notes/${testNoteId}/permissions`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${aliceToken}` },
    body: JSON.stringify({ targetUserId: bobUser.id, role: 'viewer' }),
  });
  assert(shareRes.status === 201 || shareRes.status === 200, 'Shared note with Bob as viewer');

  // Bob cross-tenant tampering attempt: Bob tries to update Alice note download policy -> 403 Forbidden
  console.log('\n--- Step 5: Cross-Tenant Protection on Policy Update ---');
  const bobTamper = await request(`/api/admin/downloads/resources/note/${testNoteId}`, {
    method: 'PATCH',
    headers: { Authorization: `Bearer ${bobToken}` },
    body: JSON.stringify({ allowDownload: false }),
  });
  assert(bobTamper.status === 403, 'Bob updating Alice note policy blocked with 403 Forbidden');

  // 6. Admin Sets Attachment Download Limit (maxDownloads = 1)
  console.log('\n--- Step 6: Admin Sets Attachment Download Limit (maxDownloads = 1) ---');
  const updateAttPolicy = await request(`/api/admin/downloads/resources/attachment/${testAttachmentId}`, {
    method: 'PATCH',
    headers: { Authorization: `Bearer ${aliceToken}` },
    body: JSON.stringify({
      allowDownload: true,
      maxDownloads: 1,
      resetCount: true,
    }),
  });
  assert(updateAttPolicy.status === 200 && updateAttPolicy.data.updated.maxDownloads === 1, 'Admin set attachment maxDownloads = 1');

  // Bob downloads attachment 1st time -> Expected 200 OK
  console.log('\n--- Step 7: Bob First Attachment Download (Expected 200 OK) ---');
  const bobDl1 = await request(`/api/attachments/${testAttachmentId}/download`, {
    headers: { Authorization: `Bearer ${bobToken}` },
  });
  assert(bobDl1.status === 200, 'Bob 1st download succeeded with status 200 OK');

  // Bob downloads attachment 2nd time -> Expected 403 Forbidden (Limit exceeded)
  console.log('\n--- Step 8: Bob Second Attachment Download (Expected 403 Limit Exceeded) ---');
  const bobDl2 = await request(`/api/attachments/${testAttachmentId}/download`, {
    headers: { Authorization: `Bearer ${bobToken}` },
  });
  assert(bobDl2.status === 403, 'Bob 2nd download blocked with 403 Forbidden');
  assert(
    typeof bobDl2.data === 'object' && bobDl2.data.error && bobDl2.data.error.includes('最大下载次数限制'),
    `Rejection message matches limit exceeded: "${bobDl2.data?.error}"`
  );

  // 7. Test Note Download Permission Toggle
  console.log('\n--- Step 9: Admin Disables Note Download (allowDownload = false) ---');
  const updateNotePolicy = await request(`/api/admin/downloads/resources/note/${testNoteId}`, {
    method: 'PATCH',
    headers: { Authorization: `Bearer ${aliceToken}` },
    body: JSON.stringify({
      allowDownload: false,
    }),
  });
  assert(updateNotePolicy.status === 200 && updateNotePolicy.data.updated.allowDownload === false, 'Admin disabled note download');

  // Bob attempts note markdown export -> Expected 403 Forbidden
  console.log('\n--- Step 10: Bob Attempts Note Export (Expected 403 Download Disabled) ---');
  const bobExportMd = await request(`/api/notes/${testNoteId}/export/markdown`, {
    headers: { Authorization: `Bearer ${bobToken}` },
  });
  assert(bobExportMd.status === 403, 'Bob note export blocked with 403 Forbidden');
  assert(
    typeof bobExportMd.data === 'object' && bobExportMd.data.error && bobExportMd.data.error.includes('关闭'),
    `Rejection message matches policy disabled: "${bobExportMd.data?.error}"`
  );

  // Bob attempts note ZIP export -> Expected 403 Forbidden
  const bobExportZip = await request(`/api/notes/${testNoteId}/export/zip`, {
    headers: { Authorization: `Bearer ${bobToken}` },
  });
  assert(bobExportZip.status === 403, 'Bob note ZIP export blocked with 403 Forbidden');

  // 8. Verify Download Audit Logs
  console.log('\n--- Step 11: Admin Inspects Download Logs (download_logs) ---');
  const downloadLogsRes = await request('/api/admin/downloads/logs?limit=50', {
    headers: { Authorization: `Bearer ${aliceToken}` },
  });
  assert(downloadLogsRes.status === 200 && Array.isArray(downloadLogsRes.data.items), 'Alice retrieved download audit logs');
  const dlLogs = downloadLogsRes.data.items;
  console.log(`  ℹ️ Total download logs recorded: ${downloadLogsRes.data.total}`);

  const hasSuccessLog = dlLogs.some(
    (l) => l.attachmentId === testAttachmentId && l.status === 'success' && l.userEmail === 'bob@enterprise.com'
  );
  assert(hasSuccessLog, 'Verified Bob successful attachment download is recorded in download_logs');

  const hasLimitExceededLog = dlLogs.some(
    (l) => l.attachmentId === testAttachmentId && l.status === 'limit_exceeded' && l.userEmail === 'bob@enterprise.com'
  );
  assert(hasLimitExceededLog, 'Verified Bob limit_exceeded download is recorded in download_logs');

  const hasPermissionDeniedLog = dlLogs.some(
    (l) => l.noteId === testNoteId && l.status === 'permission_denied' && l.userEmail === 'bob@enterprise.com'
  );
  assert(hasPermissionDeniedLog, 'Verified Bob note export permission_denied is recorded in download_logs');

  // 9. Verify System Operation Audit Logs
  console.log('\n--- Step 12: Admin Inspects System Audit Logs (system_audit_logs) ---');
  const systemLogsRes = await request('/api/admin/system-logs?limit=50', {
    headers: { Authorization: `Bearer ${aliceToken}` },
  });
  assert(systemLogsRes.status === 200 && Array.isArray(systemLogsRes.data.items), 'Alice retrieved system audit logs');
  const sysLogs = systemLogsRes.data.items;
  console.log(`  ℹ️ Total system audit logs recorded: ${systemLogsRes.data.total}`);

  const hasLoginAudit = sysLogs.some((l) => l.action === 'AUTH_LOGIN');
  assert(hasLoginAudit, 'Verified AUTH_LOGIN recorded in system_audit_logs');

  const hasPolicyUpdateAudit = sysLogs.some((l) => l.action === 'DOWNLOAD_POLICY_UPDATE');
  assert(hasPolicyUpdateAudit, 'Verified DOWNLOAD_POLICY_UPDATE recorded in system_audit_logs');

  const hasDownloadBlockedAudit = sysLogs.some((l) => l.action === 'DOWNLOAD_BLOCKED');
  assert(hasDownloadBlockedAudit, 'Verified DOWNLOAD_BLOCKED recorded in system_audit_logs');

  // 10. Reset and re-enable controls test
  console.log('\n--- Step 13: Admin Resets Attachment Download Count ---');
  const resetAttRes = await request(`/api/admin/downloads/resources/attachment/${testAttachmentId}`, {
    method: 'PATCH',
    headers: { Authorization: `Bearer ${aliceToken}` },
    body: JSON.stringify({
      maxDownloads: 5,
      resetCount: true,
    }),
  });
  assert(resetAttRes.status === 200 && resetAttRes.data.updated.downloadCount === 0, 'Reset download_count to 0 successfully');

  // Bob can download again now!
  const bobDlRetry = await request(`/api/attachments/${testAttachmentId}/download`, {
    headers: { Authorization: `Bearer ${bobToken}` },
  });
  assert(bobDlRetry.status === 200, 'Bob can download again after admin reset count (200 OK)');

  // 11. Database direct confirmation
  console.log('\n--- Step 14: Direct PostgreSQL Verification ---');
  const dbDlCount = runDbQuery(`SELECT count(*) FROM download_logs WHERE note_id = '${testNoteId}' OR attachment_id = '${testAttachmentId}';`);
  assert(parseInt(dbDlCount, 10) >= 3, `PostgreSQL download_logs contains ${dbDlCount} entries for test resources`);

  const dbSysCount = runDbQuery(`SELECT count(*) FROM system_audit_logs WHERE action IN ('DOWNLOAD_POLICY_UPDATE', 'DOWNLOAD_BLOCKED');`);
  assert(parseInt(dbSysCount, 10) >= 2, `PostgreSQL system_audit_logs contains ${dbSysCount} entries for download actions`);

  console.log('\n================================================================');
  console.log(`🎉 Verification Complete: ${passed} Passed, ${failed} Failed`);
  console.log('================================================================\n');

  if (failed > 0) {
    process.exit(1);
  }
}

run().catch((err) => {
  console.error('Unhandled error during verification:', err);
  process.exit(1);
});
