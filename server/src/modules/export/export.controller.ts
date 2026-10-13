import { Response } from 'express';
import { AuthenticatedRequest } from '../../middleware/auth';
import {
  exportNoteMarkdown,
  exportNoteZip,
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

    if (format === 'markdown') {
      const { filename, content } = await exportNoteMarkdown(userId, noteId);
      res.setHeader('Content-Type', 'text/markdown; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="${encodeURIComponent(filename)}"`);
      return res.status(200).send(content);
    }

    if (format === 'zip') {
      const { filename, buffer } = await exportNoteZip(userId, noteId);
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
