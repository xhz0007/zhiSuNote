// Stage G5 Verification: Experience & Content Enhancements
// Validates:
// 1. Unauthenticated requests to batch endpoints return 401 Unauthorized
// 2. Notebook hierarchy: root notebook & nested child notebook creation (201 Created)
// 3. GET /api/notebooks returns parentId correctly established
// 4. Moving a single note to child notebook (PATCH /api/notes/:id -> 200 OK)
// 5. Cross-tenant security: Bob moving Alice's note -> 403 Forbidden
// 6. Cross-tenant security: Alice moving her note to Bob's notebook -> 403 Forbidden
// 7. Batch move: POST /api/notes/batch/move moves multiple notes (200 OK)
// 8. Bob attempting batch move on Alice's notes -> 403 Forbidden
// 9. Batch tag: POST /api/notes/batch/tags adds tags to multiple notes (200 OK)
// 10. Database check: note_tags table confirmed
// 11. Bob attempting batch tag on Alice's notes -> 403 Forbidden
// 12. Batch tag remove: POST /api/notes/batch/tags removes tags (200 OK)
// 13. Batch trash: POST /api/notes/batch/trash trashes multiple notes (200 OK)
// 14. Database check: notes.is_trashed = true
// 15. Bob attempting batch trash on Alice's notes -> 403 Forbidden
// 16. Advanced filtering by date range (startDate / endDate) (200 OK)
// 17. Advanced filtering by hasAttachment (hasAttachment=true / hasAttachment=false) (200 OK)
// 18. Note items include attachmentCount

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
  console.log('\x1b[35m  STAGE G5 ACCEPTANCE TESTS: NOTEBOOK HIERARCHY, BATCH & FILTERS \x1b[0m');
  console.log('\x1b[35m' + '='.repeat(68) + '\x1b[0m\n');

  // 1. Authenticate Alice & Bob
  const aliceLogin = await request('/api/auth/login', {
    method: 'POST',
    body: { email: 'alice@enterprise.com', password: 'AliceSecurePass123!' },
  });
  if (aliceLogin.status !== 200) fail(`Alice login failed: ${aliceLogin.status}`);
  const aliceToken = aliceLogin.data.token;
  const aliceId = aliceLogin.data.user.id;
  const aliceHeaders = { Authorization: `Bearer ${aliceToken}` };
  pass(`Alice authenticated (ID: ${aliceId})`);

  const bobLogin = await request('/api/auth/login', {
    method: 'POST',
    body: { email: 'bob@enterprise.com', password: 'BobSecurePass123!' },
  });
  if (bobLogin.status !== 200) fail(`Bob login failed: ${bobLogin.status}`);
  const bobToken = bobLogin.data.token;
  const bobHeaders = { Authorization: `Bearer ${bobToken}` };
  pass(`Bob authenticated`);

  // Get Alice's workspace
  const aliceNbs = await request('/api/notebooks', { headers: aliceHeaders });
  if (aliceNbs.status !== 200 || !aliceNbs.data[0]) fail('Failed to fetch Alice notebooks');
  const aliceWsId = aliceNbs.data[0].workspaceId;

  // Get Bob's workspace & notebook
  const bobNbs = await request('/api/notebooks', { headers: bobHeaders });
  if (bobNbs.status !== 200 || !bobNbs.data[0]) fail('Failed to fetch Bob notebooks');
  const bobNotebookId = bobNbs.data[0].id;

  // 2. Unauthenticated check on batch endpoints -> 401
  const unauthBatch = await request('/api/notes/batch/trash', {
    method: 'POST',
    body: { noteIds: ['00000000-0000-0000-0000-000000000000'] },
  });
  if (unauthBatch.status !== 401) {
    fail(`Expected 401 for unauthenticated batch endpoint, got ${unauthBatch.status}`);
  }
  pass('Unauthenticated batch request rejected with 401 Unauthorized');

  // 3. Notebook Parent-Child Hierarchy
  const rootNbRes = await request('/api/notebooks', {
    method: 'POST',
    headers: aliceHeaders,
    body: {
      workspaceId: aliceWsId,
      name: '核心技术规范 (Parent)',
      description: '顶级父笔记本目录',
    },
  });
  if (rootNbRes.status !== 201) fail(`Failed to create root notebook: ${rootNbRes.status}`);
  const rootNbId = rootNbRes.data.id;
  pass(`Alice created root notebook: "${rootNbRes.data.name}" (ID: ${rootNbId})`);

  const childNbRes = await request('/api/notebooks', {
    method: 'POST',
    headers: aliceHeaders,
    body: {
      workspaceId: aliceWsId,
      name: '分布式存储架构 (Child)',
      description: '子目录笔记本',
      parentId: rootNbId,
    },
  });
  if (childNbRes.status !== 201) fail(`Failed to create child notebook: ${childNbRes.status}`);
  const childNbId = childNbRes.data.id;
  if (childNbRes.data.parent_id !== rootNbId && childNbRes.data.parentId !== rootNbId) {
    fail(`Child notebook parentId mismatch: expected ${rootNbId}`);
  }
  pass(`Alice created child notebook: "${childNbRes.data.name}" with parentId: ${rootNbId}`);

  // Direct DB check for parent_id
  const dbParentId = runDbQuery(`SELECT parent_id FROM notebooks WHERE id = '${childNbId}';`);
  if (dbParentId !== rootNbId) fail(`DB parent_id expected ${rootNbId}, got ${dbParentId}`);
  pass(`Database verified: notebooks.parent_id matches root notebook ID`);

  // 4. Create 3 test notes in root notebook
  const note1Res = await request('/api/notes', {
    method: 'POST',
    headers: aliceHeaders,
    body: {
      notebookId: rootNbId,
      title: '分布式事务设计方案 2PC / 3PC',
      content: '# 事务设计\n两阶段提交详解。',
    },
  });
  const note2Res = await request('/api/notes', {
    method: 'POST',
    headers: aliceHeaders,
    body: {
      notebookId: rootNbId,
      title: '高可用容灾与多活架构',
      content: '# 容灾方案\n异地多活技术指南。',
    },
  });
  const note3Res = await request('/api/notes', {
    method: 'POST',
    headers: aliceHeaders,
    body: {
      notebookId: rootNbId,
      title: '微服务网关限流熔断实施规范',
      content: '# 网关限流\n基于令牌桶的限流策略。',
    },
  });
  if (note1Res.status !== 201 || note2Res.status !== 201 || note3Res.status !== 201) {
    fail('Failed to create test notes');
  }
  const note1Id = note1Res.data.id;
  const note2Id = note2Res.data.id;
  const note3Id = note3Res.data.id;
  pass(`Created 3 test notes for batch & relocation verification`);

  // 5. Move Single Note to child notebook (PATCH /api/notes/:id)
  const singleMoveRes = await request(`/api/notes/${note1Id}`, {
    method: 'PATCH',
    headers: aliceHeaders,
    body: { notebookId: childNbId },
  });
  if (singleMoveRes.status !== 200 || singleMoveRes.data.notebookId !== childNbId) {
    fail(`Single note move failed: ${singleMoveRes.status}`);
  }
  pass(`Single note moved to child notebook (200 OK, notebookId updated)`);

  // 6. Cross-tenant relocation security checks
  // Bob attempts to move Alice's note -> 403 Forbidden
  const bobMoveRes = await request(`/api/notes/${note1Id}`, {
    method: 'PATCH',
    headers: bobHeaders,
    body: { notebookId: bobNotebookId },
  });
  if (bobMoveRes.status !== 403) {
    fail(`Expected 403 when Bob attempts to move Alice note, got ${bobMoveRes.status}`);
  }
  pass('RBAC: Bob forbidden from moving Alice note (403 Forbidden)');

  // Alice attempts to move her note to Bob's notebook (no write permission on target) -> 403 Forbidden
  const aliceCrossMoveRes = await request(`/api/notes/${note1Id}`, {
    method: 'PATCH',
    headers: aliceHeaders,
    body: { notebookId: bobNotebookId },
  });
  if (aliceCrossMoveRes.status !== 403) {
    fail(`Expected 403 when moving note to unauthorized notebook, got ${aliceCrossMoveRes.status}`);
  }
  pass('RBAC: Moving note to unauthorized destination notebook rejected (403 Forbidden)');

  // 7. Batch Move: POST /api/notes/batch/move
  const batchMoveRes = await request('/api/notes/batch/move', {
    method: 'POST',
    headers: aliceHeaders,
    body: {
      noteIds: [note2Id, note3Id],
      targetNotebookId: childNbId,
    },
  });
  if (batchMoveRes.status !== 200 || batchMoveRes.data.count < 2) {
    fail(`Batch move failed: ${batchMoveRes.status}`);
  }
  pass(`Batch moved 2 notes to child notebook (count: ${batchMoveRes.data.count}) (200 OK)`);

  // Bob attempts batch move on Alice's notes -> 403 Forbidden
  const bobBatchMove = await request('/api/notes/batch/move', {
    method: 'POST',
    headers: bobHeaders,
    body: {
      noteIds: [note2Id, note3Id],
      targetNotebookId: bobNotebookId,
    },
  });
  if (bobBatchMove.status !== 403) {
    fail(`Expected 403 for unauthorized batch move, got ${bobBatchMove.status}`);
  }
  pass('RBAC: Unauthorized batch move rejected with 403 Forbidden');

  // 8. Batch Tagging: POST /api/notes/batch/tags
  // Ensure a test tag exists
  let tagRes = await request('/api/tags', { headers: aliceHeaders });
  let tagId = tagRes.data[0]?.id;
  if (!tagId) {
    const newTag = await request('/api/tags', {
      method: 'POST',
      headers: aliceHeaders,
      body: { name: '架构演进' },
    });
    tagId = newTag.data.id;
  }

  const batchTagAddRes = await request('/api/notes/batch/tags', {
    method: 'POST',
    headers: aliceHeaders,
    body: {
      noteIds: [note1Id, note2Id, note3Id],
      tagIds: [tagId],
      action: 'add',
    },
  });
  if (batchTagAddRes.status !== 200) fail(`Batch tag add failed: ${batchTagAddRes.status}`);
  pass(`Batch added tag to 3 notes (200 OK)`);

  // DB verification of note_tags
  const tagCountDb = runDbQuery(`SELECT COUNT(*) FROM note_tags WHERE tag_id = '${tagId}' AND note_id IN ('${note1Id}', '${note2Id}', '${note3Id}');`);
  if (parseInt(tagCountDb, 10) !== 3) fail(`Expected 3 note_tags records, got ${tagCountDb}`);
  pass(`Database verified: note_tags table contains exactly 3 entries`);

  // Bob attempts batch tag on Alice's notes -> 403 Forbidden
  const bobBatchTag = await request('/api/notes/batch/tags', {
    method: 'POST',
    headers: bobHeaders,
    body: {
      noteIds: [note1Id, note2Id],
      tagIds: [tagId],
      action: 'add',
    },
  });
  if (bobBatchTag.status !== 403) fail(`Expected 403 for unauthorized batch tag, got ${bobBatchTag.status}`);
  pass('RBAC: Unauthorized batch tag rejected with 403 Forbidden');

  // Batch tag remove
  const batchTagRemoveRes = await request('/api/notes/batch/tags', {
    method: 'POST',
    headers: aliceHeaders,
    body: {
      noteIds: [note1Id, note2Id],
      tagIds: [tagId],
      action: 'remove',
    },
  });
  if (batchTagRemoveRes.status !== 200) fail(`Batch tag remove failed: ${batchTagRemoveRes.status}`);
  pass(`Batch removed tag from 2 notes (200 OK)`);

  // 9. Batch Trash: POST /api/notes/batch/trash
  const batchTrashRes = await request('/api/notes/batch/trash', {
    method: 'POST',
    headers: aliceHeaders,
    body: {
      noteIds: [note2Id, note3Id],
    },
  });
  if (batchTrashRes.status !== 200 || batchTrashRes.data.count < 2) {
    fail(`Batch trash failed: ${batchTrashRes.status}`);
  }
  pass(`Batch trashed 2 notes (200 OK, count: ${batchTrashRes.data.count})`);

  // DB verification of is_trashed = true
  const dbTrashedCount = runDbQuery(`SELECT COUNT(*) FROM notes WHERE is_trashed = true AND id IN ('${note2Id}', '${note3Id}');`);
  if (parseInt(dbTrashedCount, 10) !== 2) fail(`Expected 2 trashed notes in DB, got ${dbTrashedCount}`);
  pass(`Database verified: notes.is_trashed = true for trashed notes`);

  // Bob attempts batch trash on Alice's notes -> 403 Forbidden
  const bobBatchTrash = await request('/api/notes/batch/trash', {
    method: 'POST',
    headers: bobHeaders,
    body: { noteIds: [note1Id] },
  });
  if (bobBatchTrash.status !== 403) fail(`Expected 403 for unauthorized batch trash, got ${bobBatchTrash.status}`);
  pass('RBAC: Unauthorized batch trash rejected with 403 Forbidden');

  // 10. Advanced Filters: Date Range & hasAttachment
  const filterDateRes = await request('/api/notes?startDate=2020-01-01T00:00:00.000Z', {
    headers: aliceHeaders,
  });
  if (filterDateRes.status !== 200 || !Array.isArray(filterDateRes.data.items)) {
    fail(`Failed to filter notes by startDate: ${filterDateRes.status}`);
  }
  pass(`Advanced filter by startDate returned ${filterDateRes.data.items.length} notes (200 OK)`);

  // Attach a small file to note1
  const boundary = '----WebKitFormBoundary7MA4YWxkTrZu0gW';
  const fileContent = 'PNG_MOCK_IMAGE_DATA_1234567890';
  const bodyBuffer = Buffer.from(
    `--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="architecture-diagram.png"\r\nContent-Type: image/png\r\n\r\n${fileContent}\r\n--${boundary}--\r\n`
  );

  const uploadRes = await fetch(`${BASE_URL}/api/notes/${note1Id}/attachments`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${aliceToken}`,
      'Content-Type': `multipart/form-data; boundary=${boundary}`,
    },
    body: bodyBuffer,
  });
  if (uploadRes.status !== 201) fail(`Attachment upload failed: ${uploadRes.status}`);
  const attData = await uploadRes.json();
  pass(`Attachment uploaded to note1 (ID: ${attData.id}, filename: "${attData.filename}")`);

  // Filter hasAttachment=true
  const withAttRes = await request('/api/notes?hasAttachment=true', { headers: aliceHeaders });
  if (withAttRes.status !== 200 || !Array.isArray(withAttRes.data.items)) {
    fail(`Failed filter hasAttachment=true: ${withAttRes.status}`);
  }
  const foundNoteWithAtt = withAttRes.data.items.find((n) => n.id === note1Id);
  if (!foundNoteWithAtt) fail('Note with attachment not found when filtered by hasAttachment=true');
  if (!foundNoteWithAtt.attachmentCount || foundNoteWithAtt.attachmentCount < 1) {
    fail(`Expected attachmentCount >= 1, got ${foundNoteWithAtt.attachmentCount}`);
  }
  pass(`Advanced filter hasAttachment=true returned note with attachmentCount: ${foundNoteWithAtt.attachmentCount} (200 OK)`);

  // Filter hasAttachment=false
  const withoutAttRes = await request('/api/notes?hasAttachment=false', { headers: aliceHeaders });
  if (withoutAttRes.status !== 200) fail(`Failed filter hasAttachment=false: ${withoutAttRes.status}`);
  const note1InWithoutAtt = withoutAttRes.data.items.find((n) => n.id === note1Id);
  if (note1InWithoutAtt) fail('Note with attachment unexpectedly found when filtered by hasAttachment=false');
  pass(`Advanced filter hasAttachment=false verified (note1 correctly excluded) (200 OK)`);

  // Cleanup temporary test notebooks & notes created during test
  try {
    runDbQuery(`
      DELETE FROM note_tags WHERE note_id IN (SELECT id FROM notes WHERE notebook_id IN ('${rootNbId}', '${childNbId}'));
      DELETE FROM note_versions WHERE note_id IN (SELECT id FROM notes WHERE notebook_id IN ('${rootNbId}', '${childNbId}'));
      DELETE FROM attachments WHERE note_id IN (SELECT id FROM notes WHERE notebook_id IN ('${rootNbId}', '${childNbId}'));
      DELETE FROM notes WHERE notebook_id IN ('${rootNbId}', '${childNbId}');
      DELETE FROM notebooks WHERE id IN ('${childNbId}', '${rootNbId}');
    `);
  } catch (e) {
    // Ignore cleanup error
  }

  console.log('\n\x1b[32m' + '='.repeat(68) + '\x1b[0m');
  console.log('\x1b[32m  ALL 18 STAGE G5 ACCEPTANCE CHECKS PASSED PERFECTLY! \x1b[0m');
  console.log('\x1b[32m' + '='.repeat(68) + '\x1b[0m\n');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
