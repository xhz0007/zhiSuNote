import { Response } from 'express';
import { AuthenticatedRequest } from '../../middleware/auth';
import * as collabService from './collaboration.service';
import { ForbiddenError, NotFoundError } from '../notes/notes.service';

function handleError(err: any, res: Response) {
  if (err instanceof ForbiddenError || err.name === 'ForbiddenError') {
    return res.status(403).json({ error: err.message });
  }
  if (err instanceof NotFoundError || err.name === 'NotFoundError') {
    return res.status(404).json({ error: err.message });
  }
  console.error('[CollabError]', err);
  return res.status(500).json({ error: err.message || 'Internal server error' });
}

// ==================== Comments Handlers ====================

export async function listCommentsController(req: AuthenticatedRequest, res: Response) {
  try {
    const noteId = String(req.params.id);
    const comments = await collabService.listNoteComments(req.user!.id, noteId);
    return res.status(200).json(comments);
  } catch (err) {
    return handleError(err, res);
  }
}

export async function createCommentController(req: AuthenticatedRequest, res: Response) {
  try {
    const noteId = String(req.params.id);
    const { content, parentId } = req.body;
    if (!content || !content.trim()) {
      return res.status(400).json({ error: 'Comment content is required' });
    }

    const comment = await collabService.createNoteComment(req.user!.id, noteId, {
      content,
      parentId,
    });
    return res.status(201).json(comment);
  } catch (err) {
    return handleError(err, res);
  }
}

export async function deleteCommentController(req: AuthenticatedRequest, res: Response) {
  try {
    const noteId = String(req.params.id);
    const commentId = String(req.params.commentId);
    const result = await collabService.deleteNoteComment(req.user!.id, noteId, commentId);
    return res.status(200).json(result);
  } catch (err) {
    return handleError(err, res);
  }
}

// ==================== Notifications Handlers ====================

export async function listNotificationsController(req: AuthenticatedRequest, res: Response) {
  try {
    const isReadParam = req.query.isRead;
    const isRead = isReadParam !== undefined ? isReadParam === 'true' : undefined;
    const limit = parseInt((req.query.limit as string) || '50', 10);
    const offset = parseInt((req.query.offset as string) || '0', 10);

    const result = await collabService.listNotifications(req.user!.id, {
      isRead,
      limit,
      offset,
    });
    return res.status(200).json(result);
  } catch (err) {
    return handleError(err, res);
  }
}

export async function markNotificationReadController(req: AuthenticatedRequest, res: Response) {
  try {
    const notificationId = String(req.params.id);
    const result = await collabService.markNotificationRead(req.user!.id, notificationId);
    return res.status(200).json(result);
  } catch (err) {
    return handleError(err, res);
  }
}

export async function markAllNotificationsReadController(req: AuthenticatedRequest, res: Response) {
  try {
    const result = await collabService.markAllNotificationsRead(req.user!.id);
    return res.status(200).json(result);
  } catch (err) {
    return handleError(err, res);
  }
}
