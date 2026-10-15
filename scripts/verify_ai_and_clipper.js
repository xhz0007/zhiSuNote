/**
 * Comprehensive Automated Verification Script for:
 * 1. 【A. 模型提供商配置】(AI Provider Config & Runtime Gateway)
 * 2. 【B. 剪藏 MVP】(Web Clipper & Note Source Attribution)
 */

const BASE_URL = process.env.BASE_URL || 'http://localhost:3000';

async function request(path, options = {}) {
  const url = `${BASE_URL}${path}`;
  const headers = {
    'Content-Type': 'application/json',
    ...(options.headers || {}),
  };
  const res = await fetch(url, {
    ...options,
    headers,
  });
  let data = null;
  const contentType = res.headers.get('content-type') || '';
  if (contentType.includes('application/json')) {
    data = await res.json();
  } else {
    data = await res.text();
  }
  return { status: res.status, data, headers: res.headers };
}

async function registerUser(email, password, displayName) {
  const res = await request('/api/auth/register', {
    method: 'POST',
    body: JSON.stringify({ email, password, displayName }),
  });
  if (res.status !== 200 && res.status !== 201) {
    throw new Error(`Register failed (${res.status}): ${JSON.stringify(res.data)}`);
  }
  return res.data;
}

async function loginUser(email, password) {
  const res = await request('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({ email, password }),
  });
  if (res.status !== 200) {
    throw new Error(`Login failed (${res.status}): ${JSON.stringify(res.data)}`);
  }
  return res.data;
}

async function run() {
  console.log('================================================================');
  console.log('  ZHISU ENTERPRISE AI PROVIDERS & WEB CLIPPER VERIFICATION');
  console.log('================================================================');

  let passed = 0;
  let failed = 0;

  function assert(condition, message) {
    if (condition) {
      console.log(`  \x1b[32m✔ [PASS]\x1b[0m ${message}`);
      passed++;
    } else {
      console.error(`  \x1b[31m✖ [FAIL]\x1b[0m ${message}`);
      failed++;
    }
  }

  // 1. Authenticate Admin and Member
  console.log('\n[1/6] Registering Admin and Standard Member...');
  const stamp = Date.now();
  const adminEmail = `alice_ai_${stamp}@enterprise.internal`;
  const memberEmail = `frank_member_${stamp}@enterprise.internal`;
  const password = 'Password123!';

  const adminAuth = await registerUser(adminEmail, password, 'Alice Admin');
  const adminHeaders = { Authorization: `Bearer ${adminAuth.token}` };
  assert(Boolean(adminAuth.token), `Admin (Alice) registered and authenticated successfully`);

  // Alice invites Frank as standard member
  const inviteRes = await request('/api/admin/members/invite', {
    method: 'POST',
    headers: adminHeaders,
    body: JSON.stringify({
      email: memberEmail,
      displayName: 'Frank Member',
      role: 'member',
    }),
  });
  assert(inviteRes.status === 201 || inviteRes.status === 200, `Admin invited Frank Member (Status ${inviteRes.status})`);

  // Frank logs in with default password Welcome123!
  const memberAuth = await loginUser(memberEmail, 'Welcome123!');
  const memberHeaders = { Authorization: `Bearer ${memberAuth.token}` };
  assert(Boolean(memberAuth.token), `Member (Frank) authenticated successfully`);

  // 2. Test Part A: AI Config GET/PUT (Admin vs Member RBAC)
  console.log('\n[2/6] Verifying AI Config Management & RBAC...');

  // Standard member should be forbidden (403) from accessing AI config
  const memberGetRes = await request('/api/org/ai-config', { headers: memberHeaders });
  assert(memberGetRes.status === 403, `Standard member GET /api/org/ai-config returns 403 (Got ${memberGetRes.status})`);

  const memberPutRes = await request('/api/org/ai-config', {
    method: 'PUT',
    headers: memberHeaders,
    body: JSON.stringify({
      providerType: 'openai_compatible',
      baseUrl: 'https://api.openai.com/v1',
      model: 'gpt-4o-mini',
    }),
  });
  assert(memberPutRes.status === 403, `Standard member PUT /api/org/ai-config returns 403 (Got ${memberPutRes.status})`);

  // Admin GET initial AI config
  const adminGetRes = await request('/api/org/ai-config', { headers: adminHeaders });
  assert(adminGetRes.status === 200, `Admin GET /api/org/ai-config returns 200`);
  assert(typeof adminGetRes.data.providerType === 'string', `Returns valid providerType: ${adminGetRes.data.providerType}`);
  assert(typeof adminGetRes.data.baseUrl === 'string', `Returns valid baseUrl: ${adminGetRes.data.baseUrl}`);

  // Admin updates AI config with secret key
  const secretKey = 'sk-proj-enterpriseSecret1234567890abcdef';
  const adminPutRes = await request('/api/org/ai-config', {
    method: 'PUT',
    headers: adminHeaders,
    body: JSON.stringify({
      providerType: 'openai_compatible',
      baseUrl: 'https://api.openai.com/v1',
      apiKey: secretKey,
      model: 'gpt-4o-mini',
      enabled: true,
      timeoutMs: 20000,
    }),
  });
  assert(adminPutRes.status === 200, `Admin PUT /api/org/ai-config returns 200`);
  assert(adminPutRes.data.providerType === 'openai_compatible', `providerType updated to openai_compatible`);
  assert(adminPutRes.data.model === 'gpt-4o-mini', `model updated to gpt-4o-mini`);
  assert(adminPutRes.data.timeoutMs === 20000, `timeoutMs updated to 20000`);
  assert(adminPutRes.data.hasApiKey === true, `hasApiKey reported as true`);

  // CRITICAL SECURITY ASSERTION: Secret key MUST NOT appear in plaintext in response!
  const rawResponseText = JSON.stringify(adminPutRes.data);
  assert(!rawResponseText.includes(secretKey), `Security check: Plaintext API key does NOT exist in PUT response payload`);
  assert(adminPutRes.data.apiKeyMasked.includes('••••'), `Security check: API key is properly masked (Got: ${adminPutRes.data.apiKeyMasked})`);
  assert(adminPutRes.data.apiKeyMasked.endsWith('cdef'), `Security check: Masked key shows trailing 4 chars`);

  // Admin GET confirms persistent masked configuration
  const adminGetUpdated = await request('/api/org/ai-config', { headers: adminHeaders });
  assert(adminGetUpdated.status === 200, `Admin GET re-fetch returns 200`);
  assert(!JSON.stringify(adminGetUpdated.data).includes(secretKey), `Security check: Plaintext key does NOT appear in GET response`);
  assert(adminGetUpdated.data.apiKeyMasked.startsWith('sk-'), `Masked key has proper prefix`);

  // 3. Test Part A: AI Connection Probe
  console.log('\n[3/6] Verifying AI Connection Probe Endpoint...');

  // Member cannot test connection (403)
  const memberTestRes = await request('/api/org/ai-config/test', {
    method: 'POST',
    headers: memberHeaders,
    body: JSON.stringify({ providerType: 'local' }),
  });
  assert(memberTestRes.status === 403, `Standard member POST /api/org/ai-config/test returns 403`);

  // Admin tests connection with local provider probe
  const adminTestLocal = await request('/api/org/ai-config/test', {
    method: 'POST',
    headers: adminHeaders,
    body: JSON.stringify({
      providerType: 'local',
      baseUrl: 'http://localhost:11434/v1',
      model: 'llama3.2',
      timeoutMs: 3000,
    }),
  });
  assert(adminTestLocal.status === 200, `Admin POST /api/org/ai-config/test returns 200`);
  assert(adminTestLocal.data.success !== undefined, `Connection test returns structured success indicator`);

  // 4. Test Part A: System Audit Logs for AI Config Update (No Plaintext Key in Logs!)
  console.log('\n[4/6] Verifying AI Config System Audit Logs...');
  const auditLogsRes = await request('/api/admin/system-logs?action=AI_CONFIG_UPDATE&limit=10', {
    headers: adminHeaders,
  });
  assert(auditLogsRes.status === 200, `Admin listSystemLogs returns 200`);
  const aiAuditItem = auditLogsRes.data.items?.find((item) => item.action === 'AI_CONFIG_UPDATE');
  assert(Boolean(aiAuditItem), `Audit log record found for AI_CONFIG_UPDATE`);
  if (aiAuditItem) {
    const auditDetailsStr = JSON.stringify(aiAuditItem.details || {});
    assert(!auditDetailsStr.includes(secretKey), `CRITICAL: Secret API key does NOT appear in audit details`);
    assert(aiAuditItem.details.apiKeyUpdated === true, `Audit details records apiKeyUpdated: true`);
    assert(aiAuditItem.details.model === 'gpt-4o-mini', `Audit details records model: gpt-4o-mini`);
  }

  // 5. Test Part B: Web Clipper MVP Import
  console.log('\n[5/6] Verifying Web Clipper MVP Import & Extraction...');

  // First create a workspace and a notebook for admin
  const wsRes = await request('/api/workspaces', {
    method: 'POST',
    headers: adminHeaders,
    body: JSON.stringify({ name: 'Alice Knowledge Base' }),
  });
  assert(wsRes.status === 201, `Workspace created for admin`);

  const nbRes = await request('/api/notebooks', {
    method: 'POST',
    headers: adminHeaders,
    body: JSON.stringify({
      workspaceId: wsRes.data.id,
      name: 'Default Research Notebook',
    }),
  });
  assert(nbRes.status === 201, `Notebook created for admin target`);
  const targetNotebook = nbRes.data;

  // A. Import with custom contentText (provided by client/extension)
  const clip1Res = await request('/api/clipper/import', {
    method: 'POST',
    headers: adminHeaders,
    body: JSON.stringify({
      url: 'https://docs.enterprise.internal/architecture-2026',
      notebookId: targetNotebook.id,
      title: '知序分布式架构白皮书',
      contentText: '本文介绍知序企业知识库系统的三层微内核架构与本地优先同步引擎。',
    }),
  });
  assert(clip1Res.status === 201, `Clipper import with contentText returns 201 (Got ${clip1Res.status})`);
  assert(clip1Res.data.note?.title === '知序分布式架构白皮书', `Imported note has expected title`);
  assert(clip1Res.data.note?.sourceUrl === 'https://docs.enterprise.internal/architecture-2026', `Imported note has sourceUrl`);

  // Verify note content contains attribution banner
  const note1Content = clip1Res.data.note?.content || '';
  assert(note1Content.includes('网页剪藏来源'), `Note content contains attribution header`);
  assert(note1Content.includes('知序企业知识库系统'), `Note content contains imported text`);

  // B. Import with contentHtml (HTML extraction to Markdown)
  const sampleHtml = `
    <!DOCTYPE html>
    <html>
      <head>
        <title>深度解析：现代前端工程化演进</title>
        <meta property="og:title" content="深度解析：现代前端工程化演进 (OG)" />
      </head>
      <body>
        <nav><a href="/">Home</a></nav>
        <article class="post-content">
          <h1>现代前端工程化演进</h1>
          <p>随着 Vite、Turbopack 和 Rust 工具链的成熟，构建速度得到了数量级的飞跃。</p>
          <p>参考官方文档：<a href="/docs/guide">入门指南</a></p>
          <pre><code>npm run build --release</code></pre>
        </article>
        <footer>Copyright 2026</footer>
      </body>
    </html>
  `;

  const clip2Res = await request('/api/clipper/import', {
    method: 'POST',
    headers: adminHeaders,
    body: JSON.stringify({
      url: 'https://blog.techflow.io/frontend-2026',
      notebookId: targetNotebook.id,
      contentHtml: sampleHtml,
    }),
  });
  assert(clip2Res.status === 201, `Clipper import with contentHtml returns 201`);
  assert(clip2Res.data.title.includes('现代前端工程化演进'), `Clipper extracts title from HTML og:title / title`);
  const note2Content = clip2Res.data.note?.content || '';
  assert(note2Content.includes('```'), `Clipper converted <pre><code> to Markdown code block`);
  assert(note2Content.includes('[入门指南](https://blog.techflow.io/docs/guide)'), `Clipper resolved relative URL to absolute Markdown link`);
  assert(!note2Content.includes('<nav>'), `Clipper stripped <nav> HTML tag`);
  assert(!note2Content.includes('<footer>'), `Clipper stripped <footer> HTML tag`);

  // Fetch note by ID to ensure sourceUrl is exposed by GET /api/notes/:id
  const getNoteRes = await request(`/api/notes/${clip2Res.data.note.id}`, { headers: adminHeaders });
  assert(getNoteRes.status === 200, `GET /api/notes/:id returns 200`);
  assert(getNoteRes.data.sourceUrl === 'https://blog.techflow.io/frontend-2026', `GET /api/notes/:id returns sourceUrl`);

  // C. Verify AI Summarize on clipped note (proves org config takes effect)
  // Switch to local provider to test local pipeline & offline fallback
  await request('/api/org/ai-config', {
    method: 'PUT',
    headers: adminHeaders,
    body: JSON.stringify({
      providerType: 'local',
      baseUrl: 'http://localhost:11434/v1',
      model: 'llama3.2',
      enabled: true,
      timeoutMs: 15000,
    }),
  });

  const summarizeRes = await request('/api/ai/summarize', {
    method: 'POST',
    headers: adminHeaders,
    body: JSON.stringify({ noteId: clip1Res.data.note.id }),
  });
  assert(summarizeRes.status === 200, `AI summarize on clipped note returns 200 (Got ${summarizeRes.status})`);
  assert(Boolean(summarizeRes.data.summary), `AI summary content successfully returned`);
  assert(summarizeRes.data.metadata?.provider === 'local', `AI metadata records provider as local from org config`);

  // 6. Test Clipper RBAC & System Audit
  console.log('\n[6/6] Verifying Clipper RBAC & Audit Trail...');

  // Create a private workspace + notebook for admin only
  const privateWsRes = await request('/api/workspaces', {
    method: 'POST',
    headers: adminHeaders,
    body: JSON.stringify({ name: 'Admin Private Vault', isPrivate: true }),
  });
  assert(privateWsRes.status === 201, `Created private admin workspace`);

  const privateNbRes = await request('/api/notebooks', {
    method: 'POST',
    headers: adminHeaders,
    body: JSON.stringify({
      workspaceId: privateWsRes.data.id,
      name: 'Confidential Notes',
    }),
  });
  assert(privateNbRes.status === 201, `Created private notebook`);

  // Standard member tries to clip into this private notebook -> MUST return 403 Forbidden!
  const memberForbiddenClip = await request('/api/clipper/import', {
    method: 'POST',
    headers: memberHeaders,
    body: JSON.stringify({
      url: 'https://example.com/exploit',
      notebookId: privateNbRes.data.id,
      title: 'Illegal Note',
      contentText: 'Intrusion test',
    }),
  });
  assert(
    memberForbiddenClip.status === 403,
    `Clipper RBAC: Member importing to non-writable notebook returns 403 Forbidden (Got ${memberForbiddenClip.status})`
  );

  // Check System Audit Logs for CLIP_IMPORT
  const clipperAuditRes = await request('/api/admin/system-logs?action=CLIP_IMPORT&limit=10', {
    headers: adminHeaders,
  });
  assert(clipperAuditRes.status === 200, `Admin fetched CLIP_IMPORT audit logs`);
  const clipAuditItem = clipperAuditRes.data.items?.find((item) => item.action === 'CLIP_IMPORT');
  assert(Boolean(clipAuditItem), `Audit log record found for CLIP_IMPORT`);
  if (clipAuditItem) {
    assert(Boolean(clipAuditItem.details?.url), `Audit details records source URL: ${clipAuditItem.details.url}`);
    assert(Boolean(clipAuditItem.details?.notebookId), `Audit details records target notebookId`);
  }

  // Restore AI config back to local for clean state
  await request('/api/org/ai-config', {
    method: 'PUT',
    headers: adminHeaders,
    body: JSON.stringify({
      providerType: 'local',
      baseUrl: 'http://localhost:11434/v1',
      model: 'llama3.2',
      enabled: true,
      timeoutMs: 15000,
    }),
  });

  console.log('\n================================================================');
  console.log(`VERIFICATION SUMMARY: ${passed} PASSED, ${failed} FAILED`);
  console.log('================================================================');

  if (failed > 0) {
    process.exit(1);
  }
}

run().catch((err) => {
  console.error('Fatal error in verification:', err);
  process.exit(1);
});
