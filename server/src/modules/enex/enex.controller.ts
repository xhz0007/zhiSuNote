import { Response } from 'express';
import { AuthenticatedRequest } from '../../middleware/auth';
import { importEnex, ForbiddenError, NotFoundError } from './enex.service';

export async function importEnexController(req: AuthenticatedRequest, res: Response) {
  try {
    const userId = req.user?.id;
    if (!userId) {
      return res.status(401).json({ error: 'Authentication required' });
    }

    const { notebookId } = req.body;
    if (!notebookId) {
      return res.status(400).json({ error: 'notebookId is required in form body' });
    }

    if (!req.file) {
      return res.status(400).json({ error: 'No ENEX file uploaded. Send file under field "file"' });
    }

    const report = await importEnex(userId, notebookId, req.file.buffer);
    return res.status(200).json({
      success: true,
      report,
    });
  } catch (err: any) {
    if (err instanceof ForbiddenError) {
      return res.status(403).json({ error: err.message });
    }
    if (err instanceof NotFoundError) {
      return res.status(404).json({ error: err.message });
    }
    console.error('Error importing ENEX:', err);
    return res.status(500).json({ error: err.message || 'Internal server error during ENEX import' });
  }
}
