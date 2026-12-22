import { body, handler, json } from '@/server/http';
import { ApiError } from '@/server/errors';
import { allow } from '@/server/auth/rateLimit';
import { createPost, listPosts } from '@/server/saplib/service';
import { PostZ, saplibAuth } from '@/server/saplib/http';

/** GET /saplib/posts?module=&kind= — the team's notes and practice questions. */
export const GET = handler(async (req) => {
  const auth = await saplibAuth();
  const sp = req.nextUrl.searchParams;
  const kind = sp.get('kind');
  return json({
    posts: await listPosts(auth, {
      module: sp.get('module') || undefined,
      kind: kind === 'note' || kind === 'question' ? kind : undefined,
    }),
  });
});

/** POST /saplib/posts — a note or a practice question (on a module, a page or a lesson). */
export const POST = handler(async (req) => {
  const auth = await saplibAuth();
  if (!(await allow(`saplib-post:${auth.user.id}`, 60, 3600))) throw new ApiError(429, 'too_many_requests');
  return json({ post: await createPost(auth, await body(req, PostZ)) }, { status: 201 });
});
