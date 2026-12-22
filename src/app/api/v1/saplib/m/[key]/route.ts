import { handler, json } from '@/server/http';
import { moduleDetail } from '@/server/saplib/service';
import { saplibAuth } from '@/server/saplib/http';

type Ctx = { params: Promise<{ key: string }> };

/** GET /saplib/m/:key — certifications, study programme (with the person's lessons done), guides, docs, posts. */
export const GET = handler(async (_req, ctx: Ctx) =>
  json(await moduleDetail(await saplibAuth(), (await ctx.params).key)),
);
