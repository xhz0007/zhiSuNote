import fs from 'fs';
import path from 'path';
import { pool } from '../../db';
import { config } from '../../config';
import { canAccessNote } from '../../middleware/permission';
import { createZipArchive, ZipEntry } from '../../utils/zip';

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

function sanitizeFilename(title: string): string {
  const sanitized = title.replace(/[<>:"/\\|?*\x00-\x1f]/g, '_').trim();
  return sanitized || 'untitled_note';
}

async function getNoteDetails(userId: string, noteId: string) {
  const allowed = await canAccessNote(userId, noteId, 'read');
  if (!allowed) {
    throw new ForbiddenError('You do not have permission to export this note.');
  }

  const noteRes = await pool.query(
    `SELECT n.id, n.notebook_id, n.title, n.content, n.content_format, n.owner_id,
            n.is_trashed, n.created_at, n.updated_at, u.display_name as owner_name
     FROM notes n
     JOIN users u ON n.owner_id = u.id
     WHERE n.id = $1`,
    [noteId]
  );

  if (noteRes.rows.length === 0) {
    throw new NotFoundError('Note not found.');
  }

  const note = noteRes.rows[0];

  const tagsRes = await pool.query(
    `SELECT t.name FROM note_tags nt
     JOIN tags t ON nt.tag_id = t.id
     WHERE nt.note_id = $1
     ORDER BY t.name ASC`,
    [noteId]
  );
  const tags: string[] = tagsRes.rows.map((r) => r.name);

  const attRes = await pool.query(
    `SELECT id, filename, mime_type, byte_size, storage_path, hash_sha256, created_at
     FROM attachments
     WHERE note_id = $1
     ORDER BY created_at ASC`,
    [noteId]
  );
  const attachments = attRes.rows;

  return { note, tags, attachments };
}

export async function exportNoteMarkdown(userId: string, noteId: string): Promise<{ filename: string; content: string }> {
  const { note, tags } = await getNoteDetails(userId, noteId);
  const safeTitle = sanitizeFilename(note.title);

  const frontmatter = [
    '---',
    `title: ${JSON.stringify(note.title)}`,
    `created_at: ${note.created_at.toISOString()}`,
    `updated_at: ${note.updated_at.toISOString()}`,
    `tags: [${tags.map((t) => JSON.stringify(t)).join(', ')}]`,
    '---',
    '',
    `# ${note.title}`,
    '',
    note.content,
  ].join('\n');

  return {
    filename: `${safeTitle}.md`,
    content: frontmatter,
  };
}

export async function exportNoteZip(userId: string, noteId: string): Promise<{ filename: string; buffer: Buffer }> {
  const { note, tags, attachments } = await getNoteDetails(userId, noteId);
  const safeTitle = sanitizeFilename(note.title);

  const mdLines = [
    '---',
    `title: ${JSON.stringify(note.title)}`,
    `created_at: ${note.created_at.toISOString()}`,
    `updated_at: ${note.updated_at.toISOString()}`,
    `tags: [${tags.map((t) => JSON.stringify(t)).join(', ')}]`,
    '---',
    '',
    `# ${note.title}`,
    '',
    note.content,
  ];

  if (attachments.length > 0) {
    mdLines.push('', '## Attachments');
    for (const att of attachments) {
      mdLines.push(`- [${att.filename}](attachments/${encodeURIComponent(att.filename)})`);
    }
  }

  const entries: ZipEntry[] = [
    {
      name: `${safeTitle}.md`,
      data: mdLines.join('\n'),
      mtime: note.updated_at,
    },
  ];

  for (const att of attachments) {
    const absPath = path.join(config.storage.dir, att.storage_path);
    if (fs.existsSync(absPath)) {
      const fileBuffer = fs.readFileSync(absPath);
      entries.push({
        name: `attachments/${att.filename}`,
        data: fileBuffer,
        mtime: att.created_at,
      });
    }
  }

  const zipBuffer = createZipArchive(entries);
  return {
    filename: `${safeTitle}.zip`,
    buffer: zipBuffer,
  };
}
