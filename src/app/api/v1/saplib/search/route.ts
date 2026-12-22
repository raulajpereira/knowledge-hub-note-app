import { handler, json } from '@/server/http';
import { ApiError } from '@/server/errors';
import { allow } from '@/server/auth/rateLimit';
import { searchLibrary } from '@/server/saplib/service';
import { saplibAuth } from '@/server/saplib/http';

/** GET /saplib/search?q=&area=&kind=&module= — full text (and meaning, when on) over the library and the team's posts. */
export const GET = handler(async (req) => {
  const auth = await saplibAuth();
  if (!(await allow(`saplib-q:${auth.user.id}`, 120, 60))) throw new ApiError(429, 'too_many_requests');
  const sp = req.nextUrl.searchParams;
  const pick = (k: string, ok: string[]) => (ok.includes(sp.get(k) ?? '') ? sp.get(k)! : undefined);
  return json(
    await searchLibrary(auth, sp.get('q') ?? '', {
      area: pick('area', ['SuccessFactors', 'HCM', 'BTP']),
      kind: pick('kind', ['cert', 'lesson', 'guide', 'doc', 'tutorial']),
      module: sp.get('module') || undefined,
    }),
  );
});
