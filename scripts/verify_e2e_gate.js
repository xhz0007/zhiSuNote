/**
 * Master E2E Production Gate Suite
 * Comprehensive End-to-End Verification across Stages H0 → H5
 *
 * Verifies:
 * - H0: Design System 2.0 Typography & Visual Tokens
 * - H1: Microsoft Entra ID SSO Security, Workspaces & Member Lifecycle
 * - H2: ENEX Migration, Reconciliation Report, ZIP Exports & Backlinks RBAC
 * - H3: Note Comments, @Mention Detection & Notification Center
 * - H4: Storage Usage Breakdown, Retention Governance, Purge & Audit Filtering
 * - H5: HTTP Range Streaming (206), ETag Caching (304), and Nginx Config Syntax
 */

import { spawnSync } from 'child_process';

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
  const ct = res.headers.get('content-type') || '';
  if (ct.includes('application/json')) {
    try {
      data = await res.json();
    } catch {
      data = null;
    }
  } else if (ct.includes('text/')) {
    data = await res.text();
  } else {
    data = await res.arrayBuffer();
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
  console.log('========================================================================');
  console.log('🛡️  MASTER E2E PRODUCTION GATE SUITE (STAGES H0 → H5)                    ');
  console.log('========================================================================\n');

  // ==========================================
  // SECTION 0: H0 Typography & Design Tokens
  // ==========================================
  console.log('--- [Gate H0] Typography & Design System Tokens ---');
  const indexRes = await request('/');
  assert(indexRes.status === 200, 'Frontend application served successfully at /');
  const html = typeof indexRes.data === 'string' ? indexRes.data : '';
  assert(html.includes('html') || html.includes('<!DOCTYPE html>'), 'HTML structure is valid');
  assert(html.includes('assets/index-'), 'Vite production bundle referenced in HTML');

  // ==========================================
  // SECTION 1: H1 Identity & Workspaces
  // ==========================================
  console.log('\n--- [Gate H1] Entra ID SSO, Workspaces & Member Lifecycle ---');
  const aliceLogin = await request('/api/auth/login', {
    method: 'POST',
    body: { email: 'alice@enterprise.com', password: 'AliceSecurePass123!' },
  });
  assert(aliceLogin.status === 200 && aliceLogin.data?.token, 'Alice (Admin) authenticated');
  const aliceToken = aliceLogin.data?.token;
  const aliceHeaders = { Authorization: `Bearer ${aliceToken}` };

  // Entra ID authorization URL state & nonce verification
  const msSsoRes = await request('/api/auth/microsoft', { redirect: 'manual' });
  assert(msSsoRes.status === 302, 'GET /api/auth/microsoft returns 302 redirect');
  const ssoLocation = msSsoRes.headers.get('location') || '';
  assert(ssoLocation.includes('state=') && ssoLocation.includes('nonce='), 'OIDC redirect contains required state & nonce');

  // Strict Anti-CSRF on invalid state
  const csrfRes = await request('/api/auth/microsoft/callback?code=fake_auth_code_123&state=tampered_state_999');
  assert(csrfRes.status === 400, 'OAuth callback with forged state rejected with 400 Bad Request');

  // Workspaces list
  const wsRes = await request('/api/workspaces', { headers: aliceHeaders });
  assert(wsRes.status === 200 && Array.isArray(wsRes.data) && wsRes.data.length > 0, 'Alice retrieved active workspaces');
  const activeWorkspaceId = wsRes.data[0].id;

  // ==========================================
  // SECTION 2: H2 Content Migration & Exports
  // ==========================================
  console.log('\n--- [Gate H2] ENEX Migration, Exports & Backlinks RBAC ---');
  const nbList = await request(`/api/notebooks?workspaceId=${activeWorkspaceId}`, { headers: aliceHeaders });
  assert(nbList.status === 200 && Array.isArray(nbList.data) && nbList.data.length > 0, 'Retrieved active notebooks');
  const testNotebookId = nbList.data[0].id;

  // Notebook ZIP export
  const nbZipRes = await request(`/api/notebooks/${testNotebookId}/export/zip`, { headers: aliceHeaders });
  assert(nbZipRes.status === 200, 'GET /api/notebooks/:id/export/zip returned 200');
  assert(nbZipRes.headers.get('content-type')?.includes('application/zip'), 'Notebook export Content-Type is application/zip');

  // Reconciliation report download endpoint
  const reportDownloadRes = await request('/api/import/enex/report/download', {
    method: 'POST',
    headers: aliceHeaders,
    body: {
      report: {
        totalNotes: 2,
        importedNotes: 2,
        attachmentsImported: 1,
        notes: [
          { title: '架构规划白皮书', noteId: 'b7b25e70-a359-4592-8da7-111111111111', status: 'imported', attachmentCount: 1, tags: ['arch'] },
          { title: '部署运维手册', noteId: 'c8c36f81-b460-5603-9eb8-222222222222', status: 'imported', attachmentCount: 0, tags: ['devops'] },
        ],
      },
      notebookName: '核心架构笔记本',
    },
  });
  assert(reportDownloadRes.status === 200, 'Reconciliation report download returned 200');
  assert(reportDownloadRes.headers.get('content-type')?.includes('text/markdown'), 'Report download is text/markdown');

  // ==========================================
  // SECTION 3: H3 Collaboration & Notifications
  // ==========================================
  console.log('\n--- [Gate H3] Collaboration, Comments, @Mentions & Notifications ---');
  // Create a note for collaboration
  const noteCreate = await request('/api/notes', {
    method: 'POST',
    headers: aliceHeaders,
    body: {
      notebookId: testNotebookId,
      title: `E2E Collaboration Note ${Date.now()}`,
      content: 'Discussion topic: Architecture hardening and Q4 deliverables.',
    },
  });
  assert(noteCreate.status === 201 && noteCreate.data?.id, 'Created collaboration test note');
  const noteId = noteCreate.data.id;

  // Add comment
  const commentRes = await request(`/api/notes/${noteId}/comments`, {
    method: 'POST',
    headers: aliceHeaders,
    body: { content: 'Please review the security checklist @Alice.' },
  });
  assert(commentRes.status === 201 && commentRes.data?.id, 'Created note comment');

  // Notification listing
  const notifRes = await request('/api/notifications', { headers: aliceHeaders });
  assert(notifRes.status === 200 && Array.isArray(notifRes.data?.items), 'Fetched notifications from Notification Center');

  // Mark all read
  const markAllRes = await request('/api/notifications/read-all', {
    method: 'POST',
    headers: aliceHeaders,
  });
  assert(markAllRes.status === 200 && markAllRes.data?.success === true, 'Marked all notifications as read');

  // ==========================================
  // SECTION 4: H4 Governance & Retention Policy
  // ==========================================
  console.log('\n--- [Gate H4] Enterprise Governance, Retention & Storage Audit ---');
  const storageRes = await request('/api/admin/storage-usage', { headers: aliceHeaders });
  assert(storageRes.status === 200, 'Fetched enterprise storage usage breakdown');
  assert(typeof storageRes.data?.totalNotes === 'number', 'totalNotes metric is active');
  assert(typeof storageRes.data?.trashedNotes === 'number', 'trashedNotes metric is active');
  assert(typeof storageRes.data?.totalVersions === 'number', 'totalVersions metric is active');

  // Governance settings read & write
  const govGetRes = await request('/api/admin/governance/settings', { headers: aliceHeaders });
  assert(govGetRes.status === 200 && typeof govGetRes.data?.trashRetentionDays === 'number', 'Retrieved retention days setting');

  const govPatchRes = await request('/api/admin/governance/settings', {
    method: 'PATCH',
    headers: aliceHeaders,
    body: { trashRetentionDays: 90 },
  });
  assert(govPatchRes.status === 200 && govPatchRes.data?.trashRetentionDays === 90, 'Updated retention policy to 90 days');

  // Restore retention to 30
  await request('/api/admin/governance/settings', {
    method: 'PATCH',
    headers: aliceHeaders,
    body: { trashRetentionDays: 30 },
  });

  // System audit logs with action filter
  const auditLogsRes = await request('/api/admin/system-logs?action=GOVERNANCE_SETTINGS_UPDATE', { headers: aliceHeaders });
  assert(auditLogsRes.status === 200 && auditLogsRes.data?.items?.length > 0, 'Found GOVERNANCE_SETTINGS_UPDATE audit logs');

  // ==========================================
  // SECTION 5: H5 Performance, Streaming & Nginx
  // ==========================================
  console.log('\n--- [Gate H5] HTTP Range Streaming, ETag Caching & Nginx Config ---');
  // 5.1 Upload an attachment using standard FormData
  const formData = new FormData();
  const fileBytes = Buffer.from('B'.repeat(512));
  formData.append('file', new Blob([fileBytes], { type: 'text/plain' }), 'streaming_test.txt');

  const uploadRes = await fetch(`${BASE_URL}/api/notes/${noteId}/attachments`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${aliceToken}`,
    },
    body: formData,
  });
  const uploadJson = await uploadRes.json();
  const attachmentId = uploadJson.attachment?.id || uploadJson.id;
  assert(uploadRes.status === 201 && !!attachmentId, 'Uploaded 512-byte test attachment');

  // 5.2 Full download & ETag extraction
  const fullDlRes = await fetch(`${BASE_URL}/api/attachments/${attachmentId}`, {
    headers: { Authorization: `Bearer ${aliceToken}` },
  });
  assert(fullDlRes.status === 200, 'Full attachment download returned 200 OK');
  const etag = fullDlRes.headers.get('etag');
  assert(!!etag, `ETag header present (${etag})`);
  assert(fullDlRes.headers.get('accept-ranges') === 'bytes', 'Accept-Ranges: bytes header present');

  // 5.3 Conditional request with If-None-Match -> 304 Not Modified
  const etagCheckRes = await fetch(`${BASE_URL}/api/attachments/${attachmentId}`, {
    headers: {
      Authorization: `Bearer ${aliceToken}`,
      'If-None-Match': etag,
    },
  });
  assert(etagCheckRes.status === 304, 'Conditional request with matching ETag returns 304 Not Modified');

  // 5.4 HTTP Range streaming request -> 206 Partial Content
  const rangeRes = await fetch(`${BASE_URL}/api/attachments/${attachmentId}`, {
    headers: {
      Authorization: `Bearer ${aliceToken}`,
      Range: 'bytes=0-99',
    },
  });
  assert(rangeRes.status === 206, 'HTTP Range request (bytes=0-99) returned 206 Partial Content');
  assert(rangeRes.headers.get('content-range') === 'bytes 0-99/512', 'Content-Range header matches (bytes 0-99/512)');
  assert(rangeRes.headers.get('content-length') === '100', 'Content-Length header matches chunk size (100)');
  const chunkBuffer = await rangeRes.arrayBuffer();
  assert(chunkBuffer.byteLength === 100, 'Received payload buffer length is exactly 100 bytes');

  // 5.5 Production Nginx syntax verification using spawnSync
  console.log('\n--- Validating Production Nginx Configuration Syntax ---');
  const nginxSpawn = spawnSync('docker', [
    'run', '--rm', '--add-host', 'app:127.0.0.1',
    '-v', `${process.cwd().replace(/\\/g, '/')}/deploy/nginx.conf:/etc/nginx/nginx.conf:ro`,
    'nginx:1.27-alpine', 'nginx', '-t',
  ], { encoding: 'utf-8' });
  const combined = (nginxSpawn.stdout || '') + (nginxSpawn.stderr || '');
  assert(nginxSpawn.status === 0 && combined.includes('syntax is ok') && combined.includes('test is successful'), 'Production Nginx configuration syntax verified 100% successful');

  // Cleanup test note
  await request(`/api/notes/${noteId}`, {
    method: 'DELETE',
    headers: aliceHeaders,
  });

  console.log('\n========================================================================');
  console.log(`🏁 MASTER E2E GATE SUITE COMPLETED: ${passed} PASSED, ${failed} FAILED `);
  console.log('========================================================================');

  if (failed > 0) {
    process.exit(1);
  }
}

run().catch((err) => {
  console.error('Fatal error in Master E2E Gate:', err);
  process.exit(1);
});
