import { Router } from 'express';
import { requireAuth } from '../../middleware/auth';
import {
  searchNotes,
  getNote,
  listNotebooks,
  getContextPack,
} from './agent.controller';

export const agentRouter = Router();

// All Agent v1 endpoints strictly require authentication and RBAC resolution
agentRouter.get('/search', requireAuth, searchNotes);
agentRouter.get('/notes/:id', requireAuth, getNote);
agentRouter.get('/notebooks', requireAuth, listNotebooks);
agentRouter.get('/context/pack', requireAuth, getContextPack);
