import { Response } from 'express';
import { AuthenticatedRequest } from '../../middleware/auth';
import * as attachmentsService from './attachments.service';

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
      attachmentId
    );

    res.setHeader('Content-Type', attachment.mime_type || 'application/octet-stream');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="${encodeURIComponent(attachment.filename)}"`
    );
    res.setHeader('Content-Length', attachment.byte_size);

    return res.sendFile(filePath);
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
