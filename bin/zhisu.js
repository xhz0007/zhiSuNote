#!/usr/bin/env node
/**
 * 知序 (Zhisu) 知识库 Agent CLI & MCP (Model Context Protocol) Server
 *
 * 模式 1: MCP Server (供 Claude Code / Cursor / Codex / Antigravity Agent 等调用)
 *   $ node bin/zhisu.js mcp
 *
 * 模式 2: 命令行 CLI 工具
 *   $ node bin/zhisu.js search <keyword> [--tag <tag>] [--notebook <id>] [--limit <n>]
 *   $ node bin/zhisu.js get <noteId>
 *   $ node bin/zhisu.js notebooks
 *   $ node bin/zhisu.js pack (--notebook <id> | --tag <tag> | --ids <id1,id2>) [--max-chars <n>] [--out <file>]
 */

import fs from 'fs';
import path from 'path';
import readline from 'readline';

// Try loading local .env if present
function loadEnv() {
  const candidates = [
    path.resolve(process.cwd(), '.env'),
    path.resolve(process.cwd(), '../.env'),
    path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Z]:)/, '$1')), '../.env'),
  ];
  for (const envPath of candidates) {
    if (fs.existsSync(envPath)) {
      try {
        const lines = fs.readFileSync(envPath, 'utf8').split('\n');
        for (const line of lines) {
          const trimmed = line.trim();
          if (trimmed && !trimmed.startsWith('#') && trimmed.includes('=')) {
            const idx = trimmed.indexOf('=');
            const key = trimmed.substring(0, idx).trim();
            const val = trimmed.substring(idx + 1).trim().replace(/^['"]|['"]$/g, '');
            if (!process.env[key]) {
              process.env[key] = val;
            }
          }
        }
      } catch {
        // ignore
      }
      break;
    }
  }
}
loadEnv();

const BASE_URL = process.env.ZHISU_BASE_URL || 'http://localhost:3000';
let TOKEN = process.env.ZHISU_TOKEN || '';

async function apiRequest(endpoint, options = {}) {
  const headers = {
    'Content-Type': 'application/json',
    ...(options.headers || {}),
  };

  if (TOKEN) {
    headers['Authorization'] = `Bearer ${TOKEN}`;
  }

  const url = `${BASE_URL.replace(/\/+$/, '')}/api/agent/v1${endpoint.startsWith('/') ? endpoint : `/${endpoint}`}`;

  const res = await fetch(url, {
    ...options,
    headers,
  });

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

const MCP_TOOLS = [
  {
    name: 'search_notes',
    description: '在知序企业知识库中检索设计规范、架构方案与技术文档 (Search design standards and technical docs in Zhisu Knowledge Base)',
    inputSchema: {
      type: 'object',
      properties: {
        query: { type: 'string', description: '搜索关键词或语义查询短语，如 "API 设计规范", "RBAC"' },
        notebookId: { type: 'string', description: '按笔记本 UUID 过滤 (可选)' },
        tag: { type: 'string', description: '按标签名过滤，如 "standard", "security" (可选)' },
        limit: { type: 'number', description: '最大返回结果条数 (默认 20，上限 100)' },
      },
    },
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
  },
  {
    name: 'list_notebooks',
    description: '列出当前账号有权访问的所有知识笔记本目录及各笔记本内的有效笔记篇数 (List accessible notebooks)',
    inputSchema: {
      type: 'object',
      properties: {},
    },
  },
  {
    name: 'get_context_pack',
    description: '将多篇规范与设计文档打包合并为有序单一 Markdown 文档，适合代码生成与架构设计前注入上下文 (Consolidate multiple notes into unified Markdown context pack)',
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

  throw new Error(`Unknown tool: ${name}`);
}

function runMcpServer() {
  const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout,
    terminal: false,
  });

  const sendResponse = (obj) => {
    process.stdout.write(JSON.stringify(obj) + '\n');
  };

  rl.on('line', async (line) => {
    const trimmed = line.trim();
    if (!trimmed) return;

    let req;
    try {
      req = JSON.parse(trimmed);
    } catch (e) {
      sendResponse({
        jsonrpc: '2.0',
        id: null,
        error: { code: -32700, message: 'Parse error' },
      });
      return;
    }

    const { id, method, params } = req;

    try {
      if (method === 'initialize') {
        sendResponse({
          jsonrpc: '2.0',
          id,
          result: {
            protocolVersion: '2024-11-05',
            capabilities: {
              tools: {},
            },
            serverInfo: {
              name: 'zhisu-mcp',
              version: '1.0.0',
            },
          },
        });
      } else if (method === 'notifications/initialized') {
        // Handshake confirmed, no response required
      } else if (method === 'ping') {
        sendResponse({
          jsonrpc: '2.0',
          id,
          result: {},
        });
      } else if (method === 'tools/list') {
        sendResponse({
          jsonrpc: '2.0',
          id,
          result: {
            tools: MCP_TOOLS,
          },
        });
      } else if (method === 'tools/call') {
        const result = await handleMcpToolCall(params?.name, params?.arguments);
        sendResponse({
          jsonrpc: '2.0',
          id,
          result,
        });
      } else {
        sendResponse({
          jsonrpc: '2.0',
          id,
          error: {
            code: -32601,
            message: `Method not found: ${method}`,
          },
        });
      }
    } catch (err) {
      sendResponse({
        jsonrpc: '2.0',
        id,
        error: {
          code: -32000,
          message: err.message || 'Tool execution failed',
        },
      });
    }
  });

  process.stderr.write(`[zhisu-mcp] MCP Stdio Server running against ${BASE_URL}...\n`);
}

// ==========================================
// CLI Commands Implementation
// ==========================================

function printUsage() {
  console.log(`
知序 (Zhisu) 企业知识库 智能体工具套件 (v1.0.0)

环境变量配置:
  ZHISU_BASE_URL  知识库 API 地址 (默认 http://localhost:3000)
  ZHISU_TOKEN     用户或智能体 Bearer 访问令牌

常用指令:
  zhisu search <query> [选项]      在知识库中搜索规范与文档
  zhisu get <noteId>              获取指定笔记的完整 Markdown 内容
  zhisu notebooks                 列出当前用户有权访问的所有笔记本
  zhisu pack [过滤选项]            打包多篇笔记为单一 Markdown 上下文
  zhisu mcp                       启动 Model Context Protocol (MCP) stdio 服务

pack 选项:
  --notebook <id>     按笔记本 ID 批量打包
  --tag <tag>         按标签批量打包
  --ids <id1,id2>     按笔记 ID 列表打包
  --max-chars <n>     最大字符预算 (默认 50000)
  --out <filepath>    将打包结果保存到本地文件

示例:
  $ export ZHISU_TOKEN="your_jwt_token"
  $ zhisu search "API 设计规范"
  $ zhisu get "3c63e1a5-054d-4922-a8bc-d2d6a5d2687a"
  $ zhisu pack --notebook "nb-uuid" --out context.md
  $ zhisu mcp
`);
}

function parseCliArgs(args) {
  const flags = {};
  const positional = [];
  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg.startsWith('--')) {
      const key = arg.substring(2);
      const next = args[i + 1];
      if (next && !next.startsWith('--')) {
        flags[key] = next;
        i++;
      } else {
        flags[key] = true;
      }
    } else {
      positional.push(arg);
    }
  }
  return { flags, positional };
}

async function runCli() {
  const rawArgs = process.argv.slice(2);
  const command = rawArgs[0];

  if (!command || command === 'help' || command === '--help' || command === '-h') {
    printUsage();
    process.exit(0);
  }

  if (command === 'mcp' || command === '--mcp') {
    runMcpServer();
    return;
  }

  const { flags, positional } = parseCliArgs(rawArgs.slice(1));

  if (flags['token']) {
    TOKEN = String(flags['token']);
  }

  if (!TOKEN) {
    console.error('\x1b[31m[错误] 未配置认证令牌。\x1b[0m');
    console.error('请通过环境变量导出: export ZHISU_TOKEN="<token>"，或在命令后附加 --token "<token>"。');
    process.exit(1);
  }

  try {
    if (command === 'search') {
      const query = positional[0] || flags['query'] || '';
      const q = new URLSearchParams();
      if (query) q.set('q', query);
      if (flags['notebook']) q.set('notebookId', flags['notebook']);
      if (flags['tag']) q.set('tag', flags['tag']);
      if (flags['limit']) q.set('limit', flags['limit']);

      const items = await apiRequest(`/search?${q.toString()}`);
      if (items.length === 0) {
        console.log('未找到匹配的规范或设计文档。');
        return;
      }

      console.log(`\n找到 ${items.length} 篇相关笔记:\n`);
      for (let i = 0; i < items.length; i++) {
        const item = items[i];
        console.log(`[${i + 1}] \x1b[1m${item.title}\x1b[0m`);
        console.log(`    ID: \x1b[36m${item.id}\x1b[0m | 笔记本: ${item.notebookName} | 标签: ${(item.tags || []).join(', ') || '无'}`);
        console.log(`    摘要: ${item.snippet}`);
        console.log(`    更新时间: ${item.updatedAt}\n`);
      }
    } else if (command === 'get') {
      const noteId = positional[0];
      if (!noteId) {
        console.error('用法: zhisu get <noteId>');
        process.exit(1);
      }
      const note = await apiRequest(`/notes/${encodeURIComponent(noteId)}`);
      console.log(`\n======================================================`);
      console.log(`标题: ${note.title}`);
      console.log(`ID: ${note.id} | 笔记本: ${note.notebook?.name} | 标签: ${(note.tags || []).join(', ')}`);
      console.log(`作者: ${note.author?.displayName} | 更新时间: ${note.updatedAt}`);
      console.log(`======================================================\n`);
      console.log(note.content);
    } else if (command === 'notebooks') {
      const notebooks = await apiRequest('/notebooks');
      console.log(`\n可用笔记本 (${notebooks.length} 个):\n`);
      for (const nb of notebooks) {
        console.log(`- \x1b[1m${nb.name}\x1b[0m (ID: \x1b[36m${nb.id}\x1b[0m) [${nb.noteCount} 篇笔记]`);
        if (nb.description) console.log(`  描述: ${nb.description}`);
      }
      console.log('');
    } else if (command === 'pack') {
      const q = new URLSearchParams();
      if (flags['ids']) q.set('ids', flags['ids']);
      if (flags['notebook']) q.set('notebookId', flags['notebook']);
      if (flags['tag']) q.set('tag', flags['tag']);
      if (flags['max-chars']) q.set('maxChars', flags['max-chars']);

      if (!flags['ids'] && !flags['notebook'] && !flags['tag']) {
        console.error('用法错误: pack 指令必须指定 --notebook, --tag 或 --ids 之一。');
        process.exit(1);
      }

      const pack = await apiRequest(`/context/pack?${q.toString()}`);
      if (flags['out']) {
        fs.writeFileSync(flags['out'], pack.markdown, 'utf8');
        console.log(`\x1b[32m✔ 上下文包生成成功！\x1b[0m 已保存到: ${flags['out']}`);
        console.log(`  元数据: 包含 ${pack.meta.noteCount} 篇笔记, ${pack.meta.charCount} 字符, 截断: ${pack.meta.truncated ? `是 (略过 ${pack.meta.omittedCount} 篇)` : '否'}`);
      } else {
        console.log(pack.markdown);
      }
    } else {
      console.error(`未知指令: ${command}`);
      printUsage();
      process.exit(1);
    }
  } catch (err) {
    console.error(`\x1b[31m[执行失败]\x1b[0m ${err.message}`);
    process.exit(1);
  }
}

runCli();
