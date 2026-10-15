import { Router } from 'express';
import multer from 'multer';
import { requireAuth } from '../../middleware/auth';
import { config } from '../../config';
import {
  uploadNoteAttachment,
  downloadAttachment,
  listNoteAttachments,
  deleteAttachment,
} from './attachments.controller';

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: config.storage.maxUploadSizeMb * 1024 * 1024,
  },
});

export const attachmentRouter = Router();

// Attachment routes
attachmentRouter.get('/:id', requireAuth, downloadAttachment);
attachmentRouter.get('/:id/download', requireAuth, downloadAttachment);
attachmentRouter.delete('/:id', requireAuth, deleteAttachment);

// Note-scoped attachment routes (can be mounted on /api/notes or standalone)
export const noteAttachmentRouter = Router({ mergeParams: true });
noteAttachmentRouter.post('/', requireAuth, upload.single('file'), uploadNoteAttachment);
noteAttachmentRouter.get('/', requireAuth, listNoteAttachments);
