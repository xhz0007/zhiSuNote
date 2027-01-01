import fs from 'fs';
import { pool } from '../../db';
import { canAccessNote, canAccessNotebook, isUserAdminForNote } from '../../middleware/permission';
import { createZipArchive, ZipEntry } from '../../utils/zip';
import { sanitizeFilename } from '../../utils/filename';
import { resolveStoragePath } from '../../utils/storage';
import { recordDownloadLog, recordSystemAuditLog } from '../admin/audit.service';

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

/**
 * Ensure ZIP entry names stay unique even on case-insensitive filesystems
 * (Windows / default macOS), which otherwise silently merge or overwrite
 * entries such as "Spec.md" and "spec.md".
 */
function uniqueEntryName(desired: string, used: Set<string>): string {
  const key = desired.toLowerCase();
  if (!used.has(key)) {
    used.add(key);
    return desired;
  }

  const slashIndex = desired.lastIndexOf('/');
  const dir = slashIndex >= 0 ? desired.slice(0, slashIndex + 1) : '';
  const baseName = slashIndex >= 0 ? desired.slice(slashIndex + 1) : desired;
  const dotIndex = baseName.lastIndexOf('.');
  const stem = dotIndex > 0 ? baseName.slice(0, dotIndex) : baseName;
  const ext = dotIndex > 0 ? baseName.slice(dotIndex) : '';

  let counter = 2;
  let candidate = `${dir}${stem} (${counter})${ext}`;
  while (used.has(candidate.toLowerCase())) {
    counter += 1;
    candidate = `${dir}${stem} (${counter})${ext}`;
  }
  used.add(candidate.toLowerCase());
  return candidate;
}

function safeExportTitle(title: string): string {
  return sanitizeFilename(title, 'untitled_note');
}

async function getNoteDetails(
  userId: string,
  noteId: string,
  format: 'markdown' | 'zip',
  clientInfo?: { ip?: string; userEmail?: string; userName?: string }
) {
  const allowed = await canAccessNote(userId, noteId, 'read');
  if (!allowed) {
    throw new ForbiddenError('You do not have permission to export this note.');
  }

  const noteRes = await pool.query(
    `SELECT n.id, n.notebook_id, n.title, n.content, n.content_format, n.owner_id,
            n.is_trashed, n.created_at, n.updated_at,
            coalesce(n.allow_download, true) as allow_download,
            n.max_downloads, n.download_count,
            u.display_name as owner_name
     FROM notes n
     JOIN users u ON n.owner_id = u.id
     WHERE n.id = $1`,
    [noteId]
  );

  if (noteRes.rows.length === 0) {
    throw new NotFoundError('Note not found.');
  }

  const note = noteRes.rows[0];
  const isAdmin = await isUserAdminForNote(userId, noteId);

  // 1. Check if download is disabled by administrator
  if (!note.allow_download && !isAdmin) {
    await recordDownloadLog({
      userId,
      userEmail: clientInfo?.userEmail,
      userName: clientInfo?.userName,
      noteId: note.id,
      resourceType: format === 'zip' ? 'note_zip' : 'note_markdown',
      resourceName: `${note.title}.${format === 'zip' ? 'zip' : 'md'}`,
      byteSize: 0,
      ipAddress: clientInfo?.ip,
      status: 'permission_denied',
      reason: '管理员已禁用该笔记的导出下载权限',
    });
    await recordSystemAuditLog({
      userId,
      userEmail: clientInfo?.userEmail,
      userName: clientInfo?.userName,
      action: 'DOWNLOAD_BLOCKED',
      targetType: 'note',
      targetId: note.id,
      details: { reason: 'allow_download_false', noteTitle: note.title, format },
      ipAddress: clientInfo?.ip,
    });
    throw new ForbiddenError('该笔记导出下载功能已被管理员关闭 (Note download disabled by administrator)');
  }

  // 2. Check download limits if configured
  if (note.max_downloads !== null && note.download_count >= note.max_downloads && !isAdmin) {
    await recordDownloadLog({
      userId,
      userEmail: clientInfo?.userEmail,
      userName: clientInfo?.userName,
      noteId: note.id,
      resourceType: format === 'zip' ? 'note_zip' : 'note_markdown',
      resourceName: `${note.title}.${format === 'zip' ? 'zip' : 'md'}`,
      byteSize: 0,
      ipAddress: clientInfo?.ip,
      status: 'limit_exceeded',
      reason: `已达到最大下载导出次数限制 (${note.max_downloads} 次)`,
    });
    await recordSystemAuditLog({
      userId,
      userEmail: clientInfo?.userEmail,
      userName: clientInfo?.userName,
      action: 'DOWNLOAD_BLOCKED',
      targetType: 'note',
      targetId: note.id,
      details: {
        reason: 'max_downloads_exceeded',
        maxDownloads: note.max_downloads,
        currentCount: note.download_count,
      },
      ipAddress: clientInfo?.ip,
    });
    throw new ForbiddenError(`该笔记已达到最大导出下载次数限制 (${note.max_downloads} 次)`);
  }

  // 3. Increment note download count
  await pool.query('UPDATE notes SET download_count = download_count + 1 WHERE id = $1', [note.id]);
  note.download_count += 1;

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

export async function exportNoteMarkdown(
  userId: string,
  noteId: string,
  clientInfo?: { ip?: string; userEmail?: string; userName?: string }
): Promise<{ filename: string; content: string }> {
  const { note, tags } = await getNoteDetails(userId, noteId, 'markdown', clientInfo);
  const safeTitle = safeExportTitle(note.title);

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

  // Record successful download log
  await recordDownloadLog({
    userId,
    userEmail: clientInfo?.userEmail,
    userName: clientInfo?.userName,
    noteId: note.id,
    resourceType: 'note_markdown',
    resourceName: `${safeTitle}.md`,
    byteSize: Buffer.byteLength(frontmatter, 'utf8'),
    ipAddress: clientInfo?.ip,
    status: 'success',
  });

  return {
    filename: `${safeTitle}.md`,
    content: frontmatter,
  };
}

export async function exportNoteZip(
  userId: string,
  noteId: string,
  clientInfo?: { ip?: string; userEmail?: string; userName?: string }
): Promise<{ filename: string; buffer: Buffer }> {
  const { note, tags, attachments } = await getNoteDetails(userId, noteId, 'zip', clientInfo);
  const safeTitle = safeExportTitle(note.title);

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

  const usedEntryNames = new Set<string>();
  const noteEntryName = uniqueEntryName(`${safeTitle}.md`, usedEntryNames);
  const attachmentEntries: { entryName: string; fullPath: string }[] = [];

  for (const att of attachments) {
    try {
      const fullPath = resolveStoragePath(att.storage_path);
      if (fs.existsSync(fullPath)) {
        const entryName = uniqueEntryName(
          `attachments/${sanitizeFilename(att.filename, 'attachment')}`,
          usedEntryNames
        );
        attachmentEntries.push({ entryName, fullPath });
      }
    } catch (err: any) {
      console.warn(`[Export] Skipping attachment ${att.id}: ${err.message}`);
    }
  }

  if (attachmentEntries.length > 0) {
    mdLines.push('', '## Attachments');
    for (const attEntry of attachmentEntries) {
      mdLines.push(`- [${attEntry.entryName.split('/').pop()}](${attEntry.entryName})`);
    }
  }

  const entries: ZipEntry[] = [
    {
      name: noteEntryName,
      data: Buffer.from(mdLines.join('\n'), 'utf8'),
    },
  ];

  for (const attEntry of attachmentEntries) {
    entries.push({
      name: attEntry.entryName,
      data: fs.readFileSync(attEntry.fullPath),
    });
  }

  const zipBuffer = createZipArchive(entries);

  // Record successful download log
  await recordDownloadLog({
    userId,
    userEmail: clientInfo?.userEmail,
    userName: clientInfo?.userName,
    noteId: note.id,
    resourceType: 'note_zip',
    resourceName: `${safeTitle}.zip`,
    byteSize: zipBuffer.length,
    ipAddress: clientInfo?.ip,
    status: 'success',
  });

  return {
    filename: `${safeTitle}.zip`,
    buffer: zipBuffer,
  };
}

export async function exportNotebookZip(
  userId: string,
  notebookId: string,
  clientInfo?: { ip?: string; userEmail?: string; userName?: string }
) {
  const allowed = await canAccessNotebook(userId, notebookId, 'read');
  if (!allowed) {
    throw new ForbiddenError('You do not have permission to export this notebook.');
  }

  const nbRes = await pool.query('SELECT id, name FROM notebooks WHERE id = $1', [notebookId]);
  if (nbRes.rows.length === 0) {
    throw new NotFoundError('Notebook not found.');
  }
  const notebook = nbRes.rows[0];
  const safeNbName = safeExportTitle(notebook.name);

  // Fetch all non-trashed notes in notebook
  const notesRes = await pool.query(
    `SELECT n.id, n.title, n.content, n.content_format, n.created_at, n.updated_at,
            coalesce(n.allow_download, true) as allow_download
     FROM notes n
     WHERE n.notebook_id = $1 AND n.is_trashed = false
     ORDER BY n.created_at ASC`,
    [notebookId]
  );

  const entries: ZipEntry[] = [];
  const usedEntryNames = new Set<string>();

  for (const note of notesRes.rows) {
    if (!note.allow_download) continue; // skip notes disabled by admin policy

    const safeTitle = safeExportTitle(note.title);
    const noteEntryName = uniqueEntryName(`${safeTitle}.md`, usedEntryNames);
    const noteFolder = uniqueEntryName(`attachments/${safeTitle}`, usedEntryNames);

    // Tags
    const tagsRes = await pool.query(
      `SELECT t.name FROM tags t
       JOIN note_tags nt ON t.id = nt.tag_id
       WHERE nt.note_id = $1`,
      [note.id]
    );
    const tags = tagsRes.rows.map((r: any) => r.name);

    // Attachments
    const attRes = await pool.query(
      `SELECT id, filename, byte_size, mime_type, storage_path, allow_download
       FROM attachments
       WHERE note_id = $1`,
      [note.id]
    );
    const attachments = attRes.rows.filter((a: any) => a.allow_download !== false);

    const mdLines = [
      '---',
      `title: "${note.title.replace(/"/g, '\\"')}"`,
      `created_at: "${note.created_at}"`,
      `updated_at: "${note.updated_at}"`,
      `tags: [${tags.map((t: string) => `"${t}"`).join(', ')}]`,
      '---',
      '',
      note.content || '',
    ];

    const attachmentEntries: { entryName: string; fullPath: string }[] = [];
    for (const att of attachments) {
      try {
        const fullPath = resolveStoragePath(att.storage_path);
        if (fs.existsSync(fullPath)) {
          const entryName = uniqueEntryName(
            `${noteFolder}/${sanitizeFilename(att.filename, 'attachment')}`,
            usedEntryNames
          );
          attachmentEntries.push({ entryName, fullPath });
        }
      } catch (err: any) {
        console.warn(`[Export] Skipping attachment ${att.id}: ${err.message}`);
      }
    }

    if (attachmentEntries.length > 0) {
      mdLines.push('', '## Attachments');
      for (const attEntry of attachmentEntries) {
        mdLines.push(`- [${attEntry.entryName.split('/').pop()}](${attEntry.entryName})`);
      }
    }

    entries.push({
      name: noteEntryName,
      data: Buffer.from(mdLines.join('\n'), 'utf8'),
    });

    for (const attEntry of attachmentEntries) {
      entries.push({
        name: attEntry.entryName,
        data: fs.readFileSync(attEntry.fullPath),
      });
    }
  }

  const zipBuffer = createZipArchive(entries);

  await recordDownloadLog({
    userId,
    userEmail: clientInfo?.userEmail,
    userName: clientInfo?.userName,
    resourceType: 'notebook_zip',
    resourceName: `${safeNbName}.zip`,
    byteSize: zipBuffer.length,
    ipAddress: clientInfo?.ip,
    status: 'success',
  });

  return {
    filename: `${safeNbName}.zip`,
    buffer: zipBuffer,
  };
}

export async function exportBatchNotesZip(
  userId: string,
  noteIds: string[],
  clientInfo?: { ip?: string; userEmail?: string; userName?: string }
) {
  if (!noteIds || noteIds.length === 0) {
    throw new Error('noteIds array must not be empty.');
  }

  const entries: ZipEntry[] = [];
  const usedEntryNames = new Set<string>();

  for (const noteId of noteIds) {
    const allowed = await canAccessNote(userId, noteId, 'read');
    if (!allowed) continue;

    const noteRes = await pool.query(
      `SELECT n.id, n.title, n.content, n.created_at, n.updated_at,
              coalesce(n.allow_download, true) as allow_download
       FROM notes n
       WHERE n.id = $1 AND n.is_trashed = false`,
      [noteId]
    );
    if (noteRes.rows.length === 0) continue;
    const note = noteRes.rows[0];
    if (!note.allow_download) continue;

    const safeTitle = safeExportTitle(note.title);
    const noteEntryName = uniqueEntryName(`${safeTitle}.md`, usedEntryNames);
    const noteFolder = uniqueEntryName(`attachments/${safeTitle}`, usedEntryNames);

    const tagsRes = await pool.query(
      `SELECT t.name FROM tags t
       JOIN note_tags nt ON t.id = nt.tag_id
       WHERE nt.note_id = $1`,
      [note.id]
    );
    const tags = tagsRes.rows.map((r: any) => r.name);

    const attRes = await pool.query(
      `SELECT id, filename, byte_size, storage_path, allow_download
       FROM attachments
       WHERE note_id = $1`,
      [note.id]
    );
    const attachments = attRes.rows.filter((a: any) => a.allow_download !== false);

    const attachmentEntries: { entryName: string; fullPath: string }[] = [];
    for (const att of attachments) {
      try {
        const fullPath = resolveStoragePath(att.storage_path);
        if (fs.existsSync(fullPath)) {
          const entryName = uniqueEntryName(
            `${noteFolder}/${sanitizeFilename(att.filename, 'attachment')}`,
            usedEntryNames
          );
          attachmentEntries.push({ entryName, fullPath });
        }
      } catch (err: any) {
        console.warn(`[Export] Skipping attachment ${att.id}: ${err.message}`);
      }
    }

    const mdLines = [
      '---',
      `title: "${note.title.replace(/"/g, '\\"')}"`,
      `created_at: "${note.created_at}"`,
      `updated_at: "${note.updated_at}"`,
      `tags: [${tags.map((t: string) => `"${t}"`).join(', ')}]`,
      '---',
      '',
      note.content || '',
    ];

    if (attachmentEntries.length > 0) {
      mdLines.push('', '## Attachments');
      for (const attEntry of attachmentEntries) {
        mdLines.push(`- [${attEntry.entryName.split('/').pop()}](${attEntry.entryName})`);
      }
    }

    entries.push({
      name: noteEntryName,
      data: Buffer.from(mdLines.join('\n'), 'utf8'),
    });

    for (const attEntry of attachmentEntries) {
      entries.push({
        name: attEntry.entryName,
        data: fs.readFileSync(attEntry.fullPath),
      });
    }
  }

  const zipBuffer = createZipArchive(entries);

  await recordDownloadLog({
    userId,
    userEmail: clientInfo?.userEmail,
    userName: clientInfo?.userName,
    resourceType: 'batch_notes_zip',
    resourceName: 'notes_batch_export.zip',
    byteSize: zipBuffer.length,
    ipAddress: clientInfo?.ip,
    status: 'success',
  });

  return {
    filename: 'notes_batch_export.zip',
    buffer: zipBuffer,
  };
}

