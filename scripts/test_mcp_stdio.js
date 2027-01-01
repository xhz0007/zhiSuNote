// scripts/test_mcp_stdio.js
// Automated verification for MCP (Model Context Protocol) JSON-RPC stdio interface

import { spawn } from 'child_process';
import readline from 'readline';

const BASE_URL = process.env.ZHISU_BASE_URL || 'http://localhost:3000';
const TOKEN = process.env.ZHISU_TOKEN || '';
// Notebook created by the default seed data; override when testing another dataset
const NOTEBOOK_ID = process.env.ZHISU_TEST_NOTEBOOK_ID || 'aa9f301c-4e9b-4a7e-b49d-2dccf783a998';

if (!TOKEN) {
  console.error('缺少 ZHISU_TOKEN。请先启动知序服务并获取访问令牌，然后运行：');
  console.error('  macOS / Linux / Git Bash: ZHISU_TOKEN="<token>" npm run test:mcp');
  console.error('  Windows PowerShell      : $env:ZHISU_TOKEN="<token>"; npm run test:mcp');
  console.error('  Windows CMD             : set ZHISU_TOKEN=<token> && npm run test:mcp');
  process.exit(1);
}

const proc = spawn('node', ['bin/zhisu.js', 'mcp'], {
  env: {
    ...process.env,
    ZHISU_BASE_URL: BASE_URL,
    ZHISU_TOKEN: TOKEN,
  },
  stdio: ['pipe', 'pipe', 'inherit'],
});

const rl = readline.createInterface({
  input: proc.stdout,
  terminal: false,
});

let testStep = 1;

function sendRpc(msg) {
  proc.stdin.write(JSON.stringify(msg) + '\n');
}

rl.on('line', (line) => {
  const res = JSON.parse(line);

  if (res.id === 1) {
    if (res.result?.serverInfo?.name === 'zhisu-mcp') {
      console.log('  ✔ [PASS] MCP initialize handshake successful');
    } else {
      console.error('  ✖ [FAIL] MCP initialize failed:', res);
      process.exit(1);
    }
    // Step 2: List tools
    sendRpc({ jsonrpc: '2.0', id: 2, method: 'tools/list' });
  } else if (res.id === 2) {
    const tools = res.result?.tools || [];
    const toolNames = tools.map((t) => t.name);
    if (
      toolNames.includes('search_notes') &&
      toolNames.includes('get_note') &&
      toolNames.includes('list_notebooks') &&
      toolNames.includes('get_context_pack')
    ) {
      console.log(`  ✔ [PASS] MCP tools/list registered all 4 tools: ${toolNames.join(', ')}`);
    } else {
      console.error('  ✖ [FAIL] MCP tools/list missing required tools:', tools);
      process.exit(1);
    }
    // Step 3: Call search_notes
    sendRpc({
      jsonrpc: '2.0',
      id: 3,
      method: 'tools/call',
      params: { name: 'search_notes', arguments: { query: '架构' } },
    });
  } else if (res.id === 3) {
    const content = res.result?.content?.[0]?.text;
    if (content && content.includes('架构')) {
      console.log('  ✔ [PASS] MCP tool call search_notes returned matching notes');
    } else {
      console.error('  ✖ [FAIL] MCP search_notes failed:', res);
      process.exit(1);
    }
    // Step 4: Call list_notebooks
    sendRpc({
      jsonrpc: '2.0',
      id: 4,
      method: 'tools/call',
      params: { name: 'list_notebooks', arguments: {} },
    });
  } else if (res.id === 4) {
    const content = res.result?.content?.[0]?.text;
    if (content && content.includes('Engineering Design Docs')) {
      console.log('  ✔ [PASS] MCP tool call list_notebooks returned accessible notebooks');
    } else {
      console.error('  ✖ [FAIL] MCP list_notebooks failed:', res);
      process.exit(1);
    }
    // Step 5: Call get_context_pack
    sendRpc({
      jsonrpc: '2.0',
      id: 5,
      method: 'tools/call',
      params: {
        name: 'get_context_pack',
        arguments: { notebookId: NOTEBOOK_ID, maxChars: 2000 },
      },
    });
  } else if (res.id === 5) {
    const content = res.result?.content?.[0]?.text;
    if (content && content.includes('知序知识库上下文包')) {
      console.log('  ✔ [PASS] MCP tool call get_context_pack returned consolidated markdown');
    } else {
      console.error('  ✖ [FAIL] MCP get_context_pack failed:', res);
      process.exit(1);
    }
    console.log('\n============================================================');
    console.log('🎉 MCP Server stdio JSON-RPC 全流程自动化验证通过！');
    console.log('============================================================\n');
    proc.kill();
    process.exit(0);
  }
});

// Start with initialize
sendRpc({
  jsonrpc: '2.0',
  id: 1,
  method: 'initialize',
  params: {
    protocolVersion: '2024-11-05',
    capabilities: {},
    clientInfo: { name: 'claude-code-test', version: '1.0.0' },
  },
});
