import { NextResponse } from 'next/server';
import { handler, json } from '@/server/http';
import { ApiError } from '@/server/errors';
import { allow } from '@/server/auth/rateLimit';
import { idParam, MG_MODULES, requireAnyContent, requireContent, type IdCtx } from '@/server/content/guard';
import { LOGO_MAX, deleteProjectLogo, putProjectLogo, readProjectLogo } from '@/server/content/mgPhoto';

/** GET /mg/projects/:id/logo?v=<version> — versioned URL, so cacheable. */
export const GET = handler(async (_req, ctx: IdCtx) => {
  const auth = await requireAnyContent(MG_MODULES);
  const p = await readProjectLogo(auth, await idParam(ctx));
  return new NextResponse(Buffer.from(p.body), {
    headers: {
      'Content-Type': p.type,
      'Cache-Control': 'private, max-age=31536000, immutable',
      'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy': "default-src 'none'",
    },
  });
});

/** PUT /mg/projects/:id/logo — raw image body (PNG/JPEG/WebP, ≤ 1 MB); replaces the previous one. */
export const PUT = handler(async (req, ctx: IdCtx) => {
  const auth = await requireContent('mg_projects');
  if (!(await allow(`mglogo:${auth.user.id}`, 60, 600))) throw new ApiError(429, 'too_many_requests');
  if (Number(req.headers.get('content-length') ?? 0) > LOGO_MAX)
    throw new ApiError(413, 'file_too_large', undefined, { max: LOGO_MAX });
  const v = await putProjectLogo(auth, await idParam(ctx), new Uint8Array(await req.arrayBuffer()));
  return json({ logo: v });
});

export const DELETE = handler(async (_req, ctx: IdCtx) => {
  const auth = await requireContent('mg_projects');
  await deleteProjectLogo(auth, await idParam(ctx));
  return json({ ok: true });
});
