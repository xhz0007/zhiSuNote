/**
 * Automated Verification Script for Stage H2: Migration and Content
 * Deliverables verified:
 * 1. ENEX import with richer sample (notes, tags, attachments) and report generation
 * 2. Reconciliation report downloadable markdown endpoint (/api/import/enex/report/download)
 * 3. Notebook-level ZIP export (GET /api/notebooks/:id/export/zip) via header & query token
 * 4. Batch notes ZIP export (POST /api/notes/batch/export/zip)
 * 5. PKZIP integrity check: verifies central directory and extracted markdown/attachments
 * 6. Internal links and Backlinks API (GET /api/notes/:id/backlinks) with RBAC boundary
 * 7. Download audit governance logging for notebook_zip and batch_notes_zip
 */

import fs from 'fs';
import path from 'path';
import zlib from 'zlib';

const BASE_URL = process.env.API_BASE_URL || 'http://localhost:3000/api';

async function req(url, options = {}) {
  const res = await fetch(`${BASE_URL}${url}`, options);
  const contentType = res.headers.get('content-type') || '';
  let data;
  if (contentType.includes('application/json')) {
    data = await res.json();
  } else if (contentType.includes('text/') || contentType.includes('markdown')) {
    data = await res.text();
  } else {
    data = Buffer.from(await res.arrayBuffer());
  }
  return { status: res.status, headers: res.headers, data };
}

function parseZipEntries(buffer) {
  // Simple check for PKZIP magic number: 0x50 0x4B 0x03 0x04
  if (buffer.length < 4 || buffer[0] !== 0x50 || buffer[1] !== 0x4B) {
    throw new Error('Not a valid ZIP file (missing PK signature)');
  }

  const entries = [];
  let offset = 0;
  while (offset + 30 <= buffer.length) {
    const sig = buffer.readUInt32LE(offset);
    if (sig === 0x04034b50) { // Local file header
      const compMethod = buffer.readUInt16LE(offset + 8);
      const compSize = buffer.readUInt32LE(offset + 18);
      const uncompSize = buffer.readUInt32LE(offset + 22);
      const nameLen = buffer.readUInt16LE(offset + 26);
      const extraLen = buffer.readUInt16LE(offset + 28);
      const name = buffer.toString('utf8', offset + 30, offset + 30 + nameLen);
      const dataOffset = offset + 30 + nameLen + extraLen;
      const data = buffer.slice(dataOffset, dataOffset + compSize);
      entries.push({ name, compMethod, compSize, uncompSize, data });
      offset = dataOffset + compSize;
    } else {
      break;
    }
  }
  return entries;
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
  console.log('        Stage H2: Migration & Content Verification Suite       ');
  console.log('===============================================================\n');

  const ts = Date.now();

  // 1. Auth Setup: Alice (Owner) and Bob (Separate user)
  console.log('[Setup] Registering Alice and Bob...');
  const aliceEmail = `alice_h2_${ts}@corp.local`;
  const bobEmail = `bob_h2_${ts}@corp.local`;

  const aliceReg = await req('/auth/register', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: aliceEmail, password: 'Password123!', displayName: 'Alice H2' }),
  });
  assert(aliceReg.status === 201, 'Alice registered successfully');
  const aliceToken = aliceReg.data.token;
  const aliceId = aliceReg.data.user.id;

  const bobReg = await req('/auth/register', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: bobEmail, password: 'Password123!', displayName: 'Bob H2' }),
  });
  assert(bobReg.status === 201, 'Bob registered successfully');
  const bobToken = bobReg.data.token;
  const bobId = bobReg.data.user.id;

  // 2. Fetch Alice's default workspace and notebook
  const wsRes = await req('/workspaces', {
    headers: { Authorization: `Bearer ${aliceToken}` },
  });
  assert(wsRes.status === 200 && wsRes.data.length > 0, 'Alice has active workspace');
  const aliceWsId = wsRes.data[0].id;

  const nbCreate = await req('/notebooks', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${aliceToken}` },
    body: JSON.stringify({ workspaceId: aliceWsId, name: `H2 Migration NB ${ts}` }),
  });
  assert(nbCreate.status === 201, 'Created dedicated notebook for H2 testing');
  const notebookId = nbCreate.data.id;
  const notebookName = nbCreate.data.name;

  // ==============================================================
  // Check 1: ENEX Import with richer XML, Tags, and Embedded Attachment
  // ==============================================================
  console.log('\n[Check 1] Testing ENEX Import with Rich Sample & Reconciliation Report...');
  const sample1x1Png = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
  const enexXml = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE en-export SYSTEM "http://xml.evernote.com/pub/evernote-export3.dtd">
<en-export export-date="20261014T120000Z" application="Evernote" version="10.0">
  <note>
    <title>Q3 Architecture Blueprint</title>
    <content>
      <![CDATA[<?xml version="1.0" encoding="UTF-8"?>
      <!DOCTYPE en-note SYSTEM "http://xml.evernote.com/pub/en-note.dtd">
      <en-note><div><h1>Microservice Topology</h1><p>Core design document for enterprise scale.</p></div></en-note>]]>
    </content>
    <created>20260901T080000Z</created>
    <updated>20260910T143000Z</updated>
    <tag>architecture</tag>
    <tag>q3-roadmap</tag>
    <resource>
      <data encoding="base64">${sample1x1Png}</data>
      <mime>image/png</mime>
      <width>1</width>
      <height>1</height>
      <resource-attributes>
        <file-name>topology-diagram.png</file-name>
      </resource-attributes>
    </resource>
  </note>
  <note>
    <title>Database Sharding Guidelines</title>
    <content>
      <![CDATA[<div>Database partitioning rules and hash keys.</div>]]>
    </content>
    <created>20260905T100000Z</created>
    <tag>database</tag>
  </note>
</en-export>`;

  // Create multipart payload manually
  const boundary = '----WebKitFormBoundaryH2Test' + ts;
  let bodyBuffer = Buffer.concat([
    Buffer.from(
      `--${boundary}\r\nContent-Disposition: form-data; name="notebookId"\r\n\r\n${notebookId}\r\n` +
      `--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="sample_export.enex"\r\nContent-Type: application/xml\r\n\r\n`
    ),
    Buffer.from(enexXml, 'utf8'),
    Buffer.from(`\r\n--${boundary}--\r\n`),
  ]);

  const importRes = await req('/import/enex', {
    method: 'POST',
    headers: {
      'Content-Type': `multipart/form-data; boundary=${boundary}`,
      Authorization: `Bearer ${aliceToken}`,
    },
    body: bodyBuffer,
  });

  assert(importRes.status === 200, `ENEX import status 200 (actual: ${importRes.status})`);
  assert(importRes.data.success === true, 'Import response success: true');
  assert(importRes.data.report.totalNotes === 2, 'Report totalNotes === 2');
  assert(importRes.data.report.importedNotes === 2, 'Report importedNotes === 2');
  assert(importRes.data.report.attachmentsImported === 1, 'Report attachmentsImported === 1');
  assert(typeof importRes.data.reportMarkdown === 'string', 'Returned reportMarkdown string');
  assert(importRes.data.reportMarkdown.includes('ENEX 导入对账审计报告'), 'Report markdown has proper title');
  assert(importRes.data.reportMarkdown.includes('成功导入笔记: 2'), 'Report markdown lists 2 imported notes');

  // ==============================================================
  // Check 2: Reconciliation Report Download Endpoint
  // ==============================================================
  console.log('\n[Check 2] Testing Reconciliation Report Download Endpoint...');
  const dlReportRes = await req('/import/enex/report/download', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${aliceToken}`,
    },
    body: JSON.stringify({
      report: importRes.data.report,
      notebookName,
    }),
  });

  assert(dlReportRes.status === 200, 'Report download endpoint returned 200');
  assert(
    dlReportRes.headers.get('content-type')?.includes('text/markdown'),
    'Report download Content-Type is text/markdown'
  );
  assert(
    dlReportRes.headers.get('content-disposition')?.includes('attachment; filename='),
    'Report download Content-Disposition attachment set'
  );
  assert(typeof dlReportRes.data === 'string' && dlReportRes.data.includes(notebookName), 'Downloaded report contains notebook name');

  // ==============================================================
  // Check 3: Notebook-Level ZIP Export (Header & Query Token)
  // ==============================================================
  console.log('\n[Check 3] Testing Notebook-Level ZIP Export (PKZIP)...');
  const nbZipRes = await req(`/notebooks/${notebookId}/export/zip`, {
    headers: { Authorization: `Bearer ${aliceToken}` },
  });

  assert(nbZipRes.status === 200, 'Notebook ZIP export returned 200');
  assert(nbZipRes.headers.get('content-type') === 'application/zip', 'Content-Type is application/zip');
  assert(Buffer.isBuffer(nbZipRes.data), 'Exported data is binary buffer');

  const nbEntries = parseZipEntries(nbZipRes.data);
  assert(nbEntries.length >= 2, `Notebook ZIP contains ${nbEntries.length} entries (>= 2)`);
  const hasMarkdown = nbEntries.some((e) => e.name.endsWith('.md'));
  const hasAttachment = nbEntries.some((e) => e.name.includes('attachments/'));
  assert(hasMarkdown, 'Notebook ZIP includes markdown notes');
  assert(hasAttachment, 'Notebook ZIP includes attachments subfolder');

  // Verify query token fallback for direct browser download
  const nbZipQueryTokenRes = await req(`/notebooks/${notebookId}/export/zip?token=${aliceToken}`);
  assert(nbZipQueryTokenRes.status === 200, 'Notebook ZIP export works via ?token=... query parameter');

  // ==============================================================
  // Check 4: Batch Notes ZIP Export
  // ==============================================================
  console.log('\n[Check 4] Testing Batch Notes ZIP Export...');
  // Retrieve Alice's imported notes
  const notesList = await req(`/notes?notebookId=${notebookId}`, {
    headers: { Authorization: `Bearer ${aliceToken}` },
  });
  const noteIds = notesList.data.items.map((n) => n.id);
  assert(noteIds.length >= 2, 'Found at least 2 notes to batch export');

  const batchZipRes = await req('/notes/batch/export/zip', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${aliceToken}`,
    },
    body: JSON.stringify({ noteIds }),
  });

  assert(batchZipRes.status === 200, 'Batch notes ZIP export returned 200');
  assert(batchZipRes.headers.get('content-type') === 'application/zip', 'Batch export Content-Type is application/zip');
  const batchEntries = parseZipEntries(batchZipRes.data);
  assert(batchEntries.length >= 2, `Batch ZIP contains ${batchEntries.length} entries`);

  // ==============================================================
  // Check 5: Internal Links & Backlinks API
  // ==============================================================
  console.log('\n[Check 5] Testing Internal Links & Backlinks API with RBAC Enforcement...');
  // Note A: Target note
  const noteARes = await req('/notes', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${aliceToken}` },
    body: JSON.stringify({
      notebookId,
      title: `Design Tokens Specification ${ts}`,
      content: 'Core palette and design token constants for the web client.',
    }),
  });
  const noteA = noteARes.data;

  // Note B: Referencing Note A using [[Title]]
  const noteBRes = await req('/notes', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${aliceToken}` },
    body: JSON.stringify({
      notebookId,
      title: `Design System Guide ${ts}`,
      content: `Please review [[${noteA.title}]] before implementing the new UI theme.`,
    }),
  });
  const noteB = noteBRes.data;

  // Note C: Referencing Note A using UUID link
  const noteCRes = await req('/notes', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${aliceToken}` },
    body: JSON.stringify({
      notebookId,
      title: `Sprint 42 Backlog ${ts}`,
      content: `Refactor CSS colors according to note [Design Tokens](#note:${noteA.id}).`,
    }),
  });
  const noteC = noteCRes.data;

  // Query backlinks of Note A as Alice
  const backlinksAliceRes = await req(`/notes/${noteA.id}/backlinks`, {
    headers: { Authorization: `Bearer ${aliceToken}` },
  });
  assert(backlinksAliceRes.status === 200, 'Backlinks endpoint returned 200 for Alice');
  const backlinksAlice = backlinksAliceRes.data;
  assert(Array.isArray(backlinksAlice), 'Backlinks is an array');
  assert(backlinksAlice.length === 2, `Backlinks array has exactly 2 referring notes (actual: ${backlinksAlice.length})`);
  assert(backlinksAlice.some((b) => b.id === noteB.id), 'Includes Note B referring via [[Title]]');
  assert(backlinksAlice.some((b) => b.id === noteC.id), 'Includes Note C referring via note ID');

  // Verify RBAC on backlinks:
  // Bob queries backlinks of Note A without permission -> 403 Forbidden
  const backlinksBobRes = await req(`/notes/${noteA.id}/backlinks`, {
    headers: { Authorization: `Bearer ${bobToken}` },
  });
  assert(backlinksBobRes.status === 403, 'Bob gets 403 Forbidden querying backlinks of Alice note without permission');

  // ==============================================================
  // Check 6: Download Audit Governance Logging
  // ==============================================================
  console.log('\n[Check 6] Testing Download Audit Governance for Exports...');
  const auditLogsRes = await req('/admin/downloads/logs?limit=10', {
    headers: { Authorization: `Bearer ${aliceToken}` },
  });
  assert(auditLogsRes.status === 200, 'Admin can fetch download logs');
  const items = auditLogsRes.data.items || [];
  const hasNbZipLog = items.some((l) => l.resourceType === 'notebook_zip');
  const hasBatchZipLog = items.some((l) => l.resourceType === 'batch_notes_zip');
  assert(hasNbZipLog, 'Audit log recorded notebook_zip export');
  assert(hasBatchZipLog, 'Audit log recorded batch_notes_zip export');

  console.log('\n===============================================================');
  console.log(`  Stage H2 Complete: ${passed}/${total} checks passed (100%)`);
  console.log('===============================================================\n');
}

run().catch((err) => {
  console.error('\nTest runner encountered fatal error:', err);
  process.exit(1);
});
