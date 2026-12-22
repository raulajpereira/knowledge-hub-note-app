import { handler, json } from '@/server/http';
import { docIndex } from '@/server/saplib/service';
import { saplibAuth } from '@/server/saplib/http';

type Ctx = { params: Promise<{ key: string }> };

/** GET /saplib/m/:key/docs?repo= — the index (sections, page titles) of the module's open documentation. */
export const GET = handler(async (req, ctx: Ctx) => {
  await saplibAuth();
  const repo = req.nextUrl.searchParams.get('repo') ?? undefined;
  return json({ sections: await docIndex((await ctx.params).key, repo) });
});
