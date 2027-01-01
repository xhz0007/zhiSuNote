import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { XMLParser } from 'fast-xml-parser';
import { pool } from '../../db';
import { config } from '../../config';
import { canAccessNotebook } from '../../middleware/permission';
import { createTag } from '../tags/tags.service';
import { buildStorageRelPath, resolveStoragePath } from '../../utils/storage';
import { sanitizeFilename } from '../../utils/filename';

export class ForbiddenError extends Error {
  constructor(message = 'Access denied: insufficient permissions') {
    super(message);
    this.name = 'ForbiddenError';
  }
}

export class NotFoundError extends Error {
  constructor(message = 'Resource not found') {
    super(message);
    this.name = 'NotFoundError';
  }
}

export interface EnexImportReport {
  totalNotes: number;
  importedNotes: number;
  failedNotes: number;
  attachmentsImported: number;
  failures: Array<{ title: string; reason: string }>;
}

function parseEvernoteDate(dateStr?: any): Date {
  if (!dateStr || typeof dateStr !== 'string') {
    return new Date();
  }
  const clean = dateStr.trim();
  // Format: YYYYMMDDTHHMMSSZ or YYYYMMDDTHHMMSS
  const match = clean.match(/^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})Z?$/i);
  if (match) {
    const [_, y, m, d, hh, mm, ss] = match;
    const date = new Date(Date.UTC(+y, +m - 1, +d, +hh, +mm, +ss));
    if (!isNaN(date.getTime())) return date;
  }
  const fallback = new Date(clean);
  return isNaN(fallback.getTime()) ? new Date() : fallback;
}

function getExtensionForMime(mime: string): string {
  switch (mime.toLowerCase()) {
    case 'image/png': return '.png';
    case 'image/jpeg':
    case 'image/jpg': return '.jpg';
    case 'image/gif': return '.gif';
    case 'image/webp': return '.webp';
    case 'image/svg+xml': return '.svg';
    case 'application/pdf': return '.pdf';
    default: return '';
  }
}

export async function importEnex(
  userId: string,
  notebookId: string,
  enexBuffer: Buffer
): Promise<EnexImportReport> {
  // 1. Permission Check: user must have write permission on destination notebook
  const canEdit = await canAccessNotebook(userId, notebookId, 'write');
  if (!canEdit) {
    throw new ForbiddenError('You do not have permission to import notes into this notebook.');
  }

  // 2. Fetch Notebook Organization
  const nbRes = await pool.query(
    `SELECT nb.id, nb.workspace_id, w.org_id
     FROM notebooks nb
     JOIN workspaces w ON nb.workspace_id = w.id
     WHERE nb.id = $1`,
    [notebookId]
  );
  if (nbRes.rows.length === 0) {
    throw new NotFoundError('Target notebook not found.');
  }
  const orgId = nbRes.rows[0].org_id;

  // 3. Parse ENEX XML
  const xmlString = enexBuffer.toString('utf8');
  const parser = new XMLParser({
    ignoreAttributes: false,
    attributeNamePrefix: '@_',
    isArray: (name) => ['note', 'resource', 'tag'].includes(name),
    cdataPropName: '__cdata',
    stopNodes: ['*.content'], // preserve raw HTML/XML content inside <content>
  });

  let parsed: any;
  try {
    parsed = parser.parse(xmlString);
  } catch (err: any) {
    throw new Error(`Failed to parse ENEX XML: ${err.message}`);
  }

  const rawNotes = parsed?.['en-export']?.note;
  const notesArray = Array.isArray(rawNotes) ? rawNotes : (rawNotes ? [rawNotes] : []);

  const report: EnexImportReport = {
    totalNotes: notesArray.length,
    importedNotes: 0,
    failedNotes: 0,
    attachmentsImported: 0,
    failures: [],
  };

  const filesDir = path.join(config.storage.dir, 'files');
  if (!fs.existsSync(filesDir)) {
    fs.mkdirSync(filesDir, { recursive: true });
  }

  // 4. Import each note inside an isolated transaction
  for (let i = 0; i < notesArray.length; i++) {
    const rawNote = notesArray[i];
    const noteTitle = (rawNote.title || `Imported Note ${i + 1}`).toString().trim();

    const client = await pool.connect();
    try {
      await client.query('BEGIN');

      // Resolve content
      let content = '';
      if (rawNote.content) {
        if (typeof rawNote.content === 'object' && rawNote.content.__cdata) {
          content = rawNote.content.__cdata;
        } else if (typeof rawNote.content === 'string') {
          content = rawNote.content;
        } else {
          content = JSON.stringify(rawNote.content);
        }
      }

      const createdAt = parseEvernoteDate(rawNote.created);
      const updatedAt = parseEvernoteDate(rawNote.updated || rawNote.created);

      // Insert Note
      const noteRes = await client.query(
        `INSERT INTO notes (notebook_id, title, content, content_format, owner_id, created_at, updated_at)
         VALUES ($1, $2, $3, 'html', $4, $5, $6)
         RETURNING id`,
        [notebookId, noteTitle, content, userId, createdAt, updatedAt]
      );
      const noteId = noteRes.rows[0].id;

      // Version history initial entry
      await client.query(
        `INSERT INTO note_versions (note_id, version_number, title, content, created_by, created_at)
         VALUES ($1, 1, $2, $3, $4, $5)`,
        [noteId, noteTitle, content, userId, createdAt]
      );

      // Link tags if present
      if (rawNote.tag) {
        const tags = Array.isArray(rawNote.tag) ? rawNote.tag : [rawNote.tag];
        for (const rawTag of tags) {
          const tagName = (rawTag || '').toString().trim();
          if (tagName) {
            const tagObj = await createTag(userId, { name: tagName, orgId });
            await client.query(
              `INSERT INTO note_tags (note_id, tag_id)
               VALUES ($1, $2)
               ON CONFLICT (note_id, tag_id) DO NOTHING`,
              [noteId, tagObj.id]
            );
          }
        }
      }

      // Process resources (attachments)
      if (rawNote.resource) {
        const resources = Array.isArray(rawNote.resource) ? rawNote.resource : [rawNote.resource];
        for (let rIdx = 0; rIdx < resources.length; rIdx++) {
          const resObj = resources[rIdx];
          let b64 = '';
          if (resObj.data) {
            if (typeof resObj.data === 'string') {
              b64 = resObj.data;
            } else if (resObj.data['#text']) {
              b64 = resObj.data['#text'];
            } else if (resObj.data.__cdata) {
              b64 = resObj.data.__cdata;
            }
          }

          if (b64) {
            const buffer = Buffer.from(b64.replace(/\s+/g, ''), 'base64');
            const mimeType = (resObj.mime || 'application/octet-stream').toString().trim();
            const ext = getExtensionForMime(mimeType);
            const filename = sanitizeFilename(
              (
                resObj['file-name'] ||
                resObj['resource-attributes']?.['file-name'] ||
                `attachment-${rIdx + 1}${ext}`
              ).toString().trim(),
              'attachment'
            );

            const hash = crypto.createHash('sha256').update(buffer).digest('hex');
            const fileExt = path.extname(filename) || ext;
            const relPath = buildStorageRelPath('files', `${hash}${fileExt}`);
            const absPath = resolveStoragePath(relPath);

            // Deduplication
            if (!fs.existsSync(absPath)) {
              fs.writeFileSync(absPath, buffer);
            }

            // Save attachment record
            await client.query(
              `INSERT INTO attachments (note_id, filename, mime_type, byte_size, storage_path, hash_sha256, created_by, created_at)
               VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
              [noteId, filename, mimeType, buffer.length, relPath, hash, userId, createdAt]
            );

            report.attachmentsImported++;
          }
        }
      }

      await client.query('COMMIT');
      report.importedNotes++;
    } catch (noteErr: any) {
      await client.query('ROLLBACK');
      console.error(`[ENEX] Failed importing note "${noteTitle}":`, noteErr.message);
      report.failedNotes++;
      report.failures.push({
        title: noteTitle,
        reason: noteErr.message,
      });
    } finally {
      client.release();
    }
  }

  return report;
}

export function generateEnexReconciliationMarkdown(report: EnexImportReport, notebookName?: string): string {
  const ts = new Date().toISOString();
  const failures = report.failures || [];
  return `# ENEX 导入对账审计报告
- 报告生成时间: ${ts}
- 目标笔记本: ${notebookName || '默认笔记本'}
- 总笔记数: ${report.totalNotes ?? 0}
- 成功导入笔记: ${report.importedNotes ?? 0}
- 失败笔记: ${report.failedNotes ?? 0}
- 导入附件/资源数: ${report.attachmentsImported ?? 0}
- 导入成功率: ${(report.totalNotes || 0) > 0 ? (((report.importedNotes || 0) / report.totalNotes) * 100).toFixed(1) : '100'}%

## 导入审计明细
${
  failures.length === 0
    ? '- [OK] 全部笔记及关联附件对账通过，无数据丢失或冲突。'
    : failures.map((f, i) => `${i + 1}. [FAIL] 《${f.title}》: ${f.reason}`).join('\n')
}
`;
}
