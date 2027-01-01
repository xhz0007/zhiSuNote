#!/usr/bin/env node
/**
 * 知序 (Zhisu) 知识库 Agent CLI & MCP (Model Context Protocol) Server
 *
 * 跨平台支持 Windows / macOS / Linux，零第三方依赖（仅需 Node.js 18+）。
 *
 * 模式 1: MCP Server (供 Claude Code / Cursor / Codex / Claude Desktop 等调用)
 *   $ node bin/zhisu.js mcp
 *   $ node bin/zhisu.js mcp install [claude-code|codex|cursor|claude-desktop] [--print]
 *
 * 模式 2: 命令行 CLI 工具
 *   $ zhisu login <baseUrl> <token>       持久化保存连接配置（跨平台配置目录）
 *   $ zhisu doctor                        检查运行环境、配置与服务连通性
 *   $ zhisu search <keyword> [--tag <tag>] [--notebook <id>] [--limit <n>]
 *   $ zhisu get <noteId>
 *   $ zhisu notebooks
 *   $ zhisu pack (--notebook <id> | --tag <tag> | --ids <id1,id2>) [--max-chars <n>] [--out <file>]
 */

import fs from 'fs';
import os from 'os';
import path from 'path';
import readline from 'readline';
import { fileURLToPath } from 'url';

// Use fileURLToPath so paths containing spaces, Chinese characters or Windows
// drive letters are resolved correctly (new URL(...).pathname breaks on all three).
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const MCP_SCRIPT = path.join(__dirname, 'zhisu-mcp.js');

function readVersion() {
  try {
    const pkg = JSON.parse(fs.readFileSync(path.resolve(__dirname, '../package.json'), 'utf8'));
    return pkg.version || '1.1.0';
  } catch {
    return '1.1.0';
  }
}
const VERSION = readVersion();

// ==========================================
// Environment & persistent configuration
// ==========================================

function loadEnvFiles() {
  const candidates = [
    path.resolve(process.cwd(), '.env'),
    path.resolve(process.cwd(), '../.env'),
    path.resolve(__dirname, '../.env'),
  ];
  for (const envPath of new Set(candidates)) {
    try {
      if (!fs.existsSync(envPath)) continue;
      const lines = fs.readFileSync(envPath, 'utf8').split(/\r?\n/);
      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed || trimmed.startsWith('#') || !trimmed.includes('=')) continue;
        const idx = trimmed.indexOf('=');
        const key = trimmed.substring(0, idx).trim();
        const val = trimmed
          .substring(idx + 1)
          .trim()
          .replace(/^['"]|['"]$/g, '');
        if (key && !process.env[key]) {
          process.env[key] = val;
        }
      }
    } catch {
      // ignore unreadable env files
    }
  }
}
loadEnvFiles();

function getConfigDir() {
  if (process.env.ZHISU_CONFIG_DIR) {
    return path.resolve(process.env.ZHISU_CONFIG_DIR);
  }
  const home = os.homedir();
  if (process.platform === 'win32') {
    return path.join(process.env.APPDATA || path.join(home, 'AppData', 'Roaming'), 'zhisu');
  }
  if (process.platform === 'darwin') {
    return path.join(home, 'Library', 'Application Support', 'zhisu');
  }
  return path.join(process.env.XDG_CONFIG_HOME || path.join(home, '.config'), 'zhisu');
}

const CONFIG_FILE = path.join(getConfigDir(), 'config.json');

function readConfigFile() {
  try {
    if (!fs.existsSync(CONFIG_FILE)) return {};
    const parsed = JSON.parse(fs.readFileSync(CONFIG_FILE, 'utf8'));
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function writeConfigFile(data) {
  fs.mkdirSync(path.dirname(CONFIG_FILE), { recursive: true });
  fs.writeFileSync(CONFIG_FILE, JSON.stringify(data, null, 2) + '\n', { encoding: 'utf8', mode: 0o600 });
  try {
    fs.chmodSync(CONFIG_FILE, 0o600);
  } catch {
    // Windows does not fully support POSIX modes; ignore
  }
}

const fileConfig = readConfigFile();
const DEFAULT_BASE_URL = 'http://localhost:3000';

const state = {
  baseUrl: (process.env.ZHISU_BASE_URL || fileConfig.baseUrl || DEFAULT_BASE_URL).replace(/\/+$/, ''),
  token: process.env.ZHISU_TOKEN || fileConfig.token || '',
  timeoutMs: Number(process.env.ZHISU_TIMEOUT_MS) > 0 ? Number(process.env.ZHISU_TIMEOUT_MS) : 15000,
};

// ==========================================
// Terminal helpers (colors disabled when not a TTY or NO_COLOR is set)
// ==========================================

const colorEnabled =
  Boolean(process.stdout.isTTY) && !('NO_COLOR' in process.env) && process.env.TERM !== 'dumb';
const style = (code, text) => (colorEnabled ? `\x1b[${code}m${text}\x1b[0m` : String(text));
const bold = (t) => style('1', t);
const cyan = (t) => style('36', t);
const green = (t) => style('32', t);
const red = (t) => style('31', t);
const dim = (t) => style('90', t);

function maskToken(token) {
  if (!token) return '(未设置)';
  if (token.length <= 10) return '*'.repeat(token.length);
  return `${token.slice(0, 4)}...${token.slice(-4)} (长度 ${token.length})`;
}

function printAuthHints() {
  console.error('请先配置访问令牌，任选一种方式：');
  console.error(`  1) ${bold('推荐')} 持久化登录（跨平台，写入配置文件）: ${cyan('zhisu login <baseUrl> <token>')}`);
  console.error('  2) 环境变量（macOS / Linux / Git Bash）: export ZHISU_TOKEN="<token>"');
  console.error('  3) 环境变量（Windows PowerShell）: $env:ZHISU_TOKEN="<token>"');
  console.error('  4) 环境变量（Windows CMD）: set ZHISU_TOKEN=<token>');
}

// ==========================================
// HTTP client
// ==========================================

async function apiRequest(endpoint, options = {}) {
  const headers = {
    'Content-Type': 'application/json',
    'User-Agent': `zhisu-cli/${VERSION} (${process.platform}; Node ${process.version})`,
    ...(options.headers || {}),
  };

  if (state.token) {
    headers.Authorization = `Bearer ${state.token}`;
  }

  const url = `${state.baseUrl}/api/agent/v1${endpoint.startsWith('/') ? endpoint : `/${endpoint}`}`;

  let res;
  try {
    res = await fetch(url, {
      ...options,
      headers,
      signal: AbortSignal.timeout(state.timeoutMs),
    });
  } catch (err) {
    const code = err?.cause?.code || err?.code || err?.name || '';
    if (err?.name === 'TimeoutError' || code === 'ABORT_ERR') {
      throw new Error(`请求超时 (${state.timeoutMs}ms): ${url}`);
    }
    throw new Error(
      `无法连接知序服务 ${state.baseUrl} (${code || err.message})。\n` +
        '  请确认服务已启动，并使用 `zhisu login <baseUrl> <token>` 或环境变量 ZHISU_BASE_URL 指定地址。'
    );
  }

  const contentType = res.headers.get('content-type') || '';
  if (!res.ok) {
    let errBody = '';
    try {
      if (contentType.includes('application/json')) {
        const json = await res.json();
        errBody = json.error || JSON.stringify(json);
      } else {
        errBody = await res.text();
      }
    } catch {
      errBody = `HTTP ${res.status}`;
    }
    const err = new Error(`知序 API 请求失败 (${res.status}): ${errBody}`);
    err.status = res.status;
    throw err;
  }

  if (contentType.includes('application/json')) {
    return await res.json();
  }
  return await res.text();
}

// ==========================================
// MCP Server Implementation (JSON-RPC stdio)
// ==========================================

const SUPPORTED_PROTOCOL_VERSIONS = ['2025-06-18', '2025-03-26', '2024-11-05'];

const MCP_TOOLS = [
  {
    name: 'search_notes',
    description:
      '在知序企业知识库中检索设计规范、架构方案与技术文档 (Search design standards and technical docs in Zhisu Knowledge Base)',
    inputSchema: {
      type: 'object',
      properties: {
        query: { type: 'string', description: '搜索关键词或语义查询短语，如 "API 设计规范", "RBAC"' },
        notebookId: { type: 'string', description: '按笔记本 UUID 过滤 (可选)' },
        tag: { type: 'string', description: '按标签名过滤，如 "standard", "security" (可选)' },
        limit: { type: 'number', description: '最大返回结果条数 (默认 20，上限 100)' },
      },
    },
    annotations: { readOnlyHint: true },
  },
  {
    name: 'get_note',
    description: '根据笔记 ID 获取完整 Markdown 正文与元数据 (Get full note markdown content and metadata by note ID)',
    inputSchema: {
      type: 'object',
      properties: {
        id: { type: 'string', description: '笔记 UUID' },
      },
      required: ['id'],
    },
    annotations: { readOnlyHint: true },
  },
  {
    name: 'list_notebooks',
    description: '列出当前账号有权访问的所有知识笔记本目录及各笔记本内的有效笔记篇数 (List accessible notebooks)',
    inputSchema: {
      type: 'object',
      properties: {},
    },
    annotations: { readOnlyHint: true },
  },
  {
    name: 'get_context_pack',
    description:
      '将多篇规范与设计文档打包合并为有序单一 Markdown 文档，适合代码生成与架构设计前注入上下文 (Consolidate multiple notes into unified Markdown context pack)',
    inputSchema: {
      type: 'object',
      properties: {
        ids: {
          type: 'array',
          items: { type: 'string' },
          description: '待合并打包的笔记 UUID 列表',
        },
        notebookId: { type: 'string', description: '按笔记本 UUID 打包全部笔记' },
        tag: { type: 'string', description: '按标签名称打包全部笔记' },
        maxChars: { type: 'number', description: '最大字符预算上限，超长将平滑截断并附加告警 (默认 50000)' },
      },
    },
    annotations: { readOnlyHint: true },
  },
];

async function handleMcpToolCall(name, args) {
  if (name === 'search_notes') {
    const q = new URLSearchParams();
    if (args?.query) q.set('q', String(args.query));
    if (args?.notebookId) q.set('notebookId', String(args.notebookId));
    if (args?.tag) q.set('tag', String(args.tag));
    if (args?.limit) q.set('limit', String(args.limit));
    const items = await apiRequest(`/search?${q.toString()}`);
    return {
      content: [
        {
          type: 'text',
          text: JSON.stringify(items, null, 2),
        },
      ],
    };
  }

  if (name === 'get_note') {
    if (!args?.id) throw new Error('Missing required parameter: id');
    const note = await apiRequest(`/notes/${encodeURIComponent(args.id)}`);
    return {
      content: [
        {
          type: 'text',
          text: `# ${note.title}\n\n- 笔记 ID: \`${note.id}\`\n- 笔记本: ${note.notebook?.name || '未知'}\n- 标签: ${(note.tags || []).join(', ') || '无'}\n- 更新时间: ${note.updatedAt}\n\n---\n\n${note.content}`,
        },
      ],
    };
  }

  if (name === 'list_notebooks') {
    const notebooks = await apiRequest('/notebooks');
    return {
      content: [
        {
          type: 'text',
          text: JSON.stringify(notebooks, null, 2),
        },
      ],
    };
  }

  if (name === 'get_context_pack') {
    const q = new URLSearchParams();
    if (args?.ids && Array.isArray(args.ids)) q.set('ids', args.ids.join(','));
    if (args?.notebookId) q.set('notebookId', String(args.notebookId));
    if (args?.tag) q.set('tag', String(args.tag));
    if (args?.maxChars) q.set('maxChars', String(args.maxChars));

    const pack = await apiRequest(`/context/pack?${q.toString()}`);
    return {
      content: [
        {
          type: 'text',
          text: `${pack.markdown}\n\n<!-- Context Pack Metadata: ${JSON.stringify(pack.meta)} -->`,
        },
      ],
    };
  }

  throw new Error(`Unknown tool: ${name}. Available tools: ${MCP_TOOLS.map((t) => t.name).join(', ')}`);
}

function runMcpServer() {
  process.stdout.on('error', (err) => {
    if (err?.code === 'EPIPE') process.exit(0);
  });

  const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout,
    terminal: false,
    crlfDelay: Infinity,
  });

  const sendResponse = (obj) => {
    process.stdout.write(JSON.stringify(obj) + '\n');
  };
  const sendError = (id, code, message) => {
    sendResponse({ jsonrpc: '2.0', id: id ?? null, error: { code, message } });
  };

  rl.on('line', async (line) => {
    const trimmed = line.trim();
    if (!trimmed) return;

    let req;
    try {
      req = JSON.parse(trimmed);
    } catch {
      sendError(null, -32700, 'Parse error');
      return;
    }

    // Support JSON-RPC batches as required by the MCP specification
    if (Array.isArray(req)) {
      for (const item of req) {
        await handleMessage(item, sendResponse, sendError);
      }
      return;
    }
    await handleMessage(req, sendResponse, sendError);
  });

  rl.on('close', () => {
    process.exit(0);
  });

  process.stderr.write(
    `[zhisu-mcp] v${VERSION} MCP stdio server on ${process.platform}/${process.arch} -> ${state.baseUrl}\n`
  );
}

async function handleMessage(req, sendResponse, sendError) {
  if (!req || typeof req !== 'object') {
    sendError(null, -32600, 'Invalid Request');
    return;
  }

  const { id, method, params } = req;
  const isNotification = id === undefined;

  try {
    if (method === 'initialize') {
      const requested = params?.protocolVersion;
      const protocolVersion = SUPPORTED_PROTOCOL_VERSIONS.includes(requested)
        ? requested
        : SUPPORTED_PROTOCOL_VERSIONS[0];
      sendResponse({
        jsonrpc: '2.0',
        id,
        result: {
          protocolVersion,
          capabilities: {
            tools: {},
          },
          serverInfo: {
            name: 'zhisu-mcp',
            version: VERSION,
          },
          instructions:
            'Zhisu (知序) 企业知识库只读知识底座。可使用 search_notes 检索规范、get_note 读取正文、list_notebooks 浏览目录、get_context_pack 打包上下文。权限完全继承当前访问令牌所属用户。',
        },
      });
      return;
    }

    if (isNotification) {
      // notifications/initialized, notifications/cancelled, ... require no response
      return;
    }

    if (method === 'ping') {
      sendResponse({ jsonrpc: '2.0', id, result: {} });
      return;
    }

    if (method === 'tools/list') {
      sendResponse({ jsonrpc: '2.0', id, result: { tools: MCP_TOOLS } });
      return;
    }

    if (method === 'tools/call') {
      try {
        const result = await handleMcpToolCall(params?.name, params?.arguments);
        sendResponse({ jsonrpc: '2.0', id, result });
      } catch (toolErr) {
        // MCP spec: tool execution errors are reported inside the result with isError
        sendResponse({
          jsonrpc: '2.0',
          id,
          result: {
            content: [{ type: 'text', text: toolErr.message || 'Tool execution failed' }],
            isError: true,
          },
        });
      }
      return;
    }

    if (method === 'resources/list') {
      sendResponse({ jsonrpc: '2.0', id, result: { resources: [] } });
      return;
    }

    if (method === 'prompts/list') {
      sendResponse({ jsonrpc: '2.0', id, result: { prompts: [] } });
      return;
    }

    sendError(id, -32601, `Method not found: ${method}`);
  } catch (err) {
    sendError(id, -32000, err.message || 'Internal error');
  }
}

// ==========================================
// Argument parsing
// ==========================================

function parseCliArgs(args) {
  const flags = {};
  const positional = [];
  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg === '--') {
      positional.push(...args.slice(i + 1));
      break;
    }
    if (arg.startsWith('--') && arg.length > 2) {
      const eqIndex = arg.indexOf('=');
      if (eqIndex > 0) {
        flags[arg.substring(2, eqIndex)] = arg.substring(eqIndex + 1);
      } else {
        const key = arg.substring(2);
        const next = args[i + 1];
        if (next !== undefined && !next.startsWith('--')) {
          flags[key] = next;
          i++;
        } else {
          flags[key] = true;
        }
      }
    } else if (arg.startsWith('-') && arg.length > 1 && !/^-\d/.test(arg)) {
      // Short flags are treated as boolean flags (e.g. -h, -v)
      flags[arg.substring(1)] = true;
    } else {
      positional.push(arg);
    }
  }
  return { flags, positional };
}

// ==========================================
// CLI commands
// ==========================================

function printUsage() {
  console.log(`
${bold('知序 (Zhisu) 企业知识库 智能体工具套件')} ${dim(`v${VERSION} · ${process.platform}/${process.arch}`)}

${bold('连接配置')} (优先级: 环境变量 > 配置文件 > 默认值)
  ${cyan('zhisu login <baseUrl> <token>')}   保存服务地址与访问令牌（写入用户配置目录）
  ${cyan('zhisu logout')}                    清除已保存的访问令牌
  ${cyan('zhisu config')}                    查看当前生效配置
  ${cyan('zhisu config set <key> <value>')}  修改配置项 (baseUrl | token)
  ${cyan('zhisu doctor')}                    检查运行环境、配置、服务与令牌连通性

${bold('知识检索')}
  ${cyan('zhisu search <query> [选项]')}     在知识库中搜索规范与文档
      --tag <tag> --notebook <id> --limit <n>
  ${cyan('zhisu get <noteId>')}              获取指定笔记的完整 Markdown 内容
  ${cyan('zhisu notebooks')}                 列出当前用户有权访问的所有笔记本
  ${cyan('zhisu pack [选项]')}               打包多篇笔记为单一 Markdown 上下文
      --notebook <id> | --tag <tag> | --ids <id1,id2>
      --max-chars <n> --out <filepath>

${bold('MCP 服务 (Claude Code / Codex / Cursor / Claude Desktop)')}
  ${cyan('zhisu mcp')}                       启动 MCP stdio 服务
  ${cyan('zhisu mcp install [客户端]')}      自动写入客户端 MCP 配置
      客户端: claude-code (默认) | codex | cursor | claude-desktop
      --print   只打印配置片段，不写入文件
      --force   覆盖已存在的 zhisu 配置

${bold('环境变量')}
  ZHISU_BASE_URL      知识库 API 地址 (默认 http://localhost:3000)
  ZHISU_TOKEN         用户或智能体 Bearer 访问令牌
  ZHISU_TIMEOUT_MS    请求超时毫秒数 (默认 15000)
  ZHISU_CONFIG_DIR    自定义配置目录 (可选)
  NO_COLOR=1          关闭彩色输出

${bold('示例')}
  $ zhisu login http://localhost:3000 "<your_token>"
  $ zhisu search "API 设计规范"
  $ zhisu get "3c63e1a5-054d-4922-a8bc-d2d6a5d2687a"
  $ zhisu pack --notebook "nb-uuid" --out context.md
  $ zhisu mcp install claude-code
`);
}

function normalizeBaseUrl(raw) {
  let url = String(raw || '').trim().replace(/\/+$/, '');
  if (!/^https?:\/\//i.test(url)) {
    url = `http://${url}`;
  }
  return url;
}

function cmdConfigSet(positional) {
  const keyRaw = (positional[0] || '').toLowerCase();
  const value = positional[1];
  const keyMap = {
    'base-url': 'baseUrl',
    baseurl: 'baseUrl',
    url: 'baseUrl',
    token: 'token',
  };
  const key = keyMap[keyRaw];
  if (!key || !value) {
    console.error('用法: zhisu config set <baseUrl|token> <value>');
    process.exit(1);
  }
  const cfg = readConfigFile();
  cfg[key] = key === 'baseUrl' ? normalizeBaseUrl(value) : value;
  writeConfigFile(cfg);
  console.log(`${green('✔')} 已保存 ${bold(key)} 到 ${CONFIG_FILE}`);
  if (key === 'baseUrl') {
    console.log(`  当前地址: ${cyan(cfg[key])}`);
  }
}

function askHidden(question) {
  return new Promise((resolve) => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    let muted = false;
    const originalWrite = rl._writeToOutput ? rl._writeToOutput.bind(rl) : null;
    rl._writeToOutput = (str) => {
      if (muted && !/[\r\n]/.test(str)) return;
      originalWrite?.(str);
    };
    rl.question(question, (answer) => {
      rl.close();
      resolve(answer.trim());
    });
    muted = true;
  });
}

async function cmdLogin(flags, positional) {
  let baseUrl = flags.url || flags.baseUrl || positional[0];
  let token = flags.token || positional[1];

  if (!baseUrl) {
    console.error('用法: zhisu login <baseUrl> <token>');
    console.error('示例: zhisu login http://localhost:3000 "<your_token>"');
    process.exit(1);
  }
  baseUrl = normalizeBaseUrl(baseUrl);

  if (!token) {
    if (!process.stdin.isTTY) {
      console.error('未提供访问令牌。请使用: zhisu login <baseUrl> <token>');
      process.exit(1);
    }
    token = await askHidden('请输入访问令牌 (输入内容将隐藏): ');
    if (!token) {
      console.error('已取消：令牌为空。');
      process.exit(1);
    }
  }

  const cfg = readConfigFile();
  cfg.baseUrl = baseUrl;
  cfg.token = token;
  writeConfigFile(cfg);
  console.log(`${green('✔')} 登录配置已保存到 ${cyan(CONFIG_FILE)}`);
  console.log(`  服务地址: ${baseUrl}`);
  console.log(`  访问令牌: ${maskToken(token)}`);
  console.log(`  下一步: ${cyan('zhisu doctor')} 验证连通性，或 ${cyan('zhisu mcp install')} 接入编码智能体`);
}

function cmdLogout() {
  const cfg = readConfigFile();
  if (!cfg.token) {
    console.log('当前没有已保存的令牌。');
    return;
  }
  delete cfg.token;
  writeConfigFile(cfg);
  console.log(`${green('✔')} 已清除保存的访问令牌。`);
}

async function cmdConfig() {
  const cfg = readConfigFile();
  console.log(`配置文件: ${CONFIG_FILE} ${fs.existsSync(CONFIG_FILE) ? '' : dim('(尚未创建)')}`);
  const baseSource = process.env.ZHISU_BASE_URL
    ? dim('  (来自环境变量 ZHISU_BASE_URL)')
    : cfg.baseUrl
      ? dim('  (来自配置文件)')
      : dim('  (默认值)');
  const tokenSource = process.env.ZHISU_TOKEN
    ? dim('  (来自环境变量 ZHISU_TOKEN)')
    : cfg.token
      ? dim('  (来自配置文件)')
      : '';
  console.log(`  baseUrl: ${state.baseUrl}${baseSource}`);
  console.log(`  token  : ${maskToken(state.token)}${tokenSource}`);
  console.log(`  timeout: ${state.timeoutMs} ms`);
}

async function cmdDoctor() {
  let hasError = false;
  const check = (ok, label, detail = '') => {
    console.log(`  ${ok ? green('✔') : red('✖')} ${label}${detail ? dim(` — ${detail}`) : ''}`);
    if (!ok) hasError = true;
  };

  console.log(bold('知序 (Zhisu) 环境诊断'));
  console.log('');
  const major = Number(process.versions.node.split('.')[0]);
  check(
    major >= 18,
    `Node.js ${process.version} (${process.platform}/${process.arch})`,
    major >= 18 ? '满足 >=18 要求' : '需要 Node.js 18 及以上'
  );
  check(typeof fetch === 'function', '全局 fetch', typeof fetch === 'function' ? '内置可用' : '不可用');
  console.log(`  ${dim('ℹ')} 配置文件: ${CONFIG_FILE}`);
  check(Boolean(state.token), '访问令牌', state.token ? maskToken(state.token) : '未配置');

  try {
    const healthRes = await fetch(`${state.baseUrl}/api/health`, { signal: AbortSignal.timeout(5000) });
    const health = await healthRes.json().catch(() => ({}));
    if (healthRes.ok && health.status === 'healthy') {
      check(
        true,
        `服务连通性 ${state.baseUrl}`,
        `版本 ${health.version || '未知'} · 数据库 ${health.services?.database?.latencyMs ?? '?'}ms`
      );
    } else if (healthRes.status === 503) {
      check(false, `服务连通性 ${state.baseUrl}`, '服务已启动但数据库不可用');
    } else {
      check(false, `服务连通性 ${state.baseUrl}`, `HTTP ${healthRes.status}`);
    }
  } catch (err) {
    check(false, `服务连通性 ${state.baseUrl}`, err?.cause?.code || err.message);
  }

  if (state.token) {
    try {
      const res = await fetch(`${state.baseUrl}/api/agent/v1/notebooks`, {
        headers: { Authorization: `Bearer ${state.token}` },
        signal: AbortSignal.timeout(5000),
      });
      if (res.ok) {
        const notebooks = await res.json().catch(() => []);
        check(true, 'Agent API 鉴权', `可访问 ${Array.isArray(notebooks) ? notebooks.length : 0} 个笔记本`);
      } else {
        check(false, 'Agent API 鉴权', `HTTP ${res.status} (令牌无效或已过期)`);
      }
    } catch (err) {
      check(false, 'Agent API 鉴权', err?.cause?.code || err.message);
    }
  }

  console.log('');
  if (hasError) {
    console.log(`${red('诊断未全部通过')}，请根据上方提示修复后重试。`);
    process.exitCode = 1;
  } else {
    console.log(`${green('诊断通过')}，可以开始使用 zhisu CLI 或 MCP 服务。`);
  }
}

// ---------- MCP install ----------

function claudeDesktopConfigPath() {
  const home = os.homedir();
  if (process.platform === 'win32') {
    return path.join(process.env.APPDATA || path.join(home, 'AppData', 'Roaming'), 'Claude', 'claude_desktop_config.json');
  }
  if (process.platform === 'darwin') {
    return path.join(home, 'Library', 'Application Support', 'Claude', 'claude_desktop_config.json');
  }
  return path.join(process.env.XDG_CONFIG_HOME || path.join(home, '.config'), 'Claude', 'claude_desktop_config.json');
}

const MCP_CLIENTS = {
  'claude-code': { label: 'Claude Code', kind: 'json', file: () => path.join(os.homedir(), '.claude.json') },
  cursor: { label: 'Cursor', kind: 'json', file: () => path.join(os.homedir(), '.cursor', 'mcp.json') },
  'claude-desktop': { label: 'Claude Desktop', kind: 'json', file: claudeDesktopConfigPath },
  codex: { label: 'OpenAI Codex', kind: 'toml', file: () => path.join(os.homedir(), '.codex', 'config.toml') },
};

const MCP_CLIENT_ALIASES = {
  claude: 'claude-code',
  'claude-code': 'claude-code',
  claudecode: 'claude-code',
  codex: 'codex',
  cursor: 'cursor',
  'claude-desktop': 'claude-desktop',
  claude_desktop: 'claude-desktop',
  desktop: 'claude-desktop',
};

function detectMcpClient() {
  const home = os.homedir();
  if (fs.existsSync(path.join(home, '.claude.json'))) return 'claude-code';
  if (fs.existsSync(path.join(home, '.codex'))) return 'codex';
  if (fs.existsSync(path.join(home, '.cursor'))) return 'cursor';
  if (fs.existsSync(claudeDesktopConfigPath())) return 'claude-desktop';
  return 'claude-code';
}

function buildMcpEntry() {
  return {
    command: process.execPath,
    args: [MCP_SCRIPT],
  };
}

function tomlString(value) {
  return JSON.stringify(String(value));
}

function buildCodexBlock() {
  const entry = buildMcpEntry();
  return [
    '[mcp_servers.zhisu]',
    `command = ${tomlString(entry.command)}`,
    `args = [${entry.args.map(tomlString).join(', ')}]`,
    '',
  ].join('\n');
}

function upsertTomlBlock(existing, header, block) {
  const lines = existing.replace(/\r\n/g, '\n').split('\n');
  const start = lines.findIndex((line) => line.trim() === header);
  if (start === -1) {
    const prefix = existing.trim().length > 0 ? existing.replace(/\s*$/, '\n\n') : '';
    return prefix + block;
  }
  let end = lines.length;
  for (let i = start + 1; i < lines.length; i++) {
    const trimmed = lines[i].trim();
    if (trimmed.startsWith('[') && trimmed.endsWith(']')) {
      end = i;
      break;
    }
  }
  const before = lines.slice(0, start).join('\n').replace(/\s*$/, '');
  const after = lines.slice(end).join('\n').replace(/^\s*/, '');
  return [before, block.replace(/\n$/, ''), after].filter((part) => part.length > 0).join('\n\n') + '\n';
}

function cmdMcpInstall(flags, positional) {
  const requested = String(positional[0] || '').toLowerCase();
  const clientId = requested ? MCP_CLIENT_ALIASES[requested] : detectMcpClient();
  if (!clientId) {
    console.error(`未知客户端: ${positional[0]}`);
    console.error(`支持的客户端: ${Object.keys(MCP_CLIENTS).join(' | ')}`);
    process.exit(1);
  }
  const client = MCP_CLIENTS[clientId];
  const targetFile = flags.config ? path.resolve(String(flags.config)) : client.file();
  const entry = buildMcpEntry();
  const printOnly = Boolean(flags.print);

  if (client.kind === 'toml') {
    const block = buildCodexBlock();
    if (printOnly) {
      console.log(block);
      return;
    }
    const existing = fs.existsSync(targetFile) ? fs.readFileSync(targetFile, 'utf8') : '';
    const already = /^\s*\[mcp_servers\.zhisu\]\s*$/m.test(existing);
    if (already && !flags.force) {
      console.log(`${dim('ℹ')} ${client.label} 已存在 zhisu MCP 配置: ${targetFile}`);
      console.log(`  如需覆盖请追加 ${cyan('--force')}`);
      return;
    }
    const next = upsertTomlBlock(existing, '[mcp_servers.zhisu]', block);
    fs.mkdirSync(path.dirname(targetFile), { recursive: true });
    fs.writeFileSync(targetFile, next, 'utf8');
    console.log(`${green('✔')} 已写入 ${client.label} MCP 配置: ${cyan(targetFile)}`);
    console.log(`  重启 ${client.label} 后即可使用 zhisu 知识库工具。`);
    return;
  }

  // JSON based clients
  if (printOnly) {
    console.log(JSON.stringify({ mcpServers: { zhisu: entry } }, null, 2));
    return;
  }

  let data = {};
  if (fs.existsSync(targetFile)) {
    const raw = fs.readFileSync(targetFile, 'utf8').trim();
    if (raw) {
      try {
        data = JSON.parse(raw);
      } catch (err) {
        console.error(`${red('✖')} 无法解析现有配置文件 ${targetFile}: ${err.message}`);
        console.error('  为避免破坏已有配置，已中止写入。请修复该 JSON 后重试，或使用 --print 手动合并。');
        process.exit(1);
      }
    }
  }
  if (!data || typeof data !== 'object' || Array.isArray(data)) data = {};
  if (!data.mcpServers || typeof data.mcpServers !== 'object') data.mcpServers = {};

  if (data.mcpServers.zhisu && !flags.force) {
    console.log(`${dim('ℹ')} ${client.label} 已存在 zhisu MCP 配置: ${targetFile}`);
    console.log(`  如需覆盖请追加 ${cyan('--force')}`);
    return;
  }

  data.mcpServers.zhisu = entry;
  fs.mkdirSync(path.dirname(targetFile), { recursive: true });
  fs.writeFileSync(targetFile, JSON.stringify(data, null, 2) + '\n', 'utf8');
  console.log(`${green('✔')} 已写入 ${client.label} MCP 配置: ${cyan(targetFile)}`);
  console.log(`  command: ${entry.command}`);
  console.log(`  args:    ${entry.args[0]}`);
  console.log(`  重启 ${client.label} 后即可使用 zhisu 知识库工具。`);
}

// ---------- Knowledge commands ----------

async function cmdSearch(flags, positional) {
  const query = positional[0] || flags.query || '';
  const q = new URLSearchParams();
  if (query) q.set('q', query);
  if (flags.notebook) q.set('notebookId', flags.notebook);
  if (flags.tag) q.set('tag', flags.tag);
  if (flags.limit) q.set('limit', flags.limit);

  const items = await apiRequest(`/search?${q.toString()}`);
  if (!Array.isArray(items) || items.length === 0) {
    console.log('未找到匹配的规范或设计文档。');
    return;
  }

  console.log(`\n找到 ${items.length} 篇相关笔记:\n`);
  items.forEach((item, index) => {
    console.log(`[${index + 1}] ${bold(item.title)}`);
    console.log(
      `    ID: ${cyan(item.id)} | 笔记本: ${item.notebookName || '未知'} | 标签: ${(item.tags || []).join(', ') || '无'}`
    );
    console.log(`    摘要: ${item.snippet || ''}`);
    console.log(`    更新时间: ${item.updatedAt || ''}\n`);
  });
}

async function cmdGet(flags, positional) {
  const noteId = positional[0] || flags.id;
  if (!noteId) {
    console.error('用法: zhisu get <noteId>');
    process.exit(1);
  }
  const note = await apiRequest(`/notes/${encodeURIComponent(noteId)}`);
  console.log('\n======================================================');
  console.log(`标题: ${note.title}`);
  console.log(`ID: ${note.id} | 笔记本: ${note.notebook?.name || '未知'} | 标签: ${(note.tags || []).join(', ') || '无'}`);
  console.log(`作者: ${note.author?.displayName || '未知'} | 更新时间: ${note.updatedAt}`);
  console.log('======================================================\n');
  console.log(note.content);
}

async function cmdNotebooks() {
  const notebooks = await apiRequest('/notebooks');
  console.log(`\n可用笔记本 (${notebooks.length} 个):\n`);
  for (const nb of notebooks) {
    console.log(`- ${bold(nb.name)} (ID: ${cyan(nb.id)}) [${nb.noteCount} 篇笔记]`);
    if (nb.description) console.log(`  描述: ${nb.description}`);
  }
  console.log('');
}

async function cmdPack(flags) {
  const q = new URLSearchParams();
  if (flags.ids) q.set('ids', flags.ids);
  if (flags.notebook) q.set('notebookId', flags.notebook);
  if (flags.tag) q.set('tag', flags.tag);
  if (flags['max-chars']) q.set('maxChars', flags['max-chars']);

  if (!flags.ids && !flags.notebook && !flags.tag) {
    console.error('用法错误: pack 指令必须指定 --notebook, --tag 或 --ids 之一。');
    process.exit(1);
  }

  const pack = await apiRequest(`/context/pack?${q.toString()}`);
  if (flags.out) {
    const outPath = path.resolve(process.cwd(), String(flags.out));
    fs.mkdirSync(path.dirname(outPath), { recursive: true });
    fs.writeFileSync(outPath, pack.markdown, 'utf8');
    console.log(`${green('✔')} 上下文包生成成功！已保存到: ${cyan(outPath)}`);
    console.log(
      `  元数据: 包含 ${pack.meta.noteCount} 篇笔记, ${pack.meta.charCount} 字符, 截断: ${
        pack.meta.truncated ? `是 (略过 ${pack.meta.omittedCount} 篇)` : '否'
      }`
    );
  } else {
    console.log(pack.markdown);
  }
}

async function runCli() {
  const rawArgs = process.argv.slice(2);
  const command = rawArgs[0];

  if (!command || command === 'help' || command === '--help' || command === '-h' || command === '-?') {
    printUsage();
    return;
  }
  if (command === '--version' || command === '-v' || command === 'version') {
    console.log(VERSION);
    return;
  }

  // MCP server mode must not print anything to stdout before JSON-RPC starts
  if (command === 'mcp' || command === '--mcp') {
    const rest = rawArgs.slice(1);
    if (rest[0] === 'install') {
      const { flags, positional } = parseCliArgs(rest.slice(1));
      cmdMcpInstall(flags, positional);
      return;
    }
    runMcpServer();
    return;
  }

  const { flags, positional } = parseCliArgs(rawArgs.slice(1));
  if (flags.token) state.token = String(flags.token);
  if (flags.url) state.baseUrl = normalizeBaseUrl(String(flags.url));

  if (command === 'login') {
    await cmdLogin(flags, positional);
    return;
  }
  if (command === 'logout') {
    cmdLogout();
    return;
  }
  if (command === 'config') {
    if (positional[0] === 'set') {
      cmdConfigSet(positional.slice(1));
    } else {
      await cmdConfig();
    }
    return;
  }
  if (command === 'doctor' || command === 'status') {
    await cmdDoctor();
    return;
  }
  if (command === 'mcp-install' || command === 'install-mcp') {
    cmdMcpInstall(flags, positional);
    return;
  }

  const requiresAuth = ['search', 'get', 'notebooks', 'pack'].includes(command);
  if (requiresAuth && !state.token) {
    console.error(`${red('[错误]')} 未配置认证令牌。`);
    printAuthHints();
    process.exit(1);
  }

  try {
    if (command === 'search') {
      await cmdSearch(flags, positional);
    } else if (command === 'get') {
      await cmdGet(flags, positional);
    } else if (command === 'notebooks') {
      await cmdNotebooks();
    } else if (command === 'pack') {
      await cmdPack(flags);
    } else {
      console.error(`未知指令: ${command}`);
      printUsage();
      process.exit(1);
    }
  } catch (err) {
    console.error(`${red('[执行失败]')} ${err.message}`);
    process.exit(1);
  }
}

runCli().catch((err) => {
  console.error(`${red('[执行失败]')} ${err?.message || err}`);
  process.exit(1);
});
