import { pool } from '../../db';
import { canAccessNote } from '../../middleware/permission';
import { ForbiddenError, NotFoundError } from '../notes/notes.service';

export interface CreateCommentParams {
  content: string;
  parentId?: string;
}

export async function createNotification(params: {
  userId: string;
  actorId?: string;
  type: string;
  title: string;
  content?: string;
  entityType?: string;
  entityId?: string;
}) {
  try {
    const { rows } = await pool.query(
      `INSERT INTO notifications (user_id, actor_id, type, title, content, entity_type, entity_id)
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       RETURNING id, user_id as "userId", actor_id as "actorId", type, title, content,
                 entity_type as "entityType", entity_id as "entityId", is_read as "isRead", created_at as "createdAt"`,
      [
        params.userId,
        params.actorId || null,
        params.type,
        params.title,
        params.content || '',
        params.entityType || null,
        params.entityId || null,
      ]
    );
    return rows[0];
  } catch (err: any) {
    console.error('[NotificationError] Failed to create notification:', err.message);
    return null;
  }
}

export async function listNoteComments(userId: string, noteId: string) {
  const allowed = await canAccessNote(userId, noteId, 'read');
  if (!allowed) {
    throw new ForbiddenError('You do not have permission to view comments for this note.');
  }

  const { rows } = await pool.query(
    `SELECT c.id, c.note_id as "noteId", c.user_id as "userId", c.content, c.parent_id as "parentId",
            c.created_at as "createdAt", c.updated_at as "updatedAt",
            u.display_name as "userName", u.email as "userEmail"
     FROM note_comments c
     JOIN users u ON c.user_id = u.id
     WHERE c.note_id = $1
     ORDER BY c.created_at ASC`,
    [noteId]
  );

  return rows;
}

export async function createNoteComment(
  userId: string,
  noteId: string,
  params: CreateCommentParams
) {
  const allowed = await canAccessNote(userId, noteId, 'read');
  if (!allowed) {
    throw new ForbiddenError('You do not have permission to comment on this note.');
  }

  const trimmed = params.content?.trim();
  if (!trimmed) {
    throw new Error('Comment content cannot be empty.');
  }

  // Fetch Note details and commenter info
  const noteRes = await pool.query(
    `SELECT n.id, n.title, n.owner_id as "ownerId", w.org_id as "orgId"
     FROM notes n
     JOIN notebooks nb ON n.notebook_id = nb.id
     JOIN workspaces w ON nb.workspace_id = w.id
     WHERE n.id = $1`,
    [noteId]
  );
  if (noteRes.rows.length === 0) {
    throw new NotFoundError('Note not found.');
  }
  const note = noteRes.rows[0];

  const userRes = await pool.query('SELECT id, display_name, email FROM users WHERE id = $1', [userId]);
  const commenter = userRes.rows[0];
  const commenterName = commenter?.display_name || commenter?.email || '某成员';

  // Insert comment
  const { rows } = await pool.query(
    `INSERT INTO note_comments (note_id, user_id, content, parent_id)
     VALUES ($1, $2, $3, $4)
     RETURNING id, note_id as "noteId", user_id as "userId", content, parent_id as "parentId",
               created_at as "createdAt", updated_at as "updatedAt"`,
    [noteId, userId, trimmed, params.parentId || null]
  );
  const comment = {
    ...rows[0],
    userName: commenter?.display_name,
    userEmail: commenter?.email,
  };

  // Process @mentions (e.g. @Alice or @alice@corp.com)
  const mentionMatches = trimmed.match(/@([a-zA-Z0-9_\u4e00-\u9fa5.-]+)/g) || [];
  const notifiedUserIds = new Set<string>();

  for (const m of mentionMatches) {
    const term = m.slice(1).trim();
    if (!term) continue;

    // Search users in the same organization
    const matchUsers = await pool.query(
      `SELECT u.id, u.display_name, u.email
       FROM users u
       JOIN org_members om ON u.id = om.user_id
       WHERE om.org_id = $1 AND (
         u.display_name ILIKE $2 OR
         u.email ILIKE $2 || '%'
       )`,
      [note.orgId, term]
    );

    for (const target of matchUsers.rows) {
      if (target.id !== userId && !notifiedUserIds.has(target.id)) {
        notifiedUserIds.add(target.id);
        await createNotification({
          userId: target.id,
          actorId: userId,
          type: 'mention',
          title: `${commenterName} 在笔记《${note.title}》中提及了您`,
          content: trimmed.length > 150 ? trimmed.substring(0, 150) + '...' : trimmed,
          entityType: 'note',
          entityId: noteId,
        });
      }
    }
  }

  // Notify note owner if not the commenter and not already notified
  if (note.ownerId !== userId && !notifiedUserIds.has(note.ownerId)) {
    await createNotification({
      userId: note.ownerId,
      actorId: userId,
      type: 'comment',
      title: `${commenterName} 评论了您的笔记《${note.title}》`,
      content: trimmed.length > 150 ? trimmed.substring(0, 150) + '...' : trimmed,
      entityType: 'note',
      entityId: noteId,
    });
  }

  return comment;
}

export async function deleteNoteComment(userId: string, noteId: string, commentId: string) {
  const commRes = await pool.query(
    `SELECT c.id, c.user_id as "userId", n.owner_id as "noteOwnerId"
     FROM note_comments c
     JOIN notes n ON c.note_id = n.id
     WHERE c.id = $1 AND c.note_id = $2`,
    [commentId, noteId]
  );

  if (commRes.rows.length === 0) {
    throw new NotFoundError('Comment not found.');
  }

  const comment = commRes.rows[0];
  // Allow author or note owner to delete
  if (comment.userId !== userId && comment.noteOwnerId !== userId) {
    throw new ForbiddenError('You do not have permission to delete this comment.');
  }

  await pool.query('DELETE FROM note_comments WHERE id = $1', [commentId]);
  return { success: true, id: commentId };
}

// ==================== Notifications ====================

export async function listNotifications(
  userId: string,
  params: { isRead?: boolean; limit?: number; offset?: number } = {}
) {
  const limit = params.limit || 50;
  const offset = params.offset || 0;
  const conditions = ['n.user_id = $1'];
  const values: any[] = [userId];

  if (params.isRead !== undefined) {
    values.push(params.isRead);
    conditions.push(`n.is_read = $${values.length}`);
  }

  const countSql = `SELECT count(*) as total, count(*) FILTER (WHERE is_read = false) as unread FROM notifications WHERE user_id = $1`;
  const countRes = await pool.query(countSql, [userId]);
  const total = parseInt(countRes.rows[0]?.total || '0', 10);
  const unreadCount = parseInt(countRes.rows[0]?.unread || '0', 10);

  values.push(limit);
  values.push(offset);
  const itemSql = `
    SELECT n.id, n.user_id as "userId", n.actor_id as "actorId", n.type, n.title, n.content,
           n.entity_type as "entityType", n.entity_id as "entityId", n.is_read as "isRead",
           n.created_at as "createdAt",
           u.display_name as "actorName", u.email as "actorEmail"
    FROM notifications n
    LEFT JOIN users u ON n.actor_id = u.id
    WHERE ${conditions.join(' AND ')}
    ORDER BY n.created_at DESC
    LIMIT $${values.length - 1} OFFSET $${values.length}
  `;
  const itemRes = await pool.query(itemSql, values);

  return {
    total,
    unreadCount,
    items: itemRes.rows,
    limit,
    offset,
  };
}

export async function markNotificationRead(userId: string, notificationId: string) {
  const { rowCount } = await pool.query(
    'UPDATE notifications SET is_read = true WHERE id = $1 AND user_id = $2',
    [notificationId, userId]
  );
  if (rowCount === 0) {
    throw new NotFoundError('Notification not found.');
  }
  return { success: true, id: notificationId };
}

export async function markAllNotificationsRead(userId: string) {
  const { rowCount } = await pool.query(
    'UPDATE notifications SET is_read = true WHERE user_id = $1 AND is_read = false',
    [userId]
  );
  return { success: true, updatedCount: rowCount || 0 };
}
