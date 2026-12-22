// Biblioteca SAP vectors: a few items at a time, after the sync and then every
// few minutes, so the one-vCPU worker stays responsive. Catalogue items get
// one vector (title, summary, product, phase); documentation pages up to
// DOC_CHUNKS (the rest of a long page is found by full-text search).
import { sql } from 'drizzle-orm';
import { db } from '@/db/client';
import { chunkHash, chunkText } from '@/lib/search/text';
import { embed, modelId } from './search/embedder';

const DOC_CHUNKS = 4;
const BATCH = 4;

type Row = {
  id: string;
  kind: string;
  title: string;
  summary: string;
  product: string;
  phase: string;
  body: string | null;
};

/** Texts embedded for one item. */
export function sapLibTexts(r: Row): string[] {
  const head = [r.title, r.summary, r.product, r.phase].filter(Boolean).join('. ');
  if (r.kind !== 'doc' || !r.body) return [head];
  const chunks = chunkText(`${r.title}\n\n${r.body}`, { max: DOC_CHUNKS });
  return chunks.length ? chunks : [head];
}

/** Embeds up to `limit` items whose vectors are missing or older than the item. */
export async function embedSapLib(limit = 120): Promise<number> {
  const model = modelId();
  const rows = (await db().execute(sql`
    select i.id, i.kind, i.title, i.summary, i.product, i.phase, i.body
    from sap_lib_items i
    where i.gone_at is null
      and not exists (select 1 from sap_lib_vectors v
                      where v.item_id = i.id and v.model = ${model} and v.updated_at >= i.updated_at)
    order by case i.kind when 'cert' then 0 when 'guide' then 1 when 'course' then 2 when 'doc' then 3 else 4 end, i.id
    limit ${limit}`)) as unknown as Row[];
  let n = 0;
  for (const r of rows) {
    const texts = sapLibTexts(r);
    const vecs: number[][] = [];
    for (let i = 0; i < texts.length; i += BATCH)
      vecs.push(...(await embed(texts.slice(i, i + BATCH), 'passage')));
    await db().transaction(async (tx) => {
      await tx.execute(sql`delete from sap_lib_vectors where item_id = ${r.id}::uuid`);
      for (let c = 0; c < vecs.length; c++)
        await tx.execute(sql`insert into sap_lib_vectors (item_id, chunk_no, content_hash, model, embedding)
          values (${r.id}::uuid, ${c}, ${chunkHash(texts[c]!, model)}, ${model}, ${`[${vecs[c]!.join(',')}]`}::vector)`);
    });
    n++;
  }
  return n;
}
