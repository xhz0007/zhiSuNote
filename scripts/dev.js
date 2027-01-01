#!/usr/bin/env node
// scripts/dev.js
// Cross-platform development launcher: starts the Express API server (tsx watch)
// and the Vite dev server together, and forwards Ctrl+C cleanly on Windows/macOS/Linux.

import path from 'path';
import { spawn } from 'child_process';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const isWindows = process.platform === 'win32';

const children = [];

function launch(name, cwd, colorCode) {
  const child = spawn('npm', ['run', 'dev'], {
    cwd,
    stdio: 'inherit',
    shell: isWindows,
    env: { ...process.env, FORCE_COLOR: process.env.FORCE_COLOR || '1' },
  });
  children.push({ name, child });
  const prefix = `\x1b[${colorCode}m[${name}]\x1b[0m`;
  child.on('exit', (code, signal) => {
    if (shuttingDown) return;
    console.log(`${prefix} 已退出 (code=${code ?? 'null'}, signal=${signal ?? 'null'})`);
    shutdown(code ?? 0);
  });
  child.on('error', (err) => {
    console.error(`${prefix} 启动失败: ${err.message}`);
    shutdown(1);
  });
}

let shuttingDown = false;
function shutdown(exitCode = 0) {
  if (shuttingDown) return;
  shuttingDown = true;
  for (const { child } of children) {
    if (child.exitCode === null && !child.killed) {
      try {
        child.kill(isWindows ? undefined : 'SIGTERM');
      } catch {
        // ignore
      }
    }
  }
  setTimeout(() => process.exit(exitCode), 300);
}

process.on('SIGINT', () => shutdown(0));
process.on('SIGTERM', () => shutdown(0));

console.log('启动知序开发环境 (API :3000 + Web :5173)');
console.log('提示: 请确保 PostgreSQL 已启动 (docker compose up -d postgres)，或在 .env 中配置 DB_HOST/DB_PORT。');
console.log('按 Ctrl+C 同时停止前后端。\n');

launch('api', path.join(ROOT, 'server'), '36');
launch('web', path.join(ROOT, 'web'), '35');
