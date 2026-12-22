import { body, handler, json } from '@/server/http';
import { setDone } from '@/server/saplib/service';
import { DoneZ, saplibAuth } from '@/server/saplib/http';

/** PUT /saplib/progress { itemId, done } — a lesson done (or not) by the person. */
export const PUT = handler(async (req) => {
  const auth = await saplibAuth();
  const b = await body(req, DoneZ);
  return json(await setDone(auth, b.itemId, b.done));
});
