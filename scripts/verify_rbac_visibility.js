// scripts/verify_rbac_visibility.js
// Verification Suite for RBAC Visibility & Permission Sharing Experience (P0 + P1)
//
// Assertions:
// 1. Alice creates note: private note has isOwner: true, currentUserRole: 'owner', sharedUserCount: 0
// 2. Alice shares note with Bob as 'viewer':
//    - Bob GET /api/notes/:id -> returns currentUserRole: 'viewer', canEdit: false, isOwner: false
//    - Bob GET /api/notes/shared -> returns note with currentUserRole: 'viewer', canEdit: false
//    - Bob PUT /api/notes/:id -> 403 Forbidden (Write guarded)
// 3. Alice upgrades Bob to 'editor':
//    - Permission update returns 200 OK
//    - Bob GET /api/notes/:id -> returns currentUserRole: 'editor', canEdit: true
//    - Bob PUT /api/notes/:id -> 200 OK (Collaborative edit succeeds)
// 4. Bob unauthorized privilege escalation:
//    - Bob attempts to change permissions -> 403 Forbidden (Only owners can manage)
// 5. Alice revokes Bob's access:
//    - Revocation returns 200 OK
//    - Bob GET /api/notes/:id -> 403 Forbidden (Unauthorized empty state trigger)
//    - Bob GET /api/notes/shared -> note completely disappears from list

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

  const text = await res.text();
  let json = null;
  try {
    json = JSON.parse(text);
  } catch {
    json = null;
  }

  return { status: res.status, headers: res.headers, body: json, rawText: text };
}

async function loginUser(email, password = 'Password123!') {
  const res = await request('/api/auth/login', {
    method: 'POST',
    body: { email, password },
  });
  if (res.status !== 200 || !res.body?.token) {
    throw new Error(`Failed to login as ${email}: ${res.rawText}`);
  }
  return { token: res.body.token, user: res.body.user };
}

async function main() {
  console.log('\x1b[36m========================================================================\x1b[0m');
  console.log('\x1b[36m  ZHISU (知序) - RBAC VISIBILITY & COLLABORATION VERIFICATION (P0/P1)   \x1b[0m');
  console.log('\x1b[36m========================================================================\x1b[0m\n');

  console.log('\x1b[34m[Setup]\x1b[0m Authenticating Alice (Owner) and Bob (Collaborator)...');
  const alice = await loginUser('alice@enterprise.com', 'AliceSecurePass123!');
  const bob = await loginUser('bob@enterprise.com', 'BobSecurePass123!');
  pass(`Authenticated Alice (${alice.user.email}) and Bob (${bob.user.email})`);

  // Step 1: Alice finds or creates a test notebook
  const nbsRes = await request('/api/notebooks', {
    headers: { Authorization: `Bearer ${alice.token}` },
  });
  if (nbsRes.status !== 200 || !nbsRes.body || nbsRes.body.length === 0) {
    fail('Alice has no accessible notebooks');
  }
  const targetNbId = nbsRes.body[0].id;

  // Step 2: Alice creates a new note
  console.log('\n\x1b[34m[Step 1: Private Note Baseline & Owner Role Visibility]\x1b[0m');
  const createRes = await request('/api/notes', {
    method: 'POST',
    headers: { Authorization: `Bearer ${alice.token}` },
    body: {
      notebookId: targetNbId,
      title: '知序核心设计规范_RBAC_P0',
      content: '# 知序核心设计规范\n\n所有者编辑内容，用于测试权限可见性与协作体验。',
    },
  });
  if (createRes.status !== 201 || !createRes.body?.id) {
    fail(`Failed to create test note: ${createRes.rawText}`);
  }
  const noteId = createRes.body.id;
  pass(`Alice created note '${createRes.body.title}' (ID: ${noteId})`);

  // Alice fetches note detail: should be isOwner: true, currentUserRole: 'owner', sharedUserCount: 0
  const aliceNoteRes = await request(`/api/notes/${noteId}`, {
    headers: { Authorization: `Bearer ${alice.token}` },
  });
  if (aliceNoteRes.status !== 200) {
    fail(`Alice failed to fetch note: ${aliceNoteRes.rawText}`);
  }
  if (aliceNoteRes.body.isOwner !== true || aliceNoteRes.body.currentUserRole !== 'owner') {
    fail(`Expected isOwner: true and currentUserRole: 'owner', got ${JSON.stringify(aliceNoteRes.body)}`);
  }
  if (aliceNoteRes.body.sharedUserCount !== 0) {
    fail(`Expected sharedUserCount: 0 for private note, got ${aliceNoteRes.body.sharedUserCount}`);
  }
  pass(`Assertion 1: Alice sees private note badge context (isOwner: true, currentUserRole: 'owner', sharedUserCount: 0)`);

  // Step 3: Alice shares note with Bob as 'viewer'
  console.log('\n\x1b[34m[Step 2: Read-Only Sharing & Viewer Enforcement]\x1b[0m');
  const shareViewerRes = await request(`/api/notes/${noteId}/permissions`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${alice.token}` },
    body: {
      email: bob.user.email,
      role: 'viewer',
    },
  });
  if (shareViewerRes.status !== 200 && shareViewerRes.status !== 201) {
    fail(`Alice failed to share note with Bob as viewer: ${shareViewerRes.rawText}`);
  }
  pass(`Alice shared note with Bob as role 'viewer' (可查看)`);

  // Bob fetches note detail: should be currentUserRole: 'viewer', canEdit: false, isOwner: false
  const bobNoteRes = await request(`/api/notes/${noteId}`, {
    headers: { Authorization: `Bearer ${bob.token}` },
  });
  if (bobNoteRes.status !== 200) {
    fail(`Bob failed to fetch shared note: ${bobNoteRes.rawText}`);
  }
  if (bobNoteRes.body.currentUserRole !== 'viewer' || bobNoteRes.body.canEdit !== false || bobNoteRes.body.isOwner !== false) {
    fail(`Bob received invalid permissions: ${JSON.stringify(bobNoteRes.body)}`);
  }
  pass(`Assertion 2a: Bob receives currentUserRole: 'viewer', canEdit: false, isOwner: false`);

  // Bob checks shared notes list: must contain this note with currentUserRole: 'viewer', canEdit: false
  const bobSharedRes = await request('/api/notes/shared', {
    headers: { Authorization: `Bearer ${bob.token}` },
  });
  if (bobSharedRes.status !== 200) {
    fail(`Bob failed to list shared notes: ${bobSharedRes.rawText}`);
  }
  const sharedItems = bobSharedRes.body.items || bobSharedRes.body;
  const sharedItemViewer = sharedItems.find((n) => n.id === noteId);
  if (!sharedItemViewer) {
    fail(`Note ${noteId} not found in Bob's shared notes list`);
  }
  if (sharedItemViewer.currentUserRole !== 'viewer' || sharedItemViewer.canEdit !== false) {
    fail(`Bob shared list item has invalid role: ${JSON.stringify(sharedItemViewer)}`);
  }
  pass(`Assertion 2b: Bob shared notes list displays note with currentUserRole: 'viewer' and canEdit: false`);

  // Bob attempts write update: MUST be 403 Forbidden!
  const bobIllegalWrite = await request(`/api/notes/${noteId}`, {
    method: 'PUT',
    headers: { Authorization: `Bearer ${bob.token}` },
    body: {
      title: 'Bob 非法越权篡改标题',
      content: 'Bob 试图修改只读笔记',
    },
  });
  if (bobIllegalWrite.status !== 403) {
    fail(`Expected 403 Forbidden for viewer update, got ${bobIllegalWrite.status}: ${bobIllegalWrite.rawText}`);
  }
  pass(`Assertion 2c: Bob write update rejected with HTTP 403 Forbidden (Read-only mode strictly enforced)`);

  // Step 4: Alice upgrades Bob to 'editor'
  console.log('\n\x1b[34m[Step 3: Role Upgrade to Editor & Collaborative Edit]\x1b[0m');
  const upgradeRes = await request(`/api/notes/${noteId}/permissions`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${alice.token}` },
    body: {
      targetUserId: bob.user.id,
      role: 'editor',
    },
  });
  if (upgradeRes.status !== 200 && upgradeRes.status !== 201) {
    fail(`Alice failed to upgrade Bob to editor: ${upgradeRes.rawText}`);
  }
  pass(`Alice upgraded Bob's permission to 'editor' (可编辑)`);

  // Bob fetches note detail again: should now be currentUserRole: 'editor', canEdit: true
  const bobEditorRes = await request(`/api/notes/${noteId}`, {
    headers: { Authorization: `Bearer ${bob.token}` },
  });
  if (bobEditorRes.status !== 200) {
    fail(`Bob failed to fetch updated note: ${bobEditorRes.rawText}`);
  }
  if (bobEditorRes.body.currentUserRole !== 'editor' || bobEditorRes.body.canEdit !== true) {
    fail(`Expected currentUserRole: 'editor' and canEdit: true, got: ${JSON.stringify(bobEditorRes.body)}`);
  }
  pass(`Assertion 3a: Bob receives currentUserRole: 'editor' and canEdit: true`);

  // Bob now updates the note: MUST succeed with 200 OK!
  const bobLegalWrite = await request(`/api/notes/${noteId}`, {
    method: 'PUT',
    headers: { Authorization: `Bearer ${bob.token}` },
    body: {
      title: '知序核心设计规范_已由Bob协同更新',
      content: '# 知序核心设计规范\n\nBob (可编辑角色) 成功保存了协同补充内容。',
    },
  });
  if (bobLegalWrite.status !== 200) {
    fail(`Bob failed to edit note as editor: ${bobLegalWrite.status} ${bobLegalWrite.rawText}`);
  }
  pass(`Assertion 3b: Bob successfully saved updates as editor (HTTP 200 OK)`);

  // Step 5: Bob attempts unauthorized permission management
  console.log('\n\x1b[34m[Step 4: Non-Owner Permission Tampering Guard]\x1b[0m');
  const bobTamperRes = await request(`/api/notes/${noteId}/permissions`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${bob.token}` },
    body: {
      email: alice.user.email,
      role: 'viewer',
    },
  });
  if (bobTamperRes.status !== 403) {
    fail(`Expected 403 Forbidden when non-owner Bob attempts to manage permissions, got ${bobTamperRes.status}`);
  }
  pass(`Assertion 4: Bob unauthorized permission change blocked with HTTP 403 Forbidden`);

  // Step 6: Alice revokes Bob's access
  console.log('\n\x1b[34m[Step 5: Revocation & 403 Forbidden Empty State Validation]\x1b[0m');
  const revokeRes = await request(`/api/notes/${noteId}/permissions/${bob.user.id}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${alice.token}` },
  });
  if (revokeRes.status !== 200) {
    fail(`Alice failed to revoke Bob's access: ${revokeRes.rawText}`);
  }
  pass(`Alice revoked Bob's permission on note (HTTP 200 OK)`);

  // Bob attempts to GET the note: MUST return 403 Forbidden (triggering frontend EmptyState variant="forbidden")
  const bobRevokedGet = await request(`/api/notes/${noteId}`, {
    headers: { Authorization: `Bearer ${bob.token}` },
  });
  if (bobRevokedGet.status !== 403) {
    fail(`Expected 403 Forbidden after revocation, got ${bobRevokedGet.status}: ${bobRevokedGet.rawText}`);
  }
  pass(`Assertion 5a: Bob accessing revoked note receives HTTP 403 Forbidden (Triggers '暂无访问权限' 空状态)`);

  // Bob checks shared notes: note has completely disappeared
  const bobRevokedShared = await request('/api/notes/shared', {
    headers: { Authorization: `Bearer ${bob.token}` },
  });
  if (bobRevokedShared.status !== 200) {
    fail(`Bob failed to list shared notes: ${bobRevokedShared.rawText}`);
  }
  const revokedItems = bobRevokedShared.body.items || bobRevokedShared.body;
  const revokedNoteInList = revokedItems.find((n) => n.id === noteId);
  if (revokedNoteInList) {
    fail(`Revoked note still appeared in Bob's shared notes list!`);
  }
  pass(`Assertion 5b: Note completely disappeared from Bob's shared notes list`);

  // Cleanup: Alice deletes test note
  await request(`/api/notes/${noteId}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${alice.token}` },
  });
  pass(`Cleanup: Alice deleted temporary test note`);

  console.log('\n\x1b[32m========================================================================\x1b[0m');
  console.log(`\x1b[32m  ALL ${passedCount} RBAC VISIBILITY & COLLABORATION ASSERTIONS PASSED!       \x1b[0m`);
  console.log('\x1b[32m========================================================================\x1b[0m\n');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
