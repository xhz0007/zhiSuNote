import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { pool } from '../../db';
import { config } from '../../config';
import { canAccessNote } from '../../middleware/permission';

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

export async function uploadAttachment(
  userId: string,
  noteId: string,
  file: Express.Multer.File
) {
  // 1. Strict Permission Check: user must have write permission on the note
  const canEdit = await canAccessNote(userId, noteId, 'write');
  if (!canEdit) {
    throw new ForbiddenError('You do not have permission to add attachments to this note.');
  }

  // 2. Compute SHA-256 hash
  const hash = crypto.createHash('sha256').update(file.buffer).digest('hex');

  // 3. Storage path computation with SHA-256 deduplication
  const filesDir = path.join(config.storage.dir, 'files');
  if (!fs.existsSync(filesDir)) {
    fs.mkdirSync(filesDir, { recursive: true });
  }

  const extension = path.extname(file.originalname) || '';
  const relPath = path.join('files', `${hash}${extension}`);
  const absolutePath = path.join(config.storage.dir, relPath);

  // Check if file already exists on disk (Deduplication)
  let isDeduplicated = false;
  if (fs.existsSync(absolutePath)) {
    isDeduplicated = true;
    console.log(`[Storage] Deduplicated file hit for hash ${hash}`);
  } else {
    // Write file to disk
    fs.writeFileSync(absolutePath, file.buffer);
    console.log(`[Storage] Stored new file at ${absolutePath}`);
  }

  // 4. Save metadata in PostgreSQL
  const { rows } = await pool.query(
    `INSERT INTO attachments (note_id, filename, mime_type, byte_size, storage_path, hash_sha256, created_by)
     VALUES ($1, $2, $3, $4, $5, $6, $7)
     RETURNING id, note_id, filename, mime_type, byte_size, storage_path, hash_sha256, created_by, created_at`,
    [
      noteId,
      file.originalname,
      file.mimetype || 'application/octet-stream',
      file.size,
      relPath,
      hash,
      userId,
    ]
  );

  return {
    attachment: rows[0],
    deduplicated: isDeduplicated,
  };
}

export async function getAttachmentMetadata(attachmentId: string) {
  const { rows } = await pool.query(
    `SELECT id, note_id, filename, mime_type, byte_size, storage_path, hash_sha256, created_by, created_at
     FROM attachments
     WHERE id = $1`,
    [attachmentId]
  );

  if (rows.length === 0) {
    throw new NotFoundError('Attachment not found.');
  }

  return rows[0];
}

export async function getAttachmentFileForDownload(userId: string, attachmentId: string) {
  // 1. Fetch metadata
  const attachment = await getAttachmentMetadata(attachmentId);

  // 2. Strict Permission Check: user must have read permission on the note
  const canRead = await canAccessNote(userId, attachment.note_id, 'read');
  if (!canRead) {
    throw new ForbiddenError('You do not have permission to access this attachment.');
  }

  // 3. Check download limits if configured
  if (attachment.max_downloads !== null && attachment.download_count >= attachment.max_downloads) {
    throw new ForbiddenError('Download limit reached for this attachment.');
  }

  // 4. Resolve file path on disk
  const absolutePath = path.join(config.storage.dir, attachment.storage_path);
  if (!fs.existsSync(absolutePath)) {
    throw new NotFoundError('Attachment file missing on server disk.');
  }

  // 5. Increment download count in DB
  await pool.query(
    'UPDATE attachments SET download_count = download_count + 1 WHERE id = $1',
    [attachmentId]
  );
  attachment.download_count += 1;

  return {
    attachment,
    filePath: absolutePath,
  };
}

export async function listNoteAttachments(userId: string, noteId: string) {
  const canRead = await canAccessNote(userId, noteId, 'read');
  if (!canRead) {
    throw new ForbiddenError('You do not have permission to view attachments for this note.');
  }

  const { rows } = await pool.query(
    `SELECT id, note_id, filename, mime_type, byte_size, hash_sha256, download_count, max_downloads, created_at
     FROM attachments
     WHERE note_id = $1
     ORDER BY created_at ASC`,
    [noteId]
  );

  return rows;
}

export async function deleteAttachment(userId: string, attachmentId: string) {
  // 1. Fetch metadata
  const attachment = await getAttachmentMetadata(attachmentId);

  // 2. Strict Permission Check: requires write permission on note
  const canEdit = await canAccessNote(userId, attachment.note_id, 'write');
  if (!canEdit) {
    throw new ForbiddenError('You do not have permission to delete this attachment.');
  }

  // 3. Delete DB record
  await pool.query('DELETE FROM attachments WHERE id = $1', [attachmentId]);

  // 4. Check if other attachments reference the same physical file (Deduplication safety)
  const refRes = await pool.query(
    'SELECT COUNT(id) as count FROM attachments WHERE storage_path = $1',
    [attachment.storage_path]
  );
  const remainingCount = parseInt(refRes.rows[0]?.count || '0', 10);

  let physicalFileRemoved = false;
  if (remainingCount === 0) {
    const absolutePath = path.join(config.storage.dir, attachment.storage_path);
    if (fs.existsSync(absolutePath)) {
      try {
        fs.unlinkSync(absolutePath);
        physicalFileRemoved = true;
        console.log(`[Storage] Unlinked physical file at ${absolutePath} (zero references)`);
      } catch (err) {
        console.warn(`[Storage] Failed to unlink file ${absolutePath}:`, err);
      }
    }
  } else {
    console.log(`[Storage] Retaining physical file ${attachment.storage_path} (${remainingCount} references remain)`);
  }

  return {
    message: 'Attachment deleted successfully',
    id: attachmentId,
    physicalFileRemoved,
  };
}
