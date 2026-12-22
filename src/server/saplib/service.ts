import 'server-only';
import { and, asc, desc, eq, inArray, isNull, or, sql } from 'drizzle-orm';
import { marked } from 'marked';
import sanitizeHtml from 'sanitize-html';
import { db } from '@/db/client';
import { sapLibItems, sapLibPosts, sapLibProgress, sapLibSources, users } from '@/db/schema';
import { env } from '@/lib/env';
import { SAPLIB_MODULES, SAPLIB_MODULE_KEYS, lessonUrl, sapLibModule, sapLibRepo } from '@/lib/saplib';
import { ApiError } from '@/server/errors';
import type { AuthContext } from '@/server/auth/session';
import { embedQuery, vecLiteral } from '@/server/search/embedClient';
import { asUser } from '@/server/content/tenant';

// Biblioteca SAP: reading the shared reference (items: no tenant, no RLS) and
// the team's own layer on it (progress: the person's; posts: the tenant's,
// both under RLS through asUser).

const BASE = process.env.NEXT_PUBLIC_BASE_PATH || '';
const live = isNull(sapLibItems.goneAt);

export type PostOut = {
  id: string;
  kind: 'note' | 'question';
  module: string;
  itemId: string | null;
  itemTitle: string;
  pageUrl: string;
  pageTitle: string;
  body: string;
  answer: string;
  author: string;
  mine: boolean;
  createdAt: string;
};

// ── overview ────────────────────────────────────────────────────────────────

export async function libraryOverview(auth: AuthContext) {
  const counts = (await db().execute(sql`
    select module, kind, count(*)::int as n from sap_lib_items where gone_at is null group by module, kind`)) as unknown as Array<{
    module: string;
    kind: string;
    n: number;
  }>;
  const certs = await db()
    .select({ module: sapLibItems.module, meta: sapLibItems.meta, title: sapLibItems.title })
    .from(sapLibItems)
    .where(and(eq(sapLibItems.kind, 'cert'), live))
    .orderBy(asc(sapLibItems.module), asc(sapLibItems.sort));
  const done = await asUser(
    auth,
    async (tx) =>
      (await tx.execute(sql`
      select i.module, count(*)::int as n from sap_lib_progress p join sap_lib_items i on i.id = p.item_id
      where i.kind = 'lesson' and i.gone_at is null group by i.module`)) as unknown as Array<{
        module: string;
        n: number;
      }>,
  );
  const posts = await asUser(
    auth,
    async (tx) =>
      (await tx.execute(sql`
      select module, kind, count(*)::int as n from sap_lib_posts where deleted_at is null group by module, kind`)) as unknown as Array<{
        module: string;
        kind: string;
        n: number;
      }>,
  );
  const n = (m: string, k: string) => counts.find((c) => c.module === m && c.kind === k)?.n ?? 0;
  const sources = await db().select().from(sapLibSources);
  return {
    modules: SAPLIB_MODULES.map((m) => ({
      key: m.key,
      area: m.area,
      pt: m.pt,
      en: m.en,
      certs: certs
        .filter((c) => c.module === m.key)
        .map((c) => ({
          code: String((c.meta as { code?: string }).code ?? ''),
          exam: String((c.meta as { exam?: string }).exam ?? ''),
          title: c.title,
        })),
      lessons: n(m.key, 'lesson'),
      courses: n(m.key, 'course'),
      guides: n(m.key, 'guide') + n(m.key, 'tutorial'),
      docs: n(m.key, 'doc'),
      done: done.find((d) => d.module === m.key)?.n ?? 0,
      notes: posts.find((p) => p.module === m.key && p.kind === 'note')?.n ?? 0,
      questions: posts.find((p) => p.module === m.key && p.kind === 'question')?.n ?? 0,
    })),
    sources: sources.map((s) => ({
      id: s.id,
      items: s.items,
      status: s.status,
      license: s.license,
      syncedAt: s.syncedAt?.toISOString() ?? null,
    })),
  };
}

// ── one module ──────────────────────────────────────────────────────────────

export async function moduleDetail(auth: AuthContext, key: string) {
  const mod = sapLibModule(key);
  if (!mod) throw new ApiError(404, 'not_found');
  const rows = await db()
    .select({
      id: sapLibItems.id,
      ext: sapLibItems.ext,
      kind: sapLibItems.kind,
      parentExt: sapLibItems.parentExt,
      title: sapLibItems.title,
      summary: sapLibItems.summary,
      url: sapLibItems.url,
      phase: sapLibItems.phase,
      product: sapLibItems.product,
      source: sapLibItems.source,
      meta: sapLibItems.meta,
    })
    .from(sapLibItems)
    .where(and(eq(sapLibItems.module, key), live, sql`${sapLibItems.kind} <> 'doc'`))
    .orderBy(asc(sapLibItems.kind), asc(sapLibItems.sort));
  const doneIds = new Set(
    await asUser(auth, async (tx) =>
      (
        await tx
          .select({ id: sapLibProgress.itemId })
          .from(sapLibProgress)
          .innerJoin(sapLibItems, eq(sapLibItems.id, sapLibProgress.itemId))
          .where(eq(sapLibItems.module, key))
      ).map((r) => r.id),
    ),
  );
  const by = (k: string) => rows.filter((r) => r.kind === k);
  const courses = by('course').map((c) => ({
    id: c.id,
    title: c.title,
    url: c.url,
    minutes: Number((c.meta as { minutes?: number }).minutes ?? 0),
    journey: String((c.meta as { journey?: string }).journey ?? ''),
    units: by('unit')
      .filter((u) => u.parentExt === c.ext)
      .map((u) => ({
        id: u.id,
        title: u.title,
        lessons: by('lesson')
          .filter((l) => l.parentExt === u.ext)
          .map((l) => ({
            id: l.id,
            title: l.title,
            url: lessonUrl(c.url, (l.meta as { s?: string }).s),
            done: doneIds.has(l.id),
          })),
      })),
  }));
  const docCount = (await db().execute(sql`
    select coalesce(meta->>'repo','') as repo, count(*)::int as n from sap_lib_items
    where module = ${key} and kind = 'doc' and gone_at is null group by 1`)) as unknown as Array<{
    repo: string;
    n: number;
  }>;
  return {
    module: mod,
    certs: by('cert').map((c) => ({
      id: c.id,
      title: c.title,
      url: c.url,
      summary: c.summary,
      ...(c.meta as Record<string, unknown>),
    })),
    courses,
    guides: [...by('guide'), ...by('tutorial')].map((g) => ({
      id: g.id,
      kind: g.kind,
      title: g.title,
      summary: g.summary,
      url: g.url,
      phase: g.kind === 'tutorial' ? 'Desenvolver' : g.phase,
      product:
        g.kind === 'tutorial'
          ? g.source === 'architecture'
            ? 'SAP Architecture Center'
            : 'SAP Developers'
          : g.product,
    })),
    docs: docCount.map((d) => ({ repo: d.repo, label: sapLibRepo(d.repo)?.label ?? d.repo, pages: d.n })),
    posts: await listPosts(auth, { module: key }),
  };
}

/** The index of a module's open documentation: sections and page titles. */
export async function docIndex(key: string, repo?: string) {
  if (!SAPLIB_MODULE_KEYS.has(key)) throw new ApiError(404, 'not_found');
  const rows = await db()
    .select({
      id: sapLibItems.id,
      title: sapLibItems.title,
      phase: sapLibItems.phase,
      product: sapLibItems.product,
      meta: sapLibItems.meta,
    })
    .from(sapLibItems)
    .where(
      and(
        eq(sapLibItems.module, key),
        eq(sapLibItems.kind, 'doc'),
        live,
        repo ? sql`${sapLibItems.meta} ->> 'repo' = ${repo}` : sql`true`,
      ),
    )
    .orderBy(asc(sapLibItems.product), asc(sapLibItems.sort));
  const out: Array<{ product: string; section: string; pages: Array<{ id: string; title: string }> }> = [];
  for (const r of rows) {
    let s = out.find((x) => x.product === r.product && x.section === r.phase);
    if (!s) out.push((s = { product: r.product, section: r.phase, pages: [] }));
    s.pages.push({ id: r.id, title: r.title });
  }
  return out;
}

// ── reading a page ──────────────────────────────────────────────────────────

const SANITIZE: sanitizeHtml.IOptions = {
  allowedTags: [
    'h1',
    'h2',
    'h3',
    'h4',
    'h5',
    'h6',
    'p',
    'a',
    'ul',
    'ol',
    'li',
    'b',
    'strong',
    'i',
    'em',
    'code',
    'pre',
    'blockquote',
    'table',
    'thead',
    'tbody',
    'tr',
    'th',
    'td',
    'br',
    'hr',
    'img',
    'span',
    'div',
    'sup',
    'sub',
    'dl',
    'dt',
    'dd',
    'kbd',
  ],
  allowedAttributes: {
    a: ['href', 'title', 'target', 'rel'],
    img: ['src', 'alt', 'title', 'loading'],
    td: ['colspan', 'rowspan'],
    th: ['colspan', 'rowspan'],
    code: ['class'],
  },
  allowedSchemes: ['https', 'http', 'mailto'],
  allowedSchemesByTag: { img: [] },
  allowProtocolRelative: false,
  transformTags: {
    a: (tag, attribs): sanitizeHtml.Tag => {
      const href = attribs.href ?? '';
      const out: sanitizeHtml.Attributes = { href };
      if (/^https?:\/\//i.test(href)) Object.assign(out, { target: '_blank', rel: 'noopener noreferrer' });
      return { tagName: 'a', attribs: out };
    },
  },
};

const join = (dir: string, rel: string) => {
  const parts = dir ? dir.split('/') : [];
  for (const p of rel.split('/')) {
    if (p === '..') parts.pop();
    else if (p && p !== '.') parts.push(p);
  }
  return parts.join('/');
};

/** Markdown of an open page → safe HTML: images through the proxy, links to other pages inside the app. */
export async function renderDoc(md: string, repo: string, path: string): Promise<string> {
  const dir = path.split('/').slice(0, -1).join('/');
  const links = new Map<string, string>();
  const cleaned = md
    .replace(/\{#[^}]*\}/g, '')
    .replace(/^\s*<(?:link|script|style)[^>]*>.*$/gim, '')
    // SAP-docs anchors (<a name="loio…"/>): HTML would read them as open links around what follows
    .replace(/<a\s+(?:name|id)="[^"]*"\s*\/?>(?:\s*<\/a>)?/gi, '')
    .replace(/::: *\w[^\n]*\n|:::\n?/g, '');
  const html = await marked.parse(cleaned, { gfm: true, async: true });
  // other pages of the same repository, by their relative .md links
  const rels = [...html.matchAll(/href="([^"#?:]+\.md)(#[^"]*)?"/g)].map((m) => m[1]!);
  if (rels.length) {
    const exts = [...new Set(rels.map((r) => `doc:${repo}/${join(dir, r)}`))];
    const found = await db()
      .select({ id: sapLibItems.id, ext: sapLibItems.ext })
      .from(sapLibItems)
      .where(inArray(sapLibItems.ext, exts.slice(0, 400)));
    for (const f of found) links.set(f.ext, f.id);
  }
  const withLinks = html.replace(/href="([^"#?:]+\.md)(#[^"]*)?"/g, (all, rel: string) => {
    const id = links.get(`doc:${repo}/${join(dir, rel)}`);
    return id
      ? `href="${BASE}/app/saplib?doc=${id}"`
      : `href="https://github.com/${repo}/blob/main/${join(dir, rel)}"`;
  });
  const withImgs = withLinks.replace(/<img([^>]*?)src="([^"]+)"/g, (all, pre: string, src: string) => {
    if (/^https?:/i.test(src) || src.startsWith('data:')) return `<img${pre}src=""`;
    const p = join(dir, src.split('#')[0]!.split('?')[0]!);
    return `<img${pre}loading="lazy" src="${BASE}/api/v1/saplib/img?r=${encodeURIComponent(repo)}&p=${encodeURIComponent(p)}"`;
  });
  return sanitizeHtml(withImgs, {
    ...SANITIZE,
    allowedSchemesByTag: {},
    exclusiveFilter: (f) =>
      f.tag === 'img' && !(f.attribs.src ?? '').startsWith(`${BASE}/api/v1/saplib/img?`),
  });
}

export async function readDoc(auth: AuthContext, id: string) {
  if (!/^[0-9a-f-]{36}$/i.test(id)) throw new ApiError(404, 'not_found');
  const [d] = await db()
    .select()
    .from(sapLibItems)
    .where(and(eq(sapLibItems.id, id), eq(sapLibItems.kind, 'doc')));
  if (!d) throw new ApiError(404, 'not_found');
  const meta = d.meta as { repo?: string; path?: string };
  const repo = meta.repo ?? '';
  const path = meta.path ?? '';
  const html = await renderDoc(d.body ?? '', repo, path);
  const [prev, next] = await Promise.all(
    ['<', '>'].map(async (op) => {
      const [x] = (await db().execute(sql`
        select id, title from sap_lib_items where kind = 'doc' and gone_at is null and meta->>'repo' = ${repo}
          and phase = ${d.phase} and sort ${sql.raw(op)} ${d.sort}
        order by sort ${sql.raw(op === '<' ? 'desc' : 'asc')} limit 1`)) as unknown as Array<{
        id: string;
        title: string;
      }>;
      return x ?? null;
    }),
  );
  return {
    id: d.id,
    module: d.module,
    title: d.title,
    section: d.phase,
    product: d.product,
    url: d.url,
    repo,
    license: d.license,
    gone: !!d.goneAt,
    html,
    prev,
    next,
    posts: await listPosts(auth, { itemId: d.id }),
  };
}

// ── search: full text (always) + meaning (when the worker's model is on) ─────

export type Hit = {
  id: string;
  kind: string;
  module: string;
  area: string;
  title: string;
  summary: string;
  url: string;
  phase: string;
  product: string;
  open: boolean;
};

export async function searchLibrary(
  auth: AuthContext,
  q: string,
  opts: { area?: string; kind?: string; module?: string } = {},
) {
  const query = q.trim().slice(0, 200);
  if (query.length < 2) return { hits: [] as Hit[], posts: [] as PostOut[], semantic: false };
  const filters = and(
    live,
    opts.area ? eq(sapLibItems.area, opts.area) : undefined,
    opts.module ? eq(sapLibItems.module, opts.module) : undefined,
    opts.kind ? eq(sapLibItems.kind, opts.kind) : sql`${sapLibItems.kind} not in ('unit','course')`,
  );
  const tsq = sql`websearch_to_tsquery('simple', ${query})`;
  const fields = {
    id: sapLibItems.id,
    kind: sapLibItems.kind,
    module: sapLibItems.module,
    area: sapLibItems.area,
    title: sapLibItems.title,
    summary: sapLibItems.summary,
    url: sapLibItems.url,
    phase: sapLibItems.phase,
    product: sapLibItems.product,
  };
  const like = '%' + query.replace(/[%_\\]/g, '') + '%';
  const rank = sql<number>`ts_rank_cd(search, ${tsq}) + case when ${sapLibItems.title} ilike ${like} then 1 else 0 end`;
  const text = await db()
    .select({ ...fields, rank })
    .from(sapLibItems)
    .where(and(filters, or(sql`search @@ ${tsq}`, sql`${sapLibItems.title} ilike ${like}`)))
    .orderBy(desc(rank))
    .limit(120);
  let semantic = false;
  let meaning: typeof text = [];
  if (env().SEMANTIC_SEARCH) {
    const vec = await embedQuery(query).catch(() => null);
    if (vec) {
      semantic = true;
      const v = vecLiteral(vec);
      const close = sql<number>`1 - min(v.embedding <=> ${v}::vector)`;
      meaning = (await db()
        .select({ ...fields, rank: close })
        .from(sql`sap_lib_vectors v`)
        .innerJoin(sapLibItems, sql`${sapLibItems.id} = v.item_id`)
        .where(and(filters, sql`v.model = ${env().EMBED_MODEL}`, sql`(v.embedding <=> ${v}::vector) <= 0.22`))
        .groupBy(sapLibItems.id)
        .orderBy(desc(close))
        .limit(60)) as typeof text;
    }
  }
  // reciprocal rank fusion of both lists
  const score = new Map<string, number>();
  const row = new Map<string, (typeof text)[number]>();
  for (const list of [text, meaning])
    list.forEach((r, i) => {
      score.set(r.id, (score.get(r.id) ?? 0) + 1 / (60 + i));
      row.set(r.id, r);
    });
  const hits: Hit[] = [...score.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 120)
    .map(([id]) => {
      const r = row.get(id)!;
      return {
        id: r.id,
        kind: r.kind,
        module: r.module,
        area: r.area,
        title: r.title,
        summary: r.summary.slice(0, 300),
        url: r.url,
        phase: r.phase,
        product: r.product,
        open: r.kind === 'doc',
      };
    });
  const posts = await asUser(auth, async (tx) =>
    (
      await tx
        .select({ id: sapLibPosts.id })
        .from(sapLibPosts)
        .where(
          and(
            isNull(sapLibPosts.deletedAt),
            sql`(${sapLibPosts.body} || ' ' || ${sapLibPosts.answer}) ilike ${'%' + query.replace(/[%_\\]/g, '') + '%'}`,
          ),
        )
        .orderBy(desc(sapLibPosts.createdAt))
        .limit(30)
    ).map((r) => r.id),
  );
  return { hits, posts: posts.length ? await listPosts(auth, { ids: posts }) : [], semantic };
}

// ── progress ────────────────────────────────────────────────────────────────

export async function setDone(auth: AuthContext, itemId: string, done: boolean) {
  const [it] = await db()
    .select({ id: sapLibItems.id, kind: sapLibItems.kind })
    .from(sapLibItems)
    .where(eq(sapLibItems.id, itemId));
  if (!it || it.kind !== 'lesson') throw new ApiError(404, 'not_found');
  await asUser(auth, async (tx) => {
    if (done)
      await tx
        .insert(sapLibProgress)
        .values({ tenantId: auth.tenant.id, userId: auth.user.id, itemId })
        .onConflictDoNothing();
    else
      await tx
        .delete(sapLibProgress)
        .where(and(eq(sapLibProgress.userId, auth.user.id), eq(sapLibProgress.itemId, itemId)));
  });
  return { done };
}

// ── the team's notes and questions ──────────────────────────────────────────

export async function listPosts(
  auth: AuthContext,
  f: { module?: string; itemId?: string; pageUrl?: string; ids?: string[]; kind?: string },
): Promise<PostOut[]> {
  return asUser(auth, async (tx) => {
    const rows = await tx
      .select({
        id: sapLibPosts.id,
        kind: sapLibPosts.kind,
        module: sapLibPosts.module,
        itemId: sapLibPosts.itemId,
        itemTitle: sql<string>`coalesce((select title from sap_lib_items i where i.id = ${sapLibPosts.itemId}), '')`,
        pageUrl: sapLibPosts.pageUrl,
        pageTitle: sapLibPosts.pageTitle,
        body: sapLibPosts.body,
        answer: sapLibPosts.answer,
        authorId: sapLibPosts.authorId,
        author: users.name,
        createdAt: sapLibPosts.createdAt,
      })
      .from(sapLibPosts)
      .leftJoin(users, eq(users.id, sapLibPosts.authorId))
      .where(
        and(
          isNull(sapLibPosts.deletedAt),
          f.module ? eq(sapLibPosts.module, f.module) : undefined,
          f.itemId ? eq(sapLibPosts.itemId, f.itemId) : undefined,
          f.pageUrl ? eq(sapLibPosts.pageUrl, f.pageUrl) : undefined,
          f.kind ? eq(sapLibPosts.kind, f.kind) : undefined,
          f.ids ? inArray(sapLibPosts.id, f.ids) : undefined,
        ),
      )
      .orderBy(desc(sapLibPosts.createdAt))
      .limit(500);
    return rows.map((r) => ({
      id: r.id,
      kind: r.kind as PostOut['kind'],
      module: r.module,
      itemId: r.itemId,
      itemTitle: r.itemTitle,
      pageUrl: r.pageUrl,
      pageTitle: r.pageTitle,
      body: r.body,
      answer: r.answer,
      author: r.author ?? '',
      mine: r.authorId === auth.user.id,
      createdAt: r.createdAt.toISOString(),
    }));
  });
}

export type PostIn = {
  kind: 'note' | 'question';
  module: string;
  itemId?: string | null;
  pageUrl?: string;
  pageTitle?: string;
  body: string;
  answer?: string;
};

export async function createPost(auth: AuthContext, p: PostIn): Promise<PostOut> {
  if (!SAPLIB_MODULE_KEYS.has(p.module)) throw new ApiError(400, 'validation', 'module');
  if (p.itemId) {
    const [it] = await db()
      .select({ id: sapLibItems.id })
      .from(sapLibItems)
      .where(eq(sapLibItems.id, p.itemId));
    if (!it) throw new ApiError(400, 'validation', 'itemId');
  }
  const id = await asUser(auth, async (tx) => {
    const [r] = await tx
      .insert(sapLibPosts)
      .values({
        tenantId: auth.tenant.id,
        authorId: auth.user.id,
        kind: p.kind,
        module: p.module,
        itemId: p.itemId ?? null,
        pageUrl: p.pageUrl ?? '',
        pageTitle: p.pageTitle ?? '',
        body: p.body,
        answer: p.answer ?? '',
      })
      .returning({ id: sapLibPosts.id });
    return r!.id;
  });
  return (await listPosts(auth, { ids: [id] }))[0]!;
}

export async function updatePost(
  auth: AuthContext,
  id: string,
  p: { body?: string; answer?: string; deleted?: boolean },
) {
  return asUser(auth, async (tx) => {
    const [cur] = await tx
      .select({ authorId: sapLibPosts.authorId })
      .from(sapLibPosts)
      .where(and(eq(sapLibPosts.id, id), isNull(sapLibPosts.deletedAt)));
    if (!cur) throw new ApiError(404, 'not_found');
    if (cur.authorId !== auth.user.id) throw new ApiError(403, 'forbidden');
    await tx
      .update(sapLibPosts)
      .set({
        ...(p.body !== undefined ? { body: p.body } : {}),
        ...(p.answer !== undefined ? { answer: p.answer } : {}),
        ...(p.deleted ? { deletedAt: new Date() } : {}),
        updatedAt: new Date(),
      })
      .where(eq(sapLibPosts.id, id));
    return { ok: true };
  });
}

// ── the browser extension: what the library knows about an SAP page ──────────

/** help.sap.com / learning.sap.com / cap.cloud.sap address without tracking parameters. */
export function normalizePageUrl(u: string): string {
  try {
    const x = new URL(u);
    x.hash = '';
    for (const k of [...x.searchParams.keys()])
      if (!/^(version|locale|state)$/.test(k)) x.searchParams.delete(k);
    return x.toString().replace(/\/$/, '');
  } catch {
    return '';
  }
}

export async function pageInfo(auth: AuthContext, rawUrl: string) {
  const url = normalizePageUrl(rawUrl);
  if (!url) throw new ApiError(400, 'validation', 'url');
  const base = url.split('?')[0]!;
  const cols = {
    id: sapLibItems.id,
    kind: sapLibItems.kind,
    module: sapLibItems.module,
    title: sapLibItems.title,
    url: sapLibItems.url,
  };
  // a lesson of SAP Learning: /courses/<course>/<lesson>
  const lm = base.match(/^https:\/\/learning\.sap\.com\/courses\/([\w-]+)\/([\w-]+)$/);
  const items = lm
    ? await db()
        .select(cols)
        .from(sapLibItems)
        .where(
          and(
            live,
            eq(sapLibItems.kind, 'lesson'),
            sql`${sapLibItems.meta} ->> 's' = ${lm[2]}`,
            sql`${sapLibItems.parentExt} like ${'course:%:' + lm[1] + '#%'}`,
          ),
        )
        .limit(1)
    : await db()
        .select(cols)
        .from(sapLibItems)
        .where(and(live, or(eq(sapLibItems.url, url), sql`split_part(${sapLibItems.url}, '?', 1) = ${base}`)))
        .limit(5);
  const item = items[0] ?? null;
  const posts = await listPosts(auth, item ? { itemId: item.id } : { pageUrl: url });
  const extra = item
    ? (await listPosts(auth, { pageUrl: url })).filter((p) => !posts.some((x) => x.id === p.id))
    : [];
  let done: boolean | null = null;
  if (item?.kind === 'lesson')
    done = await asUser(
      auth,
      async (tx) =>
        !!(
          await tx
            .select({ id: sapLibProgress.itemId })
            .from(sapLibProgress)
            .where(eq(sapLibProgress.itemId, item.id))
        ).length,
    );
  return {
    url,
    item,
    done,
    posts: [...posts, ...extra],
    modules: SAPLIB_MODULES.map((m) => ({ key: m.key, pt: m.pt, en: m.en })),
  };
}
