import { body, json } from '@/server/http';
import { extAuth } from '@/server/helpdesk';
import { extHandler } from '@/server/helpdesk/http';
import { setDone } from '@/server/saplib/service';
import { DoneZ } from '@/server/saplib/http';

/** POST /ext/v1/saplib/progress { itemId, done } — "Lição feita", from the panel on SAP Learning. */
export const POST = extHandler(async (req) => {
  const auth = await extAuth(req, 'saplib');
  const b = await body(req, DoneZ);
  return json(await setDone(auth, b.itemId, b.done));
});
