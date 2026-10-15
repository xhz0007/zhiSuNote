// Stage G2 Verification: Note Sharing & Collaboration Permissions
// Validates:
// 1. GET /api/auth/users?q=bob (200 OK, member search autocomplete)
// 2. Alice creates a private note
// 3. Bob attempts read/write -> 403 Forbidden
// 4. Alice grants Bob 'viewer' permission -> 200 OK
// 5. Bob can read (200 OK), but Bob cannot edit (403 Forbidden)
// 6. Bob lists shared notes (GET /api/notes/shared) -> Alice's note present with viewer role
// 7. Alice updates Bob to 'editor' permission -> 200 OK
// 8. Bob can now edit the note -> 200 OK
// 9. Bob cannot manage permissions on Alice's note -> 403 Forbidden
// 10. Alice revokes Bob's permission -> 200 OK
// 11. Bob read & edit are now both denied -> 403 Forbidden
// 12. Unauthenticated calls -> 401 Unauthorized
// 13. Direct database audit of note_permissions table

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
  console.log('\x1b[35m  STAGE G2 ACCEPTANCE TESTS: SHARING & COLLABORATION RBAC \x1b[0m');
  console.log('\x1b[35m' + '='.repeat(68) + '\x1b[0m\n');

  // 1. Authenticate Alice & Bob
  const aliceLogin = await request('/api/auth/login', {
    method: 'POST',
    body: { email: 'alice@enterprise.com', password: 'AliceSecurePass123!' },
  });
  if (aliceLogin.status !== 200) fail(`Alice login failed: ${aliceLogin.status}`);
  const aliceToken = aliceLogin.data.token;
  const aliceId = aliceLogin.data.user.id;
  pass(`Alice authenticated (ID: ${aliceId})`);

  const bobLogin = await request('/api/auth/login', {
    method: 'POST',
    body: { email: 'bob@enterprise.com', password: 'BobSecurePass123!' },
  });
  if (bobLogin.status !== 200) fail(`Bob login failed: ${bobLogin.status}`);
  const bobToken = bobLogin.data.token;
  const bobId = bobLogin.data.user.id;
  pass(`Bob authenticated (ID: ${bobId})`);

  // 2. Member search autocomplete
  const searchRes = await request('/api/auth/users?q=bob', {
    headers: { Authorization: `Bearer ${aliceToken}` },
  });
  if (searchRes.status !== 200 || !Array.isArray(searchRes.data)) {
    fail(`User search failed: ${searchRes.status} ${JSON.stringify(searchRes.data)}`);
  }
  const foundBob = searchRes.data.find(u => u.email === 'bob@enterprise.com');
  if (!foundBob) fail('User search did not find Bob');
  pass(`Member search autocomplete verified (found ${searchRes.data.length} matches, including Bob)`);

  // 3. Unauthenticated access check -> 401
  const unauthRes = await request('/api/notes/shared');
  if (unauthRes.status !== 401) fail(`Expected 401 for unauth /api/notes/shared, got ${unauthRes.status}`);
  pass('Unauthenticated request to /api/notes/shared returned 401 Unauthorized');

  // 4. Alice gets existing notebook and creates a private note
  const nbListRes = await request('/api/notebooks', {
    headers: { Authorization: `Bearer ${aliceToken}` },
  });
  if (nbListRes.status !== 200 || !nbListRes.data || nbListRes.data.length === 0) {
    fail(`Failed to fetch Alice's notebooks: ${nbListRes.status}`);
  }
  const notebookId = nbListRes.data[0].id;

  const noteRes = await request('/api/notes', {
    method: 'POST',
    headers: { Authorization: `Bearer ${aliceToken}` },
    body: {
      notebookId,
      title: 'Confidential Collaboration Strategy',
      content: 'Initial strictly confidential draft by Alice.',
    },
  });
  if (noteRes.status !== 201) fail(`Note creation failed: ${noteRes.status}`);
  const noteId = noteRes.data.id;
  pass(`Alice created private note (${noteId})`);

  // 5. Bob tries to read and edit Alice's note -> 403 Forbidden
  const bobReadInit = await request(`/api/notes/${noteId}`, {
    headers: { Authorization: `Bearer ${bobToken}` },
  });
  if (bobReadInit.status !== 403) fail(`Bob should get 403 reading Alice's private note, got ${bobReadInit.status}`);

  const bobWriteInit = await request(`/api/notes/${noteId}`, {
    method: 'PUT',
    headers: { Authorization: `Bearer ${bobToken}` },
    body: { content: 'Bob unauthorized attempt' },
  });
  if (bobWriteInit.status !== 403) fail(`Bob should get 403 writing Alice's private note, got ${bobWriteInit.status}`);
  pass("Bob receives 403 Forbidden on reading and editing Alice's private note");

  // 6. Alice grants Bob 'viewer' permission
  const grantViewerRes = await request(`/api/notes/${noteId}/permissions`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${aliceToken}` },
    body: { email: 'bob@enterprise.com', role: 'viewer' },
  });
  if (grantViewerRes.status !== 200) fail(`Alice grant viewer failed: ${grantViewerRes.status} ${JSON.stringify(grantViewerRes.data)}`);
  pass("Alice granted Bob 'viewer' permission on note (200 OK)");

  // 7. Verify permissions list
  const permListRes = await request(`/api/notes/${noteId}/permissions`, {
    headers: { Authorization: `Bearer ${aliceToken}` },
  });
  if (permListRes.status !== 200) fail(`List permissions failed: ${permListRes.status}`);
  const bobPerm = permListRes.data.permissions.find(p => p.userId === bobId);
  if (!bobPerm || bobPerm.role !== 'viewer') fail(`Expected Bob to have viewer role, got: ${JSON.stringify(bobPerm)}`);
  pass(`Permissions list verified: Owner = Alice, Bob = viewer (${permListRes.data.permissions.length} grants)`);

  // 8. Direct DB check for viewer role
  const dbViewerCount = runDbQuery(`SELECT count(*) FROM note_permissions WHERE note_id = '${noteId}' AND user_id = '${bobId}' AND role = 'viewer';`);
  if (dbViewerCount !== '1') fail(`DB check failed: expected 1 row for viewer, got ${dbViewerCount}`);
  pass(`Database state confirmed: note_permissions record exists with role='viewer'`);

  // 9. Bob can read Alice's note, but CANNOT edit it (403 Forbidden)
  const bobReadViewer = await request(`/api/notes/${noteId}`, {
    headers: { Authorization: `Bearer ${bobToken}` },
  });
  if (bobReadViewer.status !== 200) fail(`Bob should be able to read as viewer, got ${bobReadViewer.status}`);
  if (bobReadViewer.data.title !== 'Confidential Collaboration Strategy') fail('Note title mismatch');

  const bobWriteViewer = await request(`/api/notes/${noteId}`, {
    method: 'PUT',
    headers: { Authorization: `Bearer ${bobToken}` },
    body: { content: 'Bob editing as viewer - should fail' },
  });
  if (bobWriteViewer.status !== 403) fail(`Bob should get 403 when updating as viewer, got ${bobWriteViewer.status}`);
  pass("Bob as 'viewer' can read note (200 OK) but cannot edit (403 Forbidden)");

  // 10. Bob calls GET /api/notes/shared -> sees Alice's note
  const bobSharedRes = await request('/api/notes/shared', {
    headers: { Authorization: `Bearer ${bobToken}` },
  });
  if (bobSharedRes.status !== 200) fail(`Bob list shared failed: ${bobSharedRes.status}`);
  const sharedItem = bobSharedRes.data.items.find(i => i.id === noteId);
  if (!sharedItem) fail("Alice's note not found in Bob's shared notes list");
  if (sharedItem.sharedRole !== 'viewer') fail(`Expected sharedRole='viewer', got ${sharedItem.sharedRole}`);
  pass(`GET /api/notes/shared lists Alice's note in Bob's workspace (role: ${sharedItem.sharedRole})`);

  // 11. Alice upgrades Bob to 'editor'
  const grantEditorRes = await request(`/api/notes/${noteId}/permissions`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${aliceToken}` },
    body: { targetUserId: bobId, role: 'editor' },
  });
  if (grantEditorRes.status !== 200) fail(`Upgrade to editor failed: ${grantEditorRes.status}`);
  pass("Alice upgraded Bob to 'editor' permission (200 OK)");

  // 12. Bob can now edit the note
  const bobWriteEditor = await request(`/api/notes/${noteId}`, {
    method: 'PUT',
    headers: { Authorization: `Bearer ${bobToken}` },
    body: { content: 'Content updated collaboratively by Bob (editor).' },
  });
  if (bobWriteEditor.status !== 200) fail(`Bob should be able to edit as editor, got ${bobWriteEditor.status}`);
  pass("Bob as 'editor' successfully modified the note content (200 OK)");

  // 13. Bob attempts to modify or delete permissions on Alice's note -> 403 Forbidden
  const bobTriesGrant = await request(`/api/notes/${noteId}/permissions`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${bobToken}` },
    body: { email: 'alice@enterprise.com', role: 'viewer' },
  });
  if (bobTriesGrant.status !== 403) fail(`Bob should get 403 when attempting to grant permissions, got ${bobTriesGrant.status}`);

  const bobTriesRevoke = await request(`/api/notes/${noteId}/permissions/${aliceId}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${bobToken}` },
  });
  if (bobTriesRevoke.status !== 403) fail(`Bob should get 403 when attempting to revoke permissions, got ${bobTriesRevoke.status}`);
  pass("Bob cannot manage permissions on Alice's note (403 Forbidden enforced)");

  // 14. Alice revokes Bob's permission
  const revokeRes = await request(`/api/notes/${noteId}/permissions/${bobId}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${aliceToken}` },
  });
  if (revokeRes.status !== 200) fail(`Revocation failed: ${revokeRes.status}`);
  pass("Alice revoked Bob's permission (200 OK)");

  // 15. Verify Bob can no longer read or write -> 403 Forbidden
  const bobReadRevoked = await request(`/api/notes/${noteId}`, {
    headers: { Authorization: `Bearer ${bobToken}` },
  });
  if (bobReadRevoked.status !== 403) fail(`Bob should get 403 reading after revocation, got ${bobReadRevoked.status}`);

  const bobWriteRevoked = await request(`/api/notes/${noteId}`, {
    method: 'PUT',
    headers: { Authorization: `Bearer ${bobToken}` },
    body: { content: 'Bob editing after revocation' },
  });
  if (bobWriteRevoked.status !== 403) fail(`Bob should get 403 writing after revocation, got ${bobWriteRevoked.status}`);
  pass("After revocation, Bob receives 403 Forbidden on both read and write");

  // 16. Bob's shared list no longer contains the note
  const bobSharedAfter = await request('/api/notes/shared', {
    headers: { Authorization: `Bearer ${bobToken}` },
  });
  const foundAfterRevoke = bobSharedAfter.data.items.find(i => i.id === noteId);
  if (foundAfterRevoke) fail("Note still present in Bob's shared list after revocation");
  pass("Note immediately disappears from Bob's shared list");

  // 17. Database check: record removed from note_permissions
  const dbRemainingCount = runDbQuery(`SELECT count(*) FROM note_permissions WHERE note_id = '${noteId}' AND user_id = '${bobId}';`);
  if (dbRemainingCount !== '0') fail(`DB check failed: expected 0 rows, got ${dbRemainingCount}`);
  pass(`Database state confirmed: note_permissions record successfully purged`);

  console.log('\n\x1b[32m' + '='.repeat(68) + '\x1b[0m');
  console.log('\x1b[32m  ALL STAGE G2 SHARING & COLLABORATION TESTS PASSED CLEANLY!  \x1b[0m');
  console.log('\x1b[32m' + '='.repeat(68) + '\x1b[0m\n');
}

main().catch(err => {
  console.error(err);
  process.exit(1);
});
