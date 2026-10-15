import { Response } from 'express';
import { AuthenticatedRequest } from '../../middleware/auth';
import * as workspaceService from './workspaces.service';
import { z } from 'zod';

export async function listWorkspaces(req: AuthenticatedRequest, res: Response) {
  try {
    const workspaces = await workspaceService.listUserWorkspaces(req.user!.id);
    return res.status(200).json(workspaces);
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
}

export async function createWorkspace(req: AuthenticatedRequest, res: Response) {
  try {
    const schema = z.object({
      name: z.string().min(1, 'Workspace name is required').max(100),
      description: z.string().optional(),
      isPrivate: z.boolean().optional(),
      orgId: z.string().uuid().optional(),
    });

    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Validation failed', details: parsed.error.format() });
    }

    const ws = await workspaceService.createWorkspace(req.user!.id, parsed.data);
    return res.status(201).json(ws);
  } catch (err: any) {
    const status = err.name === 'ForbiddenError' ? 403 : 500;
    return res.status(status).json({ error: err.message });
  }
}

export async function updateWorkspace(req: AuthenticatedRequest, res: Response) {
  try {
    const { id } = req.params;
    const schema = z.object({
      name: z.string().min(1).max(100).optional(),
      description: z.string().optional(),
    });

    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Validation failed', details: parsed.error.format() });
    }

    const workspaceId = String(req.params.id);
    const updated = await workspaceService.updateWorkspace(req.user!.id, workspaceId, parsed.data);
    return res.status(200).json(updated);
  } catch (err: any) {
    const status = err.name === 'ForbiddenError' ? 403 : err.name === 'NotFoundError' ? 404 : 500;
    return res.status(status).json({ error: err.message });
  }
}
