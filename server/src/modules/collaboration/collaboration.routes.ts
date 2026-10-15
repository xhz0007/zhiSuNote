import { Router } from 'express';
import { requireAuth } from '../../middleware/auth';
import {
  listNotificationsController,
  markNotificationReadController,
  markAllNotificationsReadController,
} from './collaboration.controller';

const router = Router();

router.get('/', requireAuth, listNotificationsController);
router.patch('/:id/read', requireAuth, markNotificationReadController);
router.post('/read-all', requireAuth, markAllNotificationsReadController);

export const notificationsRouter = router;
