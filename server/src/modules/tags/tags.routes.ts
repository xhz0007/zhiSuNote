import { Router } from 'express';
import { requireAuth } from '../../middleware/auth';
import {
  createTag,
  listTags,
  addTagToNote,
  removeTagFromNote,
  getNoteTags,
} from './tags.controller';

export const tagRouter = Router();

// Tags routes: /api/tags
tagRouter.post('/', requireAuth, createTag);
tagRouter.get('/', requireAuth, listTags);

// Note-scoped tag routes: /api/notes/:noteId/tags
export const noteTagRouter = Router({ mergeParams: true });
noteTagRouter.post('/', requireAuth, addTagToNote);
noteTagRouter.delete('/:tagId', requireAuth, removeTagFromNote);
noteTagRouter.get('/', requireAuth, getNoteTags);
