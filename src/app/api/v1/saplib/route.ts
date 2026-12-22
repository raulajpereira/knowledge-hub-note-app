import { handler, json } from '@/server/http';
import { libraryOverview } from '@/server/saplib/service';
import { saplibAuth } from '@/server/saplib/http';

/** GET /saplib — the modules with their counts, the person's progress and the team's posts. */
export const GET = handler(async () => json(await libraryOverview(await saplibAuth())));
