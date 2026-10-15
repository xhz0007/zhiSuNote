import { Response } from 'express';
import { z } from 'zod';
import { AuthenticatedRequest } from '../../middleware/auth';
import * as templatesService from './templates.service';

function handleError(err: any, res: Response) {
  if (err.name === 'ForbiddenError') {
    return res.status(403).json({ error: err.message });
  }
  if (err.name === 'NotFoundError') {
    return res.status(404).json({ error: err.message });
  }
  console.error('[TemplatesController] Error:', err);
  return res.status(500).json({ error: err.message || 'Internal Server Error' });
}

export async function listTemplates(req: AuthenticatedRequest, res: Response) {
  try {
    const templates = await templatesService.listTemplates(req.user!.id);
    return res.status(200).json(templates);
  } catch (err) {
    return handleError(err, res);
  }
}

export async function getTemplate(req: AuthenticatedRequest, res: Response) {
  try {
    const template = await templatesService.getTemplateById(req.user!.id, String(req.params.id));
    return res.status(200).json(template);
  } catch (err) {
    return handleError(err, res);
  }
}

const createTemplateSchema = z.object({
  title: z.string().min(1, 'Title is required').max(500),
  content: z.string().default(''),
  contentFormat: z.string().optional().default('markdown'),
  description: z.string().optional().default(''),
  icon: z.string().optional().default('DocumentTextIcon'),
});

export async function createTemplate(req: AuthenticatedRequest, res: Response) {
  try {
    const parsed = createTemplateSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Validation failed', details: parsed.error.format() });
    }
    const template = await templatesService.createTemplate(req.user!.id, parsed.data);
    return res.status(201).json(template);
  } catch (err) {
    return handleError(err, res);
  }
}

export async function deleteTemplate(req: AuthenticatedRequest, res: Response) {
  try {
    const result = await templatesService.deleteTemplate(req.user!.id, String(req.params.id));
    return res.status(200).json(result);
  } catch (err) {
    return handleError(err, res);
  }
}

const instantiateSchema = z.object({
  notebookId: z.string().uuid('Valid notebookId is required'),
  title: z.string().optional(),
});

export async function instantiateTemplate(req: AuthenticatedRequest, res: Response) {
  try {
    const parsed = instantiateSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Validation failed', details: parsed.error.format() });
    }
    const newNote = await templatesService.instantiateTemplate(
      req.user!.id,
      String(req.params.id),
      parsed.data
    );
    return res.status(201).json(newNote);
  } catch (err) {
    return handleError(err, res);
  }
}
