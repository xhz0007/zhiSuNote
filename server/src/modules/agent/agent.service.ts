import { pool } from '../../db';
import { canAccessNote } from '../../middleware/permission';
import { listNotebooks, getNoteById, NotFoundError, ForbiddenError } from '../notes/notes.service';

export interface AgentSearchItem {
  id: string;
  title: string;
  snippet: string;
  notebookId: string;
  notebookName: string;
  tags: string[];
  createdAt: string;
  updatedAt: string;
}

export interface AgentNoteDetail {
  id: string;
  title: string;
  content: string;
  contentFormat: string;
  notebook: {
    id: string;
    name: string;
  };
  tags: string[];
  author: {
    id: string;
    displayName: string;
  };
  createdAt: string;
  updatedAt: string;
}

export interface AgentNotebookItem {
  id: string;
  name: string;
  description: string;
  workspaceId: string;
  parentId: string | null;
  noteCount: number;
  isPinned: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface ContextPackResult {
  markdown: string;
  meta: {
    noteCount: number;
    totalFound: number;
    charCount: number;
    noteIds: string[];
    truncated: boolean;
    omittedCount: number;
  };
}

/**
 * Searches notes visible to user under strict RBAC constraints for Agent consumption.
 */
export async function searchNotesForAgent(
  userId: string,
  params: { q?: string; notebookId?: string; tag?: string; limit?: number }
): Promise<AgentSearchItem[]> {
  const limit = Math.min(Math.max(params.limit || 20, 1), 100);
  const values: any[] = [userId];
  const conditions: string[] = [
    'n.is_trashed = false',
    `(
      n.owner_id = $1
      OR EXISTS (
        SELECT 1 FROM note_permissions np
        WHERE np.note_id = n.id AND (
          np.user_id = $1 OR
          np.dept_id IN (SELECT dept_id FROM org_members WHERE user_id = $1 AND dept_id IS NOT NULL)
        )
      )
      OR (w.owner_id = $1 OR wm.role IN ('owner', 'editor', 'viewer'))
    )`
  ];

  if (params.notebookId) {
    values.push(params.notebookId.trim());
    conditions.push(`n.notebook_id = $${values.length}`);
  }

  if (params.tag) {
    values.push(params.tag.trim());
    conditions.push(`EXISTS (
      SELECT 1 FROM note_tags nt
      JOIN tags t ON nt.tag_id = t.id
      WHERE nt.note_id = n.id AND (t.name = $${values.length} OR t.id::text = $${values.length})
    )`);
  }

  if (params.q && params.q.trim()) {
    values.push(params.q.trim());
    const qIdx = values.length;
    conditions.push(`(
      to_tsvector('simple', coalesce(n.title, '') || ' ' || coalesce(n.content, '')) @@ plainto_tsquery('simple', $${qIdx})
      OR n.title ILIKE '%' || $${qIdx} || '%'
      OR n.content ILIKE '%' || $${qIdx} || '%'
    )`);
  }

  values.push(limit);
  const limitIdx = values.length;

  const query = `
    SELECT 
      n.id,
      n.title,
      n.content,
      n.notebook_id as "notebookId",
      nb.name as "notebookName",
      n.created_at as "createdAt",
      n.updated_at as "updatedAt",
      COALESCE(
        json_agg(
          t.name
        ) FILTER (WHERE t.name IS NOT NULL),
        '[]'
      ) as tags
    FROM notes n
    JOIN notebooks nb ON n.notebook_id = nb.id
    JOIN workspaces w ON nb.workspace_id = w.id
    LEFT JOIN workspace_members wm ON w.id = wm.workspace_id AND wm.user_id = $1
    LEFT JOIN note_tags nt ON n.id = nt.note_id
    LEFT JOIN tags t ON nt.tag_id = t.id
    WHERE ${conditions.join(' AND ')}
    GROUP BY n.id, nb.name, nb.workspace_id
    ORDER BY n.is_pinned DESC, n.updated_at DESC
    LIMIT $${limitIdx}
  `;

  const { rows } = await pool.query(query, values);

  return rows.map((r: any) => {
    const rawContent = (r.content || '').replace(/[\r\n]+/g, ' ').trim();
    const snippet = rawContent.length > 150 ? rawContent.substring(0, 150) + '...' : rawContent;
    return {
      id: r.id,
      title: r.title,
      snippet,
      notebookId: r.notebookId,
      notebookName: r.notebookName,
      tags: Array.isArray(r.tags) ? r.tags : [],
      createdAt: new Date(r.createdAt).toISOString(),
      updatedAt: new Date(r.updatedAt).toISOString(),
    };
  });
}

/**
 * Retrieves full note content in Markdown with RBAC security check.
 */
export async function getNoteForAgent(userId: string, noteId: string): Promise<AgentNoteDetail> {
  const note = await getNoteById(userId, noteId);

  const tags = Array.isArray(note.tags)
    ? note.tags.map((t: any) => (typeof t === 'string' ? t : t.name)).filter(Boolean)
    : [];

  return {
    id: note.id,
    title: note.title,
    content: note.content || '',
    contentFormat: note.contentFormat || 'markdown',
    notebook: {
      id: note.notebookId,
      name: note.notebookName,
    },
    tags,
    author: {
      id: note.ownerId,
      displayName: note.ownerName,
    },
    createdAt: new Date(note.createdAt).toISOString(),
    updatedAt: new Date(note.updatedAt).toISOString(),
  };
}

/**
 * Lists notebooks accessible to the agent caller.
 */
export async function listNotebooksForAgent(userId: string): Promise<AgentNotebookItem[]> {
  const notebooks = await listNotebooks(userId);
  return notebooks.map((nb: any) => ({
    id: nb.id,
    name: nb.name,
    description: nb.description || '',
    workspaceId: nb.workspaceId,
    parentId: nb.parentId || null,
    noteCount: Number(nb.note_count || 0),
    isPinned: Boolean(nb.isPinned),
    createdAt: new Date(nb.createdAt).toISOString(),
    updatedAt: new Date(nb.updatedAt).toISOString(),
  }));
}

/**
 * Aggregates multiple notes into an ordered, single Markdown document
 * with automatic character-limit truncation and detailed metadata.
 */
export async function generateContextPack(
  userId: string,
  params: { ids?: string[]; notebookId?: string; tag?: string; maxChars?: number }
): Promise<ContextPackResult> {
  const maxChars = Math.min(Math.max(params.maxChars || 50000, 500), 500000);
  let targetNotes: any[] = [];
  const criteriaParts: string[] = [];

  if (params.ids && params.ids.length > 0) {
    criteriaParts.push(`ids=[${params.ids.join(', ')}]`);
    // Filter accessible notes one by one to respect strict RBAC
    const accessibleIds: string[] = [];
    for (const rawId of params.ids) {
      const cleanId = rawId.trim();
      if (!cleanId) continue;
      try {
        const canRead = await canAccessNote(userId, cleanId, 'read');
        if (canRead) {
          accessibleIds.push(cleanId);
        }
      } catch {
        // ignore invalid UUIDs or permission errors
      }
    }

    if (accessibleIds.length > 0) {
      const { rows } = await pool.query(
        `SELECT n.id, n.title, n.content, n.notebook_id as "notebookId", nb.name as "notebookName",
                n.is_pinned as "isPinned", n.updated_at as "updatedAt",
                COALESCE(
                  json_agg(t.name) FILTER (WHERE t.name IS NOT NULL),
                  '[]'
                ) as tags
         FROM notes n
         JOIN notebooks nb ON n.notebook_id = nb.id
         LEFT JOIN note_tags nt ON n.id = nt.note_id
         LEFT JOIN tags t ON nt.tag_id = t.id
         WHERE n.id = ANY($1::uuid[]) AND n.is_trashed = false
         GROUP BY n.id, nb.name
         ORDER BY n.is_pinned DESC, n.updated_at DESC`,
        [accessibleIds]
      );
      targetNotes = rows;
    }
  } else if (params.notebookId) {
    criteriaParts.push(`notebookId=${params.notebookId}`);
    const searchRes = await pool.query(
      `SELECT n.id, n.title, n.content, n.notebook_id as "notebookId", nb.name as "notebookName",
              n.is_pinned as "isPinned", n.updated_at as "updatedAt",
              COALESCE(
                json_agg(t.name) FILTER (WHERE t.name IS NOT NULL),
                '[]'
              ) as tags
       FROM notes n
       JOIN notebooks nb ON n.notebook_id = nb.id
       JOIN workspaces w ON nb.workspace_id = w.id
       LEFT JOIN workspace_members wm ON w.id = wm.workspace_id AND wm.user_id = $1
       LEFT JOIN note_tags nt ON n.id = nt.note_id
       LEFT JOIN tags t ON nt.tag_id = t.id
       WHERE n.notebook_id = $2 AND n.is_trashed = false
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
       GROUP BY n.id, nb.name
       ORDER BY n.is_pinned DESC, n.updated_at DESC`,
      [userId, params.notebookId]
    );
    targetNotes = searchRes.rows;
  } else if (params.tag) {
    criteriaParts.push(`tag=${params.tag}`);
    const searchRes = await pool.query(
      `SELECT n.id, n.title, n.content, n.notebook_id as "notebookId", nb.name as "notebookName",
              n.is_pinned as "isPinned", n.updated_at as "updatedAt",
              COALESCE(
                json_agg(t.name) FILTER (WHERE t.name IS NOT NULL),
                '[]'
              ) as tags
       FROM notes n
       JOIN notebooks nb ON n.notebook_id = nb.id
       JOIN workspaces w ON nb.workspace_id = w.id
       LEFT JOIN workspace_members wm ON w.id = wm.workspace_id AND wm.user_id = $1
       LEFT JOIN note_tags nt ON n.id = nt.note_id
       LEFT JOIN tags t ON nt.tag_id = t.id
       WHERE n.is_trashed = false
         AND EXISTS (
           SELECT 1 FROM note_tags nt2
           JOIN tags t2 ON nt2.tag_id = t2.id
           WHERE nt2.note_id = n.id AND (t2.name = $2 OR t2.id::text = $2)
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
       GROUP BY n.id, nb.name
       ORDER BY n.is_pinned DESC, n.updated_at DESC`,
      [userId, params.tag]
    );
    targetNotes = searchRes.rows;
  } else {
    throw new Error('At least one filter required: ids, notebookId, or tag.');
  }

  const timestampIso = new Date().toISOString();
  let markdown = `# 知序知识库上下文包 (Zhisu Context Pack)\n\n`;
  markdown += `> 生成时间: ${timestampIso}\n`;
  markdown += `> 来源系统: 知序企业知识库 (Zhisu Knowledge Base)\n`;
  markdown += `> 过滤检索条件: ${criteriaParts.join(' & ') || '全部'}\n`;
  markdown += `> 检索匹配候选: ${targetNotes.length} 篇\n\n`;

  if (targetNotes.length === 0) {
    markdown += `*未检索到符合权限与过滤条件的有效笔记文档。*\n`;
    return {
      markdown,
      meta: {
        noteCount: 0,
        totalFound: 0,
        charCount: markdown.length,
        noteIds: [],
        truncated: false,
        omittedCount: 0,
      },
    };
  }

  const includedIds: string[] = [];
  let truncated = false;
  let omittedCount = 0;

  for (let i = 0; i < targetNotes.length; i++) {
    const note = targetNotes[i];
    const tags = Array.isArray(note.tags) ? note.tags.join(', ') : '';
    const noteSection = `---

## 笔记 [${i + 1}]: ${note.title}
- **笔记 ID**: \`${note.id}\`
- **所属笔记本**: ${note.notebookName}
- **标签体系**: ${tags || '无'}
- **最后更新**: ${new Date(note.updatedAt).toISOString()}

### 正文内容
${note.content ? note.content.trim() : '*(正文为空)*'}

`;

    // Check if adding this note will exceed character budget
    if (markdown.length + noteSection.length > maxChars) {
      // If no notes added yet, slice this single note
      if (includedIds.length === 0) {
        const headerPart = `---

## 笔记 [1]: ${note.title}
- **笔记 ID**: \`${note.id}\`
- **所属笔记本**: ${note.notebookName}
- **标签体系**: ${tags || '无'}
- **最后更新**: ${new Date(note.updatedAt).toISOString()}

### 正文内容 (部分截断)
`;
        const budgetForContent = Math.max(100, maxChars - markdown.length - headerPart.length - 200);
        const slicedContent = (note.content || '').substring(0, budgetForContent);
        markdown += headerPart + slicedContent + `\n\n*(正文由于超出最大字符限制已截断...)*\n\n`;
        includedIds.push(note.id);
      }

      truncated = true;
      omittedCount = targetNotes.length - includedIds.length;
      markdown += `---\n\n> [!WARNING]\n> 上下文已达到上限截断（Context truncated: remaining notes omitted due to character limit）。\n> 本包已成功收纳 ${includedIds.length} 篇笔记，已略过 ${omittedCount} 篇。可通过调大 maxChars 参数或缩小检索范围获取完整文档。\n`;
      break;
    }

    markdown += noteSection;
    includedIds.push(note.id);
  }

  return {
    markdown,
    meta: {
      noteCount: includedIds.length,
      totalFound: targetNotes.length,
      charCount: markdown.length,
      noteIds: includedIds,
      truncated,
      omittedCount,
    },
  };
}
