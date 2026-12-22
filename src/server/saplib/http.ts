import 'server-only';
import { z } from 'zod';
import { requireContent } from '@/server/content/guard';
import { SAPLIB_MODULE_KEYS } from '@/lib/saplib';

/** The person in the app, with Biblioteca SAP in their plan. */
export const saplibAuth = () => requireContent('saplib');

export const PostZ = z.object({
  kind: z.enum(['note', 'question']),
  module: z.string().refine((m) => SAPLIB_MODULE_KEYS.has(m)),
  itemId: z.string().uuid().nullable().optional(),
  pageUrl: z.string().url().max(2000).optional(),
  pageTitle: z.string().max(500).optional(),
  body: z.string().trim().min(1).max(8000),
  answer: z.string().trim().max(8000).optional(),
});
export const PostPatchZ = z.object({
  body: z.string().trim().min(1).max(8000).optional(),
  answer: z.string().trim().max(8000).optional(),
});
export const DoneZ = z.object({ itemId: z.string().uuid(), done: z.boolean() });
