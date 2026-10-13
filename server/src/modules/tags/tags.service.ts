import { pool } from '../../db';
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

export async function createTag(
  userId: string,
  params: { name: string; color?: string; orgId?: string }
) {
  const tagName = params.name.trim();
  if (!tagName) {
    throw new Error('Tag name cannot be empty');
  }

  // If orgId not provided, retrieve user's primary organization
  let orgId = params.orgId;
  if (!orgId) {
    const orgRes = await pool.query(
      'SELECT org_id FROM org_members WHERE user_id = $1 ORDER BY created_at ASC LIMIT 1',
      [userId]
    );
    if (orgRes.rows.length === 0) {
      throw new ForbiddenError('User does not belong to any organization.');
    }
    orgId = orgRes.rows[0].org_id;
  } else {
    // Verify membership in specified org
    const memberRes = await pool.query(
      'SELECT role FROM org_members WHERE org_id = $1 AND user_id = $2',
      [orgId, userId]
    );
    if (memberRes.rows.length === 0) {
      throw new ForbiddenError('You do not have access to this organization.');
    }
  }

  const { rows } = await pool.query(
    `INSERT INTO tags (org_id, name, color)
     VALUES ($1, $2, $3)
     ON CONFLICT (org_id, name) 
     DO UPDATE SET color = COALESCE($3, tags.color)
     RETURNING id, org_id, name, color, created_at`,
    [orgId, tagName, params.color || null]
  );

  return rows[0];
}

export async function listTags(userId: string, orgId?: string) {
  let query = `
    SELECT t.id, t.org_id, t.name, t.color, t.created_at,
           COUNT(nt.note_id) as note_count
    FROM tags t
    JOIN org_members om ON t.org_id = om.org_id AND om.user_id = $1
    LEFT JOIN note_tags nt ON t.id = nt.tag_id
  `;
  const values: any[] = [userId];

  if (orgId) {
    values.push(orgId);
    query += ` WHERE t.org_id = $2`;
  }

  query += ` GROUP BY t.id ORDER BY t.name ASC`;

  const { rows } = await pool.query(query, values);
  return rows;
}

export async function addTagToNote(
  userId: string,
  noteId: string,
  tagIdentifier: { tagId?: string; name?: string; color?: string }
) {
  // 1. Strict Permission Check: Requires write permission on the note
  const canEdit = await canAccessNote(userId, noteId, 'write');
  if (!canEdit) {
    throw new ForbiddenError('You do not have permission to modify tags on this note.');
  }

  // 2. Find the note's organization ID
  const noteOrgRes = await pool.query(
    `SELECT w.org_id
     FROM notes n
     JOIN notebooks nb ON n.notebook_id = nb.id
     JOIN workspaces w ON nb.workspace_id = w.id
     WHERE n.id = $1`,
    [noteId]
  );
  if (noteOrgRes.rows.length === 0) {
    throw new NotFoundError('Note not found.');
  }
  const orgId = noteOrgRes.rows[0].org_id;

  // 3. Resolve or create the tag
  let tag: any;
  if (tagIdentifier.tagId) {
    const tagRes = await pool.query('SELECT id, org_id, name, color FROM tags WHERE id = $1', [
      tagIdentifier.tagId,
    ]);
    if (tagRes.rows.length === 0) {
      throw new NotFoundError('Tag not found.');
    }
    tag = tagRes.rows[0];
  } else if (tagIdentifier.name) {
    tag = await createTag(userId, {
      name: tagIdentifier.name,
      color: tagIdentifier.color,
      orgId,
    });
  } else {
    throw new Error('Must provide either tagId or name');
  }

  // 4. Link note and tag
  await pool.query(
    `INSERT INTO note_tags (note_id, tag_id)
     VALUES ($1, $2)
     ON CONFLICT (note_id, tag_id) DO NOTHING`,
    [noteId, tag.id]
  );

  return {
    noteId,
    tag,
  };
}

export async function removeTagFromNote(
  userId: string,
  noteId: string,
  tagId: string
) {
  // Strict Permission Check: Requires write permission on the note
  const canEdit = await canAccessNote(userId, noteId, 'write');
  if (!canEdit) {
    throw new ForbiddenError('You do not have permission to modify tags on this note.');
  }

  const res = await pool.query(
    'DELETE FROM note_tags WHERE note_id = $1 AND tag_id = $2',
    [noteId, tagId]
  );

  return {
    message: 'Tag removed from note',
    noteId,
    tagId,
    deleted: (res.rowCount || 0) > 0,
  };
}

export async function getNoteTags(userId: string, noteId: string) {
  const canRead = await canAccessNote(userId, noteId, 'read');
  if (!canRead) {
    throw new ForbiddenError('You do not have permission to view tags on this note.');
  }

  const { rows } = await pool.query(
    `SELECT t.id, t.name, t.color, t.created_at
     FROM tags t
     JOIN note_tags nt ON t.id = nt.tag_id
     WHERE nt.note_id = $1
     ORDER BY t.name ASC`,
    [noteId]
  );

  return rows;
}
