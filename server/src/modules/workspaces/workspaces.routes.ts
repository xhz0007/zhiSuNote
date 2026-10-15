import { Router } from 'express';
import { requireAuth } from '../../middleware/auth';
import { listWorkspaces, createWorkspace, updateWorkspace } from './workspaces.controller';

export const workspacesRouter = Router();

workspacesRouter.get('/', requireAuth, listWorkspaces);
workspacesRouter.post('/', requireAuth, createWorkspace);
workspacesRouter.patch('/:id', requireAuth, updateWorkspace);
