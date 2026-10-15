import { Response } from 'express';
import { AuthenticatedRequest } from '../../middleware/auth';
import {
  exportNoteMarkdown,
  exportNoteZip,
  exportNotebookZip,
  exportBatchNotesZip,
  ForbiddenError,
  NotFoundError,
} from './export.service';

export async function exportNoteController(req: AuthenticatedRequest, res: Response) {
  try {
    const userId = req.user?.id;
    if (!userId) {
      return res.status(401).json({ error: 'Authentication required' });
    }

    const noteId = String(req.params.id);
    const format = ((req.query.format as string) || '').toLowerCase().trim();

    if (!format || (format !== 'markdown' && format !== 'zip')) {
      return res.status(400).json({
        error: 'Invalid or missing format query parameter. Supported formats: "markdown", "zip".',
      });
    }

    const clientInfo = {
      ip: req.ip || (req.headers['x-forwarded-for'] as string) || req.socket.remoteAddress,
      userEmail: req.user?.email,
      userName: req.user?.displayName,
    };

    if (format === 'markdown') {
      const { filename, content } = await exportNoteMarkdown(userId, noteId, clientInfo);
      res.setHeader('Content-Type', 'text/markdown; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="${encodeURIComponent(filename)}"`);
      return res.status(200).send(content);
    }

    if (format === 'zip') {
      const { filename, buffer } = await exportNoteZip(userId, noteId, clientInfo);
      res.setHeader('Content-Type', 'application/zip');
      res.setHeader('Content-Disposition', `attachment; filename="${encodeURIComponent(filename)}"`);
      res.setHeader('Content-Length', buffer.length);
      return res.status(200).send(buffer);
    }
  } catch (err: any) {
    if (err instanceof ForbiddenError) {
      return res.status(403).json({ error: err.message });
    }
    if (err instanceof NotFoundError) {
      return res.status(404).json({ error: err.message });
    }
    console.error('[ExportError]', err);
    return res.status(500).json({ error: err.message || 'Internal server error during note export' });
  }
}

export async function exportNotebookController(req: AuthenticatedRequest, res: Response) {
  try {
    const userId = req.user?.id;
    if (!userId) {
      return res.status(401).json({ error: 'Authentication required' });
    }

    const notebookId = String(req.params.id);
    const clientInfo = {
      ip: req.ip || (req.headers['x-forwarded-for'] as string) || req.socket.remoteAddress,
      userEmail: req.user?.email,
      userName: req.user?.displayName,
    };

    const { filename, buffer } = await exportNotebookZip(userId, notebookId, clientInfo);
    res.setHeader('Content-Type', 'application/zip');
    res.setHeader('Content-Disposition', `attachment; filename="${encodeURIComponent(filename)}"`);
    res.setHeader('Content-Length', buffer.length);
    return res.status(200).send(buffer);
  } catch (err: any) {
    if (err instanceof ForbiddenError) {
      return res.status(403).json({ error: err.message });
    }
    if (err instanceof NotFoundError) {
      return res.status(404).json({ error: err.message });
    }
    console.error('[NotebookExportError]', err);
    return res.status(500).json({ error: err.message || 'Internal server error during notebook export' });
  }
}

export async function exportBatchNotesController(req: AuthenticatedRequest, res: Response) {
  try {
    const userId = req.user?.id;
    if (!userId) {
      return res.status(401).json({ error: 'Authentication required' });
    }

    const { noteIds } = req.body;
    if (!Array.isArray(noteIds) || noteIds.length === 0) {
      return res.status(400).json({ error: 'noteIds array is required and must not be empty' });
    }

    const clientInfo = {
      ip: req.ip || (req.headers['x-forwarded-for'] as string) || req.socket.remoteAddress,
      userEmail: req.user?.email,
      userName: req.user?.displayName,
    };

    const { filename, buffer } = await exportBatchNotesZip(userId, noteIds, clientInfo);
    res.setHeader('Content-Type', 'application/zip');
    res.setHeader('Content-Disposition', `attachment; filename="${encodeURIComponent(filename)}"`);
    res.setHeader('Content-Length', buffer.length);
    return res.status(200).send(buffer);
  } catch (err: any) {
    if (err instanceof ForbiddenError) {
      return res.status(403).json({ error: err.message });
    }
    console.error('[BatchExportError]', err);
    return res.status(500).json({ error: err.message || 'Internal server error during batch export' });
  }
}

