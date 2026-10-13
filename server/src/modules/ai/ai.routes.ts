import { Router } from 'express';
import { requireAuth } from '../../middleware/auth';
import {
  summarizeNoteController,
  askNoteController,
  getAuditLogsController,
} from './ai.controller';

const router = Router();

router.post('/summarize', requireAuth, summarizeNoteController);
router.post('/ask', requireAuth, askNoteController);
router.get('/audit', requireAuth, getAuditLogsController);

export const aiRouter = router;
