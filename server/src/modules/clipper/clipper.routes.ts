import { Router } from 'express';
import { requireAuth } from '../../middleware/auth';
import { importClipperController } from './clipper.controller';

export const clipperRouter = Router();

clipperRouter.use(requireAuth);
clipperRouter.post('/import', importClipperController);
