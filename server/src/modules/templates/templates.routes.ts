import { Router } from 'express';
import { requireAuth } from '../../middleware/auth';
import {
  listTemplates,
  getTemplate,
  createTemplate,
  deleteTemplate,
  instantiateTemplate,
} from './templates.controller';

export const templatesRouter = Router();

templatesRouter.get('/', requireAuth, listTemplates);
templatesRouter.post('/', requireAuth, createTemplate);
templatesRouter.get('/:id', requireAuth, getTemplate);
templatesRouter.delete('/:id', requireAuth, deleteTemplate);
templatesRouter.post('/:id/instantiate', requireAuth, instantiateTemplate);
