import { Response } from 'express';
import { AuthenticatedRequest } from '../../middleware/auth';
import {
  summarizeNote,
  askNote,
  getAiAuditLogs,
  ForbiddenError,
  NotFoundError,
} from './ai.service';
import { RateLimitError, TimeoutError } from './guard';

export async function summarizeNoteController(req: AuthenticatedRequest, res: Response) {
  try {
    const userId = req.user?.id;
    if (!userId) {
      return res.status(401).json({ error: 'Authentication required' });
    }

    const { noteId, provider, model } = req.body;
    if (!noteId) {
      return res.status(400).json({ error: 'noteId is required in request body' });
    }

    const result = await summarizeNote(userId, noteId, { provider, model });
    return res.status(200).json(result);
  } catch (err: any) {
    if (err instanceof ForbiddenError) {
      return res.status(403).json({ error: err.message });
    }
    if (err instanceof NotFoundError) {
      return res.status(404).json({ error: err.message });
    }
    if (err instanceof RateLimitError) {
      return res.status(429).json({ error: err.message });
    }
    if (err instanceof TimeoutError) {
      return res.status(504).json({ error: err.message });
    }
    console.error('[AiControllerError]', err);
    return res.status(500).json({ error: err.message || 'Internal AI service error' });
  }
}

export async function askNoteController(req: AuthenticatedRequest, res: Response) {
  try {
    const userId = req.user?.id;
    if (!userId) {
      return res.status(401).json({ error: 'Authentication required' });
    }

    const { noteId, question, provider, model } = req.body;
    if (!noteId || !question) {
      return res.status(400).json({ error: 'Both noteId and question are required in request body' });
    }

    const result = await askNote(userId, noteId, question, { provider, model });
    return res.status(200).json(result);
  } catch (err: any) {
    if (err instanceof ForbiddenError) {
      return res.status(403).json({ error: err.message });
    }
    if (err instanceof NotFoundError) {
      return res.status(404).json({ error: err.message });
    }
    if (err instanceof RateLimitError) {
      return res.status(429).json({ error: err.message });
    }
    if (err instanceof TimeoutError) {
      return res.status(504).json({ error: err.message });
    }
    console.error('[AiControllerError]', err);
    return res.status(500).json({ error: err.message || 'Internal AI service error' });
  }
}

export async function getAuditLogsController(req: AuthenticatedRequest, res: Response) {
  try {
    const userId = req.user?.id;
    if (!userId) {
      return res.status(401).json({ error: 'Authentication required' });
    }

    const limit = req.query.limit ? parseInt(req.query.limit as string, 10) : 20;
    const result = await getAiAuditLogs(userId, limit);
    return res.status(200).json(result);
  } catch (err: any) {
    console.error('[AiAuditError]', err);
    return res.status(500).json({ error: err.message || 'Failed to fetch AI audit logs' });
  }
}
