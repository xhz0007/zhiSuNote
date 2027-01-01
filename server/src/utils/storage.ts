import path from 'path';
import { config } from '../config';

/**
 * Convert any OS-specific separators to POSIX forward slashes.
 * Storage paths persisted in PostgreSQL must always use '/' so that the same
 * database can be moved between Windows, macOS and Linux hosts.
 */
export function toPosixPath(input: string): string {
  return String(input ?? '').replace(/\\/g, '/');
}

/**
 * Build a portable, storage-relative POSIX path such as `files/<hash>.png`.
 * Each segment is stripped of leading/trailing slashes so callers can pass
 * `path.join`-like fragments safely on every platform.
 */
export function buildStorageRelPath(...segments: string[]): string {
  return segments
    .map((segment) => toPosixPath(String(segment ?? '')).replace(/^\/+|\/+$/g, ''))
    .filter((segment) => segment.length > 0)
    .join('/');
}

/**
 * Resolve a storage-relative path (as stored in the database) to an absolute
 * path inside STORAGE_DIR. Handles legacy Windows-style rows containing `\`
 * and blocks directory traversal (`..`) or absolute paths escaping storage.
 */
export function resolveStoragePath(relPath: string): string {
  const baseDir = path.resolve(config.storage.dir);
  const normalized = toPosixPath(relPath).replace(/^\/+/, '');
  if (!normalized) {
    return baseDir;
  }

  const segments = normalized.split('/').filter((segment) => segment.length > 0);
  if (segments.some((segment) => segment === '.' || segment === '..')) {
    throw new Error(`Invalid storage path: ${relPath}`);
  }

  const fullPath = path.resolve(baseDir, ...segments);
  if (fullPath !== baseDir && !fullPath.startsWith(baseDir + path.sep)) {
    throw new Error(`Storage path escapes storage directory: ${relPath}`);
  }
  return fullPath;
}
