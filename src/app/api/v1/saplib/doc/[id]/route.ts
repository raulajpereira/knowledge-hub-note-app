import { handler, json } from '@/server/http';
import { idParam, type IdCtx } from '@/server/content/guard';
import { readDoc } from '@/server/saplib/service';
import { saplibAuth } from '@/server/saplib/http';

/** GET /saplib/doc/:id — one page of the open documentation, as safe HTML, with the team's notes on it. */
export const GET = handler(async (_req, ctx: IdCtx) =>
  json({ doc: await readDoc(await saplibAuth(), await idParam(ctx)) }),
);
