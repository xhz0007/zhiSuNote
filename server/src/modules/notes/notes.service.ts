import fs from 'fs';
import path from 'path';
import { pool } from '../../db';
import { config } from '../../config';
import { resolveStoragePath } from '../../utils/storage';
import {
  canAccessWorkspace,
  canAccessNotebook,
  canAccessNote,
} from '../../middleware/permission';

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

// ==================== Notebooks ====================

export async function createNotebook(
  userId: string,
  params: { workspaceId: string; name: string; description?: string; parentId?: string }
) {
  const allowed = await canAccessWorkspace(userId, params.workspaceId, 'write');
  if (!allowed) {
    throw new ForbiddenError('You do not have permission to create notebooks in this workspace.');
  }

  const { rows } = await pool.query(
    `INSERT INTO notebooks (workspace_id, name, description, parent_id, owner_id)
     VALUES ($1, $2, $3, $4, $5)
     RETURNING id, workspace_id, name, description, parent_id, owner_id, created_at, updated_at`,
    [
      params.workspaceId,
      params.name.trim(),
      params.description || '',
      params.parentId || null,
      userId,
    ]
  );
  return rows[0];
}

export async function listNotebooks(userId: string, workspaceId?: string) {
  let query = `
    SELECT n.id, n.workspace_id as "workspaceId", n.name, n.description, n.parent_id as "parentId", n.owner_id as "ownerId", n.created_at as "createdAt", n.updated_at as "updatedAt",
           n.is_pinned as "isPinned", n.is_favorite as "isFavorite",
           COUNT(nt.id) FILTER (WHERE nt.is_trashed = false) as note_count
    FROM notebooks n
    JOIN workspaces w ON n.workspace_id = w.id
    LEFT JOIN workspace_members wm ON w.id = wm.workspace_id AND wm.user_id = $1
    LEFT JOIN notes nt ON n.id = nt.notebook_id
    WHERE (w.owner_id = $1 OR wm.user_id = $1)
  `;
  const values: any[] = [userId];

  if (workspaceId) {
    values.push(workspaceId);
    query += ` AND n.workspace_id = $2`;
  }

  query += ` GROUP BY n.id ORDER BY n.is_pinned DESC, n.name ASC`;

  const { rows } = await pool.query(query, values);
  return rows;
}

export async function getNotebookById(userId: string, notebookId: string) {
  const allowed = await canAccessNotebook(userId, notebookId, 'read');
  if (!allowed) {
    throw new ForbiddenError('You do not have permission to view this notebook.');
  }

  const { rows } = await pool.query(
    `SELECT n.id, n.workspace_id as "workspaceId", n.name, n.description, n.parent_id as "parentId", n.owner_id as "ownerId",
            n.is_pinned as "isPinned", n.is_favorite as "isFavorite", n.created_at as "createdAt", n.updated_at as "updatedAt"
     FROM notebooks n
     WHERE n.id = $1`,
    [notebookId]
  );
  if (rows.length === 0) {
    throw new NotFoundError('Notebook not found.');
  }
  return rows[0];
}

export async function updateNotebook(
  userId: string,
  notebookId: string,
  params: { name?: string; description?: string; isPinned?: boolean; isFavorite?: boolean }
) {
  const allowed = await canAccessNotebook(userId, notebookId, 'write');
  if (!allowed) {
    throw new ForbiddenError('You do not have permission to modify this notebook.');
  }

  const { rows } = await pool.query(
    `UPDATE notebooks
     SET name = COALESCE($1, name),
         description = COALESCE($2, description),
         is_pinned = COALESCE($3, is_pinned),
         is_favorite = COALESCE($4, is_favorite),
         updated_at = CURRENT_TIMESTAMP
     WHERE id = $5
     RETURNING id, workspace_id as "workspaceId", name, description, parent_id as "parentId", owner_id as "ownerId",
               is_pinned as "isPinned", is_favorite as "isFavorite", created_at as "createdAt", updated_at as "updatedAt"`,
    [
      params.name !== undefined ? params.name.trim() : null,
      params.description !== undefined ? params.description : null,
      params.isPinned !== undefined ? params.isPinned : null,
      params.isFavorite !== undefined ? params.isFavorite : null,
      notebookId,
    ]
  );
  if (rows.length === 0) {
    throw new NotFoundError('Notebook not found.');
  }
  return rows[0];
}

export async function deleteNotebook(userId: string, notebookId: string) {
  const allowed = await canAccessNotebook(userId, notebookId, 'delete');
  if (!allowed) {
    throw new ForbiddenError('You do not have permission to delete this notebook.');
  }

  const { rows } = await pool.query(
    'DELETE FROM notebooks WHERE id = $1 RETURNING id',
    [notebookId]
  );
  if (rows.length === 0) {
    throw new NotFoundError('Notebook not found.');
  }
  return { success: true, id: rows[0].id };
}

// ==================== Notes ====================

export async function createNote(
  userId: string,
  params: {
    notebookId: string;
    title: string;
    content?: string;
    contentFormat?: string;
    sourceUrl?: string | null;
    metadata?: Record<string, any>;
  }
) {
  const allowed = await canAccessNotebook(userId, params.notebookId, 'write');
  if (!allowed) {
    throw new ForbiddenError('You do not have permission to create notes in this notebook.');
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const noteRes = await client.query(
      `INSERT INTO notes (notebook_id, title, content, content_format, owner_id, source_url, metadata)
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       RETURNING id, notebook_id, title, content, content_format, owner_id, is_trashed, source_url as "sourceUrl", metadata, created_at, updated_at`,
      [
        params.notebookId,
        params.title.trim(),
        params.content || '',
        params.contentFormat || 'markdown',
        userId,
        params.sourceUrl || null,
        JSON.stringify(params.metadata || {}),
      ]
    );
    const note = noteRes.rows[0];

    // Create initial version
    await client.query(
      `INSERT INTO note_versions (note_id, version_number, title, content, created_by)
       VALUES ($1, 1, $2, $3, $4)`,
      [note.id, note.title, note.content, userId]
    );

    await client.query('COMMIT');
    return note;
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

export async function getNoteById(userId: string, noteId: string) {
  const existsRes = await pool.query('SELECT id FROM notes WHERE id = $1', [noteId]);
  if (existsRes.rows.length === 0) {
    throw new NotFoundError('Note not found.');
  }

  const allowed = await canAccessNote(userId, noteId, 'read');
  if (!allowed) {
    throw new ForbiddenError('You do not have permission to access this note.');
  }

  const { rows } = await pool.query(
    `SELECT n.id, n.notebook_id as "notebookId", n.title, n.content, n.content_format as "contentFormat", n.owner_id as "ownerId", n.is_trashed as "isTrashed",
            n.is_pinned as "isPinned", n.is_favorite as "isFavorite",
            n.source_url as "sourceUrl", n.metadata,
            n.created_at as "createdAt", n.updated_at as "updatedAt", u.display_name as "ownerName", nb.name as "notebookName",
            COALESCE(
              json_agg(
                json_build_object('id', t.id, 'name', t.name, 'color', t.color)
              ) FILTER (WHERE t.id IS NOT NULL),
              '[]'
            ) as tags
     FROM notes n
     JOIN users u ON n.owner_id = u.id
     JOIN notebooks nb ON n.notebook_id = nb.id
     LEFT JOIN note_tags nt ON n.id = nt.note_id
     LEFT JOIN tags t ON nt.tag_id = t.id
     WHERE n.id = $1
     GROUP BY n.id, u.display_name, nb.name`,
    [noteId]
  );

  if (rows.length === 0) {
    throw new NotFoundError('Note not found.');
  }

  const note = rows[0];
  const isOwner = note.ownerId === userId;
  const canEdit = await canAccessNote(userId, noteId, 'write');
  let currentUserRole: 'owner' | 'editor' | 'viewer' = 'viewer';
  if (isOwner) {
    currentUserRole = 'owner';
  } else if (canEdit) {
    currentUserRole = 'editor';
  } else {
    currentUserRole = 'viewer';
  }

  const permCountRes = await pool.query(
    'SELECT COUNT(*)::int as count FROM note_permissions WHERE note_id = $1',
    [noteId]
  );
  const sharedUserCount = permCountRes.rows[0]?.count || 0;

  return {
    ...note,
    currentUserRole,
    canEdit,
    isOwner,
    sharedUserCount,
  };
}

export async function updateNote(
  userId: string,
  noteId: string,
  params: {
    title?: string;
    content?: string;
    notebookId?: string;
    isPinned?: boolean;
    isFavorite?: boolean;
  }
) {
  const allowed = await canAccessNote(userId, noteId, 'write');
  if (!allowed) {
    throw new ForbiddenError('You do not have permission to modify this note.');
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    // Fetch current note
    const currRes = await client.query(
      'SELECT id, title, content, notebook_id, is_pinned, is_favorite FROM notes WHERE id = $1 FOR UPDATE',
      [noteId]
    );
    if (currRes.rows.length === 0) {
      throw new NotFoundError('Note not found.');
    }
    const current = currRes.rows[0];

    const newTitle = params.title !== undefined ? params.title.trim() : current.title;
    const newContent = params.content !== undefined ? params.content : current.content;
    const newNotebookId = params.notebookId !== undefined ? params.notebookId : current.notebook_id;
    const newPinned = params.isPinned !== undefined ? params.isPinned : current.is_pinned;
    const newFavorite = params.isFavorite !== undefined ? params.isFavorite : current.is_favorite;

    // If changing notebook, verify write permission in destination notebook
    if (newNotebookId !== current.notebook_id) {
      const destAllowed = await canAccessNotebook(userId, newNotebookId, 'write');
      if (!destAllowed) {
        throw new ForbiddenError('Cannot move note: insufficient permissions on target notebook.');
      }
    }

    // Update note
    const updatedRes = await client.query(
      `UPDATE notes
       SET title = $1, content = $2, notebook_id = $3, is_pinned = $4, is_favorite = $5, updated_at = CURRENT_TIMESTAMP
       WHERE id = $6
       RETURNING id, notebook_id as "notebookId", title, content, content_format as "contentFormat", owner_id as "ownerId",
                 is_trashed as "isTrashed", is_pinned as "isPinned", is_favorite as "isFavorite", created_at as "createdAt", updated_at as "updatedAt"`,
      [newTitle, newContent, newNotebookId, newPinned, newFavorite, noteId]
    );

    // If content or title changed, record new version
    if (params.title !== undefined || params.content !== undefined) {
      const verRes = await client.query(
        'SELECT COALESCE(MAX(version_number), 0) + 1 as next_ver FROM note_versions WHERE note_id = $1',
        [noteId]
      );
      const nextVer = verRes.rows[0].next_ver;

      await client.query(
        `INSERT INTO note_versions (note_id, version_number, title, content, created_by)
         VALUES ($1, $2, $3, $4, $5)`,
        [noteId, nextVer, newTitle, newContent, userId]
      );
    }

    await client.query('COMMIT');
    return updatedRes.rows[0];
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

export async function toggleNotePin(userId: string, noteId: string, isPinned?: boolean) {
  const allowed = await canAccessNote(userId, noteId, 'write');
  if (!allowed) throw new ForbiddenError('You do not have permission to pin/unpin this note.');
  const { rows } = await pool.query(
    `UPDATE notes
     SET is_pinned = COALESCE($1, NOT is_pinned), updated_at = CURRENT_TIMESTAMP
     WHERE id = $2
     RETURNING id, notebook_id as "notebookId", title, is_pinned as "isPinned", is_favorite as "isFavorite", updated_at as "updatedAt"`,
    [isPinned !== undefined ? isPinned : null, noteId]
  );
  if (rows.length === 0) throw new NotFoundError('Note not found.');
  return rows[0];
}

export async function toggleNoteFavorite(userId: string, noteId: string, isFavorite?: boolean) {
  const allowed = await canAccessNote(userId, noteId, 'read');
  if (!allowed) throw new ForbiddenError('You do not have permission to favorite this note.');
  const { rows } = await pool.query(
    `UPDATE notes
     SET is_favorite = COALESCE($1, NOT is_favorite), updated_at = CURRENT_TIMESTAMP
     WHERE id = $2
     RETURNING id, notebook_id as "notebookId", title, is_pinned as "isPinned", is_favorite as "isFavorite", updated_at as "updatedAt"`,
    [isFavorite !== undefined ? isFavorite : null, noteId]
  );
  if (rows.length === 0) throw new NotFoundError('Note not found.');
  return rows[0];
}

export async function trashNote(userId: string, noteId: string) {
  const allowed = await canAccessNote(userId, noteId, 'delete');
  if (!allowed) {
    throw new ForbiddenError('You do not have permission to delete this note.');
  }

  const { rows } = await pool.query(
    `UPDATE notes
     SET is_trashed = true, updated_at = CURRENT_TIMESTAMP
     WHERE id = $1
     RETURNING id, title, is_trashed, updated_at`,
    [noteId]
  );

  if (rows.length === 0) {
    throw new NotFoundError('Note not found.');
  }

  return rows[0];
}

export async function listNotesInNotebook(userId: string, notebookId: string) {
  const allowed = await canAccessNotebook(userId, notebookId, 'read');
  if (!allowed) {
    throw new ForbiddenError('You do not have permission to view notes in this notebook.');
  }

  const { rows } = await pool.query(
    `SELECT id, notebook_id, title, substring(content from 1 for 200) as preview,
            content_format, owner_id, is_trashed, created_at, updated_at
     FROM notes
     WHERE notebook_id = $1 AND is_trashed = false
     ORDER BY updated_at DESC`,
    [notebookId]
  );
  return rows;
}

export async function searchNotes(
  userId: string,
  params: { query: string; workspaceId?: string; tag?: string; limit?: number; offset?: number }
) {
  const limit = Math.min(Math.max(params.limit || 20, 1), 100);
  const offset = Math.max(params.offset || 0, 0);
  const searchTerm = (params.query || '').trim();

  if (!searchTerm) {
    return { total: 0, items: [], limit, offset };
  }

  // Pure SQL permission filtering:
  // Note must NOT be trashed.
  // User must either be owner, or have note_permission, or have workspace_member role.
  const values: any[] = [userId, searchTerm];
  let extraFilters = '';

  if (params.workspaceId) {
    values.push(params.workspaceId);
    extraFilters += ` AND nb.workspace_id = $${values.length}`;
  }

  if (params.tag) {
    values.push(params.tag.trim());
    extraFilters += ` AND EXISTS (
      SELECT 1 FROM note_tags nt 
      JOIN tags t ON nt.tag_id = t.id 
      WHERE nt.note_id = n.id AND (t.name = $${values.length} OR t.id::text = $${values.length})
    )`;
  }

  const countSql = `
    SELECT COUNT(DISTINCT n.id) as total
    FROM notes n
    JOIN notebooks nb ON n.notebook_id = nb.id
    JOIN workspaces w ON nb.workspace_id = w.id
    LEFT JOIN workspace_members wm ON w.id = wm.workspace_id AND wm.user_id = $1
    WHERE n.is_trashed = false
      ${extraFilters}
      AND (
        n.owner_id = $1
        OR EXISTS (
          SELECT 1 FROM note_permissions np
          WHERE np.note_id = n.id AND (
            np.user_id = $1 OR
            np.dept_id IN (SELECT dept_id FROM org_members WHERE user_id = $1 AND dept_id IS NOT NULL)
          )
        )
        OR (w.owner_id = $1 OR wm.role IN ('owner', 'editor', 'viewer'))
      )
      AND (
        to_tsvector('simple', coalesce(n.title, '') || ' ' || coalesce(n.content, '')) @@ plainto_tsquery('simple', $2)
        OR n.title ILIKE '%' || $2 || '%'
        OR n.content ILIKE '%' || $2 || '%'
      )
  `;

  const itemSql = `
    SELECT 
      n.id as "noteId",
      n.title,
      ts_headline('simple', n.content, plainto_tsquery('simple', $2), 'StartSel=<b>, StopSel=</b>, MaxWords=35, MinWords=15') as snippet,
      n.notebook_id as "notebookId",
      nb.name as "notebookName",
      nb.workspace_id as "workspaceId",
      n.updated_at as "updatedAt",
      ts_rank(to_tsvector('simple', coalesce(n.title, '') || ' ' || coalesce(n.content, '')), plainto_tsquery('simple', $2)) as rank
    FROM notes n
    JOIN notebooks nb ON n.notebook_id = nb.id
    JOIN workspaces w ON nb.workspace_id = w.id
    LEFT JOIN workspace_members wm ON w.id = wm.workspace_id AND wm.user_id = $1
    WHERE n.is_trashed = false
      ${extraFilters}
      AND (
        n.owner_id = $1
        OR EXISTS (
          SELECT 1 FROM note_permissions np
          WHERE np.note_id = n.id AND (
            np.user_id = $1 OR
            np.dept_id IN (SELECT dept_id FROM org_members WHERE user_id = $1 AND dept_id IS NOT NULL)
          )
        )
        OR (w.owner_id = $1 OR wm.role IN ('owner', 'editor', 'viewer'))
      )
      AND (
        to_tsvector('simple', coalesce(n.title, '') || ' ' || coalesce(n.content, '')) @@ plainto_tsquery('simple', $2)
        OR n.title ILIKE '%' || $2 || '%'
        OR n.content ILIKE '%' || $2 || '%'
      )
    ORDER BY rank DESC, n.updated_at DESC
    LIMIT $${values.length + 1} OFFSET $${values.length + 2}
  `;

  const itemValues = [...values, limit, offset];

  const [countRes, itemRes] = await Promise.all([
    pool.query(countSql, values),
    pool.query(itemSql, itemValues),
  ]);

  return {
    total: parseInt(countRes.rows[0]?.total || '0', 10),
    items: itemRes.rows,
    limit,
    offset,
  };
}

export async function listNotes(
  userId: string,
  params: {
    notebookId?: string;
    tag?: string;
    q?: string;
    sortBy?: 'updatedAt' | 'createdAt' | 'title';
    sortOrder?: 'asc' | 'desc';
    limit?: number;
    offset?: number;
    includeTrashed?: boolean;
    isPinned?: boolean;
    isFavorite?: boolean;
    startDate?: string;
    endDate?: string;
    hasAttachment?: boolean;
  }
) {
  const limit = Math.min(Math.max(params.limit || 20, 1), 100);
  const offset = Math.max(params.offset || 0, 0);

  const values: any[] = [userId];
  let filters = '';

  if (params.includeTrashed) {
    // include trashed
  } else {
    filters += ' AND n.is_trashed = false';
  }

  if (params.notebookId) {
    values.push(params.notebookId);
    filters += ` AND n.notebook_id = $${values.length}`;
  }

  if (params.tag) {
    values.push(params.tag.trim());
    filters += ` AND EXISTS (
      SELECT 1 FROM note_tags nt
      JOIN tags t ON nt.tag_id = t.id
      WHERE nt.note_id = n.id AND (t.name = $${values.length} OR t.id::text = $${values.length})
    )`;
  }

  if (params.isPinned !== undefined) {
    values.push(params.isPinned);
    filters += ` AND n.is_pinned = $${values.length}`;
  }

  if (params.isFavorite !== undefined) {
    values.push(params.isFavorite);
    filters += ` AND n.is_favorite = $${values.length}`;
  }

  if (params.startDate) {
    values.push(params.startDate);
    filters += ` AND n.updated_at >= $${values.length}`;
  }

  if (params.endDate) {
    values.push(params.endDate);
    filters += ` AND n.updated_at <= $${values.length}`;
  }

  if (params.hasAttachment === true) {
    filters += ` AND EXISTS (SELECT 1 FROM attachments na WHERE na.note_id = n.id)`;
  } else if (params.hasAttachment === false) {
    filters += ` AND NOT EXISTS (SELECT 1 FROM attachments na WHERE na.note_id = n.id)`;
  }

  if (params.q) {
    values.push(params.q.trim());
    filters += ` AND (
      to_tsvector('simple', coalesce(n.title, '') || ' ' || coalesce(n.content, '')) @@ plainto_tsquery('simple', $${values.length})
      OR n.title ILIKE '%' || $${values.length} || '%'
      OR n.content ILIKE '%' || $${values.length} || '%'
    )`;
  }

  let orderCol = 'n.updated_at';
  if (params.sortBy === 'createdAt') {
    orderCol = 'n.created_at';
  } else if (params.sortBy === 'title') {
    orderCol = 'n.title';
  }
  const direction = params.sortOrder === 'asc' ? 'ASC' : 'DESC';

  const countSql = `
    SELECT COUNT(DISTINCT n.id) as total
    FROM notes n
    JOIN notebooks nb ON n.notebook_id = nb.id
    JOIN workspaces w ON nb.workspace_id = w.id
    LEFT JOIN workspace_members wm ON w.id = wm.workspace_id AND wm.user_id = $1
    WHERE 1=1 ${filters}
      AND (
        n.owner_id = $1
        OR EXISTS (
          SELECT 1 FROM note_permissions np
          WHERE np.note_id = n.id AND (
            np.user_id = $1 OR
            np.dept_id IN (SELECT dept_id FROM org_members WHERE user_id = $1 AND dept_id IS NOT NULL)
          )
        )
        OR (w.owner_id = $1 OR wm.role IN ('owner', 'editor', 'viewer'))
      )
  `;

  const itemSql = `
    SELECT 
      n.id,
      n.notebook_id as "notebookId",
      nb.name as "notebookName",
      n.title,
      substring(n.content from 1 for 200) as preview,
      n.content_format as "contentFormat",
      n.owner_id as "ownerId",
      u.display_name as "ownerName",
      n.is_trashed as "isTrashed",
      n.is_pinned as "isPinned",
      n.is_favorite as "isFavorite",
      n.created_at as "createdAt",
      n.updated_at as "updatedAt",
      n.source_url as "sourceUrl",
      n.metadata,
      (SELECT COUNT(*) FROM attachments na WHERE na.note_id = n.id)::int as "attachmentCount",
      (SELECT COUNT(*) FROM note_permissions np WHERE np.note_id = n.id)::int as "sharedUserCount",
      (n.owner_id = $1) as "isOwner",
      CASE 
        WHEN n.owner_id = $1 THEN 'owner'
        WHEN EXISTS (SELECT 1 FROM note_permissions np WHERE np.note_id = n.id AND np.user_id = $1 AND np.role = 'editor') THEN 'editor'
        ELSE 'viewer'
      END as "currentUserRole",
      COALESCE(
        json_agg(
          json_build_object('id', t.id, 'name', t.name, 'color', t.color)
        ) FILTER (WHERE t.id IS NOT NULL),
        '[]'
      ) as tags
    FROM notes n
    JOIN notebooks nb ON n.notebook_id = nb.id
    JOIN workspaces w ON nb.workspace_id = w.id
    JOIN users u ON n.owner_id = u.id
    LEFT JOIN workspace_members wm ON w.id = wm.workspace_id AND wm.user_id = $1
    LEFT JOIN note_tags nt ON n.id = nt.note_id
    LEFT JOIN tags t ON nt.tag_id = t.id
    WHERE 1=1 ${filters}
      AND (
        n.owner_id = $1
        OR EXISTS (
          SELECT 1 FROM note_permissions np
          WHERE np.note_id = n.id AND (
            np.user_id = $1 OR
            np.dept_id IN (SELECT dept_id FROM org_members WHERE user_id = $1 AND dept_id IS NOT NULL)
          )
        )
        OR (w.owner_id = $1 OR wm.role IN ('owner', 'editor', 'viewer'))
      )
    GROUP BY n.id, nb.name, u.display_name
    ORDER BY n.is_pinned DESC, ${orderCol} ${direction}
    LIMIT $${values.length + 1} OFFSET $${values.length + 2}
  `;

  const itemValues = [...values, limit, offset];

  const [countRes, itemRes] = await Promise.all([
    pool.query(countSql, values),
    pool.query(itemSql, itemValues),
  ]);

  return {
    total: parseInt(countRes.rows[0]?.total || '0', 10),
    items: itemRes.rows,
    limit,
    offset,
  };
}

export async function listTrash(
  userId: string,
  params: { limit?: number; offset?: number }
) {
  const limit = Math.min(Math.max(params.limit || 20, 1), 100);
  const offset = Math.max(params.offset || 0, 0);

  const values: any[] = [userId];

  const countSql = `
    SELECT COUNT(DISTINCT n.id) as total
    FROM notes n
    JOIN notebooks nb ON n.notebook_id = nb.id
    JOIN workspaces w ON nb.workspace_id = w.id
    LEFT JOIN workspace_members wm ON w.id = wm.workspace_id AND wm.user_id = $1
    WHERE n.is_trashed = true
      AND (
        n.owner_id = $1
        OR EXISTS (
          SELECT 1 FROM note_permissions np
          WHERE np.note_id = n.id AND (
            np.user_id = $1 OR
            np.dept_id IN (SELECT dept_id FROM org_members WHERE user_id = $1 AND dept_id IS NOT NULL)
          )
        )
        OR (w.owner_id = $1 OR wm.role IN ('owner', 'editor', 'viewer'))
      )
  `;

  const itemSql = `
    SELECT 
      n.id,
      n.notebook_id as "notebookId",
      nb.name as "notebookName",
      n.title,
      substring(n.content from 1 for 200) as preview,
      n.content_format as "contentFormat",
      n.owner_id as "ownerId",
      u.display_name as "ownerName",
      n.is_trashed as "isTrashed",
      n.created_at as "createdAt",
      n.updated_at as "updatedAt"
    FROM notes n
    JOIN notebooks nb ON n.notebook_id = nb.id
    JOIN workspaces w ON nb.workspace_id = w.id
    JOIN users u ON n.owner_id = u.id
    LEFT JOIN workspace_members wm ON w.id = wm.workspace_id AND wm.user_id = $1
    WHERE n.is_trashed = true
      AND (
        n.owner_id = $1
        OR EXISTS (
          SELECT 1 FROM note_permissions np
          WHERE np.note_id = n.id AND (
            np.user_id = $1 OR
            np.dept_id IN (SELECT dept_id FROM org_members WHERE user_id = $1 AND dept_id IS NOT NULL)
          )
        )
        OR (w.owner_id = $1 OR wm.role IN ('owner', 'editor', 'viewer'))
      )
    ORDER BY n.updated_at DESC
    LIMIT $2 OFFSET $3
  `;

  const [countRes, itemRes] = await Promise.all([
    pool.query(countSql, values),
    pool.query(itemSql, [userId, limit, offset]),
  ]);

  return {
    total: parseInt(countRes.rows[0]?.total || '0', 10),
    items: itemRes.rows,
    limit,
    offset,
  };
}

export async function restoreNote(userId: string, noteId: string) {
  const allowed = await canAccessNote(userId, noteId, 'write');
  if (!allowed) {
    throw new ForbiddenError('You do not have permission to restore this note.');
  }

  const { rows } = await pool.query(
    `UPDATE notes
     SET is_trashed = false, updated_at = CURRENT_TIMESTAMP
     WHERE id = $1
     RETURNING id, title, is_trashed, updated_at`,
    [noteId]
  );

  if (rows.length === 0) {
    throw new NotFoundError('Note not found.');
  }

  return rows[0];
}

export async function permanentDeleteNote(userId: string, noteId: string) {
  const allowed = await canAccessNote(userId, noteId, 'write');
  if (!allowed) {
    throw new ForbiddenError('You do not have permission to permanently delete this note.');
  }

  // 1. Find all attachments to check storage files
  const attRes = await pool.query(
    'SELECT storage_path FROM attachments WHERE note_id = $1',
    [noteId]
  );
  const storagePaths = attRes.rows.map((r: any) => r.storage_path);

  // 2. Delete note (cascades to note_tags, note_versions, attachments in DB)
  const delRes = await pool.query(
    'DELETE FROM notes WHERE id = $1 RETURNING id, title',
    [noteId]
  );

  if (delRes.rows.length === 0) {
    throw new NotFoundError('Note not found.');
  }

  // 3. For each attachment storage path, clean up physical file if no other references remain
  for (const sp of storagePaths) {
    const refRes = await pool.query(
      'SELECT count(id) as count FROM attachments WHERE storage_path = $1',
      [sp]
    );
    const count = parseInt(refRes.rows[0]?.count || '0', 10);
    if (count === 0) {
      const fullPath = resolveStoragePath(sp);
      if (fs.existsSync(fullPath)) {
        try {
          fs.unlinkSync(fullPath);
          console.log(`[Storage] Unlinked physical file on permanent delete: ${fullPath}`);
        } catch (err) {
          console.warn(`[Storage] Failed to unlink file ${fullPath}:`, err);
        }
      }
    }
  }

    return {
      message: 'Note permanently deleted',
      id: noteId,
      deleted: true,
    };
  }

  export async function emptyTrash(userId: string) {
    const { rows } = await pool.query(
      `SELECT n.id FROM notes n
       JOIN notebooks nb ON n.notebook_id = nb.id
       JOIN workspaces w ON nb.workspace_id = w.id
       LEFT JOIN workspace_members wm ON w.id = wm.workspace_id AND wm.user_id = $1
       WHERE n.is_trashed = true
         AND (
           n.owner_id = $1
           OR EXISTS (
             SELECT 1 FROM note_permissions np
             WHERE np.note_id = n.id AND np.role = 'editor' AND (
               np.user_id = $1 OR
               np.dept_id IN (SELECT dept_id FROM org_members WHERE user_id = $1 AND dept_id IS NOT NULL)
             )
           )
           OR (w.owner_id = $1 OR wm.role IN ('owner', 'editor'))
         )`,
      [userId]
    );

    let count = 0;
    for (const r of rows) {
      try {
        await permanentDeleteNote(userId, r.id);
        count++;
      } catch {
        // ignore individual errors
      }
    }

    return { message: 'Trash emptied successfully', count, success: true };
  }

  // ==================== Note Version History ====================

export async function listNoteVersions(userId: string, noteId: string) {
  const allowed = await canAccessNote(userId, noteId, 'read');
  if (!allowed) {
    throw new ForbiddenError('You do not have permission to view version history for this note.');
  }

  const { rows } = await pool.query(
    `SELECT nv.id, nv.note_id, nv.version_number, nv.title, nv.created_by, nv.created_at,
            u.display_name as creator_name, u.email as creator_email
     FROM note_versions nv
     LEFT JOIN users u ON nv.created_by = u.id
     WHERE nv.note_id = $1
     ORDER BY nv.version_number DESC`,
    [noteId]
  );
  return rows;
}

export async function getNoteVersion(userId: string, noteId: string, versionId: string) {
  const allowed = await canAccessNote(userId, noteId, 'read');
  if (!allowed) {
    throw new ForbiddenError('You do not have permission to view this version.');
  }

  const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(versionId);
  const sql = isUuid
    ? `SELECT nv.id, nv.note_id, nv.version_number, nv.title, nv.content, nv.created_by, nv.created_at,
              u.display_name as creator_name, u.email as creator_email
       FROM note_versions nv
       LEFT JOIN users u ON nv.created_by = u.id
       WHERE nv.note_id = $1 AND nv.id = $2`
    : `SELECT nv.id, nv.note_id, nv.version_number, nv.title, nv.content, nv.created_by, nv.created_at,
              u.display_name as creator_name, u.email as creator_email
       FROM note_versions nv
       LEFT JOIN users u ON nv.created_by = u.id
       WHERE nv.note_id = $1 AND nv.version_number = $2`;

  const { rows } = await pool.query(sql, [noteId, isUuid ? versionId : parseInt(versionId, 10)]);
  if (rows.length === 0) {
    throw new NotFoundError('Note version not found.');
  }
  return rows[0];
}

export async function restoreNoteVersion(userId: string, noteId: string, versionId: string) {
  const allowed = await canAccessNote(userId, noteId, 'write');
  if (!allowed) {
    throw new ForbiddenError('You do not have permission to restore versions for this note.');
  }

  // 1. Fetch historical snapshot
  const targetVer = await getNoteVersion(userId, noteId, versionId);

  // 2. Perform restoration in a transaction: update current note and append a new version snapshot
  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const updatedRes = await client.query(
      `UPDATE notes
       SET title = $1, content = $2, updated_at = CURRENT_TIMESTAMP
       WHERE id = $3
       RETURNING id, notebook_id, title, content, content_format, owner_id, is_trashed, created_at, updated_at`,
      [targetVer.title, targetVer.content, noteId]
    );

    // Compute next version number
    const verRes = await client.query(
      'SELECT COALESCE(MAX(version_number), 0) + 1 as next_ver FROM note_versions WHERE note_id = $1',
      [noteId]
    );
    const nextVer = verRes.rows[0].next_ver;

    // Append new version for audit integrity
    const newVerRes = await client.query(
      `INSERT INTO note_versions (note_id, version_number, title, content, created_by)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING id, version_number, created_at`,
      [noteId, nextVer, targetVer.title, targetVer.content, userId]
    );

    await client.query('COMMIT');

    return {
      note: updatedRes.rows[0],
      restoredFromVersion: targetVer.version_number,
      newVersion: newVerRes.rows[0].version_number,
      message: `Note restored successfully from version ${targetVer.version_number} to new version ${newVerRes.rows[0].version_number}`,
    };
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

// ==================== Note Sharing & Permissions ====================

export async function listNotePermissions(userId: string, noteId: string) {
  const allowed = await canAccessNote(userId, noteId, 'read');
  if (!allowed) {
    throw new ForbiddenError('You do not have permission to view permissions for this note.');
  }

  // 1. Get note owner info
  const noteRes = await pool.query(
    `SELECT n.id, n.owner_id, u.email as owner_email, u.display_name as owner_name
     FROM notes n
     JOIN users u ON n.owner_id = u.id
     WHERE n.id = $1`,
    [noteId]
  );
  if (noteRes.rows.length === 0) {
    throw new NotFoundError('Note not found.');
  }
  const note = noteRes.rows[0];

  // 2. Get explicit permissions
  const { rows } = await pool.query(
    `SELECT np.id, np.note_id, np.user_id, np.role, np.created_at,
            u.email, u.display_name
     FROM note_permissions np
     JOIN users u ON np.user_id = u.id
     WHERE np.note_id = $1
     ORDER BY np.created_at ASC`,
    [noteId]
  );

  return {
    owner: {
      id: note.owner_id,
      email: note.owner_email,
      displayName: note.owner_name,
    },
    permissions: rows.map(r => ({
      id: r.id,
      noteId: r.note_id,
      userId: r.user_id,
      email: r.email,
      displayName: r.display_name,
      role: r.role,
      createdAt: r.created_at,
    })),
    isOwner: note.owner_id === userId,
    canManage: note.owner_id === userId || (await canAccessNotebook(userId, note.notebook_id, 'manage')),
  };
}

export async function grantNotePermission(
  userId: string,
  noteId: string,
  data: { email?: string; targetUserId?: string; role: 'viewer' | 'editor' }
) {
  // 1. Check if caller is note owner or workspace administrator
  const noteRes = await pool.query(
    'SELECT owner_id, notebook_id, title FROM notes WHERE id = $1',
    [noteId]
  );
  if (noteRes.rows.length === 0) {
    throw new NotFoundError('Note not found.');
  }
  const note = noteRes.rows[0];

  const isOwner = note.owner_id === userId;
  const isWsManager = await canAccessNotebook(userId, note.notebook_id, 'manage');
  if (!isOwner && !isWsManager) {
    throw new ForbiddenError('Only the note owner or workspace administrator can grant permissions.');
  }

  // 2. Resolve target user
  let targetUserRes;
  if (data.email) {
    targetUserRes = await pool.query(
      'SELECT id, email, display_name FROM users WHERE lower(email) = lower($1)',
      [data.email.trim()]
    );
  } else if (data.targetUserId) {
    targetUserRes = await pool.query(
      'SELECT id, email, display_name FROM users WHERE id = $1',
      [data.targetUserId]
    );
  } else {
    throw new Error('Must provide either email or targetUserId.');
  }

  if (targetUserRes.rows.length === 0) {
    throw new NotFoundError('Target user not found.');
  }
  const targetUser = targetUserRes.rows[0];

  if (targetUser.id === note.owner_id) {
    throw new Error('Cannot grant permission to note owner: user already has full owner permissions.');
  }

  // 3. Upsert permission in note_permissions
  const existingRes = await pool.query(
    'SELECT id FROM note_permissions WHERE note_id = $1 AND user_id = $2',
    [noteId, targetUser.id]
  );

  let permRecord;
  if (existingRes.rows.length > 0) {
    const updateRes = await pool.query(
      `UPDATE note_permissions
       SET role = $1
       WHERE id = $2
       RETURNING id, note_id, user_id, role, created_at`,
      [data.role, existingRes.rows[0].id]
    );
    permRecord = updateRes.rows[0];
  } else {
    const insertRes = await pool.query(
      `INSERT INTO note_permissions (note_id, user_id, role)
       VALUES ($1, $2, $3)
       RETURNING id, note_id, user_id, role, created_at`,
      [noteId, targetUser.id, data.role]
    );
    permRecord = insertRes.rows[0];
  }

  // 4. Send notification to target user
  try {
    const granterRes = await pool.query('SELECT display_name, email FROM users WHERE id = $1', [userId]);
    const granterName = granterRes.rows[0]?.display_name || granterRes.rows[0]?.email || '团队成员';
    await pool.query(
      `INSERT INTO notifications (user_id, actor_id, type, title, content, entity_type, entity_id)
       VALUES ($1, $2, 'share', $3, $4, 'note', $5)`,
      [
        targetUser.id,
        userId,
        `${granterName} 与您共享了笔记《${note.title}》`,
        `您已获得对笔记《${note.title}》的 ${data.role === 'editor' ? '编辑' : '查看'} 权限。`,
        noteId,
      ]
    );
  } catch (err: any) {
    console.error('[ShareNotification] Failed to create share notification:', err.message);
  }

  return {
    id: permRecord.id,
    noteId: permRecord.note_id,
    userId: permRecord.user_id,
    role: permRecord.role,
    email: targetUser.email,
    displayName: targetUser.display_name,
    createdAt: permRecord.created_at,
  };
}

export async function revokeNotePermission(
  userId: string,
  noteId: string,
  targetUserId: string
) {
  // Check caller authorization
  const noteRes = await pool.query(
    'SELECT owner_id, notebook_id FROM notes WHERE id = $1',
    [noteId]
  );
  if (noteRes.rows.length === 0) {
    throw new NotFoundError('Note not found.');
  }
  const note = noteRes.rows[0];

  const isOwner = note.owner_id === userId;
  const isWsManager = await canAccessNotebook(userId, note.notebook_id, 'manage');
  if (!isOwner && !isWsManager) {
    throw new ForbiddenError('Only the note owner or workspace administrator can revoke permissions.');
  }

  await pool.query(
    'DELETE FROM note_permissions WHERE note_id = $1 AND user_id = $2',
    [noteId, targetUserId]
  );

  return { success: true, noteId, revokedUserId: targetUserId };
}

export async function listSharedNotes(userId: string, limit = 50, offset = 0) {
  const { rows } = await pool.query(
    `SELECT n.id, n.notebook_id as "notebookId", nb.name as "notebookName",
            n.title, substring(n.content from 1 for 200) as preview,
            n.content_format as "contentFormat", n.owner_id as "ownerId",
            u.display_name as "ownerName", n.is_trashed as "isTrashed",
            n.created_at as "createdAt", n.updated_at as "updatedAt",
            np.role as "sharedRole",
            np.role as "currentUserRole",
            false as "isOwner",
            (np.role = 'editor') as "canEdit",
            (SELECT COUNT(*) FROM note_permissions np2 WHERE np2.note_id = n.id)::int as "sharedUserCount"
     FROM note_permissions np
     JOIN notes n ON np.note_id = n.id
     JOIN notebooks nb ON n.notebook_id = nb.id
     JOIN users u ON n.owner_id = u.id
     WHERE np.user_id = $1 AND n.owner_id != $1 AND n.is_trashed = false
     ORDER BY n.updated_at DESC
     LIMIT $2 OFFSET $3`,
    [userId, limit, offset]
  );

  const countRes = await pool.query(
    `SELECT count(np.id) as total
     FROM note_permissions np
     JOIN notes n ON np.note_id = n.id
     WHERE np.user_id = $1 AND n.owner_id != $1 AND n.is_trashed = false`,
    [userId]
  );

  return {
    total: parseInt(countRes.rows[0]?.total || '0', 10),
    items: rows,
    limit,
    offset,
  };
}

// ==================== Batch Operations ====================

export async function batchTrashNotes(userId: string, noteIds: string[]) {
  if (noteIds.length === 0) {
    return { success: true, count: 0, trashedIds: [] };
  }

  // Validate write permission on every note
  for (const noteId of noteIds) {
    const allowed = await canAccessNote(userId, noteId, 'write');
    if (!allowed) {
      throw new ForbiddenError(`Cannot trash note ${noteId}: insufficient write permissions.`);
    }
  }

  const { rowCount } = await pool.query(
    'UPDATE notes SET is_trashed = true, updated_at = CURRENT_TIMESTAMP WHERE id = ANY($1)',
    [noteIds]
  );

  return { success: true, count: rowCount || 0, trashedIds: noteIds };
}

export async function batchTagNotes(
  userId: string,
  noteIds: string[],
  tagIds: string[],
  action: 'add' | 'remove' = 'add'
) {
  if (noteIds.length === 0 || tagIds.length === 0) {
    return { success: true, count: 0 };
  }

  for (const noteId of noteIds) {
    const allowed = await canAccessNote(userId, noteId, 'write');
    if (!allowed) {
      throw new ForbiddenError(`Cannot modify tags on note ${noteId}: insufficient write permissions.`);
    }
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    if (action === 'add') {
      for (const noteId of noteIds) {
        for (const tagId of tagIds) {
          await client.query(
            'INSERT INTO note_tags (note_id, tag_id) VALUES ($1, $2) ON CONFLICT DO NOTHING',
            [noteId, tagId]
          );
        }
      }
    } else {
      await client.query(
        'DELETE FROM note_tags WHERE note_id = ANY($1) AND tag_id = ANY($2)',
        [noteIds, tagIds]
      );
    }
    await client.query('COMMIT');
    return { success: true, count: noteIds.length };
  } catch (e) {
    await client.query('ROLLBACK');
    throw e;
  } finally {
    client.release();
  }
}

export async function batchMoveNotes(userId: string, noteIds: string[], targetNotebookId: string) {
  if (noteIds.length === 0) {
    return { success: true, count: 0 };
  }

  const destAllowed = await canAccessNotebook(userId, targetNotebookId, 'write');
  if (!destAllowed) {
    throw new ForbiddenError('Cannot move notes: insufficient write permissions on target notebook.');
  }

  for (const noteId of noteIds) {
    const allowed = await canAccessNote(userId, noteId, 'write');
    if (!allowed) {
      throw new ForbiddenError(`Cannot move note ${noteId}: insufficient write permissions.`);
    }
  }

  const { rowCount } = await pool.query(
    'UPDATE notes SET notebook_id = $1, updated_at = CURRENT_TIMESTAMP WHERE id = ANY($2)',
    [targetNotebookId, noteIds]
  );

  return { success: true, count: rowCount || 0 };
}

export async function getNoteBacklinks(userId: string, noteId: string) {
  // Check read permission on target note
  const allowed = await canAccessNote(userId, noteId, 'read');
  if (!allowed) {
    throw new ForbiddenError('You do not have permission to view backlinks for this note.');
  }

  // Fetch the target note title
  const targetNote = await pool.query('SELECT id, title FROM notes WHERE id = $1', [noteId]);
  if (targetNote.rows.length === 0) {
    throw new NotFoundError('Note not found.');
  }
  const title = targetNote.rows[0].title;

  // Find other non-trashed notes readable by the user that link to this note either by [[title]] or by noteId
  const query = `
    SELECT 
      n.id,
      n.title,
      n.notebook_id as "notebookId",
      nb.name as "notebookName",
      substring(n.content from 1 for 160) as preview,
      n.updated_at as "updatedAt"
    FROM notes n
    JOIN notebooks nb ON n.notebook_id = nb.id
    JOIN workspaces w ON nb.workspace_id = w.id
    LEFT JOIN workspace_members wm ON w.id = wm.workspace_id AND wm.user_id = $1
    WHERE n.id != $2
      AND n.is_trashed = false
      AND (
        n.content ILIKE ('%[[' || $3 || ']]%')
        OR n.content LIKE ('%' || $2 || '%')
      )
      AND (
        n.owner_id = $1
        OR EXISTS (
          SELECT 1 FROM note_permissions np
          WHERE np.note_id = n.id AND (
            np.user_id = $1 OR
            np.dept_id IN (SELECT dept_id FROM org_members WHERE user_id = $1 AND dept_id IS NOT NULL)
          )
        )
        OR (w.owner_id = $1 OR wm.role IN ('owner', 'editor', 'viewer'))
      )
    ORDER BY n.updated_at DESC
    LIMIT 50
  `;

  const { rows } = await pool.query(query, [userId, noteId, title]);
  return rows;
}
