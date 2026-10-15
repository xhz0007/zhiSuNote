import { Response } from 'express';
import { AuthenticatedRequest } from '../../middleware/auth';
import { importClippedUrl } from './clipper.service';
import { ForbiddenError } from '../notes/notes.service';

export async function importClipperController(req: AuthenticatedRequest, res: Response) {
  try {
    const userId = req.user?.id;
    if (!userId) {
      return res.status(401).json({ error: '请先登录系统' });
    }

    const { url, notebookId, title, contentHtml, contentText } = req.body;
    if (!url || !notebookId) {
      return res.status(400).json({ error: 'url 和 notebookId 为必填参数' });
    }

    const result = await importClippedUrl(
      userId,
      { url, notebookId, title, contentHtml, contentText },
      req.ip
    );

    return res.status(201).json(result);
  } catch (err: any) {
    console.error('[importClipperController]', err);
    if (err instanceof ForbiddenError || err.name === 'ForbiddenError' || err.message?.includes('Permission Denied')) {
      return res.status(403).json({ error: err.message });
    }
    return res.status(400).json({ error: err.message || '剪藏导入失败' });
  }
}
