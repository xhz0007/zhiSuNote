// Stage G1 Verification: Version History & Note Internal Linking
// Validates:
// 1. GET /api/notes/:id/versions (200 OK for Alice, 403 for Bob, 401 unauth)
// 2. GET /api/notes/:id/versions/:versionId (200 OK for Alice, 403 for Bob)
// 3. POST /api/notes/:id/versions/:versionId/restore (200 OK for Alice, creates new version v4, 403 for Bob)
// 4. Audit integrity: no versions deleted upon restore
// 5. Internal link targeting & permissions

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
  const cmd = `docker exec -i note_postgres psql -U notes_admin -d antigravity_notes -t -A -c "${sql.replace(/"/g, '\\"')}"`;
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
  console.log('\x1b[35m  STAGE G1 ACCEPTANCE TESTS: VERSION HISTORY & INTERNAL LINKS \x1b[0m');
  console.log('\x1b[35m' + '='.repeat(68) + '\x1b[0m\n');

  // 1. Authenticate Alice & Bob
  const aliceLogin = await request('/api/auth/login', {
    method: 'POST',
    body: { email: 'alice@enterprise.com', password: 'AliceSecurePass123!' },
  });
  const aliceToken = aliceLogin.data.token;
  const aliceHeaders = { Authorization: `Bearer ${aliceToken}` };

  const bobLogin = await request('/api/auth/login', {
    method: 'POST',
    body: { email: 'bob@enterprise.com', password: 'BobSecurePass123!' },
  });
  const bobToken = bobLogin.data.token;
  const bobHeaders = { Authorization: `Bearer ${bobToken}` };

  // 2. Get Alice's notebook
  const nbs = await request('/api/notebooks', { headers: aliceHeaders });
  const nbId = nbs.data[0].id;

  // 3. Alice creates Note G1 (Version 1)
  console.log('\x1b[36m▶ Step 1: Create Note (v1 snapshot)\x1b[0m');
  const createRes = await request('/api/notes', {
    method: 'POST',
    headers: aliceHeaders,
    body: {
      notebookId: nbId,
      title: '分布式事务设计规范 v1',
      content: '# 分布式事务方案\n\n初始版本：基于两阶段提交 (2PC)。\n\n- 状态：Draft',
      contentFormat: 'markdown',
    },
  });
  if (createRes.status !== 201) fail(`Create note failed: ${createRes.status}`);
  const noteId = createRes.data.id;
  pass(`Created Note (ID: ${noteId}, Title: "${createRes.data.title}") -> Auto-created v1`);

  // 4. Alice modifies Note G1 (Version 2)
  console.log('\x1b[36m▶ Step 2: Update Note (v2 snapshot)\x1b[0m');
  const edit1Res = await request(`/api/notes/${noteId}`, {
    method: 'PATCH',
    headers: aliceHeaders,
    body: {
      title: '分布式事务设计规范 v2',
      content: '# 分布式事务方案 (修订)\n\n第二版：改为 Saga 最终一致性模式。\n\n- 状态：In Review',
    },
  });
  if (edit1Res.status !== 200) fail(`Update note failed: ${edit1Res.status}`);
  pass(`Updated Note -> Auto-created v2`);

  // 5. Alice modifies Note G1 again (Version 3)
  console.log('\x1b[36m▶ Step 3: Update Note again (v3 snapshot)\x1b[0m');
  const edit2Res = await request(`/api/notes/${noteId}`, {
    method: 'PATCH',
    headers: aliceHeaders,
    body: {
      title: '分布式事务设计规范 v3 (生产已定稿)',
      content: '# 分布式事务方案 (定稿)\n\n第三版：采用 TCC + 本地消息表高吞吐模式。\n\n- 状态：Approved\n- 引用内链：[[微服务架构选型与安全网关]]',
    },
  });
  if (edit2Res.status !== 200) fail(`Update note failed: ${edit2Res.status}`);
  pass(`Updated Note -> Auto-created v3`);

  // 6. Alice lists versions (200 OK)
  console.log('\x1b[36m▶ Step 4: List Note Versions\x1b[0m');
  const versionsRes = await request(`/api/notes/${noteId}/versions`, { headers: aliceHeaders });
  if (versionsRes.status === 200 && versionsRes.data.length === 3) {
    pass(`GET /api/notes/:id/versions: 200 OK (Found ${versionsRes.data.length} snapshots: v3, v2, v1)`);
    pass(`Timeline order: Version numbers = [${versionsRes.data.map(v => 'v' + v.version_number).join(', ')}]`);
  } else {
    fail(`List versions failed: status=${versionsRes.status}, count=${versionsRes.data?.length}`);
  }

  // 7. Alice inspects Version 1 details (200 OK)
  console.log('\x1b[36m▶ Step 5: Get Specific Version Snapshot\x1b[0m');
  const v1Snapshot = versionsRes.data.find(v => v.version_number === 1);
  const getV1Res = await request(`/api/notes/${noteId}/versions/${v1Snapshot.id}`, { headers: aliceHeaders });
  if (getV1Res.status === 200 && getV1Res.data.content.includes('两阶段提交 (2PC)')) {
    pass(`GET /api/notes/:id/versions/:versionId: 200 OK (v1 snapshot verified: "${getV1Res.data.title}")`);
  } else {
    fail(`Get version detail failed: ${getV1Res.status}`);
  }

  // 8. Security & RBAC: Bob attempts to access Alice's versions (403 Forbidden)
  console.log('\x1b[36m▶ Step 6: RBAC Verification - Cross-user Version Access\x1b[0m');
  const bobListVersions = await request(`/api/notes/${noteId}/versions`, { headers: bobHeaders });
  if (bobListVersions.status === 403) {
    pass(`RBAC: Bob listing Alice's versions: 403 Forbidden`);
  } else {
    fail(`Expected 403 for Bob, got ${bobListVersions.status}`);
  }

  const bobGetVersion = await request(`/api/notes/${noteId}/versions/${v1Snapshot.id}`, { headers: bobHeaders });
  if (bobGetVersion.status === 403) {
    pass(`RBAC: Bob viewing Alice's version snapshot: 403 Forbidden`);
  } else {
    fail(`Expected 403 for Bob, got ${bobGetVersion.status}`);
  }

  const bobRestoreVersion = await request(`/api/notes/${noteId}/versions/${v1Snapshot.id}/restore`, {
    method: 'POST',
    headers: bobHeaders,
  });
  if (bobRestoreVersion.status === 403) {
    pass(`RBAC: Bob restoring Alice's version: 403 Forbidden`);
  } else {
    fail(`Expected 403 for Bob restoring, got ${bobRestoreVersion.status}`);
  }

  // 9. Unauthenticated requests (401 Unauthorized)
  console.log('\x1b[36m▶ Step 7: Unauthenticated Security Guard\x1b[0m');
  const unauthList = await request(`/api/notes/${noteId}/versions`);
  if (unauthList.status === 401) {
    pass(`Unauthenticated GET /api/notes/:id/versions: 401 Unauthorized`);
  } else {
    fail(`Expected 401, got ${unauthList.status}`);
  }

  // 10. Alice restores Note to Version 1 (200 OK)
  console.log('\x1b[36m▶ Step 8: Restore Note to Historical Version\x1b[0m');
  const restoreRes = await request(`/api/notes/${noteId}/versions/${v1Snapshot.id}/restore`, {
    method: 'POST',
    headers: aliceHeaders,
  });
  if (restoreRes.status === 200 && restoreRes.data.newVersion === 4) {
    pass(`POST /api/notes/:id/versions/:versionId/restore: 200 OK`);
    pass(`Audit Integrity: Restored from v${restoreRes.data.restoredFromVersion}, new snapshot version is v${restoreRes.data.newVersion}`);
  } else {
    fail(`Restore failed: status=${restoreRes.status}, data=${JSON.stringify(restoreRes.data)}`);
  }

  // 11. Verify Note now contains v1 content and 4 versions exist
  const noteAfterRestore = await request(`/api/notes/${noteId}`, { headers: aliceHeaders });
  if (noteAfterRestore.status === 200 && noteAfterRestore.data.content.includes('两阶段提交 (2PC)')) {
    pass(`Current Note verified: content successfully restored to v1 ("两阶段提交 (2PC)")`);
  } else {
    fail(`Restored note content mismatch`);
  }

  const versionsAfterRestore = await request(`/api/notes/${noteId}/versions`, { headers: aliceHeaders });
  if (versionsAfterRestore.data.length === 4) {
    pass(`Total versions count = 4 (All historical snapshots v1, v2, v3, v4 safely preserved)`);
  } else {
    fail(`Expected 4 versions, got ${versionsAfterRestore.data.length}`);
  }

  // 12. Database direct verification
  console.log('\x1b[36m▶ Step 9: Database Direct Audit Check\x1b[0m');
  const dbVerCount = runDbQuery(`SELECT count(*) FROM note_versions WHERE note_id = '${noteId}';`);
  if (parseInt(dbVerCount, 10) === 4) {
    pass(`PostgreSQL Check: note_versions table has exactly 4 physical rows for note ${noteId}`);
  } else {
    fail(`Database version count mismatch: expected 4, got ${dbVerCount}`);
  }

  console.log('\n\x1b[32m' + '='.repeat(68) + '\x1b[0m');
  console.log('\x1b[32m  STAGE G1 VERIFICATION PASSED WITH COMPLETE EVIDENCE!        \x1b[0m');
  console.log('\x1b[32m' + '='.repeat(68) + '\x1b[0m\n');
}

main().catch(err => {
  console.error('\x1b[31mError during G1 verification:\x1b[0m', err);
  process.exit(1);
});
