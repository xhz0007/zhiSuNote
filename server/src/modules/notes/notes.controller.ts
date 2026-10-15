import { Response } from 'express';
import { z } from 'zod';
import { AuthenticatedRequest } from '../../middleware/auth';
import * as notesService from './notes.service';
import * as templatesService from '../templates/templates.service';

const createNotebookSchema = z.object({
  workspaceId: z.string().uuid(),
  name: z.string().min(1).max(255),
  description: z.string().optional(),
  parentId: z.string().uuid().optional(),
});

const createNoteSchema = z.object({
  notebookId: z.string().uuid(),
  title: z.string().min(1).max(500),
  content: z.string().optional(),
  contentFormat: z.enum(['markdown', 'html']).optional(),
});

const updateNoteSchema = z.object({
  title: z.string().min(1).max(500).optional(),
  content: z.string().optional(),
  notebookId: z.string().uuid().optional(),
  isPinned: z.boolean().optional(),
  isFavorite: z.boolean().optional(),
});

function handleError(err: any, res: Response) {
  if (err.name === 'ForbiddenError') {
    return res.status(403).json({ error: err.message });
  }
  if (err.name === 'NotFoundError') {
    return res.status(404).json({ error: err.message });
  }
  console.error('[NotesError]', err);
  return res.status(500).json({ error: err.message || 'Internal server error' });
}

// ==================== Notebook Handlers ====================

export async function createNotebook(req: AuthenticatedRequest, res: Response) {
  try {
    const parsed = createNotebookSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Validation failed', details: parsed.error.format() });
    }
    const result = await notesService.createNotebook(req.user!.id, parsed.data);
    return res.status(201).json(result);
  } catch (err) {
    return handleError(err, res);
  }
}

export async function listNotebooks(req: AuthenticatedRequest, res: Response) {
  try {
    const workspaceId = req.query.workspaceId as string | undefined;
    const result = await notesService.listNotebooks(req.user!.id, workspaceId);
    return res.status(200).json(result);
  } catch (err) {
    return handleError(err, res);
  }
}

export async function getNotebook(req: AuthenticatedRequest, res: Response) {
  try {
    const result = await notesService.getNotebookById(req.user!.id, String(req.params.id));
    return res.status(200).json(result);
  } catch (err) {
    return handleError(err, res);
  }
}

export async function updateNotebook(req: AuthenticatedRequest, res: Response) {
  try {
    const result = await notesService.updateNotebook(req.user!.id, String(req.params.id), req.body);
    return res.status(200).json(result);
  } catch (err) {
    return handleError(err, res);
  }
}

export async function deleteNotebook(req: AuthenticatedRequest, res: Response) {
  try {
    const result = await notesService.deleteNotebook(req.user!.id, String(req.params.id));
    return res.status(200).json(result);
  } catch (err) {
    return handleError(err, res);
  }
}

// ==================== Note Handlers ====================

export async function createNote(req: AuthenticatedRequest, res: Response) {
  try {
    const parsed = createNoteSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Validation failed', details: parsed.error.format() });
    }
    const result = await notesService.createNote(req.user!.id, parsed.data);
    return res.status(201).json(result);
  } catch (err) {
    return handleError(err, res);
  }
}

export async function getNote(req: AuthenticatedRequest, res: Response) {
  try {
    const result = await notesService.getNoteById(req.user!.id, String(req.params.id));
    return res.status(200).json(result);
  } catch (err) {
    return handleError(err, res);
  }
}

export async function updateNote(req: AuthenticatedRequest, res: Response) {
  try {
    const parsed = updateNoteSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Validation failed', details: parsed.error.format() });
    }
    const result = await notesService.updateNote(req.user!.id, String(req.params.id), parsed.data);
    return res.status(200).json(result);
  } catch (err) {
    return handleError(err, res);
  }
}

export async function trashNote(req: AuthenticatedRequest, res: Response) {
  try {
    const result = await notesService.trashNote(req.user!.id, String(req.params.id));
    return res.status(200).json(result);
  } catch (err) {
    return handleError(err, res);
  }
}

export async function listNotesByNotebook(req: AuthenticatedRequest, res: Response) {
  try {
    const result = await notesService.listNotesInNotebook(req.user!.id, String(req.params.notebookId));
    return res.status(200).json(result);
  } catch (err) {
    return handleError(err, res);
  }
}

export async function searchNotes(req: AuthenticatedRequest, res: Response) {
  try {
    const q = (req.query.q as string) || '';
    const workspaceId = req.query.workspaceId as string | undefined;
    const tag = req.query.tag as string | undefined;
    const limit = req.query.limit ? parseInt(req.query.limit as string, 10) : 20;
    const offset = req.query.offset ? parseInt(req.query.offset as string, 10) : 0;

    const result = await notesService.searchNotes(req.user!.id, {
      query: q,
      workspaceId,
      tag,
      limit,
      offset,
    });
    return res.status(200).json(result);
  } catch (err) {
    return handleError(err, res);
  }
}

const listNotesQuerySchema = z.object({
  notebookId: z.string().uuid().optional(),
  tag: z.string().min(1).optional(),
  q: z.string().optional(),
  sortBy: z.enum(['updatedAt', 'createdAt', 'title'], {
    errorMap: () => ({ message: 'Invalid sortBy parameter. Must be one of: updatedAt, createdAt, title' }),
  }).optional(),
  sortOrder: z.enum(['asc', 'desc'], {
    errorMap: () => ({ message: 'Invalid sortOrder parameter. Must be one of: asc, desc' }),
  }).optional(),
  limit: z.coerce.number().int().min(1).max(100).optional(),
  offset: z.coerce.number().int().min(0).optional(),
  includeTrashed: z.enum(['true', 'false']).optional(),
  isPinned: z.enum(['true', 'false']).optional(),
  isFavorite: z.enum(['true', 'false']).optional(),
  startDate: z.string().optional(),
  endDate: z.string().optional(),
  hasAttachment: z.enum(['true', 'false']).optional(),
});

export async function listNotes(req: AuthenticatedRequest, res: Response) {
  try {
    const parsed = listNotesQuerySchema.safeParse(req.query);
    if (!parsed.success) {
      return res.status(400).json({
        error: 'Validation failed',
        details: parsed.error.format(),
      });
    }

    const {
      notebookId,
      tag,
      q,
      sortBy = 'updatedAt',
      sortOrder = 'desc',
      limit = 20,
      offset = 0,
      includeTrashed = 'false',
    } = parsed.data;

    const result = await notesService.listNotes(req.user!.id, {
      notebookId,
      tag,
      q,
      sortBy,
      sortOrder,
      limit,
      offset,
      includeTrashed: includeTrashed === 'true',
      isPinned: parsed.data.isPinned !== undefined ? parsed.data.isPinned === 'true' : undefined,
      isFavorite: parsed.data.isFavorite !== undefined ? parsed.data.isFavorite === 'true' : undefined,
      startDate: parsed.data.startDate,
      endDate: parsed.data.endDate,
      hasAttachment: parsed.data.hasAttachment !== undefined ? parsed.data.hasAttachment === 'true' : undefined,
    });
    return res.status(200).json(result);
  } catch (err) {
    return handleError(err, res);
  }
}

export async function listTrash(req: AuthenticatedRequest, res: Response) {
  try {
    const limit = req.query.limit ? parseInt(req.query.limit as string, 10) : 20;
    const offset = req.query.offset ? parseInt(req.query.offset as string, 10) : 0;
    const result = await notesService.listTrash(req.user!.id, { limit, offset });
    return res.status(200).json(result);
  } catch (err) {
    return handleError(err, res);
  }
}

export async function restoreNote(req: AuthenticatedRequest, res: Response) {
  try {
    const noteId = String(req.params.id);
    const result = await notesService.restoreNote(req.user!.id, noteId);
    return res.status(200).json(result);
  } catch (err) {
    return handleError(err, res);
  }
}

export async function permanentDeleteNote(req: AuthenticatedRequest, res: Response) {
  try {
    const noteId = String(req.params.id);
    const result = await notesService.permanentDeleteNote(req.user!.id, noteId);
    return res.status(200).json(result);
  } catch (err) {
    return handleError(err, res);
  }
}

export async function emptyTrash(req: AuthenticatedRequest, res: Response) {
  try {
    const result = await notesService.emptyTrash(req.user!.id);
    return res.status(200).json(result);
  } catch (err) {
    return handleError(err, res);
  }
}

// ==================== Note Version History Handlers ====================

export async function listNoteVersions(req: AuthenticatedRequest, res: Response) {
  try {
    const noteId = String(req.params.id);
    const versions = await notesService.listNoteVersions(req.user!.id, noteId);
    return res.status(200).json(versions);
  } catch (err) {
    return handleError(err, res);
  }
}

export async function getNoteVersion(req: AuthenticatedRequest, res: Response) {
  try {
    const noteId = String(req.params.id);
    const versionId = String(req.params.versionId);
    const version = await notesService.getNoteVersion(req.user!.id, noteId, versionId);
    return res.status(200).json(version);
  } catch (err) {
    return handleError(err, res);
  }
}

export async function restoreNoteVersion(req: AuthenticatedRequest, res: Response) {
  try {
    const noteId = String(req.params.id);
    const versionId = String(req.params.versionId);
    const result = await notesService.restoreNoteVersion(req.user!.id, noteId, versionId);
    return res.status(200).json(result);
  } catch (err) {
    return handleError(err, res);
  }
}

// ==================== Note Sharing & Permissions Handlers ====================

export async function listNotePermissions(req: AuthenticatedRequest, res: Response) {
  try {
    const noteId = String(req.params.id);
    const result = await notesService.listNotePermissions(req.user!.id, noteId);
    return res.status(200).json(result);
  } catch (err) {
    return handleError(err, res);
  }
}

const grantPermissionSchema = z.object({
  email: z.string().email().optional(),
  targetUserId: z.string().uuid().optional(),
  role: z.enum(['viewer', 'editor'], {
    errorMap: () => ({ message: "Role must be either 'viewer' or 'editor'" }),
  }),
});

export async function grantNotePermission(req: AuthenticatedRequest, res: Response) {
  try {
    const noteId = String(req.params.id);
    const parsed = grantPermissionSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Validation failed', details: parsed.error.format() });
    }
    const result = await notesService.grantNotePermission(req.user!.id, noteId, parsed.data);
    return res.status(200).json(result);
  } catch (err) {
    return handleError(err, res);
  }
}

export async function revokeNotePermission(req: AuthenticatedRequest, res: Response) {
  try {
    const noteId = String(req.params.id);
    const targetUserId = String(req.params.targetUserId);
    const result = await notesService.revokeNotePermission(req.user!.id, noteId, targetUserId);
    return res.status(200).json(result);
  } catch (err) {
    return handleError(err, res);
  }
}

export async function listSharedNotes(req: AuthenticatedRequest, res: Response) {
  try {
    const limit = req.query.limit ? parseInt(req.query.limit as string, 10) : 50;
    const offset = req.query.offset ? parseInt(req.query.offset as string, 10) : 0;
    const result = await notesService.listSharedNotes(req.user!.id, limit, offset);
    return res.status(200).json(result);
  } catch (err) {
    return handleError(err, res);
  }
}

// ==================== Pinning & Favorites Handlers ====================

export async function toggleNotePin(req: AuthenticatedRequest, res: Response) {
  try {
    const isPinned = req.body.isPinned !== undefined ? Boolean(req.body.isPinned) : undefined;
    const result = await notesService.toggleNotePin(req.user!.id, String(req.params.id), isPinned);
    return res.status(200).json(result);
  } catch (err) {
    return handleError(err, res);
  }
}

export async function toggleNoteFavorite(req: AuthenticatedRequest, res: Response) {
  try {
    const isFavorite = req.body.isFavorite !== undefined ? Boolean(req.body.isFavorite) : undefined;
    const result = await notesService.toggleNoteFavorite(req.user!.id, String(req.params.id), isFavorite);
    return res.status(200).json(result);
  } catch (err) {
    return handleError(err, res);
  }
}

export async function toggleNotebookPin(req: AuthenticatedRequest, res: Response) {
  try {
    const isPinned = req.body.isPinned !== undefined ? Boolean(req.body.isPinned) : undefined;
    const result = await notesService.updateNotebook(req.user!.id, String(req.params.id), { isPinned });
    return res.status(200).json(result);
  } catch (err) {
    return handleError(err, res);
  }
}

export async function toggleNotebookFavorite(req: AuthenticatedRequest, res: Response) {
  try {
    const isFavorite = req.body.isFavorite !== undefined ? Boolean(req.body.isFavorite) : undefined;
    const result = await notesService.updateNotebook(req.user!.id, String(req.params.id), { isFavorite });
    return res.status(200).json(result);
  } catch (err) {
    return handleError(err, res);
  }
}

export async function createNoteFromTemplate(req: AuthenticatedRequest, res: Response) {
  try {
    const templateId = String(req.params.templateId);
    const notebookId = req.body.notebookId;
    if (!notebookId) {
      return res.status(400).json({ error: 'notebookId is required' });
    }
    const result = await templatesService.instantiateTemplate(req.user!.id, templateId, {
      notebookId,
      title: req.body.title,
    });
    return res.status(201).json(result);
  } catch (err) {
    return handleError(err, res);
  }
}

// ==================== Batch Handlers ====================

const batchTrashSchema = z.object({
  noteIds: z.array(z.string().uuid()).min(1),
});

export async function batchTrashNotes(req: AuthenticatedRequest, res: Response) {
  try {
    const parsed = batchTrashSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Validation failed', details: parsed.error.format() });
    }
    const result = await notesService.batchTrashNotes(req.user!.id, parsed.data.noteIds);
    return res.status(200).json(result);
  } catch (err) {
    return handleError(err, res);
  }
}

const batchTagSchema = z.object({
  noteIds: z.array(z.string().uuid()).min(1),
  tagIds: z.array(z.string().uuid()).min(1),
  action: z.enum(['add', 'remove']).optional(),
});

export async function batchTagNotes(req: AuthenticatedRequest, res: Response) {
  try {
    const parsed = batchTagSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Validation failed', details: parsed.error.format() });
    }
    const result = await notesService.batchTagNotes(
      req.user!.id,
      parsed.data.noteIds,
      parsed.data.tagIds,
      parsed.data.action || 'add'
    );
    return res.status(200).json(result);
  } catch (err) {
    return handleError(err, res);
  }
}

const batchMoveSchema = z.object({
  noteIds: z.array(z.string().uuid()).min(1),
  targetNotebookId: z.string().uuid(),
});

export async function batchMoveNotes(req: AuthenticatedRequest, res: Response) {
  try {
    const parsed = batchMoveSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Validation failed', details: parsed.error.format() });
    }
    const result = await notesService.batchMoveNotes(
      req.user!.id,
      parsed.data.noteIds,
      parsed.data.targetNotebookId
    );
    return res.status(200).json(result);
  } catch (err) {
    return handleError(err, res);
  }
}

export async function getNoteBacklinks(req: AuthenticatedRequest, res: Response) {
  try {
    const noteId = String(req.params.id);
    const backlinks = await notesService.getNoteBacklinks(req.user!.id, noteId);
    return res.status(200).json(backlinks);
  } catch (err) {
    return handleError(err, res);
  }
}
