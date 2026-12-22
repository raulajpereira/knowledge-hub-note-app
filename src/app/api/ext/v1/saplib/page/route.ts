import { json } from '@/server/http';
import { extAuth } from '@/server/helpdesk';
import { extHandler } from '@/server/helpdesk/http';
import { pageInfo } from '@/server/saplib/service';

/** GET /ext/v1/saplib/page?url= — the extension's panel on an SAP page: the library item, the team's posts. */
export const GET = extHandler(async (req) => {
  const auth = await extAuth(req, 'saplib');
  return json(await pageInfo(auth, req.nextUrl.searchParams.get('url') ?? ''));
});
