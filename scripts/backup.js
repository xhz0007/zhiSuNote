#!/usr/bin/env node
// scripts/backup.js
// Cross-platform (Windows / macOS / Linux) backup for Zhisu (知序):
//   - PostgreSQL dump (custom format) via Docker
//   - Physical attachment storage archive via Docker
//   - Manifest with version/timestamp metadata
//   - Single .tar.gz archive + .sha256 checksum
//
// Usage:
//   node scripts/backup.js [--out <dir>]        (default: ./backups)
// Env overrides:
//   ZHISU_PG_CONTAINER  (default: note_postgres)
//   ZHISU_APP_CONTAINER (default: note_app)
//   DB_USER, DB_NAME    (default: notes_admin / antigravity_notes)

import fs from 'fs';
import os from 'os';
import path from 'path';
import crypto from 'crypto';
import { spawnSync } from 'child_process';
import { fileURLToPath } from 'url';
import { createTarGz } from './lib/tar.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

function readVersion() {
  try {
    return JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8')).version || '0.0.0';
  } catch {
    return '0.0.0';
  }
}

function parseArgs(argv) {
  const flags = {};
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--out' || arg === '-o') {
      flags.out = argv[i + 1];
      i++;
    } else if (arg.startsWith('--out=')) {
      flags.out = arg.slice('--out='.length);
    }
  }
  return flags;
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
  console.error(`\n[备份失败] ${message}`);
  process.exit(1);
}

const flags = parseArgs(process.argv.slice(2));
const outputDir = path.resolve(process.cwd(), flags.out || 'backups');
const pgContainer = process.env.ZHISU_PG_CONTAINER || 'note_postgres';
const appContainer = process.env.ZHISU_APP_CONTAINER || 'note_app';
const dbUser = process.env.DB_USER || 'notes_admin';
const dbName = process.env.DB_NAME || 'antigravity_notes';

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

function timestampNow() {
  const now = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  return `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}_${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}`;
}

async function main() {
  const timestamp = timestampNow();
  const backupName = `zhisu_backup_${timestamp}`;
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zhisu-backup-'));

  console.log('=== 知序 (Zhisu) 企业知识库备份 ===');
  console.log(`平台: ${process.platform}/${process.arch} | 时间戳: ${timestamp}`);
  console.log(`输出目录: ${outputDir}`);

  try {
    fs.mkdirSync(outputDir, { recursive: true });

    console.log('[1/5] 导出 PostgreSQL 数据库 (custom format)...');
    docker([
      'exec',
      pgContainer,
      'pg_dump',
      '-U',
      dbUser,
      '-d',
      dbName,
      '--format=custom',
      '-f',
      '/tmp/zhisu_db.dump',
    ]);
    docker(['cp', `${pgContainer}:/tmp/zhisu_db.dump`, path.join(tempDir, 'database.dump')]);
    docker(['exec', pgContainer, 'rm', '-f', '/tmp/zhisu_db.dump'], { allowFailure: true });

    console.log('[2/5] 复制附件存储目录...');
    const storageDest = path.join(tempDir, 'storage');
    docker(['cp', `${appContainer}:/app/data/storage`, storageDest]);
    if (!fs.existsSync(storageDest)) {
      fs.mkdirSync(storageDest, { recursive: true });
    }

    console.log('[3/5] 生成备份清单 manifest.json...');
    const manifest = {
      system: 'Zhisu Knowledge Base (知序)',
      version: readVersion(),
      timestamp,
      backupDate: new Date().toISOString(),
      archiveFormat: 'tar.gz',
      database: { name: dbName, user: dbUser, format: 'pg_dump-custom' },
      containers: { postgres: pgContainer, app: appContainer },
      platform: `${process.platform}-${process.arch}`,
    };
    fs.writeFileSync(path.join(tempDir, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n', 'utf8');

    console.log('[4/5] 打包为 .tar.gz 压缩归档...');
    const archivePath = path.join(outputDir, `${backupName}.tar.gz`);
    const { fileCount } = await createTarGz(tempDir, archivePath);

    console.log('[5/5] 计算 SHA-256 校验和...');
    const sha256 = sha256File(archivePath);
    const shaPath = path.join(outputDir, `${backupName}.sha256`);
    fs.writeFileSync(shaPath, `${sha256}\n`, 'utf8');

    const sizeBytes = fs.statSync(archivePath).size;
    console.log('\n=== 备份完成 ===');
    console.log(`归档文件: ${archivePath} (${fileCount} 个文件, ${sizeBytes} 字节)`);
    console.log(`校验文件: ${shaPath}`);
    console.log(`SHA-256 : ${sha256}`);
    console.log(`恢复命令: node scripts/restore.js "${archivePath}"`);
  } finally {
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
}

main().catch((err) => fail(err?.message || String(err)));
