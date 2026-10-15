import { Router } from 'express';
import { requireAuth } from '../../middleware/auth';
import { requirePermission } from '../../middleware/permission';
import {
  getAiConfigController,
  updateAiConfigController,
  testAiConnectionController,
} from './ai-config.controller';

export const aiConfigRouter = Router();

// All AI config endpoints require user authentication and 'ai.manage' permission
aiConfigRouter.use(requireAuth);
aiConfigRouter.use(requirePermission('ai.manage'));

aiConfigRouter.get('/', getAiConfigController);
aiConfigRouter.put('/', updateAiConfigController);
aiConfigRouter.post('/test', testAiConnectionController);
