/**
 * Automated Verification Script for Stage H3: Collaboration & Notifications
 * Deliverables verified:
 * 1. Note comments CRUD (GET /api/notes/:id/comments, POST /api/notes/:id/comments, DELETE)
 * 2. @Mentions detection and instant notification generation
 * 3. Note sharing notification generation
 * 4. Notification Center (GET /api/notifications, PATCH /api/notifications/:id/read, POST /read-all)
 * 5. RBAC security enforcement: 403 for unauthorized users, owner-level comment moderation
 */

const BASE_URL = process.env.API_BASE_URL || 'http://localhost:3000/api';

async function req(url, options = {}) {
  const res = await fetch(`${BASE_URL}${url}`, options);
  const contentType = res.headers.get('content-type') || '';
  let data;
  if (contentType.includes('application/json')) {
    data = await res.json();
  } else {
    data = await res.text();
  }
  return { status: res.status, headers: res.headers, data };
}

let passed = 0;
let total = 0;

function assert(condition, message) {
  total++;
  if (condition) {
    passed++;
    console.log(`  ✓ [PASS] ${message}`);
  } else {
    console.error(`  ✗ [FAIL] ${message}`);
    throw new Error(`Assertion failed: ${message}`);
  }
}

async function run() {
  console.log('===============================================================');
  console.log('       Stage H3: Collaboration & Notifications Suite           ');
  console.log('===============================================================\n');

  const ts = Date.now();

  // 1. Auth Setup: Alice (Owner), Bob (Collaborator), Charlie (Outsider)
  console.log('[Setup] Registering Alice, Bob, and Charlie...');
  const aliceEmail = `alice_h3_${ts}@corp.local`;
  const bobEmail = `bob_h3_${ts}@corp.local`;
  const charlieEmail = `charlie_h3_${ts}@corp.local`;

  const aliceReg = await req('/auth/register', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: aliceEmail, password: 'Password123!', displayName: 'Alice H3' }),
  });
  assert(aliceReg.status === 201, 'Alice registered successfully');
  const aliceToken = aliceReg.data.token;
  const aliceId = aliceReg.data.user.id;

  const bobReg = await req('/auth/register', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: bobEmail, password: 'Password123!', displayName: 'Bob H3' }),
  });
  assert(bobReg.status === 201, 'Bob registered successfully');
  const bobToken = bobReg.data.token;
  const bobId = bobReg.data.user.id;

  const charlieReg = await req('/auth/register', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: charlieEmail, password: 'Password123!', displayName: 'Charlie H3' }),
  });
  assert(charlieReg.status === 201, 'Charlie registered successfully');
  const charlieToken = charlieReg.data.token;

  // Add Bob to Alice's organization so they can collaborate and @mention each other
  const aliceAdminOrgs = await req('/admin/members', {
    headers: { Authorization: `Bearer ${aliceToken}` },
  });
  assert(aliceAdminOrgs.status === 200, 'Alice is org admin');
  const aliceOrgId = aliceAdminOrgs.data[0].orgId;

  // Invite Bob to Alice's Org
  const inviteRes = await req('/admin/members/invite', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${aliceToken}` },
    body: JSON.stringify({ email: bobEmail, role: 'member', orgId: aliceOrgId }),
  });
  assert(inviteRes.status === 201 || inviteRes.status === 200, 'Bob added to Alice organization');

  // Alice creates a notebook and note
  const wsRes = await req('/workspaces', {
    headers: { Authorization: `Bearer ${aliceToken}` },
  });
  const aliceWsId = wsRes.data[0].id;

  const nbRes = await req('/notebooks', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${aliceToken}` },
    body: JSON.stringify({ workspaceId: aliceWsId, name: `Collab Notebook ${ts}` }),
  });
  const notebookId = nbRes.data.id;

  const noteRes = await req('/notes', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${aliceToken}` },
    body: JSON.stringify({
      notebookId,
      title: `Q4 Product Strategy ${ts}`,
      content: 'Collaborative strategy roadmap for enterprise deployment.',
    }),
  });
  assert(noteRes.status === 201, 'Alice created strategy note');
  const noteId = noteRes.data.id;

  // ==============================================================
  // Check 1: Note Comments CRUD by Owner
  // ==============================================================
  console.log('\n[Check 1] Testing Note Comments Creation & Listing...');
  const comment1Res = await req(`/notes/${noteId}/comments`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${aliceToken}` },
    body: JSON.stringify({ content: 'Initial draft published. Ready for team review.' }),
  });
  assert(comment1Res.status === 201, 'Alice created comment on note');
  assert(comment1Res.data.content === 'Initial draft published. Ready for team review.', 'Comment content matches');
  const comment1Id = comment1Res.data.id;

  const listCommentsRes = await req(`/notes/${noteId}/comments`, {
    headers: { Authorization: `Bearer ${aliceToken}` },
  });
  assert(listCommentsRes.status === 200, 'Alice fetched comments');
  assert(Array.isArray(listCommentsRes.data) && listCommentsRes.data.length === 1, 'Found exactly 1 comment');
  assert(listCommentsRes.data[0].userName === 'Alice H3', 'Comment author name matches');

  // ==============================================================
  // Check 2: Note Sharing & Notification Generation
  // ==============================================================
  console.log('\n[Check 2] Testing Note Sharing & Share Notification to Collaborator...');
  const shareRes = await req(`/notes/${noteId}/permissions`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${aliceToken}` },
    body: JSON.stringify({ targetUserId: bobId, role: 'editor' }),
  });
  assert(shareRes.status === 200, 'Alice shared note with Bob as editor');

  // Bob checks notifications
  const bobNotifs = await req('/notifications', {
    headers: { Authorization: `Bearer ${bobToken}` },
  });
  assert(bobNotifs.status === 200, 'Bob fetched notifications');
  assert(bobNotifs.data.total >= 1, 'Bob has at least 1 notification');
  assert(bobNotifs.data.unreadCount >= 1, 'Bob has unread notifications');
  const shareNotif = bobNotifs.data.items.find((n) => n.type === 'share');
  assert(!!shareNotif, 'Found notification of type "share"');
  assert(shareNotif.title.includes('Alice H3') && shareNotif.title.includes('Q4 Product Strategy'), 'Share notification has correct actor and note title');

  // ==============================================================
  // Check 3: Collaborator Comments & @Mentions Notification
  // ==============================================================
  console.log('\n[Check 3] Testing Collaborator Comments & @Mentions Detection...');
  const bobCommentRes = await req(`/notes/${noteId}/comments`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${bobToken}` },
    body: JSON.stringify({ content: '@Alice Great roadmap! Can we add a section on GDPR compliance?' }),
  });
  assert(bobCommentRes.status === 201, 'Bob posted comment with @Alice mention');

  // Alice checks notifications
  const aliceNotifs = await req('/notifications', {
    headers: { Authorization: `Bearer ${aliceToken}` },
  });
  assert(aliceNotifs.status === 200, 'Alice fetched notifications');
  assert(aliceNotifs.data.total >= 1, 'Alice has at least 1 notification');
  const mentionNotif = aliceNotifs.data.items.find((n) => n.type === 'mention');
  assert(!!mentionNotif, 'Found notification of type "mention" for Alice');
  assert(mentionNotif.title.includes('Bob H3') && mentionNotif.content.includes('GDPR compliance'), 'Mention notification contains Bob and excerpt');

  // ==============================================================
  // Check 4: Notification Center Read Tracking
  // ==============================================================
  console.log('\n[Check 4] Testing Notification Center Mark Read & Mark All Read...');
  const notifToReadId = aliceNotifs.data.items[0].id;
  const markSingleRes = await req(`/notifications/${notifToReadId}/read`, {
    method: 'PATCH',
    headers: { Authorization: `Bearer ${aliceToken}` },
  });
  assert(markSingleRes.status === 200, 'Single notification marked as read');

  // Mark all read for Alice
  const markAllRes = await req('/notifications/read-all', {
    method: 'POST',
    headers: { Authorization: `Bearer ${aliceToken}` },
  });
  assert(markAllRes.status === 200, 'All notifications marked as read');

  const aliceNotifsAfter = await req('/notifications', {
    headers: { Authorization: `Bearer ${aliceToken}` },
  });
  assert(aliceNotifsAfter.data.unreadCount === 0, 'Alice unreadCount is now 0');

  // ==============================================================
  // Check 5: RBAC Security Enforcement on Comments & Permissions
  // ==============================================================
  console.log('\n[Check 5] Testing RBAC Boundaries on Comments & Moderation...');
  // Charlie (outsider) tries to read comments on Alice's private note -> 403
  const charlieReadComments = await req(`/notes/${noteId}/comments`, {
    headers: { Authorization: `Bearer ${charlieToken}` },
  });
  assert(charlieReadComments.status === 403, 'Charlie gets 403 Forbidden reading comments');

  // Charlie tries to post a comment -> 403
  const charliePostComment = await req(`/notes/${noteId}/comments`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${charlieToken}` },
    body: JSON.stringify({ content: 'I should not be able to comment.' }),
  });
  assert(charliePostComment.status === 403, 'Charlie gets 403 Forbidden posting comment');

  // Bob tries to delete Alice's comment -> 403
  const bobDeleteAliceComment = await req(`/notes/${noteId}/comments/${comment1Id}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${bobToken}` },
  });
  assert(bobDeleteAliceComment.status === 403, 'Bob cannot delete Alice comment (403)');

  // Alice (note owner) deletes Bob's comment -> 200 (Owner moderation allowed)
  const aliceDeleteBobComment = await req(`/notes/${noteId}/comments/${bobCommentRes.data.id}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${aliceToken}` },
  });
  assert(aliceDeleteBobComment.status === 200, 'Alice (note owner) can moderate/delete Bob comment');

  console.log('\n===============================================================');
  console.log(`  Stage H3 Complete: ${passed}/${total} checks passed (100%)`);
  console.log('===============================================================\n');
}

run().catch((err) => {
  console.error('\nTest runner encountered fatal error:', err);
  process.exit(1);
});
