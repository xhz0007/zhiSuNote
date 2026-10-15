// Stage G3 Verification: Templates, Favorites/Pinning & Shortcut Capabilities
// Validates:
// 1. GET /api/templates (200 OK, contains builtin templates)
// 2. Unauthenticated GET /api/templates -> 401 Unauthorized
// 3. POST /api/templates (201 Created, Alice creates custom template)
// 4. POST /api/notes/from-template/:templateId (201 Created, instantiates note with template content)
// 5. Bob attempts to delete Alice's custom template -> 403 Forbidden
// 6. Alice attempts to delete system builtin template -> 403 Forbidden
// 7. Alice deletes her own custom template -> 200 OK
// 8. PATCH /api/notes/:id/pin (200 OK, toggles isPinned)
// 9. Bob attempts to pin Alice's note -> 403 Forbidden
// 10. GET /api/notes verifies pinned note sorts to top
// 11. PATCH /api/notes/:id/favorite (200 OK, toggles isFavorite)
// 12. GET /api/notes?isFavorite=true verifies favorite filtering
// 13. PATCH /api/notebooks/:id/pin (200 OK, notebook isPinned)
// 14. Direct DB audit of templates, notes.is_pinned, notes.is_favorite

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
  console.log('\x1b[35m  STAGE G3 ACCEPTANCE TESTS: TEMPLATES, FAVORITES & PINNING \x1b[0m');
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

  // 2. Unauthenticated GET /api/templates -> 401
  const unauthRes = await request('/api/templates');
  if (unauthRes.status !== 401) fail(`Expected 401 for unauth /api/templates, got ${unauthRes.status}`);
  pass('Unauthenticated request to /api/templates returned 401 Unauthorized');

  // 3. List builtin templates
  const tmplListRes = await request('/api/templates', { headers: aliceHeaders });
  if (tmplListRes.status !== 200 || !Array.isArray(tmplListRes.data)) {
    fail(`Failed to list templates: ${tmplListRes.status}`);
  }
  const systemTemplates = tmplListRes.data.filter((t) => t.isSystem);
  if (systemTemplates.length < 3) {
    fail(`Expected at least 3 system templates, got ${systemTemplates.length}`);
  }
  pass(`GET /api/templates returned ${tmplListRes.data.length} templates (including ${systemTemplates.length} system templates)`);

  const meetingTmpl = systemTemplates.find((t) => t.title.includes('会议纪要'));
  if (!meetingTmpl) fail('Missing system template: 会议纪要');
  pass(`Found builtin template: "${meetingTmpl.title}" (ID: ${meetingTmpl.id})`);

  // 4. Alice creates a custom template
  const customTmplRes = await request('/api/templates', {
    method: 'POST',
    headers: aliceHeaders,
    body: {
      title: '团队 OKR 季度对齐模板',
      description: '用于季度目标设定与关键结果对齐',
      content: '# 🎯 季度 OKR 对齐\n\n## 目标 O1\n- [ ] KR 1.1\n- [ ] KR 1.2\n\n## 目标 O2\n- [ ] KR 2.1',
    },
  });
  if (customTmplRes.status !== 201) fail(`Custom template creation failed: ${customTmplRes.status}`);
  const customTmplId = customTmplRes.data.id;
  pass(`Alice created custom template (ID: ${customTmplId})`);

  // 5. Alice gets her notebooks
  const nbListRes = await request('/api/notebooks', { headers: aliceHeaders });
  if (nbListRes.status !== 200 || nbListRes.data.length === 0) fail('Failed to fetch Alice notebooks');
  const targetNotebookId = nbListRes.data[0].id;

  // 6. Instantiate note from custom template
  const instCustomRes = await request(`/api/notes/from-template/${customTmplId}`, {
    method: 'POST',
    headers: aliceHeaders,
    body: {
      notebookId: targetNotebookId,
      title: '2026 Q4 团队 OKR 对齐会议',
    },
  });
  if (instCustomRes.status !== 201) fail(`Note instantiation from custom template failed: ${instCustomRes.status}`);
  const instCustomNoteId = instCustomRes.data.id;
  if (!instCustomRes.data.content.includes('季度 OKR 对齐')) fail('Instantiated note content does not match template');
  pass(`Alice instantiated note from custom template: "${instCustomRes.data.title}" (ID: ${instCustomNoteId})`);

  // 7. Instantiate note from system builtin template
  const instSysRes = await request(`/api/templates/${meetingTmpl.id}/instantiate`, {
    method: 'POST',
    headers: aliceHeaders,
    body: {
      notebookId: targetNotebookId,
    },
  });
  if (instSysRes.status !== 201) fail(`Note instantiation from system template failed: ${instSysRes.status}`);
  const instSysNoteId = instSysRes.data.id;
  if (!instSysRes.data.content.includes('会议主题')) fail('Instantiated note content does not match system template');
  pass(`Alice instantiated note from system template: "${instSysRes.data.title}" (ID: ${instSysNoteId})`);

  // 8. Bob attempts to delete Alice's custom template -> 403 Forbidden
  const bobDelRes = await request(`/api/templates/${customTmplId}`, {
    method: 'DELETE',
    headers: bobHeaders,
  });
  if (bobDelRes.status !== 403) fail(`Bob should get 403 deleting Alice's template, got ${bobDelRes.status}`);
  pass("Bob receives 403 Forbidden when attempting to delete Alice's custom template");

  // 9. Alice attempts to delete system builtin template -> 403 Forbidden
  const aliceDelSysRes = await request(`/api/templates/${meetingTmpl.id}`, {
    method: 'DELETE',
    headers: aliceHeaders,
  });
  if (aliceDelSysRes.status !== 403) fail(`Expected 403 when deleting system template, got ${aliceDelSysRes.status}`);
  pass('Deleting builtin system template returns 403 Forbidden');

  // 10. Alice deletes her own custom template -> 200 OK
  const aliceDelCustomRes = await request(`/api/templates/${customTmplId}`, {
    method: 'DELETE',
    headers: aliceHeaders,
  });
  if (aliceDelCustomRes.status !== 200) fail(`Alice failed to delete custom template: ${aliceDelCustomRes.status}`);
  pass("Alice successfully deleted her own custom template (200 OK)");

  // 11. Pinning: Alice pins instCustomNoteId
  const pinRes = await request(`/api/notes/${instCustomNoteId}/pin`, {
    method: 'PATCH',
    headers: aliceHeaders,
    body: { isPinned: true },
  });
  if (pinRes.status !== 200) fail(`Pin note failed: ${pinRes.status}`);
  if (!pinRes.data.isPinned) fail('Expected isPinned to be true');
  pass(`Alice pinned note "${instCustomRes.data.title}" (isPinned: true)`);

  // 12. Bob attempts to pin Alice's private note -> 403 Forbidden
  const bobPinRes = await request(`/api/notes/${instCustomNoteId}/pin`, {
    method: 'PATCH',
    headers: bobHeaders,
    body: { isPinned: true },
  });
  if (bobPinRes.status !== 403) fail(`Bob should get 403 pinning Alice's note, got ${bobPinRes.status}`);
  pass("Bob receives 403 Forbidden when attempting to pin Alice's note");

  // 13. Verify pinned note floats to top in GET /api/notes
  const listAfterPin = await request('/api/notes?limit=10', { headers: aliceHeaders });
  if (listAfterPin.status !== 200) fail('Failed to list notes after pin');
  const firstNote = listAfterPin.data.items[0];
  if (firstNote.id !== instCustomNoteId) {
    fail(`Expected pinned note to be first item in list, but got: "${firstNote.title}" (${firstNote.id})`);
  }
  pass(`GET /api/notes verified: pinned note floats to the very top (index 0)`);

  // 14. Favorites: Alice marks note as favorite
  const favRes = await request(`/api/notes/${instCustomNoteId}/favorite`, {
    method: 'PATCH',
    headers: aliceHeaders,
    body: { isFavorite: true },
  });
  if (favRes.status !== 200) fail(`Favorite note failed: ${favRes.status}`);
  if (!favRes.data.isFavorite) fail('Expected isFavorite to be true');
  pass(`Alice favorited note "${instCustomRes.data.title}" (isFavorite: true)`);

  // 15. Verify GET /api/notes?isFavorite=true
  const favListRes = await request('/api/notes?isFavorite=true', { headers: aliceHeaders });
  if (favListRes.status !== 200) fail('Failed to list favorites');
  const foundFav = favListRes.data.items.find((n) => n.id === instCustomNoteId);
  if (!foundFav) fail('Favorited note not found in filtered favorites list');
  const nonFavInList = favListRes.data.items.find((n) => !n.isFavorite);
  if (nonFavInList) fail(`Non-favorite note returned in isFavorite=true list: ${nonFavInList.id}`);
  pass(`GET /api/notes?isFavorite=true returns ${favListRes.data.items.length} items, all verified as favorite`);

  // 16. Notebook Pinning: Alice pins notebook
  const pinNbRes = await request(`/api/notebooks/${targetNotebookId}/pin`, {
    method: 'PATCH',
    headers: aliceHeaders,
    body: { isPinned: true },
  });
  if (pinNbRes.status !== 200) fail(`Pin notebook failed: ${pinNbRes.status}`);
  if (!pinNbRes.data.isPinned) fail('Expected notebook isPinned to be true');
  pass(`Alice pinned notebook (ID: ${targetNotebookId}, isPinned: true)`);

  // 17. Direct Database Assertions
  const dbNotePinned = runDbQuery(`SELECT is_pinned FROM notes WHERE id = '${instCustomNoteId}';`);
  if (dbNotePinned !== 't') fail(`DB check failed: notes.is_pinned is '${dbNotePinned}', expected 't'`);

  const dbNoteFav = runDbQuery(`SELECT is_favorite FROM notes WHERE id = '${instCustomNoteId}';`);
  if (dbNoteFav !== 't') fail(`DB check failed: notes.is_favorite is '${dbNoteFav}', expected 't'`);

  const dbNbPinned = runDbQuery(`SELECT is_pinned FROM notebooks WHERE id = '${targetNotebookId}';`);
  if (dbNbPinned !== 't') fail(`DB check failed: notebooks.is_pinned is '${dbNbPinned}', expected 't'`);

  const dbDeletedTmpl = runDbQuery(`SELECT count(*) FROM templates WHERE id = '${customTmplId}';`);
  if (dbDeletedTmpl !== '0') fail(`DB check failed: deleted template still exists in DB (${dbDeletedTmpl})`);

  pass('PostgreSQL database records verified: notes.is_pinned=true, notes.is_favorite=true, notebooks.is_pinned=true, templates purged');

  console.log('\n\x1b[32m' + '='.repeat(68) + '\x1b[0m');
  console.log('\x1b[32m  ALL STAGE G3 TEMPLATES & FAVORITES TESTS PASSED CLEANLY!  \x1b[0m');
  console.log('\x1b[32m' + '='.repeat(68) + '\x1b[0m\n');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
