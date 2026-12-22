import { handler, json, clientIp } from '@/server/http';
import { ApiError } from '@/server/errors';
import { allow } from '@/server/auth/rateLimit';
import { pairExtension } from '@/server/helpdesk';
import { saplibAuth } from '@/server/saplib/http';

/** POST /saplib/pair — the browser extension's token (the team's panel on SAP pages), handed over by the page. */
export const POST = handler(async (req) => {
  const auth = await saplibAuth();
  if (!(await allow(`hd-pair:${auth.user.id}`, 10, 3600))) throw new ApiError(429, 'too_many_requests');
  return json(await pairExtension(auth, { ip: clientIp(req) }), { status: 201 });
});
