import { Router } from 'express';
import { requireAuth } from '../../middleware/auth';
import {
  createNotebook,
  listNotebooks,
  getNotebook,
  createNote,
  getNote,
  updateNote,
  trashNote,
  listNotesByNotebook,
  searchNotes,
  listNotes,
  listTrash,
  updateNotebook,
  deleteNotebook,
  restoreNote,
  permanentDeleteNote,
} from './notes.controller';

import { exportNoteController } from '../export/export.controller';

export const notebookRouter = Router();
export const noteRouter = Router();

// Notebook routes
notebookRouter.post('/', requireAuth, createNotebook);
notebookRouter.get('/', requireAuth, listNotebooks);
notebookRouter.get('/:id', requireAuth, getNotebook);
notebookRouter.patch('/:id', requireAuth, updateNotebook);
notebookRouter.delete('/:id', requireAuth, deleteNotebook);
notebookRouter.get('/:notebookId/notes', requireAuth, listNotesByNotebook);

// Note routes
noteRouter.get('/', requireAuth, listNotes);
noteRouter.get('/search', requireAuth, searchNotes);
noteRouter.get('/trash', requireAuth, listTrash);
noteRouter.post('/', requireAuth, createNote);
noteRouter.post('/:id/restore', requireAuth, restoreNote);
noteRouter.delete('/:id/permanent', requireAuth, permanentDeleteNote);
noteRouter.get('/:id/export', requireAuth, exportNoteController);
noteRouter.get('/:id', requireAuth, getNote);
noteRouter.patch('/:id', requireAuth, updateNote);
noteRouter.delete('/:id', requireAuth, trashNote);
