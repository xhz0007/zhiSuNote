import { Response } from 'express';
import { z } from 'zod';
import { AuthenticatedRequest } from '../../middleware/auth';
import * as tagsService from './tags.service';

const createTagSchema = z.object({
  name: z.string().min(1).max(100),
  color: z.string().max(50).optional(),
  orgId: z.string().uuid().optional(),
});

const addNoteTagSchema = z.object({
  tagId: z.string().uuid().optional(),
  name: z.string().min(1).max(100).optional(),
  color: z.string().max(50).optional(),
});

function handleError(err: any, res: Response) {
  if (err.name === 'ForbiddenError') {
    return res.status(403).json({ error: err.message });
  }
  if (err.name === 'NotFoundError') {
    return res.status(404).json({ error: err.message });
  }
  console.error('[TagsError]', err);
  return res.status(500).json({ error: err.message || 'Internal server error' });
}

export async function createTag(req: AuthenticatedRequest, res: Response) {
  try {
    const parsed = createTagSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Validation failed', details: parsed.error.format() });
    }
    const result = await tagsService.createTag(req.user!.id, parsed.data);
    return res.status(201).json(result);
  } catch (err) {
    return handleError(err, res);
  }
}

export async function listTags(req: AuthenticatedRequest, res: Response) {
  try {
    const orgId = req.query.orgId as string | undefined;
    const result = await tagsService.listTags(req.user!.id, orgId);
    return res.status(200).json(result);
  } catch (err) {
    return handleError(err, res);
  }
}

export async function addTagToNote(req: AuthenticatedRequest, res: Response) {
  try {
    const parsed = addNoteTagSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Validation failed', details: parsed.error.format() });
    }
    const noteId = String(req.params.noteId);
    const result = await tagsService.addTagToNote(req.user!.id, noteId, parsed.data);
    return res.status(200).json(result);
  } catch (err) {
    return handleError(err, res);
  }
}

export async function removeTagFromNote(req: AuthenticatedRequest, res: Response) {
  try {
    const noteId = String(req.params.noteId);
    const tagId = String(req.params.tagId);
    const result = await tagsService.removeTagFromNote(req.user!.id, noteId, tagId);
    return res.status(200).json(result);
  } catch (err) {
    return handleError(err, res);
  }
}

export async function getNoteTags(req: AuthenticatedRequest, res: Response) {
  try {
    const noteId = String(req.params.noteId);
    const result = await tagsService.getNoteTags(req.user!.id, noteId);
    return res.status(200).json(result);
  } catch (err) {
    return handleError(err, res);
  }
}
