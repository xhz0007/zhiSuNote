import { pool } from '../../db';
import { canAccessNotebook } from '../../middleware/permission';
import { ForbiddenError, NotFoundError, createNote } from '../notes/notes.service';

export interface TemplateRecord {
  id: string;
  title: string;
  content: string;
  contentFormat: string;
  category: string;
  description: string;
  icon: string;
  ownerId: string | null;
  isSystem: boolean;
  createdAt: string;
  updatedAt: string;
}

export async function listTemplates(userId: string): Promise<TemplateRecord[]> {
  const { rows } = await pool.query(
    `SELECT id, title, content, content_format as "contentFormat",
            category, description, icon, owner_id as "ownerId",
            is_system as "isSystem", created_at as "createdAt", updated_at as "updatedAt"
     FROM templates
     WHERE is_system = true OR owner_id = $1
     ORDER BY is_system DESC, created_at DESC`,
    [userId]
  );
  return rows;
}

export async function getTemplateById(userId: string, templateId: string): Promise<TemplateRecord> {
  const { rows } = await pool.query(
    `SELECT id, title, content, content_format as "contentFormat",
            category, description, icon, owner_id as "ownerId",
            is_system as "isSystem", created_at as "createdAt", updated_at as "updatedAt"
     FROM templates
     WHERE id = $1 AND (is_system = true OR owner_id = $2)`,
    [templateId, userId]
  );
  if (rows.length === 0) {
    throw new NotFoundError('Template not found or access denied.');
  }
  return rows[0];
}

export async function createTemplate(
  userId: string,
  params: {
    title: string;
    content: string;
    contentFormat?: string;
    description?: string;
    icon?: string;
  }
): Promise<TemplateRecord> {
  const { rows } = await pool.query(
    `INSERT INTO templates (title, content, content_format, category, description, icon, owner_id, is_system)
     VALUES ($1, $2, $3, 'custom', $4, $5, $6, false)
     RETURNING id, title, content, content_format as "contentFormat",
               category, description, icon, owner_id as "ownerId",
               is_system as "isSystem", created_at as "createdAt", updated_at as "updatedAt"`,
    [
      params.title.trim(),
      params.content || '',
      params.contentFormat || 'markdown',
      params.description || '',
      params.icon || 'DocumentTextIcon',
      userId,
    ]
  );
  return rows[0];
}

export async function deleteTemplate(userId: string, templateId: string): Promise<{ success: boolean; id: string }> {
  const { rows } = await pool.query(
    'SELECT id, is_system, owner_id FROM templates WHERE id = $1',
    [templateId]
  );
  if (rows.length === 0) {
    throw new NotFoundError('Template not found.');
  }
  const tmpl = rows[0];
  if (tmpl.is_system) {
    throw new ForbiddenError('System templates cannot be deleted.');
  }
  if (tmpl.owner_id !== userId) {
    throw new ForbiddenError('You can only delete your own custom templates.');
  }

  await pool.query('DELETE FROM templates WHERE id = $1', [templateId]);
  return { success: true, id: templateId };
}

export async function instantiateTemplate(
  userId: string,
  templateId: string,
  params: { notebookId: string; title?: string }
) {
  const template = await getTemplateById(userId, templateId);
  const allowed = await canAccessNotebook(userId, params.notebookId, 'write');
  if (!allowed) {
    throw new ForbiddenError('You do not have permission to create notes in this notebook.');
  }

  const finalTitle = params.title?.trim() || `${template.title} - ${new Date().toISOString().slice(0, 10)}`;

  const newNote = await createNote(userId, {
    notebookId: params.notebookId,
    title: finalTitle,
    content: template.content,
    contentFormat: template.contentFormat || 'markdown',
  });

  return newNote;
}
