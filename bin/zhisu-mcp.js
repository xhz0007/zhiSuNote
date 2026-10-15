#!/usr/bin/env node
/**
 * 知序 (Zhisu) MCP (Model Context Protocol) Dedicated Entrypoint
 *
 * 用于在 Claude Code / Cursor / Codex / Claude Desktop 配置文件中作为 command 直接配置：
 *   "command": "node",
 *   "args": ["/path/to/bin/zhisu-mcp.js"]
 */

process.argv = [process.argv[0], process.argv[1], 'mcp'];
import('./zhisu.js');
