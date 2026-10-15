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
  emptyTrash,
  updateNotebook,
  deleteNotebook,
  restoreNote,
  permanentDeleteNote,
  listNoteVersions,
  getNoteVersion,
  restoreNoteVersion,
  listNotePermissions,
  grantNotePermission,
  revokeNotePermission,
  listSharedNotes,
  toggleNotePin,
  toggleNoteFavorite,
  toggleNotebookPin,
  toggleNotebookFavorite,
  createNoteFromTemplate,
  batchTrashNotes,
  batchTagNotes,
  batchMoveNotes,
  getNoteBacklinks,
} from './notes.controller';

import {
  exportNoteController,
  exportNotebookController,
  exportBatchNotesController,
} from '../export/export.controller';

import {
  listCommentsController,
  createCommentController,
  deleteCommentController,
} from '../collaboration/collaboration.controller';

export const notebookRouter = Router();
export const noteRouter = Router();

// Notebook routes
notebookRouter.post('/', requireAuth, createNotebook);
notebookRouter.get('/', requireAuth, listNotebooks);
notebookRouter.patch('/:id/pin', requireAuth, toggleNotebookPin);
notebookRouter.patch('/:id/favorite', requireAuth, toggleNotebookFavorite);
notebookRouter.get('/:id/export/zip', requireAuth, exportNotebookController);
notebookRouter.get('/:id', requireAuth, getNotebook);
notebookRouter.patch('/:id', requireAuth, updateNotebook);
notebookRouter.delete('/:id', requireAuth, deleteNotebook);
notebookRouter.get('/:notebookId/notes', requireAuth, listNotesByNotebook);

// Note routes
noteRouter.get('/', requireAuth, listNotes);
noteRouter.get('/search', requireAuth, searchNotes);
noteRouter.get('/trash', requireAuth, listTrash);
noteRouter.delete('/trash/empty', requireAuth, emptyTrash);
noteRouter.get('/shared', requireAuth, listSharedNotes);
noteRouter.post('/from-template/:templateId', requireAuth, createNoteFromTemplate);

// Batch operations
noteRouter.post('/batch/trash', requireAuth, batchTrashNotes);
noteRouter.post('/batch/tags', requireAuth, batchTagNotes);
noteRouter.post('/batch/move', requireAuth, batchMoveNotes);
noteRouter.post('/batch/export/zip', requireAuth, exportBatchNotesController);

noteRouter.post('/', requireAuth, createNote);
noteRouter.post('/:id/restore', requireAuth, restoreNote);
noteRouter.delete('/:id/permanent', requireAuth, permanentDeleteNote);
noteRouter.get('/:id/backlinks', requireAuth, getNoteBacklinks);
noteRouter.get('/:id/export', requireAuth, exportNoteController);
noteRouter.get('/:id/export/:format', requireAuth, (req, res) => {
  if (req.params.format) {
    req.query.format = req.params.format;
  }
  return exportNoteController(req, res);
});

// Version history routes
noteRouter.get('/:id/versions', requireAuth, listNoteVersions);
noteRouter.get('/:id/versions/:versionId', requireAuth, getNoteVersion);
noteRouter.post('/:id/versions/:versionId/restore', requireAuth, restoreNoteVersion);

// Permissions & Sharing routes
noteRouter.get('/:id/permissions', requireAuth, listNotePermissions);
noteRouter.post('/:id/permissions', requireAuth, grantNotePermission);
noteRouter.delete('/:id/permissions/:targetUserId', requireAuth, revokeNotePermission);

// Comments routes
noteRouter.get('/:id/comments', requireAuth, listCommentsController);
noteRouter.post('/:id/comments', requireAuth, createCommentController);
noteRouter.delete('/:id/comments/:commentId', requireAuth, deleteCommentController);

// Pinning & Favorites
noteRouter.patch('/:id/pin', requireAuth, toggleNotePin);
noteRouter.patch('/:id/favorite', requireAuth, toggleNoteFavorite);

noteRouter.get('/:id', requireAuth, getNote);
noteRouter.patch('/:id', requireAuth, updateNote);
noteRouter.put('/:id', requireAuth, updateNote);
noteRouter.delete('/:id', requireAuth, trashNote);
