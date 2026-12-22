import 'server-only';
import { createHash } from 'node:crypto';
import { and, eq, inArray, isNull, like, notInArray, sql } from 'drizzle-orm';
import { db } from '@/db/client';
import { sapLibItems, sapLibSources } from '@/db/schema';
import { SAPLIB_REPOS, docWebUrl, openLicenseOf, sapLibModule, type SapLibRepo } from '@/lib/saplib';
import catalog from './catalog.json';
import { readTarGz } from './tar';

// Biblioteca SAP, filled by the worker only:
//  * the catalogue (certifications, study programmes, official guides): a
//    snapshot collected from SAP Learning and the SAP Help Portal, shipped with
//    the app and imported when its version changes;
//  * the openly licensed documentation (SAP-docs on GitHub, CC BY 4.0; CAP,
//    Apache-2.0): read from each repository's archive once a week, only when
//    its last commit changed, and only while its LICENSE is still an open one.
// Nothing is ever deleted: what a source stops having is marked gone_at.

type Seed = {
  ext: string;
  kind: string;
  area: string;
  module: string;
  parentExt?: string;
  sort?: number;
  title: string;
  summary?: string;
  url?: string;
  phase?: string;
  product?: string;
  source: string;
  license?: string;
  meta?: Record<string, unknown>;
  body?: string;
};

const hashOf = (x: unknown) => createHash('sha256').update(JSON.stringify(x)).digest('hex').slice(0, 32);
const CATALOG_SOURCES = ['learning', 'help', 'manual', 'developers', 'architecture'];

/** Upserts rows by ext; only rows whose content changed are rewritten (and so re-embedded). */
async function upsert(rows: Seed[]): Promise<number> {
  let changed = 0;
  for (let i = 0; i < rows.length; i += 300) {
    const part = rows.slice(i, i + 300).map((r) => ({
      ext: r.ext,
      kind: r.kind,
      area: r.area,
      module: r.module,
      parentExt: r.parentExt ?? '',
      sort: r.sort ?? 0,
      title: r.title.slice(0, 480) || '—',
      summary: (r.summary ?? '').slice(0, 3900),
      url: (r.url ?? '').slice(0, 2000),
      phase: r.phase ?? '',
      product: r.product ?? '',
      source: r.source,
      license: r.license ?? '',
      meta: r.meta ?? {},
      body: r.body ?? null,
      hash: hashOf(r),
      goneAt: null,
      updatedAt: new Date(),
    }));
    const res = await db()
      .insert(sapLibItems)
      .values(part)
      .onConflictDoUpdate({
        target: sapLibItems.ext,
        set: {
          kind: sql`excluded.kind`,
          area: sql`excluded.area`,
          module: sql`excluded.module`,
          parentExt: sql`excluded.parent_ext`,
          sort: sql`excluded.sort`,
          title: sql`excluded.title`,
          summary: sql`excluded.summary`,
          url: sql`excluded.url`,
          phase: sql`excluded.phase`,
          product: sql`excluded.product`,
          source: sql`excluded.source`,
          license: sql`excluded.license`,
          meta: sql`excluded.meta`,
          body: sql`excluded.body`,
          hash: sql`excluded.hash`,
          goneAt: sql`null`,
          updatedAt: sql`now()`,
        },
        setWhere: sql`${sapLibItems.hash} <> excluded.hash or ${sapLibItems.goneAt} is not null`,
      })
      .returning({ id: sapLibItems.id });
    changed += res.length;
  }
  return changed;
}

async function source(id: string, set: Partial<typeof sapLibSources.$inferInsert>) {
  await db()
    .insert(sapLibSources)
    .values({ id, ...set })
    .onConflictDoUpdate({ target: sapLibSources.id, set });
}

/** The shipped catalogue, imported when its version is not the one stored. */
export async function importCatalog(force = false): Promise<{ changed: number; gone: number } | null> {
  const c = catalog as unknown as { version: string; items: Seed[] };
  const [cur] = await db().select().from(sapLibSources).where(eq(sapLibSources.id, 'catalog'));
  if (!force && cur?.version === c.version) return null;
  const items = c.items.filter((x) => sapLibModule(x.module));
  const changed = await upsert(items);
  const exts = items.map((x) => x.ext);
  const gone = await db()
    .update(sapLibItems)
    .set({ goneAt: new Date() })
    .where(
      and(
        inArray(sapLibItems.source, CATALOG_SOURCES),
        isNull(sapLibItems.goneAt),
        notInArray(sapLibItems.ext, exts),
      ),
    )
    .returning({ id: sapLibItems.id });
  await source('catalog', {
    version: c.version,
    items: items.length,
    status: 'ok',
    error: '',
    syncedAt: new Date(),
  });
  return { changed, gone: gone.length };
}

// ── open documentation ────────────────────────────────────────────────────────

const humanize = (seg: string) =>
  seg
    .replace(/^\d+[-_]/, '')
    .replace(/[-_]+/g, ' ')
    .replace(/\b(isuite)\b/gi, 'Integration Suite')
    .replace(/^\w/, (c) => c.toUpperCase())
    .trim();

/** Title, summary and section of one Markdown page (SAP-docs or capire). */
export function parseDoc(r: SapLibRepo, path: string, md: string, i: number): Seed | null {
  let body = md
    .replace(/^\uFEFF/, '')
    .replace(/^---\n[\s\S]*?\n---\n/, '') // front matter (capire)
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<link [^>]*>\s*/g, '')
    .trim();
  const h = body.match(/^#\s+(.+)$/m);
  const title = (
    h?.[1] ??
    path
      .split('/')
      .pop()!
      .replace(/-[0-9a-f]{7}\.md$|\.md$/, '')
      .replace(/-/g, ' ')
  )
    .replace(/\{[^}]*\}/g, '')
    .replace(/<[^>]+>/g, '')
    .replace(/[*_`]/g, '')
    .trim();
  if (!title) return null;
  const para = body
    .split(/\n\s*\n/)
    .map((p) => p.trim())
    .find((p) => p && !/^(#|<|\||```|!\[|- |\* |\d+\. |>|\[!)/.test(p));
  const summary = (para ?? '')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/<[^>]+>/g, '')
    .replace(/[*_`]/g, '')
    .replace(/\s+/g, ' ')
    .slice(0, 400);
  const rel = r.dirs.find((d) => path.startsWith(d)) ? path : path;
  const segs = rel.split('/');
  const sec = r.repo === 'cap-js/docs' ? segs[0]! : (segs.length > 2 ? segs[1] : segs[0])!;
  if (body.length > 1_900_000) body = body.slice(0, 1_900_000);
  const mod = sapLibModule(r.module)!;
  return {
    ext: `doc:${r.repo}/${path}`,
    kind: 'doc',
    area: mod.area,
    module: r.module,
    sort: i,
    title,
    summary,
    url: docWebUrl(r.repo, path),
    phase: humanize(sec === 'docs' ? 'Overview' : sec),
    product: r.label,
    source: 'github',
    meta: { repo: r.repo, path },
    body,
  };
}

const GH = 'https://api.github.com';
const UA = { 'User-Agent': 'KnowledgeHub-SAP-Library', Accept: 'application/vnd.github+json' };

/**
 * The repository's last commit on main (GitHub API, 60 calls an hour without a
 * token: plenty for once a week); when the API says no, the archive's ETag.
 */
async function lastCommit(repo: string): Promise<{ version: string; ref: string }> {
  try {
    const r = await fetch(`${GH}/repos/${repo}/commits/main`, {
      headers: UA,
      signal: AbortSignal.timeout(30_000),
    });
    if (r.ok) {
      const j = (await r.json()) as { sha?: string };
      if (j.sha && /^[0-9a-f]{40}$/.test(j.sha)) return { version: j.sha, ref: j.sha };
    }
  } catch {
    // fall back to the archive's ETag
  }
  const h = await fetch(`https://codeload.github.com/${repo}/tar.gz/main`, {
    method: 'HEAD',
    headers: { 'User-Agent': UA['User-Agent'] },
    signal: AbortSignal.timeout(30_000),
  });
  if (!h.ok) throw new Error(`GitHub ${h.status} for ${repo}`);
  return { version: `etag:${(h.headers.get('etag') ?? '').replace(/\W/g, '').slice(0, 80)}`, ref: 'main' };
}

/** One repository: read only when its last commit changed (or forced). */
export async function syncRepo(r: SapLibRepo, force = false): Promise<string> {
  const id = `gh:${r.repo}`;
  try {
    const { version: sha, ref } = await lastCommit(r.repo);
    const [cur] = await db().select().from(sapLibSources).where(eq(sapLibSources.id, id));
    if (!force && sha !== 'etag:' && cur?.version === sha && cur.status === 'ok') return 'unchanged';
    const res = await fetch(`https://codeload.github.com/${r.repo}/tar.gz/${ref}`, {
      headers: { 'User-Agent': UA['User-Agent'] },
      signal: AbortSignal.timeout(15 * 60_000),
    });
    if (!res.ok || !res.body) throw new Error(`archive ${res.status}`);
    const root = (p: string) => p.slice(p.indexOf('/') + 1);
    const entries = await readTarGz(
      res.body as unknown as AsyncIterable<Uint8Array>,
      (p) => {
        const rel = root(p);
        return rel === 'LICENSE' || (rel.endsWith('.md') && r.dirs.some((d) => rel.startsWith(d)));
      },
      { maxTotalBytes: 2 * 1024 ** 3 },
    );
    const lic = entries.find((e) => root(e.path) === 'LICENSE');
    const license = lic ? openLicenseOf(lic.data.toString('utf8')) : '';
    if (!license) {
      await source(id, {
        version: sha,
        license: '',
        status: 'license',
        error: 'LICENSE is not CC BY 4.0 / Apache-2.0: not read',
        syncedAt: new Date(),
      });
      return 'license';
    }
    const docs = entries
      .filter((e) => e !== lic)
      .map((e) => ({ path: root(e.path), md: e.data.toString('utf8') }))
      .sort((a, b) => a.path.localeCompare(b.path))
      .map((e, i) => parseDoc(r, e.path, e.md, i))
      .filter((x): x is Seed => !!x)
      .map((x) => ({ ...x, license }));
    const changed = await upsert(docs);
    const exts = docs.map((d) => d.ext);
    // pages the repository no longer has: hidden, kept
    const prefix = `doc:${r.repo}/%`;
    const stale = (
      await db()
        .select({ ext: sapLibItems.ext })
        .from(sapLibItems)
        .where(and(like(sapLibItems.ext, prefix), isNull(sapLibItems.goneAt)))
    )
      .map((x) => x.ext)
      .filter((e) => !exts.includes(e));
    for (let i = 0; i < stale.length; i += 500)
      await db()
        .update(sapLibItems)
        .set({ goneAt: new Date() })
        .where(inArray(sapLibItems.ext, stale.slice(i, i + 500)));
    await source(id, {
      version: sha,
      license,
      items: docs.length,
      status: 'ok',
      error: '',
      syncedAt: new Date(),
    });
    return `${docs.length} pages, ${changed} changed, ${stale.length} gone`;
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    await source(id, { status: 'error', error: msg.slice(0, 500), syncedAt: new Date() }).catch(() => {});
    return `error: ${msg}`;
  }
}

/** The weekly job (and the first run after a deploy): catalogue, then every open repository. */
export async function runSapLibSync(force = false): Promise<Record<string, unknown>> {
  const out: Record<string, unknown> = { catalog: await importCatalog(force) };
  for (const r of SAPLIB_REPOS) out[r.repo] = await syncRepo(r, force);
  // repositories no longer read: their pages are hidden, kept
  const gone = await db()
    .update(sapLibItems)
    .set({ goneAt: new Date() })
    .where(
      and(
        eq(sapLibItems.kind, 'doc'),
        isNull(sapLibItems.goneAt),
        sql`not (${sapLibItems.meta} ->> 'repo' = any(${SAPLIB_REPOS.map((r) => r.repo)}))`,
      ),
    )
    .returning({ id: sapLibItems.id });
  if (gone.length) out.retired = gone.length;
  return out;
}
