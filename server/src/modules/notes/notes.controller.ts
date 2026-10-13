import { Response } from 'express';
import { z } from 'zod';
import { AuthenticatedRequest } from '../../middleware/auth';
import * as notesService from './notes.service';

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
