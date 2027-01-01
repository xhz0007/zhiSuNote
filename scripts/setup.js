#!/usr/bin/env node
// scripts/setup.js
// One-command cross-platform setup for native development:
//   1. Installs server & web dependencies (npm ci, falls back to npm install)
//   2. Builds the frontend and syncs it into server/public
// Works on Windows (PowerShell / CMD / Git Bash), macOS and Linux.

import fs from 'fs';
import path from 'path';
import { spawnSync } from 'child_process';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const isWindows = process.platform === 'win32';

function step(title) {
  console.log(`\n=== ${title} ===`);
}

function runNpm(args, cwd, { allowFailure = false } = {}) {
  const result = spawnSync('npm', args, {
    cwd,
    stdio: 'inherit',
    shell: isWindows,
    env: process.env,
  });
  if (result.error) {
    throw result.error;
  }
  if (result.status !== 0 && !allowFailure) {
    throw new Error(`npm ${args.join(' ')} 失败 (exit ${result.status})，目录: ${cwd}`);
  }
  return result.status === 0;
}

function installDeps(dir) {
  const name = path.basename(dir);
  const hasLock = fs.existsSync(path.join(dir, 'package-lock.json'));
  if (hasLock) {
    step(`安装 ${name} 依赖 (npm ci)`);
    const ok = runNpm(['ci', '--no-audit', '--no-fund'], dir, { allowFailure: true });
    if (ok) return;
    console.warn(`[提示] npm ci 失败，回退到 npm install (${name})`);
  }
  step(`安装 ${name} 依赖 (npm install)`);
  runNpm(['install', '--no-audit', '--no-fund'], dir);
}

function main() {
  const major = Number(process.versions.node.split('.')[0]);
  if (major < 18) {
    console.error(`需要 Node.js 18 及以上版本，当前为 ${process.version}`);
    process.exit(1);
  }

  console.log(`知序 (Zhisu) 开发环境初始化 · Node ${process.version} · ${process.platform}/${process.arch}`);

  installDeps(path.join(ROOT, 'server'));
  installDeps(path.join(ROOT, 'web'));

  step('构建前端 (tsc && vite build)');
  runNpm(['run', 'build'], path.join(ROOT, 'web'));

  step('同步前端构建产物到 server/public');
  const webDist = path.join(ROOT, 'web', 'dist');
  const serverPublic = path.join(ROOT, 'server', 'public');
  fs.rmSync(serverPublic, { recursive: true, force: true });
  fs.cpSync(webDist, serverPublic, { recursive: true });
  console.log(`已同步: ${serverPublic}`);

  step('初始化完成');
  console.log('后续选择一种方式启动：');
  console.log('  Docker 一键启动 : docker compose up -d --build  →  http://localhost:3000');
  console.log('  本地开发模式    : npm run dev   (需先有可用的 PostgreSQL，可用 docker compose up -d postgres)');
  console.log('  后端生产模式    : npm --prefix server run build && npm --prefix server start');
  console.log('  配置智能体 CLI  : node bin/zhisu.js login http://localhost:3000 "<token>"');
}

try {
  main();
} catch (err) {
  console.error(`\n[初始化失败] ${err?.message || err}`);
  process.exit(1);
}
