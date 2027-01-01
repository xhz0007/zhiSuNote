#!/usr/bin/env node
// scripts/restore.js
// Cross-platform (Windows / macOS / Linux) restore for Zhisu (知序).
// Verifies SHA-256, extracts the archive, restores PostgreSQL + attachment
// storage into the running Docker containers and checks API health.
//
// Usage:
//   node scripts/restore.js <backup.tar.gz> [--skip-health]
// Env overrides:
//   ZHISU_PG_CONTAINER  (default: note_postgres)
//   ZHISU_APP_CONTAINER (default: note_app)
//   DB_USER, DB_NAME    (default: notes_admin / antigravity_notes)
//   ZHISU_HEALTH_URL    (default: http://localhost:3000/api/health)

import fs from 'fs';
import os from 'os';
import path from 'path';
import crypto from 'crypto';
import { spawnSync } from 'child_process';
import { extractTarGz } from './lib/tar.js';

function parseArgs(argv) {
  const flags = {};
  const positional = [];
  for (const arg of argv) {
    if (arg === '--skip-health') flags.skipHealth = true;
    else if (arg === '--archive' || arg === '-f') {
      // handled below by taking the next positional as archive
    } else if (!arg.startsWith('--')) positional.push(arg);
  }
  return { flags, positional };
}

function sha256File(filePath) {
  const hash = crypto.createHash('sha256');
  const fd = fs.openSync(filePath, 'r');
  try {
    const buffer = Buffer.alloc(1024 * 1024);
    let bytesRead;
    while ((bytesRead = fs.readSync(fd, buffer, 0, buffer.length, null)) > 0) {
      hash.update(buffer.subarray(0, bytesRead));
    }
  } finally {
    fs.closeSync(fd);
  }
  return hash.digest('hex');
}

function fail(message) {
  console.error(`\n[恢复失败] ${message}`);
  process.exit(1);
}

const { flags, positional } = parseArgs(process.argv.slice(2));
const archiveArg = positional[0];
if (!archiveArg) {
  console.error('用法: node scripts/restore.js <backup.tar.gz> [--skip-health]');
  process.exit(1);
}
const archivePath = path.resolve(process.cwd(), archiveArg);
if (!fs.existsSync(archivePath)) {
  fail(`备份归档不存在: ${archivePath}`);
}

const pgContainer = process.env.ZHISU_PG_CONTAINER || 'note_postgres';
const appContainer = process.env.ZHISU_APP_CONTAINER || 'note_app';
const dbUser = process.env.DB_USER || 'notes_admin';
const dbName = process.env.DB_NAME || 'antigravity_notes';
const healthUrl = process.env.ZHISU_HEALTH_URL || 'http://localhost:3000/api/health';

if (!/^[A-Za-z0-9_]+$/.test(dbName) || !/^[A-Za-z0-9_]+$/.test(dbUser)) {
  fail('DB_NAME / DB_USER 仅允许字母、数字和下划线。');
}

function docker(args, { allowFailure = false } = {}) {
  const result = spawnSync('docker', args, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  if (result.error) {
    if (result.error.code === 'ENOENT') {
      throw new Error(
        '未找到 docker 命令。请先安装并启动 Docker Desktop / Docker Engine，并确保 docker 在 PATH 中。'
      );
    }
    throw result.error;
  }
  if (result.status !== 0 && !allowFailure) {
    const detail = (result.stderr || result.stdout || '').trim();
    throw new Error(`docker ${args.slice(0, 3).join(' ')} 执行失败 (exit ${result.status})${detail ? `: ${detail}` : ''}`);
  }
  return result;
}

function toForwardSlashes(p) {
  return p.replace(/\\/g, '/');
}

async function waitForHealthy(retries = 12, delayMs = 1000) {
  let lastError = '';
  for (let i = 0; i < retries; i++) {
    try {
      const res = await fetch(healthUrl, { signal: AbortSignal.timeout(2500) });
      const body = await res.json().catch(() => ({}));
      if (res.ok && body.status === 'healthy') {
        return body;
      }
      lastError = body.status ? `status=${body.status}` : `HTTP ${res.status}`;
    } catch (err) {
      lastError = err?.cause?.code || err?.message || String(err);
    }
    await new Promise((resolve) => setTimeout(resolve, delayMs));
  }
  throw new Error(`健康检查未通过 (${healthUrl}): ${lastError}`);
}

async function main() {
  console.log('=== 知序 (Zhisu) 企业知识库恢复 ===');
  console.log(`归档文件: ${archivePath}`);

  // 1. Checksum verification
  const shaPath = archivePath.endsWith('.tar.gz')
    ? archivePath.replace(/\.tar\.gz$/, '.sha256')
    : `${archivePath}.sha256`;
  if (fs.existsSync(shaPath)) {
    console.log('[1/5] 校验 SHA-256...');
    const expected = (fs.readFileSync(shaPath, 'utf8').trim().split(/\s+/)[0] || '').toLowerCase();
    const actual = sha256File(archivePath).toLowerCase();
    if (expected && expected !== actual) {
      fail(`SHA-256 校验不匹配!\n  期望: ${expected}\n  实际: ${actual}`);
    }
    console.log('校验通过。');
  } else {
    console.log('[1/5] 未找到同名 .sha256 文件，跳过校验。');
  }

  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zhisu-restore-'));
  try {
    console.log('[2/5] 解压归档...');
    const { extractedFiles } = extractTarGz(archivePath, tempDir);
    console.log(`已解压 ${extractedFiles} 个文件。`);

    const manifestPath = path.join(tempDir, 'manifest.json');
    if (fs.existsSync(manifestPath)) {
      try {
        const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
        console.log(`备份信息: ${manifest.system || 'Zhisu'} v${manifest.version || '?'} · ${manifest.backupDate || manifest.timestamp || '未知时间'}`);
      } catch {
        // non-critical manifest parse issue
      }
    }

    const dumpPath = path.join(tempDir, 'database.dump');
    if (!fs.existsSync(dumpPath)) {
      fail('归档中缺少 database.dump，无法恢复数据库。');
    }

    console.log('[3/5] 恢复 PostgreSQL 数据库...');
    docker(['cp', toForwardSlashes(dumpPath), `${pgContainer}:/tmp/zhisu_restore.dump`]);
    docker(
      [
        'exec',
        pgContainer,
        'psql',
        '-U',
        dbUser,
        '-d',
        'postgres',
        '-c',
        `SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = '${dbName}' AND pid <> pg_backend_pid();`,
      ],
      { allowFailure: true }
    );
    docker([
      'exec',
      pgContainer,
      'pg_restore',
      '-U',
      dbUser,
      '-d',
      dbName,
      '--clean',
      '--if-exists',
      '/tmp/zhisu_restore.dump',
    ]);
    docker(['exec', pgContainer, 'rm', '-f', '/tmp/zhisu_restore.dump'], { allowFailure: true });

    console.log('[4/5] 恢复附件存储目录...');
    const storageSrc = path.join(tempDir, 'storage');
    if (fs.existsSync(storageSrc)) {
      docker(
        [
          'exec',
          '-u',
          '0',
          appContainer,
          'sh',
          '-c',
          'rm -rf /app/data/storage/* /app/data/storage/.[!.]* 2>/dev/null || true',
        ],
        { allowFailure: true }
      );
      const children = fs.readdirSync(storageSrc);
      for (const child of children) {
        docker(['cp', toForwardSlashes(path.join(storageSrc, child)), `${appContainer}:/app/data/storage/`]);
      }
      docker(['exec', '-u', '0', appContainer, 'chown', '-R', 'node:node', '/app/data/storage'], {
        allowFailure: true,
      });
    } else {
      console.log('归档中未包含 storage 目录，跳过附件恢复。');
    }

    console.log('[5/5] 验证 API 健康状态...');
    if (flags.skipHealth) {
      console.log('已跳过健康检查 (--skip-health)。');
    } else {
      const health = await waitForHealthy();
      console.log(`API 健康检查通过: ${health.status} · 数据库 ${health.services?.database?.status || 'unknown'}`);
    }

    console.log('\n=== 恢复完成 ===');
  } finally {
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
}

main().catch((err) => fail(err?.message || String(err)));
