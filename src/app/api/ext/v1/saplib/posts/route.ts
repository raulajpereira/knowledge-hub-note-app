import { body, json } from '@/server/http';
import { ApiError } from '@/server/errors';
import { allow } from '@/server/auth/rateLimit';
import { extAuth } from '@/server/helpdesk';
import { extHandler } from '@/server/helpdesk/http';
import { createPost, normalizePageUrl } from '@/server/saplib/service';
import { PostZ } from '@/server/saplib/http';

/** POST /ext/v1/saplib/posts — a note or a question written in the panel on an SAP page. */
export const POST = extHandler(async (req) => {
  const auth = await extAuth(req, 'saplib');
  if (!(await allow(`saplib-post:${auth.user.id}`, 60, 3600))) throw new ApiError(429, 'too_many_requests');
  const b = await body(req, PostZ);
  return json(
    { post: await createPost(auth, { ...b, pageUrl: b.pageUrl ? normalizePageUrl(b.pageUrl) : '' }) },
    { status: 201 },
  );
});
