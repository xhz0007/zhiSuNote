import fs from 'fs';
import { Response } from 'express';
import { AuthenticatedRequest } from '../../middleware/auth';
import * as attachmentsService from './attachments.service';
import { contentDisposition } from '../../utils/filename';

function handleError(err: any, res: Response) {
  if (err.name === 'ForbiddenError') {
    return res.status(403).json({ error: err.message });
  }
  if (err.name === 'NotFoundError') {
    return res.status(404).json({ error: err.message });
  }
  console.error('[AttachmentsError]', err);
  return res.status(500).json({ error: err.message || 'Internal server error' });
}

export async function uploadNoteAttachment(req: AuthenticatedRequest, res: Response) {
  try {
    const file = req.file;
    if (!file) {
      return res.status(400).json({ error: 'No file uploaded in "file" field.' });
    }

    const noteId = String(req.params.noteId);
    const result = await attachmentsService.uploadAttachment(req.user!.id, noteId, file);
    return res.status(201).json(result);
  } catch (err) {
    return handleError(err, res);
  }
}

export async function downloadAttachment(req: AuthenticatedRequest, res: Response) {
  try {
    const attachmentId = String(req.params.id);
    const { attachment, filePath } = await attachmentsService.getAttachmentFileForDownload(
      req.user!.id,
      attachmentId,
      {
        ip: req.ip || (req.headers['x-forwarded-for'] as string) || req.socket.remoteAddress,
        userEmail: req.user?.email,
        userName: req.user?.displayName,
      }
    );

    const totalSize = Number(attachment.byte_size);
    const etag = `"${attachment.id}-${totalSize}-${new Date(attachment.created_at || Date.now()).getTime()}"`;

    res.setHeader('Accept-Ranges', 'bytes');
    res.setHeader('ETag', etag);
    res.setHeader('Cache-Control', 'private, max-age=86400, must-revalidate');

    // 1. ETag conditional check (If-None-Match)
    const ifNoneMatch = req.headers['if-none-match'];
    if (ifNoneMatch && (ifNoneMatch === etag || ifNoneMatch === `W/${etag}`)) {
      return res.status(304).end();
    }

    res.setHeader('Content-Type', attachment.mime_type || 'application/octet-stream');
    res.setHeader('Content-Disposition', contentDisposition(attachment.filename));

    // 2. HTTP Range streaming check
    const rangeHeader = req.headers.range;
    if (rangeHeader && rangeHeader.startsWith('bytes=')) {
      const parts = rangeHeader.replace(/bytes=/, '').split('-');
      const start = parseInt(parts[0], 10);
      const end = parts[1] ? parseInt(parts[1], 10) : totalSize - 1;

      if (isNaN(start) || isNaN(end) || start >= totalSize || end >= totalSize || start > end) {
        res.setHeader('Content-Range', `bytes */${totalSize}`);
        return res.status(416).end();
      }

      const chunkSize = end - start + 1;
      res.status(206);
      res.setHeader('Content-Range', `bytes ${start}-${end}/${totalSize}`);
      res.setHeader('Content-Length', chunkSize);

      const stream = fs.createReadStream(filePath, { start, end });
      stream.on('error', (streamErr) => {
        console.error('[AttachmentStreamError]', streamErr);
        if (!res.headersSent) res.status(500).end();
      });
      return stream.pipe(res);
    }

    // Full file download
    res.setHeader('Content-Length', totalSize);
    const stream = fs.createReadStream(filePath);
    stream.on('error', (streamErr) => {
      console.error('[AttachmentStreamError]', streamErr);
      if (!res.headersSent) res.status(500).end();
    });
    return stream.pipe(res);
  } catch (err) {
    return handleError(err, res);
  }
}

export async function listNoteAttachments(req: AuthenticatedRequest, res: Response) {
  try {
    const noteId = String(req.params.noteId);
    const attachments = await attachmentsService.listNoteAttachments(req.user!.id, noteId);
    return res.status(200).json(attachments);
  } catch (err) {
    return handleError(err, res);
  }
}

export async function deleteAttachment(req: AuthenticatedRequest, res: Response) {
  try {
    const attachmentId = String(req.params.id);
    const result = await attachmentsService.deleteAttachment(req.user!.id, attachmentId);
    return res.status(200).json(result);
  } catch (err) {
    return handleError(err, res);
  }
}
