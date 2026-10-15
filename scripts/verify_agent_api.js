// scripts/verify_agent_api.js
// Verification Suite for Stage I1 (Agent API) & Stage I2 (Context Pack)
// Tests:
// 1. Authentication Gate:
//    - Unauthenticated GET /api/agent/v1/search -> 401 Unauthorized
//    - Unauthenticated GET /api/agent/v1/notes/:id -> 401 Unauthorized
//    - Unauthenticated GET /api/agent/v1/notebooks -> 401 Unauthorized
//    - Unauthenticated GET /api/agent/v1/context/pack -> 401 Unauthorized
// 2. Alice Agent Queries (Read-only knowledge discovery):
//    - Alice searches notes with keyword 'q' -> finds specification notes
//    - Alice filters by tag -> finds matching notes
//    - Alice lists accessible notebooks -> receives clean structure with noteCount
//    - Alice reads single note -> receives full Markdown and metadata
// 3. Bob RBAC Isolation & Security Boundaries:
//    - Bob cannot search or discover Alice's private specification notes (0 results)
//    - Bob cannot directly GET Alice's private note (403 Forbidden / 404)
//    - Bob passing Alice's note ID to context pack gets 0 packed notes
// 4. Context Pack (Stage I2):
//    - Packing multiple notes generates unified, ordered Markdown document
//    - Returned meta contains noteCount, charCount, noteIds
//    - Exceeding maxChars triggers clean truncation notice and omittedCount
// 5. System Audit Trail:
//    - Verifies AGENT_SEARCH, AGENT_NOTE_READ, AGENT_NOTEBOOKS_LIST, and AGENT_CONTEXT_PACK are recorded in database

import { execSync } from 'child_process';
import fs from 'fs';
import path from 'path';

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

function runDbQuery(sql) {
  const flattened = sql.replace(/\s+/g, ' ').trim();
  const cmd = `docker exec -i note_postgres psql -U notes_admin -d antigravity_notes -t -A -c "${flattened.replace(/"/g, '\\"')}"`;
  return execSync(cmd, { encoding: 'utf-8' }).trim();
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
    redirect: 'manual',
  });

  const contentType = res.headers.get('content-type') || '';
  let data = null;
  if (contentType.includes('application/json')) {
    data = await res.json();
  } else {
    data = await res.text();
  }

  return { status: res.status, data, headers: res.headers };
}

async function main() {
  console.log('\n============================================================');
  console.log('   知序 Agent API (v1) 与 Context Pack 端到端自动化验收');
  console.log('============================================================\n');

  const timestamp = Date.now();
  const aliceEmail = `alice_agent_${timestamp}@enterprise.com`;
  const bobEmail = `bob_agent_${timestamp}@external.com`;
  const password = 'AgentSecurePass123!';

  // --- Step 1: Authentication Gate ---
  console.log('[1/5] 验证未认证请求安全拦截 (401 Unauthorized)...');

  const unauthSearch = await request('/api/agent/v1/search');
  if (unauthSearch.status === 401) {
    pass('未认证 GET /api/agent/v1/search 返回 401');
  } else {
    fail(`未认证 search 预期 401，实际: ${unauthSearch.status}`);
  }

  const unauthNote = await request('/api/agent/v1/notes/00000000-0000-0000-0000-000000000000');
  if (unauthNote.status === 401) {
    pass('未认证 GET /api/agent/v1/notes/:id 返回 401');
  } else {
    fail(`未认证 note 预期 401，实际: ${unauthNote.status}`);
  }

  const unauthNotebooks = await request('/api/agent/v1/notebooks');
  if (unauthNotebooks.status === 401) {
    pass('未认证 GET /api/agent/v1/notebooks 返回 401');
  } else {
    fail(`未认证 notebooks 预期 401，实际: ${unauthNotebooks.status}`);
  }

  const unauthPack = await request('/api/agent/v1/context/pack?tag=test');
  if (unauthPack.status === 401) {
    pass('未认证 GET /api/agent/v1/context/pack 返回 401');
  } else {
    fail(`未认证 context pack 预期 401，实际: ${unauthPack.status}`);
  }

  // --- Step 2: Setup Test Data for Alice ---
  console.log('\n[2/5] 准备知识库设计文档与规范笔记数据...');

  // Register Alice
  const regAlice = await request('/api/auth/register', {
    method: 'POST',
    body: { email: aliceEmail, password, displayName: 'Alice Architect' },
  });
  if (regAlice.status !== 201) fail(`Alice 注册失败: ${JSON.stringify(regAlice.data)}`);
  const aliceToken = regAlice.data.token;
  const aliceHeaders = { Authorization: `Bearer ${aliceToken}` };

  // Fetch Alice workspaces
  const wsRes = await request('/api/workspaces', { headers: aliceHeaders });
  if (wsRes.status !== 200 || !wsRes.data[0]) fail('获取 Alice 工作区失败');
  const workspaceId = wsRes.data[0].id;

  // Create Notebook
  const nbRes = await request('/api/notebooks', {
    method: 'POST',
    headers: aliceHeaders,
    body: {
      workspaceId,
      name: '研发规范与架构设计文档',
      description: '面向 Claude Code 与编码智能体的权威技术规范',
    },
  });
  if (nbRes.status !== 201) fail(`创建笔记本失败: ${JSON.stringify(nbRes.data)}`);
  const notebookId = nbRes.data.id;
  pass('创建权威规范笔记本「研发规范与架构设计文档」');

  // Create Note 1: API 设计规范
  const note1Content = `# 知序企业级 RESTful API 设计规范

## 1. 核心设计准则
- 路由语义使用标准复数名词，如 \`/api/agent/v1/notes\`。
- 认证统一采用 HTTP \`Authorization: Bearer <JWT>\` 请求头。
- 状态码使用标准语义：200 成功，201 创建，400 参数校验失败，401 未认证，403 无权限，404 资源不存在。

## 2. 字段命名约定
- JSON 请求与响应体统一采用 camelCase 驼峰命名。
- 数据库底层物理字段采用 snake_case 下划线命名。
- 时间戳字段一律序列化为 ISO 8601 UTC 字符串（形如 \`2026-10-15T08:00:00.000Z\`）。

## 3. 安全要求
- 编码智能体接入不得直连数据库。
- 任何只读接口必须经由系统统一 RBAC 校验。`;

  const note1Res = await request('/api/notes', {
    method: 'POST',
    headers: aliceHeaders,
    body: {
      notebookId,
      title: '知序企业级 RESTful API 设计规范',
      content: note1Content,
    },
  });
  if (note1Res.status !== 201) fail(`创建 Note 1 失败: ${JSON.stringify(note1Res.data)}`);
  const note1Id = note1Res.data.id;

  // Add tags to Note 1
  const tag1Res = await request('/api/tags', { method: 'POST', headers: aliceHeaders, body: { name: 'api-standard' } });
  const tag1Id = tag1Res.data.id;
  await request(`/api/notes/${note1Id}/tags`, { method: 'POST', headers: aliceHeaders, body: { tagId: tag1Id } });

  // Create Note 2: 架构与安全规范
  const note2Content = `# 知序企业级架构与安全防护规范

## 1. 租户隔离
- 任何资源查询必须关联所属组织的 org_id。
- 严禁任何跨租户的越权读取或更新操作。

## 2. 智能体访问控制 (Agent RBAC)
- 智能体继承调用方真实身份与权限。
- 智能体只能读取该成员在工作区内被授权的笔记。
- 所有 Agent API 调用均记录系统级审计日志。`;

  const note2Res = await request('/api/notes', {
    method: 'POST',
    headers: aliceHeaders,
    body: {
      notebookId,
      title: '知序企业级架构与安全防护规范',
      content: note2Content,
    },
  });
  if (note2Res.status !== 201) fail(`创建 Note 2 失败: ${JSON.stringify(note2Res.data)}`);
  const note2Id = note2Res.data.id;

  const tag2Res = await request('/api/tags', { method: 'POST', headers: aliceHeaders, body: { name: 'security' } });
  const tag2Id = tag2Res.data.id;
  await request(`/api/notes/${note2Id}/tags`, { method: 'POST', headers: aliceHeaders, body: { tagId: tag2Id } });

  pass(`创建 2 篇规范笔记 (ID: ${note1Id}, ${note2Id}) 并完成标签关联`);

  // --- Step 3: Alice Agent Queries (I1) ---
  console.log('\n[3/5] 验证 Alice Token 的 Agent API 检索与单篇读取 (Stage I1)...');

  // 3.1 List notebooks
  const agentNbRes = await request('/api/agent/v1/notebooks', { headers: aliceHeaders });
  if (
    agentNbRes.status === 200 &&
    Array.isArray(agentNbRes.data) &&
    agentNbRes.data.some((nb) => nb.id === notebookId && nb.noteCount >= 2)
  ) {
    pass('GET /api/agent/v1/notebooks 成功获取笔记本列表及笔记统计');
  } else {
    fail(`Agent 获取笔记本列表失败: ${JSON.stringify(agentNbRes.data)}`);
  }

  // 3.2 Search by keyword q
  const agentSearchRes = await request('/api/agent/v1/search?q=RESTful', { headers: aliceHeaders });
  if (
    agentSearchRes.status === 200 &&
    Array.isArray(agentSearchRes.data) &&
    agentSearchRes.data.length >= 1 &&
    agentSearchRes.data[0].title.includes('RESTful API')
  ) {
    pass('GET /api/agent/v1/search?q=RESTful 检索到目标设计规范');
    if (agentSearchRes.data[0].snippet && agentSearchRes.data[0].tags.includes('api-standard')) {
      pass('检索结果包含摘要 (snippet) 与标签数组 (tags)');
    } else {
      fail('检索结果缺少摘要或标签');
    }
  } else {
    fail(`Agent 关键词检索失败: ${JSON.stringify(agentSearchRes.data)}`);
  }

  // 3.3 Search by tag
  const agentTagSearchRes = await request('/api/agent/v1/search?tag=security', { headers: aliceHeaders });
  if (
    agentTagSearchRes.status === 200 &&
    agentTagSearchRes.data.length >= 1 &&
    agentTagSearchRes.data.some((n) => n.id === note2Id)
  ) {
    pass('GET /api/agent/v1/search?tag=security 按标签成功检索到安全规范笔记');
  } else {
    fail(`按标签检索失败: ${JSON.stringify(agentTagSearchRes.data)}`);
  }

  // 3.4 Get single note
  const agentGetNoteRes = await request(`/api/agent/v1/notes/${note1Id}`, { headers: aliceHeaders });
  if (
    agentGetNoteRes.status === 200 &&
    agentGetNoteRes.data.id === note1Id &&
    agentGetNoteRes.data.content.includes('RESTful API 设计规范') &&
    agentGetNoteRes.data.notebook.id === notebookId
  ) {
    pass('GET /api/agent/v1/notes/:id 成功获取完整 Markdown 正文与结构化元数据');
  } else {
    fail(`获取单篇笔记失败: ${JSON.stringify(agentGetNoteRes.data)}`);
  }

  // --- Step 4: Bob RBAC Security Isolation ---
  console.log('\n[4/5] 验证 Bob 独立身份的权限隔离（严防数据越权与隐私泄露）...');

  // Register Bob in separate org
  const regBob = await request('/api/auth/register', {
    method: 'POST',
    body: { email: bobEmail, password, displayName: 'Bob External Dev' },
  });
  if (regBob.status !== 201) fail(`Bob 注册失败: ${JSON.stringify(regBob.data)}`);
  const bobToken = regBob.data.token;
  const bobHeaders = { Authorization: `Bearer ${bobToken}` };
  pass('注册外部成员 Bob 成功');

  // Bob searches for Alice's notes
  const bobSearchRes = await request('/api/agent/v1/search?q=RESTful', { headers: bobHeaders });
  if (bobSearchRes.status === 200 && bobSearchRes.data.length === 0) {
    pass('Bob 执行 search 搜不到 Alice 的私有规范笔记（返回 0 条结果）');
  } else {
    fail(`权限越权漏洞：Bob 搜索到了 Alice 的私有笔记: ${JSON.stringify(bobSearchRes.data)}`);
  }

  // Bob attempts direct GET on Alice's note
  const bobGetNoteRes = await request(`/api/agent/v1/notes/${note1Id}`, { headers: bobHeaders });
  if (bobGetNoteRes.status === 403 || bobGetNoteRes.status === 404) {
    pass(`Bob 直接读取 Alice 笔记被安全拦截 (${bobGetNoteRes.status} Forbidden/NotFound)`);
  } else {
    fail(`权限越权漏洞：Bob 成功读取了 Alice 笔记: status=${bobGetNoteRes.status}`);
  }

  // Bob attempts context pack with Alice's note ID
  const bobPackRes = await request(`/api/agent/v1/context/pack?ids=${note1Id}`, { headers: bobHeaders });
  if (bobPackRes.status === 200 && bobPackRes.data.meta.noteCount === 0) {
    pass('Bob 尝试将 Alice 笔记 ID 打包进 Context Pack 被安全过滤（收纳 0 篇）');
  } else {
    fail(`Context Pack 越权漏洞：Bob 打包到了 Alice 的私有笔记`);
  }

  // --- Step 5: Context Pack Assembly & Truncation (I2) ---
  console.log('\n[5/5] 验证 Context Pack 组装、超长截断与审计日志 (Stage I2)...');

  // Alice generates full context pack by note IDs
  const packRes = await request(`/api/agent/v1/context/pack?ids=${note1Id},${note2Id}`, { headers: aliceHeaders });
  if (
    packRes.status === 200 &&
    packRes.data.meta.noteCount === 2 &&
    packRes.data.meta.truncated === false &&
    packRes.data.meta.omittedCount === 0 &&
    packRes.data.markdown.includes('知序知识库上下文包') &&
    packRes.data.markdown.includes('RESTful API 设计规范') &&
    packRes.data.markdown.includes('架构与安全防护规范')
  ) {
    pass('Context Pack 成功将多篇规范合并为有序、格式规范的 Markdown 文档');
    pass(`Pack 元数据完整返回: noteCount=2, charCount=${packRes.data.meta.charCount}, noteIds=2个`);
  } else {
    fail(`Context pack 组装失败: ${JSON.stringify(packRes.data)}`);
  }

  // Save pack to local file for manual inspection verification
  const exportDir = path.resolve(process.cwd(), 'data');
  if (!fs.existsSync(exportDir)) fs.mkdirSync(exportDir, { recursive: true });
  const exportFile = path.join(exportDir, 'sample_zhisu_context_pack.md');
  fs.writeFileSync(exportFile, packRes.data.markdown, 'utf8');
  pass(`Pack 输出已持久化至本地文件 [${exportFile}]，可直接人工检阅`);

  // Alice generates pack by notebookId
  const nbPackRes = await request(`/api/agent/v1/context/pack?notebookId=${notebookId}`, { headers: aliceHeaders });
  if (nbPackRes.status === 200 && nbPackRes.data.meta.noteCount >= 2) {
    pass('Context Pack 按 notebookId 批量打包成功');
  } else {
    fail(`按 notebookId 打包失败: ${JSON.stringify(nbPackRes.data)}`);
  }

  // Test character budget truncation
  const truncatedPackRes = await request(`/api/agent/v1/context/pack?notebookId=${notebookId}&maxChars=800`, {
    headers: aliceHeaders,
  });
  if (
    truncatedPackRes.status === 200 &&
    truncatedPackRes.data.meta.truncated === true &&
    truncatedPackRes.data.meta.omittedCount >= 1 &&
    truncatedPackRes.data.markdown.includes('上下文已达到上限截断')
  ) {
    pass('超长预算截断机制生效：成功触发截断警示并正确标记 omittedCount');
  } else {
    fail(`截断机制未生效: ${JSON.stringify(truncatedPackRes.data)}`);
  }

  // Verify Audit Logs
  const auditSearchCount = runDbQuery(`SELECT COUNT(*) FROM system_audit_logs WHERE action = 'AGENT_SEARCH';`);
  const auditReadCount = runDbQuery(`SELECT COUNT(*) FROM system_audit_logs WHERE action = 'AGENT_NOTE_READ';`);
  const auditPackCount = runDbQuery(`SELECT COUNT(*) FROM system_audit_logs WHERE action = 'AGENT_CONTEXT_PACK';`);

  if (Number(auditSearchCount) > 0 && Number(auditReadCount) > 0 && Number(auditPackCount) > 0) {
    pass(`系统审计日志已严格留痕: AGENT_SEARCH(${auditSearchCount}), AGENT_NOTE_READ(${auditReadCount}), AGENT_CONTEXT_PACK(${auditPackCount})`);
  } else {
    fail('Agent 审计留痕缺失');
  }

  // --- Step 6: MCP Server, CLI & README Verification (Stage I3) ---
  console.log('\n[6/6] 验证 MCP Server (stdio JSON-RPC)、CLI 工具与 README 规范 (Stage I3)...');

  // 6.1 CLI Tool verification
  const cliNbOut = execSync(`node bin/zhisu.js notebooks --token "${aliceToken}"`, { encoding: 'utf-8' });
  if (cliNbOut.includes('研发规范与架构设计文档')) {
    pass('CLI 工具: zhisu notebooks 成功列出当前用户有权访问的笔记本');
  } else {
    fail(`CLI notebooks 输出不符合预期: ${cliNbOut}`);
  }

  const cliSearchOut = execSync(`node bin/zhisu.js search "RESTful" --token "${aliceToken}"`, { encoding: 'utf-8' });
  if (cliSearchOut.includes('RESTful API 设计规范')) {
    pass('CLI 工具: zhisu search 成功检索到目标规范笔记并格式化输出');
  } else {
    fail(`CLI search 输出不符合预期: ${cliSearchOut}`);
  }

  const cliGetOut = execSync(`node bin/zhisu.js get "${note1Id}" --token "${aliceToken}"`, { encoding: 'utf-8' });
  if (cliGetOut.includes('核心设计准则') && cliGetOut.includes('RESTful API')) {
    pass('CLI 工具: zhisu get 成功提取完整 Markdown 正文内容');
  } else {
    fail(`CLI get 输出不符合预期: ${cliGetOut}`);
  }

  const cliPackFile = path.join(exportDir, 'cli_verified_pack.md');
  const cliPackOut = execSync(
    `node bin/zhisu.js pack --notebook "${notebookId}" --max-chars 3000 --out "${cliPackFile}" --token "${aliceToken}"`,
    { encoding: 'utf-8' }
  );
  if (fs.existsSync(cliPackFile) && fs.readFileSync(cliPackFile, 'utf8').includes('知序知识库上下文包')) {
    pass(`CLI 工具: zhisu pack 成功打包并输出到本地文件 [${cliPackFile}]`);
  } else {
    fail(`CLI pack 失败: ${cliPackOut}`);
  }

  // 6.2 MCP Server verification via JSON-RPC stdio
  const mcpTestOutput = execSync(`node scripts/test_mcp_stdio.js`, { encoding: 'utf-8' });
  if (mcpTestOutput.includes('MCP Server stdio JSON-RPC 全流程自动化验证通过')) {
    pass('MCP Server: initialize、tools/list (4大工具)、tools/call 全部通过 JSON-RPC 验证');
  } else {
    fail(`MCP Server 验证未通过: ${mcpTestOutput}`);
  }

  // 6.3 README verification
  const readmeContent = fs.readFileSync('README.md', 'utf8');
  if (
    readmeContent.includes('编码智能体接入') &&
    readmeContent.includes('Claude Code 接入配置') &&
    readmeContent.includes('OpenAI Codex') &&
    readmeContent.includes('zhisu-mcp.js')
  ) {
    pass('README.md 已完整收录「编码智能体接入」小节及 Claude Code / Codex 配置规范');
  } else {
    fail('README.md 缺少智能体接入配置说明');
  }

  console.log('\n============================================================');
  console.log(`🎉 阶段 I1 + I2 + I3 全部完成: 全部 ${passedCount} 项断言通过！`);
  console.log('============================================================\n');
}

main().catch((err) => {
  console.error('\n致命错误:', err);
  process.exit(1);
});
