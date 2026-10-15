import { Response } from 'express';
import { AuthenticatedRequest } from '../../middleware/auth';
import { recordSystemAuditLog } from '../admin/audit.service';
import * as agentService from './agent.service';

function handleError(err: any, res: Response) {
  if (err.name === 'ForbiddenError') {
    return res.status(403).json({ error: err.message });
  }
  if (err.name === 'NotFoundError') {
    return res.status(404).json({ error: err.message });
  }
  if (err.message && err.message.includes('required')) {
    return res.status(400).json({ error: err.message });
  }
  console.error('[AgentController] Error:', err);
  return res.status(500).json({ error: err.message || 'Internal Agent API error' });
}

function getClientIp(req: AuthenticatedRequest): string {
  return (
    (req.headers['x-forwarded-for'] as string) ||
    req.socket.remoteAddress ||
    req.ip ||
    '127.0.0.1'
  );
}

/**
 * GET /api/agent/v1/search
 * Query params: q, notebookId, tag, limit
 */
export async function searchNotes(req: AuthenticatedRequest, res: Response) {
  try {
    const userId = req.user!.id;
    const q = req.query.q as string | undefined;
    const notebookId = req.query.notebookId as string | undefined;
    const tag = req.query.tag as string | undefined;
    const limit = req.query.limit ? parseInt(req.query.limit as string, 10) : 20;

    const results = await agentService.searchNotesForAgent(userId, {
      q,
      notebookId,
      tag,
      limit,
    });

    // Record audit log for agent search
    await recordSystemAuditLog({
      userId: req.user?.id,
      userEmail: req.user?.email,
      userName: req.user?.displayName,
      action: 'AGENT_SEARCH',
      targetType: 'agent_api',
      targetId: null,
      details: {
        query: q || null,
        notebookId: notebookId || null,
        tag: tag || null,
        limit,
        resultCount: results.length,
      },
      ipAddress: getClientIp(req),
    });

    return res.status(200).json(results);
  } catch (err) {
    return handleError(err, res);
  }
}

/**
 * GET /api/agent/v1/notes/:id
 */
export async function getNote(req: AuthenticatedRequest, res: Response) {
  try {
    const userId = req.user!.id;
    const noteId = String(req.params.id);

    const note = await agentService.getNoteForAgent(userId, noteId);

    // Record audit log for agent reading note content
    await recordSystemAuditLog({
      userId: req.user?.id,
      userEmail: req.user?.email,
      userName: req.user?.displayName,
      action: 'AGENT_NOTE_READ',
      targetType: 'note',
      targetId: noteId,
      details: {
        noteTitle: note.title,
        notebook: note.notebook,
        charCount: note.content.length,
      },
      ipAddress: getClientIp(req),
    });

    return res.status(200).json(note);
  } catch (err) {
    return handleError(err, res);
  }
}

/**
 * GET /api/agent/v1/notebooks
 */
export async function listNotebooks(req: AuthenticatedRequest, res: Response) {
  try {
    const userId = req.user!.id;
    const notebooks = await agentService.listNotebooksForAgent(userId);

    await recordSystemAuditLog({
      userId: req.user?.id,
      userEmail: req.user?.email,
      userName: req.user?.displayName,
      action: 'AGENT_NOTEBOOKS_LIST',
      targetType: 'notebook',
      targetId: null,
      details: {
        notebookCount: notebooks.length,
      },
      ipAddress: getClientIp(req),
    });

    return res.status(200).json(notebooks);
  } catch (err) {
    return handleError(err, res);
  }
}

/**
 * GET /api/agent/v1/context/pack
 * Query params: ids, notebookId, tag, maxChars
 */
export async function getContextPack(req: AuthenticatedRequest, res: Response) {
  try {
    const userId = req.user!.id;
    const notebookId = req.query.notebookId as string | undefined;
    const tag = req.query.tag as string | undefined;
    const maxChars = req.query.maxChars ? parseInt(req.query.maxChars as string, 10) : undefined;

    let ids: string[] | undefined;
    if (req.query.ids) {
      if (Array.isArray(req.query.ids)) {
        ids = req.query.ids.map(String);
      } else {
        ids = String(req.query.ids)
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean);
      }
    }

    if (!ids && !notebookId && !tag) {
      return res.status(400).json({
        error: 'At least one filter required: ids, notebookId, or tag',
      });
    }

    const pack = await agentService.generateContextPack(userId, {
      ids,
      notebookId,
      tag,
      maxChars,
    });

    await recordSystemAuditLog({
      userId: req.user?.id,
      userEmail: req.user?.email,
      userName: req.user?.displayName,
      action: 'AGENT_CONTEXT_PACK',
      targetType: 'context_pack',
      targetId: notebookId || (ids ? ids.join(',') : tag || null),
      details: {
        meta: pack.meta,
        filters: {
          ids: ids || null,
          notebookId: notebookId || null,
          tag: tag || null,
          maxChars: maxChars || 50000,
        },
      },
      ipAddress: getClientIp(req),
    });

    return res.status(200).json(pack);
  } catch (err) {
    return handleError(err, res);
  }
}
