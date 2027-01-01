// scripts/verify_cross_platform.js
// Automated verification for cross-platform support & detail fixes.
// Requires NO database, Docker daemon or internet access:
//   - Server utilities (filename sanitization, Content-Disposition, storage paths, ZIP)
//   - Pure-Node tar.gz backup archive roundtrip with Unicode names
//   - CLI login/config/doctor + MCP install against a local mock API server
//   - MCP JSON-RPC stdio protocol (initialize, tools/list, tools/call, error handling)
//   - Frontend build artifacts & regression guards
//
// Run: node scripts/verify_cross_platform.js

import fs from 'fs';
import os from 'os';
import path from 'path';
import http from 'http';
import { spawn, spawnSync } from 'child_process';
import { createRequire } from 'module';
import { fileURLToPath, pathToFileURL } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const require = createRequire(import.meta.url);
const NODE = process.execPath;

let passed = 0;
let failed = 0;
const failures = [];

function check(name, condition, detail = '') {
  if (condition) {
    passed += 1;
    console.log(`  \x1b[32m✔\x1b[0m ${name}`);
  } else {
    failed += 1;
    failures.push(name);
    console.log(`  \x1b[31m✖\x1b[0m ${name}${detail ? ` — ${detail}` : ''}`);
  }
}

function section(title) {
  console.log(`\n\x1b[1m${title}\x1b[0m`);
}

function cleanEnv(extra = {}) {
  const env = { ...process.env, NO_COLOR: '1', ...extra };
  for (const key of ['ZHISU_TOKEN', 'ZHISU_BASE_URL', 'ZHISU_CONFIG_DIR', 'ZHISU_TIMEOUT_MS']) {
    if (!(key in extra)) delete env[key];
  }
  return env;
}

function runCli(args, env, timeout = 25000) {
  // Async spawn is required: spawnSync would block this process's event loop,
  // preventing the in-process mock HTTP server from answering the CLI.
  return new Promise((resolve) => {
    const child = spawn(NODE, [path.join(ROOT, 'bin', 'zhisu.js'), ...args], { cwd: ROOT, env });
    let stdout = '';
    let stderr = '';
    const timer = setTimeout(() => {
      child.kill();
      resolve({ status: null, stdout, stderr: stderr + '\n[timeout]' });
    }, timeout);
    child.stdout.on('data', (chunk) => {
      stdout += chunk.toString('utf8');
    });
    child.stderr.on('data', (chunk) => {
      stderr += chunk.toString('utf8');
    });
    child.on('error', (err) => {
      clearTimeout(timer);
      resolve({ status: null, stdout, stderr: String(err) });
    });
    child.on('close', (code) => {
      clearTimeout(timer);
      resolve({ status: code, stdout, stderr });
    });
  });
}

// Raw HTTP GET used to inspect headers without automatic decompression
function rawGet(url, headers = {}) {
  return new Promise((resolve, reject) => {
    const req = http.get(url, { headers }, (res) => {
      res.resume();
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers }));
    });
    req.on('error', reject);
  });
}

// ==========================================
// Mock Zhisu API server
// ==========================================

const TEST_TOKEN = 'test-token-123456';
const mockRequests = [];

function startMockServer() {
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      const url = new URL(req.url, 'http://127.0.0.1');
      mockRequests.push({ method: req.method, path: url.pathname, search: url.search, auth: req.headers.authorization });
      res.setHeader('Content-Type', 'application/json; charset=utf-8');

      if (url.pathname === '/api/health') {
        res.end(JSON.stringify({ status: 'healthy', version: '1.1.0-test', uptime: 1, services: { database: { status: 'healthy', latencyMs: 2 } } }));
        return;
      }

      const authOk = req.headers.authorization === `Bearer ${TEST_TOKEN}`;
      if (url.pathname.startsWith('/api/agent/v1') && !authOk) {
        res.statusCode = 401;
        res.end(JSON.stringify({ error: 'Unauthorized' }));
        return;
      }

      if (url.pathname === '/api/agent/v1/notebooks') {
        res.end(JSON.stringify([{ id: 'nb-1', name: '工程知识库', description: '架构与规范', noteCount: 2 }]));
        return;
      }
      if (url.pathname === '/api/agent/v1/search') {
        res.end(JSON.stringify([{ id: 'note-1', title: 'API 设计规范', notebookName: '工程知识库', tags: ['standard'], snippet: '统一响应结构…', updatedAt: '2027-01-01T00:00:00Z' }]));
        return;
      }
      if (url.pathname === '/api/agent/v1/notes/demo-note') {
        res.end(JSON.stringify({ id: 'demo-note', title: '架构设计', content: '# 架构设计\n\n正文', notebook: { name: '工程知识库' }, tags: ['arch'], author: { displayName: 'Alice' }, updatedAt: '2027-01-01T00:00:00Z' }));
        return;
      }
      if (url.pathname === '/api/agent/v1/context/pack') {
        res.end(JSON.stringify({ markdown: '# 知序知识库上下文包\n\n内容', meta: { noteCount: 1, charCount: 12, truncated: false, omittedCount: 0 } }));
        return;
      }
      res.statusCode = 404;
      res.end(JSON.stringify({ error: 'Not found' }));
    });
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      resolve({ server, baseUrl: `http://127.0.0.1:${port}` });
    });
  });
}

function runMcpSession(env, messages, expectedResponses, timeoutMs = 20000) {
  return new Promise((resolve, reject) => {
    const proc = spawn(NODE, [path.join(ROOT, 'bin', 'zhisu.js'), 'mcp'], {
      cwd: ROOT,
      env,
      stdio: ['pipe', 'pipe', 'pipe'],
    });
    const responses = [];
    let stdoutBuffer = '';
    let stderr = '';
    const timer = setTimeout(() => {
      proc.kill();
      reject(new Error(`MCP session timeout. stderr=${stderr}`));
    }, timeoutMs);

    proc.stderr.on('data', (chunk) => {
      stderr += chunk.toString('utf8');
    });
    proc.stdout.on('data', (chunk) => {
      stdoutBuffer += chunk.toString('utf8');
      let index;
      while ((index = stdoutBuffer.indexOf('\n')) >= 0) {
        const line = stdoutBuffer.slice(0, index).trim();
        stdoutBuffer = stdoutBuffer.slice(index + 1);
        if (!line) continue;
        try {
          responses.push(JSON.parse(line));
        } catch (err) {
          clearTimeout(timer);
          proc.kill();
          reject(new Error(`Invalid JSON-RPC line: ${line}`));
          return;
        }
        if (responses.length >= expectedResponses) {
          clearTimeout(timer);
          proc.kill();
          resolve(responses);
          return;
        }
      }
    });
    proc.on('error', (err) => {
      clearTimeout(timer);
      reject(err);
    });
    for (const message of messages) {
      proc.stdin.write(JSON.stringify(message) + '\n');
    }
  });
}

async function main() {
  const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'zhisu-xplat-'));
  let mock;

  try {
    // ---------------------------------------------------------------
    section('1. 服务端工具：文件名、下载头、存储路径、ZIP');
    // ---------------------------------------------------------------
    const serverDist = path.join(ROOT, 'server', 'dist');
    if (!fs.existsSync(path.join(serverDist, 'utils', 'filename.js'))) {
      throw new Error('未找到 server/dist 构建产物，请先运行: npm --prefix server run build');
    }
    const filenameMod = require(path.join(serverDist, 'utils', 'filename.js'));
    const storageDir = path.join(tempRoot, 'storage-root');
    process.env.STORAGE_DIR = storageDir;
    const storageMod = require(path.join(serverDist, 'utils', 'storage.js'));
    const zipMod = require(path.join(serverDist, 'utils', 'zip.js'));

    // filename helpers
    check('上传文件名去除路径并保留中文', filenameMod.sanitizeFilename('报告/最终版?.md') === '报告_最终版_.md');
    check('Windows 保留设备名被规避', filenameMod.sanitizeFilename('CON.md') === '_CON.md');
    check('去除 Windows 禁止的尾部点号', filenameMod.sanitizeFilename('notes...') === 'notes');
    check('超长文件名被截断到 120 字符以内', filenameMod.sanitizeFilename('长'.repeat(200) + '.md').length <= 120);

    const mojibake = Buffer.from('测试 文档.png', 'utf8').toString('latin1');
    check('修复 UTF-8 被误判为 Latin-1 的中文文件名', filenameMod.normalizeUploadFilename(mojibake) === '测试 文档.png');
    check('上传文件名去掉 Windows 完整路径', filenameMod.normalizeUploadFilename('C:\\Users\\me\\Pictures\\photo.png') === 'photo.png');

    const cdCn = filenameMod.contentDisposition('测试.md');
    check('Content-Disposition 含 RFC 5987 filename*', /filename\*=UTF-8''%E6%B5%8B%E8%AF%95\.md/.test(cdCn), cdCn);
    check('Content-Disposition ASCII 回退合法', /filename="download\.md"/.test(cdCn) && /^[\x20-\x7e]+$/.test(cdCn), cdCn);
    const cdSpace = filenameMod.contentDisposition('report 2027.md');
    check('Content-Disposition 正确编码空格', cdSpace.includes("filename*=UTF-8''report%202027.md"), cdSpace);
    check('Content-Disposition 不含裸中文/控制字符', !/[\u4e00-\u9fff\r\n]/.test(filenameMod.contentDisposition('年度报告\r\nX-Injected: 1.md')));

    // storage paths
    check('存储相对路径统一为 POSIX 分隔符', storageMod.buildStorageRelPath('files', 'abc.png') === 'files/abc.png');
    const legacyPath = storageMod.resolveStoragePath('files\\abc.png');
    check('兼容旧版 Windows 反斜杠存储路径', legacyPath === path.join(storageDir, 'files', 'abc.png'), legacyPath);
    let traversalBlocked = false;
    try {
      storageMod.resolveStoragePath('..\\..\\Windows\\System32\\config');
    } catch {
      traversalBlocked = true;
    }
    check('阻断存储路径穿越 (..)', traversalBlocked);

    // zip entries always use forward slashes
    const zipBuf = zipMod.createZipArchive([{ name: 'attachments\\目录\\a.txt', data: 'hello' }]);
    check('ZIP 条目路径使用正斜杠', zipBuf.includes(Buffer.from('attachments/目录/a.txt')) && !zipBuf.includes(Buffer.from('attachments\\')));

    // ---------------------------------------------------------------
    section('2. 纯 Node tar.gz 备份归档往返');
    // ---------------------------------------------------------------
    const { createTarGz, extractTarGz } = await import(pathToFileURL(path.join(ROOT, 'scripts', 'lib', 'tar.js')).href);
    const tarSrc = path.join(tempRoot, 'tar-src');
    fs.mkdirSync(path.join(tarSrc, 'storage', 'files'), { recursive: true });
    fs.mkdirSync(path.join(tarSrc, 'empty-dir'), { recursive: true });
    const binaryData = Buffer.alloc(256 * 1024 + 17);
    for (let i = 0; i < binaryData.length; i++) binaryData[i] = i % 251;
    fs.writeFileSync(path.join(tarSrc, 'database.dump'), binaryData);
    fs.writeFileSync(path.join(tarSrc, 'storage', 'files', '中文 附件 name.txt'), '你好，知序！\n第二行\n', 'utf8');
    fs.writeFileSync(path.join(tarSrc, 'manifest.json'), JSON.stringify({ version: '1.1.0', unicode: '知序' }), 'utf8');

    const archivePath = path.join(tempRoot, 'backup-test.tar.gz');
    const created = await createTarGz(tarSrc, archivePath);
    const tarDest = path.join(tempRoot, 'tar-dest');
    const extracted = extractTarGz(archivePath, tarDest);
    check('归档文件已生成且含 3 个文件', fs.existsSync(archivePath) && created.fileCount === 3, `fileCount=${created.fileCount}`);
    check('解压文件数量一致', extracted.extractedFiles === 3, `extracted=${extracted.extractedFiles}`);
    check('二进制 dump 字节级一致', Buffer.compare(binaryData, fs.readFileSync(path.join(tarDest, 'database.dump'))) === 0);
    check('中文路径与内容往返一致', fs.readFileSync(path.join(tarDest, 'storage', 'files', '中文 附件 name.txt'), 'utf8') === '你好，知序！\n第二行\n');
    check('空目录被保留', fs.statSync(path.join(tarDest, 'empty-dir')).isDirectory());

    // corrupt archive must be rejected
    const corruptPath = path.join(tempRoot, 'corrupt.tar.gz');
    fs.writeFileSync(corruptPath, 'not a gzip archive');
    let corruptRejected = false;
    try {
      extractTarGz(corruptPath, path.join(tempRoot, 'corrupt-out'));
    } catch {
      corruptRejected = true;
    }
    check('损坏归档被拒绝', corruptRejected);

    // ---------------------------------------------------------------
    section('3. CLI 配置 / 诊断 / MCP 安装（本地模拟服务）');
    // ---------------------------------------------------------------
    mock = await startMockServer();
    const cfgDir = path.join(tempRoot, 'cli-config');
    const cliEnv = cleanEnv({ ZHISU_CONFIG_DIR: cfgDir });

    const loginRes = await runCli(['login', mock.baseUrl, TEST_TOKEN], cliEnv);
    check('zhisu login 保存配置成功', loginRes.status === 0 && fs.existsSync(path.join(cfgDir, 'config.json')), loginRes.stderr);
    const savedCfg = JSON.parse(fs.readFileSync(path.join(cfgDir, 'config.json'), 'utf8'));
    check('配置文件包含 baseUrl 与 token', savedCfg.baseUrl === mock.baseUrl && savedCfg.token === TEST_TOKEN);

    const searchRes = await runCli(['search', '架构'], cliEnv);
    check('zhisu search 使用配置文件中的地址与令牌', searchRes.status === 0 && searchRes.stdout.includes('API 设计规范'), searchRes.stderr);
    check('请求携带 Bearer 鉴权且 URL 正确编码', mockRequests.some((r) => r.path === '/api/agent/v1/search' && r.auth === `Bearer ${TEST_TOKEN}` && r.search.includes('q=%E6%9E%B6%E6%9E%84')));

    const getRes = await runCli(['get', 'demo-note', '--token', TEST_TOKEN], cliEnv);
    check('zhisu get 支持 --token 覆盖', getRes.status === 0 && getRes.stdout.includes('# 架构设计'), getRes.stderr);

    const doctorRes = await runCli(['doctor'], cliEnv);
    check('zhisu doctor 健康检查与鉴权通过', doctorRes.status === 0 && doctorRes.stdout.includes('诊断通过'), doctorRes.stdout + doctorRes.stderr);

    const noTokenRes = await runCli(['notebooks'], cleanEnv({ ZHISU_CONFIG_DIR: path.join(tempRoot, 'empty-config') }));
    check('未配置令牌时给出跨平台提示并退出码 1', noTokenRes.status === 1 && noTokenRes.stderr.includes('zhisu login') && noTokenRes.stderr.includes('$env:ZHISU_TOKEN'), noTokenRes.stderr);

    const envTokenRes = await runCli(['notebooks'], cleanEnv({ ZHISU_BASE_URL: mock.baseUrl, ZHISU_TOKEN: TEST_TOKEN }));
    check('环境变量模式可独立工作', envTokenRes.status === 0 && envTokenRes.stdout.includes('工程知识库'), envTokenRes.stderr);

    const mcpInstallJsonFile = path.join(tempRoot, 'cursor-mcp.json');
    const installRes = await runCli(['mcp', 'install', 'cursor', '--config', mcpInstallJsonFile], cliEnv);
    const installedJson = fs.existsSync(mcpInstallJsonFile) ? JSON.parse(fs.readFileSync(mcpInstallJsonFile, 'utf8')) : null;
    check('zhisu mcp install 写入 JSON 客户端配置', installRes.status === 0 && installedJson?.mcpServers?.zhisu?.command === NODE && installedJson.mcpServers.zhisu.args[0] === path.join(ROOT, 'bin', 'zhisu-mcp.js'), installRes.stderr);

    const mcpPrint = await runCli(['mcp', 'install', 'claude-code', '--print'], cliEnv);
    check('zhisu mcp install --print 输出片段', mcpPrint.status === 0 && JSON.parse(mcpPrint.stdout).mcpServers.zhisu.command === NODE);

    const codexFile = path.join(tempRoot, 'codex-config.toml');
    fs.writeFileSync(codexFile, '[model]\nname = "gpt-5"\n', 'utf8');
    const codexRes = await runCli(['mcp', 'install', 'codex', '--config', codexFile], cliEnv);
    const codexContent = fs.readFileSync(codexFile, 'utf8');
    check('zhisu mcp install 合并写入 Codex TOML', codexRes.status === 0 && codexContent.includes('[model]') && codexContent.includes('[mcp_servers.zhisu]') && codexContent.includes(path.join(ROOT, 'bin', 'zhisu-mcp.js').replace(/\\/g, '\\\\')), codexRes.stderr);

    const brokenJson = path.join(tempRoot, 'broken.json');
    fs.writeFileSync(brokenJson, '{ invalid', 'utf8');
    const brokenRes = await runCli(['mcp', 'install', 'cursor', '--config', brokenJson], cliEnv);
    check('损坏的客户端配置不会被覆盖', brokenRes.status === 1 && fs.readFileSync(brokenJson, 'utf8') === '{ invalid');

    // ---------------------------------------------------------------
    section('4. MCP stdio JSON-RPC 协议');
    // ---------------------------------------------------------------
    const mcpEnv = cleanEnv({ ZHISU_BASE_URL: mock.baseUrl, ZHISU_TOKEN: TEST_TOKEN });
    const responses = await runMcpSession(
      mcpEnv,
      [
        { jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2024-11-05', capabilities: {}, clientInfo: { name: 'verify-cross-platform', version: '1.0.0' } } },
        { jsonrpc: '2.0', method: 'notifications/initialized' },
        { jsonrpc: '2.0', id: 2, method: 'tools/list' },
        { jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'search_notes', arguments: { query: '架构' } } },
        { jsonrpc: '2.0', id: 4, method: 'tools/call', params: { name: 'unknown_tool', arguments: {} } },
        { jsonrpc: '2.0', id: 5, method: 'ping' },
        { jsonrpc: '2.0', id: 6, method: 'does/not/exist' },
      ],
      6
    );
    const byId = new Map(responses.map((r) => [r.id, r]));
    check('initialize 返回协商后的协议版本与服务器信息', byId.get(1)?.result?.protocolVersion === '2024-11-05' && byId.get(1)?.result?.serverInfo?.name === 'zhisu-mcp');
    const toolNames = (byId.get(2)?.result?.tools || []).map((t) => t.name).sort();
    check('tools/list 返回 4 个只读工具', JSON.stringify(toolNames) === JSON.stringify(['get_context_pack', 'get_note', 'list_notebooks', 'search_notes']));
    check('tools/call search_notes 返回知识库结果', (byId.get(3)?.result?.content?.[0]?.text || '').includes('API 设计规范'));
    check('未知工具按 MCP 规范返回 isError 结果', byId.get(4)?.result?.isError === true && (byId.get(4)?.result?.content?.[0]?.text || '').includes('unknown_tool'));
    check('ping 返回空结果', byId.get(5)?.result && Object.keys(byId.get(5).result).length === 0);
    check('未知方法返回 -32601 错误', byId.get(6)?.error?.code === -32601);

    const batchResponses = await runMcpSession(
      mcpEnv,
      [{ jsonrpc: '2.0', id: 'a', method: 'ping' }, { jsonrpc: '2.0', id: 'b', method: 'tools/list' }],
      2
    );
    check('JSON-RPC 批量请求可被处理', batchResponses.length === 2 && batchResponses.some((r) => r.id === 'a') && batchResponses.some((r) => r.id === 'b'));

    // ---------------------------------------------------------------
    section('5. 前端构建产物与回归保护');
    // ---------------------------------------------------------------
    const publicIndex = path.join(ROOT, 'server', 'public', 'index.html');
    check('server/public/index.html 存在', fs.existsSync(publicIndex));
    if (fs.existsSync(publicIndex)) {
      const html = fs.readFileSync(publicIndex, 'utf8');
      const assetRefs = [...html.matchAll(/\/assets\/[^"']+/g)].map((m) => m[0]);
      check('index.html 引用的资源文件均存在', assetRefs.length > 0 && assetRefs.every((ref) => fs.existsSync(path.join(ROOT, 'server', 'public', ref))), assetRefs.join(', '));
    }

    const apiSource = fs.readFileSync(path.join(ROOT, 'web', 'src', 'lib', 'api.ts'), 'utf8');
    check('前端下载不再读取错误的 token 键', !apiSource.includes("localStorage.getItem('token')") && apiSource.includes('withTokenQuery'));
    const editorSource = fs.readFileSync(path.join(ROOT, 'web', 'src', 'components', 'workspace', 'NoteEditorPane.tsx'), 'utf8');
    check('Markdown 渲染已接入 sanitizeRenderedHtml', editorSource.includes('sanitizeRenderedHtml(marked.parse('));
    check('编辑器不再硬编码 Cmd+S 提示', !editorSource.includes("已保存 (Cmd+S)") && editorSource.includes('shortcutLabel'));
    const appTsx = fs.readFileSync(path.join(ROOT, 'web', 'src', 'App.tsx'), 'utf8');
    const viteConfig = fs.readFileSync(path.join(ROOT, 'web', 'vite.config.ts'), 'utf8');
    check('前端路由已按需懒加载', appTsx.includes('lazy(') && appTsx.includes('<Suspense'));
    check('Vite 构建已配置依赖分包', viteConfig.includes('manualChunks') && viteConfig.includes('react-vendor') && viteConfig.includes('markdown'));

    // ---------------------------------------------------------------
    section('6. 脚本与工程配置');
    // ---------------------------------------------------------------
    const backupSh = fs.readFileSync(path.join(ROOT, 'scripts', 'backup.sh'), 'utf8');
    check('backup.sh 为 LF 且委托给 Node 脚本', !backupSh.includes('\r') && backupSh.includes('backup.js'));
    check('restore.sh 为 LF 且委托给 Node 脚本', !fs.readFileSync(path.join(ROOT, 'scripts', 'restore.sh'), 'utf8').includes('\r'));
    check('.gitattributes 强制 shell 脚本 LF', fs.existsSync(path.join(ROOT, '.gitattributes')) && fs.readFileSync(path.join(ROOT, '.gitattributes'), 'utf8').includes('*.sh text eol=lf'));
    const dockerfile = fs.readFileSync(path.join(ROOT, 'Dockerfile'), 'utf8');
    check('Dockerfile 从源码构建前端', dockerfile.includes('AS web-builder') && dockerfile.includes('npm run build') && dockerfile.includes('/build/web/dist'));

    const missingRestore = spawnSync(NODE, [path.join(ROOT, 'scripts', 'restore.js')], { cwd: ROOT, encoding: 'utf8' });
    check('restore.js 缺少参数时给出用法并退出非零', missingRestore.status !== 0 && missingRestore.stderr.includes('用法'));

    const ciPath = path.join(ROOT, '.github', 'workflows', 'ci.yml');
    const ciYaml = fs.existsSync(ciPath) ? fs.readFileSync(ciPath, 'utf8') : '';
    check('GitHub Actions CI 覆盖三大平台', ciYaml.includes('ubuntu-latest') && ciYaml.includes('windows-latest') && ciYaml.includes('macos-latest') && ciYaml.includes('test:cross-platform'));
    const mcpTestSrc = fs.readFileSync(path.join(ROOT, 'scripts', 'test_mcp_stdio.js'), 'utf8');
    check('MCP 测试脚本不再硬编码过期令牌', !mcpTestSrc.includes('eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9') && mcpTestSrc.includes('ZHISU_TOKEN'));
    const appSource = fs.readFileSync(path.join(ROOT, 'server', 'src', 'app.ts'), 'utf8');
    check('服务端启用压缩、安全响应头并隐藏框架指纹', appSource.includes('app.use(compression())') && appSource.includes('X-Content-Type-Options') && appSource.includes("app.disable('x-powered-by')"));

    const envExample = fs.readFileSync(path.join(ROOT, '.env.example'), 'utf8');
    const prodCompose = fs.readFileSync(path.join(ROOT, 'deploy', 'docker-compose.prod.yml'), 'utf8');
    check('代理信任与登录限流已写入环境变量与生产编排', envExample.includes('TRUST_PROXY=false') && envExample.includes('AUTH_RATE_LIMIT_MAX=30') && prodCompose.includes('TRUST_PROXY: "1"'));
    check('开源治理文档齐全 (SECURITY / CONTRIBUTING / CHANGELOG)', fs.existsSync(path.join(ROOT, 'SECURITY.md')) && fs.existsSync(path.join(ROOT, 'CONTRIBUTING.md')) && fs.existsSync(path.join(ROOT, 'CHANGELOG.md')));
    check('CI 包含 Docker 镜像构建验证', ciYaml.includes('docker-build') && ciYaml.includes('docker/build-push-action'));

    // Rate limiter unit behavior (no Express server needed)
    const { createRateLimiter } = require(path.join(serverDist, 'middleware', 'rateLimit.js'));
    const limiter = createRateLimiter({ windowMs: 60_000, max: 2, keyGenerator: () => 'unit-test-key' });
    const callLimiter = () => {
      const headers = {};
      let statusCode = 200;
      let body = null;
      let nextCalled = false;
      const res = {
        locals: {},
        setHeader(name, value) { headers[name.toLowerCase()] = String(value); },
        status(code) { statusCode = code; return this; },
        json(payload) { body = payload; return this; },
      };
      limiter({ ip: '203.0.113.10', path: '/login', baseUrl: '' }, res, () => { nextCalled = true; });
      return { headers, statusCode, body, nextCalled };
    };
    const rl1 = callLimiter();
    const rl2 = callLimiter();
    const rl3 = callLimiter();
    check('限流器放行阈值内请求并返回 RateLimit 响应头', rl1.nextCalled && rl2.nextCalled && rl1.headers['ratelimit-remaining'] === '1' && rl2.headers['ratelimit-remaining'] === '0');
    check('限流器超限返回 429 与 Retry-After', !rl3.nextCalled && rl3.statusCode === 429 && Number(rl3.headers['retry-after']) > 0 && rl3.body?.retryAfterSeconds > 0);

    // ---------------------------------------------------------------
    section('7. 运行期 HTTP：安全头 / 压缩 / 缓存 / SPA 回退');
    // ---------------------------------------------------------------
    const rootPkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
    const serverPkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'server', 'package.json'), 'utf8'));
    const webPkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'web', 'package.json'), 'utf8'));
    check('根 / server / web 三处版本号一致', rootPkg.version === serverPkg.version && webPkg.version === rootPkg.version, `${rootPkg.version}/${serverPkg.version}/${webPkg.version}`);

    const { app: expressApp } = require(path.join(serverDist, 'app.js'));
    const { config: serverConfig } = require(path.join(serverDist, 'config', 'index.js'));
    check('服务端运行版本与 package.json 同步', serverConfig.appVersion === serverPkg.version, serverConfig.appVersion);

    const liveServer = await new Promise((resolve) => {
      const s = expressApp.listen(0, '127.0.0.1', () => resolve(s));
    });
    try {
      const base = `http://127.0.0.1:${liveServer.address().port}`;
      const home = await fetch(`${base}/`);
      const homeHtml = await home.text();
      const h = home.headers;
      check('首页返回 200 HTML 且包含应用挂载点', home.status === 200 && (h.get('content-type') || '').includes('text/html') && homeHtml.includes('<div id="root">'));
      check('安全响应头齐全且隐藏 X-Powered-By', h.get('x-content-type-options') === 'nosniff' && h.get('x-frame-options') === 'SAMEORIGIN' && h.get('referrer-policy') === 'strict-origin-when-cross-origin' && !h.get('x-powered-by'), JSON.stringify({ poweredBy: h.get('x-powered-by') }));
      check('SPA 入口禁止强缓存', (h.get('cache-control') || '').includes('no-cache'), h.get('cache-control'));

      const assetPath = (homeHtml.match(/\/assets\/[^"']+\.js/) || [])[0] || '';
      const assetRes = await rawGet(`${base}${assetPath}`, { 'Accept-Encoding': 'gzip, deflate' });
      check('哈希静态资源长期不可变缓存', assetRes.status === 200 && String(assetRes.headers['cache-control'] || '').includes('immutable') && String(assetRes.headers['content-type'] || '').includes('javascript'), String(assetRes.headers['cache-control']));
      check('大于 1KB 的静态响应启用 gzip 压缩', assetRes.headers['content-encoding'] === 'gzip', String(assetRes.headers['content-encoding']));

      const deepLink = await fetch(`${base}/workspace/notes/deep-link-test`);
      check('前端深链接回退到 index.html', deepLink.status === 200 && (deepLink.headers.get('content-type') || '').includes('text/html'));
      const api404 = await fetch(`${base}/api/route-that-does-not-exist`);
      const api404Body = await api404.json().catch(() => ({}));
      check('未定义的 API 路由返回 JSON 404', api404.status === 404 && api404Body.error === 'Endpoint not found');

      const live = await fetch(`${base}/api/health/live`);
      const liveBody = await live.json().catch(() => ({}));
      check('/api/health/live 存活探针不依赖数据库', live.status === 200 && liveBody.status === 'alive' && liveBody.version === serverPkg.version);

      const csp = home.headers.get('content-security-policy') || '';
      check('首页下发严格 CSP 且纯 HTTP 下不下发 HSTS', csp.includes("default-src 'self'") && csp.includes("object-src 'none'") && csp.includes("frame-ancestors 'self'") && !home.headers.get('strict-transport-security'), csp.slice(0, 80));

      const customIdRes = await fetch(`${base}/api/health/live`, { headers: { 'X-Request-Id': 'verify-req-0001' } });
      const customIdBody = await customIdRes.json();
      check('请求 ID 透传：客户端 X-Request-Id 原样回显', customIdRes.headers.get('x-request-id') === 'verify-req-0001' && customIdBody.status === 'alive');
      const generatedIdRes = await fetch(`${base}/api/health/live`);
      check('请求 ID 生成：未提供时自动生成 UUID', /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(generatedIdRes.headers.get('x-request-id') || ''));

      const badJson = await fetch(`${base}/api/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{"email":' });
      const badJsonBody = await badJson.json().catch(() => ({}));
      check('畸形 JSON 返回 400 INVALID_JSON 且携带 code/requestId', badJson.status === 400 && badJsonBody.code === 'INVALID_JSON' && Boolean(badJsonBody.requestId) && badJsonBody.requestId === badJson.headers.get('x-request-id'), JSON.stringify(badJsonBody).slice(0, 160));

      const weakPwd = await fetch(`${base}/api/auth/register`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: 'weak@example.com', password: 'abc', displayName: 'Weak' }) });
      const weakPwdBody = await weakPwd.json().catch(() => ({}));
      check('注册接口执行密码策略并返回 VALIDATION_ERROR', weakPwd.status === 400 && weakPwdBody.code === 'VALIDATION_ERROR' && /8/.test(weakPwdBody.error || '') && Boolean(weakPwdBody.details), JSON.stringify(weakPwdBody).slice(0, 160));

      check('404 响应包含稳定 code 与 requestId', api404Body.code === 'NOT_FOUND' && Boolean(api404Body.requestId) && api404Body.requestId === api404.headers.get('x-request-id'));

      const evilCors = await fetch(`${base}/api/health/live`, { headers: { Origin: 'https://evil.example' } });
      check('跨域白名单外来源不返回 CORS 允许头', serverConfig.security.corsOrigins.includes('*') || !evilCors.headers.get('access-control-allow-origin'), String(evilCors.headers.get('access-control-allow-origin')));
      if (!serverConfig.isProduction && !serverConfig.security.corsOrigins.length) {
        const devCors = await fetch(`${base}/api/health/live`, { headers: { Origin: 'http://localhost:5173' } });
        check('开发模式下本地 Vite 源被 CORS 白名单放行', devCors.headers.get('access-control-allow-origin') === 'http://localhost:5173');
      }

      const metricsLive = await fetch(`${base}/api/metrics`);
      const metricsLiveBody = await metricsLive.json().catch(() => ({}));
      const expectDisabled = !serverConfig.security.metricsToken;
      check('运行期 /api/metrics 受 METRICS_TOKEN 保护（未配置则 404 关闭）', expectDisabled ? metricsLive.status === 404 && metricsLiveBody.code === 'METRICS_DISABLED' : metricsLive.status === 401 && metricsLiveBody.code === 'METRICS_UNAUTHORIZED', `status=${metricsLive.status}`);

      const specRes = await fetch(`${base}/api/openapi.yaml`);
      const specText = await specRes.text();
      check('运行期 /api/openapi.yaml 提供 OpenAPI 3 契约', specRes.status === 200 && (specRes.headers.get('content-type') || '').includes('yaml') && specText.includes('openapi: 3.0.3') && specText.includes('/api/agent/v1/search'), `status=${specRes.status}`);

      let lastLoginStatus = 0;
      let lastRetryAfter = null;
      for (let i = 0; i < 31; i += 1) {
        const loginRes = await fetch(`${base}/api/auth/login`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: '{}',
        });
        lastLoginStatus = loginRes.status;
        lastRetryAfter = loginRes.headers.get('retry-after');
        await loginRes.arrayBuffer();
      }
      check('登录接口超过阈值后返回 429 与 Retry-After', lastLoginStatus === 429 && Number(lastRetryAfter) > 0, `status=${lastLoginStatus}`);
    } finally {
      // fetch() keeps HTTP/1.1 keep-alive sockets open; close them so the test exits promptly
      liveServer.closeAllConnections?.();
      await new Promise((resolve) => liveServer.close(resolve));
    }

    // ---------------------------------------------------------------
    section('8. 企业级能力：日志脱敏 / 配置校验 / 错误契约 / JWT / 指标 / OpenAPI');
    // ---------------------------------------------------------------
    const loggerMod = require(path.join(serverDist, 'lib', 'logger.js'));
    const captured = [];
    const testLogger = loggerMod.createLogger({
      level: 'debug',
      format: 'json',
      stream: { write: (line) => captured.push(line) },
      version: '1.2.0',
    });
    testLogger.info('user_login', {
      requestId: 'req-1',
      password: 'p@ssw0rd!',
      token: 'abc.def.ghi',
      authorization: 'Bearer xyz',
      path: '/api/attachments/1?token=SECRET123&x=1',
      nested: { apiKey: 'k-123' },
    });
    testLogger.child({ component: 'unit' }).error('boom', new Error('something failed'));
    const parsedLogs = captured.map((line) => JSON.parse(line));
    const infoLog = parsedLogs[0] || {};
    check(
      '结构化 JSON 日志包含 time/level/service/msg 字段',
      infoLog.time && infoLog.level === 'info' && infoLog.service === 'zhisu-server' && infoLog.msg === 'user_login' && infoLog.requestId === 'req-1',
      JSON.stringify(infoLog).slice(0, 200)
    );
    check(
      '日志对密码/令牌/Authorization/嵌套 apiKey 全部脱敏',
      infoLog.password === '[REDACTED]' && infoLog.token === '[REDACTED]' && infoLog.authorization === '[REDACTED]' && infoLog.nested?.apiKey === '[REDACTED]'
    );
    check('日志对 URL 查询串中的 token 脱敏', String(infoLog.path).includes('token=[REDACTED]') && !String(infoLog.path).includes('SECRET123'));
    const errLog = parsedLogs[1] || {};
    check(
      '子日志器继承绑定字段并序列化错误对象',
      errLog.component === 'unit' && errLog.level === 'error' && errLog.err?.name === 'Error' && typeof errLog.err?.message === 'string'
    );
    check(
      'logger 支持级别过滤',
      (() => {
        const sink = [];
        const warnOnly = loggerMod.createLogger({ level: 'warn', format: 'json', stream: { write: (l) => sink.push(l) } });
        warnOnly.info('hidden');
        warnOnly.warn('shown');
        return sink.length === 1 && JSON.parse(sink[0]).msg === 'shown';
      })()
    );
    check(
      'logger 支持 pretty 格式输出',
      (() => {
        const sink = [];
        const pretty = loggerMod.createLogger({ level: 'info', format: 'pretty', color: false, stream: { write: (l) => sink.push(l) } });
        pretty.info('hello', { a: 1 });
        return sink.length === 1 && sink[0].includes('INFO') && sink[0].includes('hello') && sink[0].includes('a=1');
      })()
    );

    // Configuration validation rules (pure function, no process env mutation)
    const configMod = require(path.join(serverDist, 'config', 'index.js'));
    const prodStrong = {
      NODE_ENV: 'production',
      PORT: '3000',
      DB_PORT: '5432',
      JWT_SECRET: 'x'.repeat(48),
      DB_PASSWORD: 'a-strong-db-password',
    };
    check(
      'validateEnv: 生产环境默认 JWT_SECRET 被拒绝',
      configMod.validateEnv({ ...prodStrong, JWT_SECRET: 'super_secret_jwt_signing_key_replace_in_production_min32chars' }).errors.some((e) => e.key === 'JWT_SECRET')
    );
    check('validateEnv: 生产环境 JWT_SECRET 过短被拒绝', configMod.validateEnv({ ...prodStrong, JWT_SECRET: 'short' }).errors.some((e) => e.key === 'JWT_SECRET'));
    check(
      'validateEnv: 生产环境默认数据库口令被拒绝',
      configMod.validateEnv({ ...prodStrong, DB_PASSWORD: 'notes_dev_pass_secure_123' }).errors.some((e) => e.key === 'DB_PASSWORD')
    );
    check(
      'validateEnv: ALLOW_INSECURE_DEFAULTS=true 仅降级为警告（本地编排）',
      (() => {
        const r = configMod.validateEnv({ ...prodStrong, JWT_SECRET: '', DB_PASSWORD: '', ALLOW_INSECURE_DEFAULTS: 'true' });
        return r.errors.length === 0 && r.warnings.some((w) => w.key === 'JWT_SECRET') && r.warnings.some((w) => w.key === 'DB_PASSWORD');
      })()
    );
    check('validateEnv: 强密钥生产配置无错误', configMod.validateEnv(prodStrong).errors.length === 0);
    check('validateEnv: 非法 PORT / DB_PORT 被识别为错误', configMod.validateEnv({ ...prodStrong, PORT: 'abc', DB_PORT: '99999' }).errors.length >= 2);
    check('validateEnv: 开发环境默认值不阻塞启动', configMod.validateEnv({ NODE_ENV: 'development' }).errors.length === 0);

    // Error model
    const errorsMod = require(path.join(serverDist, 'lib', 'errors.js'));
    const appErr = new errorsMod.AppError(409, 'CONFLICT_X', 'conflict happened', { details: { a: 1 } });
    check(
      'AppError 保留状态码 / 错误码 / 详情',
      errorsMod.normalizeError(appErr).status === 409 && errorsMod.normalizeError(appErr).code === 'CONFLICT_X' && errorsMod.normalizeError(appErr).details?.a === 1
    );
    check(
      '畸形 JSON 请求体归一化为 400 INVALID_JSON',
      errorsMod.normalizeError(Object.assign(new SyntaxError('Unexpected token'), { status: 400, body: {} })).code === 'INVALID_JSON'
    );
    check(
      '上传超限归一化为 413 UPLOAD_TOO_LARGE',
      (() => {
        const r = errorsMod.normalizeError(Object.assign(new Error('File too large'), { name: 'MulterError', code: 'LIMIT_FILE_SIZE' }));
        return r.status === 413 && r.code === 'UPLOAD_TOO_LARGE';
      })()
    );
    const unknownErr = errorsMod.normalizeError(new Error('db connection string leaked'));
    check('未知异常归一化为 500 INTERNAL_ERROR 且不暴露内部信息', unknownErr.status === 500 && unknownErr.code === 'INTERNAL_ERROR' && unknownErr.expose === false);

    // JWT hardening
    const serverRequire = createRequire(path.join(ROOT, 'server', 'package.json'));
    const jwtLib = serverRequire('jsonwebtoken');
    const authServiceMod = require(path.join(serverDist, 'modules', 'auth', 'auth.service.js'));
    const sampleToken = authServiceMod.generateToken({ id: '11111111-1111-1111-1111-111111111111', email: 'alice@example.com', displayName: 'Alice' });
    const tokenHeader = JSON.parse(Buffer.from(sampleToken.split('.')[0], 'base64url').toString('utf8'));
    const tokenClaims = JSON.parse(Buffer.from(sampleToken.split('.')[1], 'base64url').toString('utf8'));
    check(
      'JWT 固定 HS256 并携带 iss / aud / jti',
      tokenHeader.alg === 'HS256' && tokenClaims.iss === serverConfig.jwt.issuer && tokenClaims.aud === serverConfig.jwt.audience && Boolean(tokenClaims.jti),
      JSON.stringify({ alg: tokenHeader.alg, iss: tokenClaims.iss, aud: tokenClaims.aud })
    );
    const jwtVerified = jwtLib.verify(sampleToken, serverConfig.jwt.secret, { algorithms: ['HS256'], issuer: serverConfig.jwt.issuer, audience: serverConfig.jwt.audience });
    let wrongIssuerRejected = false;
    try {
      jwtLib.verify(sampleToken, serverConfig.jwt.secret, { issuer: 'another-issuer' });
    } catch {
      wrongIssuerRejected = true;
    }
    check('JWT 校验要求 issuer 与 audience 匹配', jwtVerified.sub === '11111111-1111-1111-1111-111111111111' && wrongIssuerRejected);
    const authMiddlewareSrc = fs.readFileSync(path.join(ROOT, 'server', 'src', 'middleware', 'auth.ts'), 'utf8');
    check(
      '鉴权中间件固定算法/签发者/受众并返回稳定错误码',
      authMiddlewareSrc.includes("algorithms: ['HS256']") && authMiddlewareSrc.includes('issuer: config.jwt.issuer') && authMiddlewareSrc.includes('TOKEN_EXPIRED') && authMiddlewareSrc.includes('ACCOUNT_DISABLED')
    );
    const authServiceSrc = fs.readFileSync(path.join(ROOT, 'server', 'src', 'modules', 'auth', 'auth.service.ts'), 'utf8');
    check('登录失败写入 AUTH_FAILED 审计并记录来源 IP', authServiceSrc.includes("action: 'AUTH_FAILED'") && authServiceSrc.includes('ipAddress: context?.ip'));
    const migrateSrc = fs.readFileSync(path.join(ROOT, 'server', 'src', 'db', 'migrate.ts'), 'utf8');
    check('迁移执行器使用咨询锁与校验和漂移检测', migrateSrc.includes('pg_advisory_lock') && migrateSrc.includes('pg_advisory_unlock') && migrateSrc.includes('checksum mismatch'));
    const indexSrc = fs.readFileSync(path.join(ROOT, 'server', 'src', 'index.ts'), 'utf8');
    check('启动流程先校验配置并注册未捕获异常处理', indexSrc.includes('validateEnv(process.env)') && indexSrc.includes("process.on('uncaughtException'") && indexSrc.includes("process.on('unhandledRejection'") && indexSrc.includes('server.keepAliveTimeout'));

    // Database pool stats (no live connection required)
    const dbMod = require(path.join(serverDist, 'db', 'index.js'));
    const poolStats = dbMod.getPoolStats();
    check('数据库连接池统计可读取 (total/idle/waiting)', typeof poolStats.totalCount === 'number' && typeof poolStats.idleCount === 'number' && typeof poolStats.waitingCount === 'number');

    // Metrics registry & handler
    const metricsMod = require(path.join(serverDist, 'lib', 'metrics.js'));
    metricsMod.resetMetrics();
    metricsMod.observeHttpRequest({ method: 'GET', route: '/api/unit-test', statusCode: 200, durationMs: 12 });
    metricsMod.observeHttpRequest({ method: 'GET', route: '/api/unit-test', statusCode: 500, durationMs: 250 });
    const exposition = metricsMod.renderMetrics();
    check(
      'Prometheus 指标包含计数器/直方图/进程/连接池/构建信息',
      exposition.includes('zhisu_http_requests_total{method="GET",route="/api/unit-test",status="200"} 1') &&
        exposition.includes('zhisu_http_request_duration_seconds_bucket') &&
        exposition.includes('zhisu_http_request_duration_seconds_sum') &&
        exposition.includes('zhisu_process_resident_memory_bytes') &&
        exposition.includes('zhisu_db_pool_clients{state="total"}') &&
        exposition.includes('zhisu_build_info') &&
        exposition.includes('zhisu_http_inflight_requests')
    );
    check('直方图 +Inf 桶等于总请求次数', exposition.includes('le="+Inf"} 2') && exposition.includes('zhisu_http_request_duration_seconds_count{method="GET",route="/api/unit-test"} 2'));
    const callMetrics = (handler, authHeader) => {
      const out = { statusCode: 0, headers: {}, body: '' };
      const res = {
        setHeader(name, value) {
          out.headers[name.toLowerCase()] = String(value);
        },
        status(code) {
          out.statusCode = code;
          return this;
        },
        json(payload) {
          out.body = JSON.stringify(payload);
          return this;
        },
        send(body) {
          out.body = String(body);
          return this;
        },
      };
      handler({ headers: authHeader ? { authorization: authHeader } : {}, id: 'metrics-test' }, res);
      return out;
    };
    const disabledMetrics = callMetrics(metricsMod.createMetricsHandler(''), 'Bearer anything');
    check('METRICS_TOKEN 未配置时指标端点返回 404 METRICS_DISABLED', disabledMetrics.statusCode === 404 && JSON.parse(disabledMetrics.body).code === 'METRICS_DISABLED');
    const noAuthMetrics = callMetrics(metricsMod.createMetricsHandler('metrics-secret-token'), null);
    const wrongAuthMetrics = callMetrics(metricsMod.createMetricsHandler('metrics-secret-token'), 'Bearer wrong');
    check(
      '指标端点缺少或错误令牌时返回 401 并带 WWW-Authenticate',
      noAuthMetrics.statusCode === 401 && wrongAuthMetrics.statusCode === 401 && noAuthMetrics.headers['www-authenticate']?.includes('Bearer')
    );
    const okMetrics = callMetrics(metricsMod.createMetricsHandler('metrics-secret-token'), 'Bearer metrics-secret-token');
    check(
      '指标端点携带正确令牌时返回 Prometheus 文本',
      okMetrics.statusCode === 200 && okMetrics.headers['content-type']?.includes('text/plain') && okMetrics.body.includes('zhisu_http_requests_total')
    );

    // Static contract / docs / engineering checks
    const openApiPath = path.join(ROOT, 'docs', 'openapi.yaml');
    const openApiSrc = fs.existsSync(openApiPath) ? fs.readFileSync(openApiPath, 'utf8') : '';
    check(
      'docs/openapi.yaml 声明 OpenAPI 3.0、Bearer 鉴权与核心路径',
      openApiSrc.includes('openapi: 3.0.3') && openApiSrc.includes('bearerAuth') && openApiSrc.includes('/api/agent/v1/search') && openApiSrc.includes('/api/notes:')
    );
    check('Dockerfile 打包 OpenAPI 文档', dockerfile.includes('COPY docs ./docs'));
    const prodComposeSrc = fs.readFileSync(path.join(ROOT, 'deploy', 'docker-compose.prod.yml'), 'utf8');
    check(
      '生产编排强制设置密钥并注入日志/指标/连接池配置',
      prodComposeSrc.includes('JWT_SECRET: ${JWT_SECRET:?') && prodComposeSrc.includes('DB_PASSWORD: ${DB_PASSWORD:?') && prodComposeSrc.includes('LOG_FORMAT: json') && prodComposeSrc.includes('METRICS_TOKEN') && prodComposeSrc.includes('DB_POOL_MAX') && !prodComposeSrc.includes('ALLOW_INSECURE_DEFAULTS')
    );
    check('本地编排显式声明 ALLOW_INSECURE_DEFAULTS 且不污染生产编排', fs.readFileSync(path.join(ROOT, 'docker-compose.yml'), 'utf8').includes('ALLOW_INSECURE_DEFAULTS: "true"'));
    check('CI 在 Ubuntu 上执行生产依赖安全审计', ciYaml.includes('npm --prefix server audit --omit=dev --audit-level=high'));
    const nginxSrc = fs.readFileSync(path.join(ROOT, 'deploy', 'nginx.conf'), 'utf8');
    check(
      'Nginx 不再重复下发安全头并透传 X-Request-Id',
      !nginxSrc.includes('add_header Content-Security-Policy') && !nginxSrc.includes('add_header X-Frame-Options') && nginxSrc.includes('proxy_set_header X-Request-Id $request_id;')
    );
    check(
      '.env.example 记录日志/指标/超时/连接池/CORS 配置项',
      ['LOG_FORMAT=json', 'METRICS_TOKEN=', 'REQUEST_TIMEOUT_MS=', 'DB_POOL_MAX=', 'CORS_ORIGINS=', 'API_RATE_LIMIT_MAX=', 'ALLOW_INSECURE_DEFAULTS'].every((k) => envExample.includes(k))
    );
    const appSourceNow = fs.readFileSync(path.join(ROOT, 'server', 'src', 'app.ts'), 'utf8');
    check(
      'app.ts 接入请求追踪、CSP、CORS 白名单与统一错误处理',
      appSourceNow.includes('app.use(requestContext)') && appSourceNow.includes('Content-Security-Policy') && appSourceNow.includes('allowedCorsOrigins') && appSourceNow.includes('normalizeError(err)') && appSourceNow.includes('createMetricsHandler')
    );
    const apiTsSrc = fs.readFileSync(path.join(ROOT, 'web', 'src', 'lib', 'api.ts'), 'utf8');
    check(
      '前端 API 客户端具备超时、错误码与请求追踪字段',
      apiTsSrc.includes('AbortController') && apiTsSrc.includes('REQUEST_TIMEOUT') && apiTsSrc.includes('requestId') && apiTsSrc.includes('fetchOptions.signal') && apiTsSrc.includes('NETWORK_ERROR')
    );
  } finally {
    if (mock?.server) {
      await new Promise((resolve) => mock.server.close(resolve));
    }
    fs.rmSync(tempRoot, { recursive: true, force: true });
  }

  console.log('\n============================================================');
  console.log(`通过: ${passed} 项，失败: ${failed} 项`);
  if (failed > 0) {
    console.log('失败项:');
    for (const name of failures) console.log(`  - ${name}`);
    console.log('============================================================');
    process.exit(1);
  }
  console.log('跨平台与细节修复自动化验证全部通过');
  console.log('============================================================');
  // Keep-alive sockets from fetch()/http.get() can linger for a while; exit explicitly
  // so the verification never blocks CI or a developer terminal.
  process.exit(0);
}

main().catch((err) => {
  console.error('\n[verify_cross_platform] 运行出错:', err?.stack || err);
  process.exit(1);
});
