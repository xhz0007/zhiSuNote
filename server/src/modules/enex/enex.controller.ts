import { Response } from 'express';
import { AuthenticatedRequest } from '../../middleware/auth';
import {
  importEnex,
  generateEnexReconciliationMarkdown,
  ForbiddenError,
  NotFoundError,
} from './enex.service';
import { pool } from '../../db';
import { contentDisposition } from '../../utils/filename';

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

    const nbRes = await pool.query('SELECT name FROM notebooks WHERE id = $1', [notebookId]);
    const notebookName = nbRes.rows[0]?.name || '目标笔记本';

    const report = await importEnex(userId, notebookId, req.file.buffer);
    const reportMarkdown = generateEnexReconciliationMarkdown(report, notebookName);

    return res.status(200).json({
      success: true,
      report,
      reportMarkdown,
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

export async function downloadEnexReportController(req: AuthenticatedRequest, res: Response) {
  try {
    const { report, notebookName } = req.body;
    if (!report) {
      return res.status(400).json({ error: 'Report data is required' });
    }

    const md = generateEnexReconciliationMarkdown(report, notebookName);
    const filename = `enex-reconciliation-report-${Date.now()}.md`;

    res.setHeader('Content-Type', 'text/markdown; charset=utf-8');
    res.setHeader('Content-Disposition', contentDisposition(filename));
    return res.status(200).send(md);
  } catch (err: any) {
    console.error('Error downloading ENEX report:', err);
    return res.status(500).json({ error: err.message || 'Internal server error' });
  }
}

