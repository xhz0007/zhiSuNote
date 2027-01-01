// scripts/lib/tar.js
// Zero-dependency ustar (.tar.gz) writer / reader used by the cross-platform
// backup & restore scripts. Works identically on Windows, macOS and Linux.

import fs from 'fs';
import path from 'path';
import zlib from 'zlib';

const BLOCK_SIZE = 512;

function padOctal(value, length) {
  // length includes the trailing NUL byte
  const digits = Math.max(0, Math.floor(value)).toString(8);
  return digits.padStart(length - 1, '0').slice(-(length - 1)) + '\0';
}

function splitUstarName(name) {
  if (Buffer.byteLength(name, 'utf8') <= 100) {
    return { base: name, prefix: '' };
  }
  // Try to split at a '/' so that both parts fit into ustar name/prefix fields
  const parts = name.split('/');
  for (let i = parts.length - 1; i > 0; i--) {
    const prefix = parts.slice(0, i).join('/');
    const base = parts.slice(i).join('/');
    if (Buffer.byteLength(base, 'utf8') <= 100 && Buffer.byteLength(prefix, 'utf8') <= 155) {
      return { base, prefix };
    }
  }
  throw new Error(`Path too long for ustar archive: ${name}`);
}

function buildHeader({ name, size, mode, mtimeMs, type }) {
  const { base, prefix } = splitUstarName(name);
  const header = Buffer.alloc(BLOCK_SIZE);

  header.write(base, 0, Math.min(100, Buffer.byteLength(base, 'utf8')), 'utf8');
  header.write(padOctal(mode & 0o7777, 8), 100, 8, 'ascii');
  header.write(padOctal(0, 8), 108, 8, 'ascii'); // uid
  header.write(padOctal(0, 8), 116, 8, 'ascii'); // gid
  header.write(padOctal(size, 12), 124, 12, 'ascii');
  header.write(padOctal(Math.floor((mtimeMs || Date.now()) / 1000), 12), 136, 12, 'ascii');

  header.write(type, 156, 1, 'ascii');
  header.write('ustar\0', 257, 6, 'ascii');
  header.write('00', 263, 2, 'ascii');
  header.write(prefix, 345, Math.min(155, Buffer.byteLength(prefix, 'utf8')), 'utf8');

  // Checksum: computed over the complete header with the checksum field as spaces
  header.fill(0x20, 148, 156);
  let sum = 0;
  for (let i = 0; i < BLOCK_SIZE; i++) sum += header[i];
  header.write(sum.toString(8).padStart(6, '0'), 148, 6, 'ascii');
  header[154] = 0;
  header[155] = 0x20;
  return header;
}

function padToBlock(buffer) {
  const remainder = buffer.length % BLOCK_SIZE;
  if (remainder === 0) return Buffer.alloc(0);
  return Buffer.alloc(BLOCK_SIZE - remainder);
}

function writeChunk(stream, buffer) {
  if (buffer.length === 0) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const onError = (err) => {
      stream.off('error', onError);
      reject(err);
    };
    stream.once('error', onError);
    // Awaiting the write callback applies natural backpressure on large payloads
    stream.write(buffer, () => {
      stream.off('error', onError);
      resolve();
    });
  });
}

function collectEntries(rootDir) {
  const entries = [];
  const walk = (dir, relDir) => {
    const children = fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name));
    for (const child of children) {
      const absPath = path.join(dir, child.name);
      const relPath = relDir ? `${relDir}/${child.name}` : child.name;
      const stat = fs.lstatSync(absPath);
      if (stat.isDirectory()) {
        entries.push({ type: 'dir', absPath, name: `${relPath}/`, stat });
        walk(absPath, relPath);
      } else if (stat.isFile()) {
        entries.push({ type: 'file', absPath, name: relPath, stat });
      }
      // Symlinks and special files are skipped intentionally (backup targets are plain files)
    }
  };
  walk(rootDir, '');
  return entries;
}

/**
 * Create a gzip-compressed ustar archive from a directory's contents.
 * @param {string} sourceDir
 * @param {string} outFile
 */
export async function createTarGz(sourceDir, outFile) {
  const entries = collectEntries(sourceDir);
  const gzip = zlib.createGzip({ level: 6 });
  const out = fs.createWriteStream(outFile);

  const done = new Promise((resolve, reject) => {
    out.on('finish', resolve);
    out.on('error', reject);
    gzip.on('error', reject);
  });
  gzip.pipe(out);

  for (const entry of entries) {
    if (entry.type === 'dir') {
      const header = buildHeader({
        name: entry.name,
        size: 0,
        mode: 0o755,
        mtimeMs: entry.stat.mtimeMs,
        type: '5',
      });
      await writeChunk(gzip, header);
    } else {
      const data = fs.readFileSync(entry.absPath);
      const header = buildHeader({
        name: entry.name,
        size: data.length,
        mode: 0o644,
        mtimeMs: entry.stat.mtimeMs,
        type: '0',
      });
      await writeChunk(gzip, header);
      await writeChunk(gzip, data);
      await writeChunk(gzip, padToBlock(data));
    }
  }

  // End-of-archive marker: two zero blocks
  await writeChunk(gzip, Buffer.alloc(BLOCK_SIZE * 2));
  gzip.end();
  await done;

  return { fileCount: entries.filter((entry) => entry.type === 'file').length };
}

function readString(buffer, offset, length) {
  const slice = buffer.subarray(offset, offset + length);
  const nullIndex = slice.indexOf(0);
  return slice.subarray(0, nullIndex === -1 ? slice.length : nullIndex).toString('utf8');
}

function isZeroBlock(buffer, offset) {
  for (let i = 0; i < BLOCK_SIZE; i++) {
    if (buffer[offset + i] !== 0) return false;
  }
  return true;
}

function safeTargetPath(destDir, entryName) {
  const normalized = entryName.replace(/\\/g, '/').replace(/^\.\/+/, '');
  if (!normalized || normalized.startsWith('/') || /^[A-Za-z]:/.test(normalized)) {
    throw new Error(`Refusing to extract absolute path from archive: ${entryName}`);
  }
  const segments = normalized.split('/').filter((segment) => segment.length > 0 && segment !== '.');
  if (segments.some((segment) => segment === '..')) {
    throw new Error(`Refusing to extract path traversal entry: ${entryName}`);
  }
  const target = path.resolve(destDir, ...segments);
  const base = path.resolve(destDir);
  if (target !== base && !target.startsWith(base + path.sep)) {
    throw new Error(`Refusing to extract entry outside destination: ${entryName}`);
  }
  return target;
}

/**
 * Extract a .tar.gz archive into destDir safely (rejects absolute paths and `..`).
 * @param {string} archiveFile
 * @param {string} destDir
 */
export function extractTarGz(archiveFile, destDir) {
  const tarBuffer = zlib.gunzipSync(fs.readFileSync(archiveFile));
  fs.mkdirSync(destDir, { recursive: true });

  let offset = 0;
  let pendingLongName = null;
  let extractedFiles = 0;

  while (offset + BLOCK_SIZE <= tarBuffer.length) {
    if (isZeroBlock(tarBuffer, offset)) {
      offset += BLOCK_SIZE;
      continue;
    }

    const header = tarBuffer.subarray(offset, offset + BLOCK_SIZE);
    const storedChecksum = parseInt(readString(header, 148, 8).trim() || '0', 8);
    let computedChecksum = 0;
    for (let i = 0; i < BLOCK_SIZE; i++) {
      computedChecksum += i >= 148 && i < 156 ? 0x20 : header[i];
    }
    if (storedChecksum !== computedChecksum) {
      throw new Error(`Corrupted tar header at offset ${offset} (checksum mismatch)`);
    }

    const rawName = readString(header, 0, 100);
    const prefix = readString(header, 345, 155);
    let name = prefix ? `${prefix}/${rawName}` : rawName;
    if (pendingLongName) {
      name = pendingLongName;
      pendingLongName = null;
    }

    const size = parseInt(readString(header, 124, 12).trim() || '0', 8);
    const mode = parseInt(readString(header, 100, 8).trim() || '644', 8);
    const mtime = parseInt(readString(header, 136, 12).trim() || '0', 8);
    const type = String.fromCharCode(header[156] || 0x30);

    const dataStart = offset + BLOCK_SIZE;
    const dataEnd = dataStart + size;
    if (dataEnd > tarBuffer.length) {
      throw new Error(`Truncated archive entry: ${name}`);
    }
    const data = tarBuffer.subarray(dataStart, dataEnd);
    offset = dataStart + Math.ceil(size / BLOCK_SIZE) * BLOCK_SIZE;

    if (type === 'L') {
      // GNU long name extension
      pendingLongName = data.toString('utf8').replace(/\0+$/, '');
      continue;
    }
    if (type === 'x' || type === 'g' || type === 'K') {
      // PAX extended headers / GNU long link are metadata only
      continue;
    }

    if (type === '5') {
      const target = safeTargetPath(destDir, name);
      fs.mkdirSync(target, { recursive: true });
      continue;
    }

    if (type === '0' || type === '\0') {
      const target = safeTargetPath(destDir, name);
      fs.mkdirSync(path.dirname(target), { recursive: true });
      fs.writeFileSync(target, data, { mode: (mode & 0o777) || 0o644 });
      if (mtime > 0) {
        try {
          const date = new Date(mtime * 1000);
          fs.utimesSync(target, date, date);
        } catch {
          // best effort: timestamp preservation is not critical
        }
      }
      extractedFiles += 1;
    }
    // Other entry types (symlinks, devices) are ignored for safety
  }

  return { extractedFiles };
}
