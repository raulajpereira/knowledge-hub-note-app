import { body, handler, json } from '@/server/http';
import { idParam, type IdCtx } from '@/server/content/guard';
import { updatePost } from '@/server/saplib/service';
import { PostPatchZ, saplibAuth } from '@/server/saplib/http';

/** PATCH /saplib/posts/:id — the author edits their note or question. */
export const PATCH = handler(async (req, ctx: IdCtx) => {
  const auth = await saplibAuth();
  return json(await updatePost(auth, await idParam(ctx), await body(req, PostPatchZ)));
});

/** DELETE /saplib/posts/:id — the author removes it (kept, hidden: deleted_at). */
export const DELETE = handler(async (_req, ctx: IdCtx) =>
  json(await updatePost(await saplibAuth(), await idParam(ctx), { deleted: true })),
);
