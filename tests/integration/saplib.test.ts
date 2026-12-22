import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import fs from 'node:fs/promises';
import path from 'node:path';
import postgres from 'postgres';
import { drizzle } from 'drizzle-orm/postgres-js';
import { migrate } from 'drizzle-orm/postgres-js/migrator';

// Biblioteca SAP through the real services, as kh_app: the shipped catalogue is
// imported once (and again only when it changes), the module is in the SAP and
// ULTRA plans only, a page of open documentation is read as safe HTML (images
// through the proxy, links inside the app), search finds catalogue and
// documentation, the extension token reaches it, a lesson is matched by its
// SAP Learning address, and a team's notes stay with that team.
const adminUrl = process.env.TEST_DATABASE_ADMIN_URL;
const appUrl = process.env.TEST_DATABASE_URL;
const enabled = Boolean(adminUrl && appUrl);
const outbox = process.env.MAIL_OUTBOX_DIR!;
const meta = { ip: '203.0.113.41', userAgent: 'vitest', lang: 'pt' as const };

describe.skipIf(!enabled)('biblioteca SAP', () => {
  let svc: typeof import('@/server/auth/service');
  let codesSvc: typeof import('@/server/licensing/codes');
  let session: typeof import('@/server/auth/session');
  let seed: typeof import('@/db/seed/index');
  let lib: typeof import('@/server/saplib/service');
  let sync: typeof import('@/server/saplib/sync');
  let hd: typeof import('@/server/helpdesk');
  let ws: typeof import('@/server/workspaces');
  let dbm: typeof import('@/db/client');
  let admin: postgres.Sql;

  beforeAll(async () => {
    admin = postgres(adminUrl!, { max: 1, onnotice: () => {} });
    await migrate(drizzle(admin), { migrationsFolder: './drizzle' });
    await admin.unsafe(
      `ALTER ROLE kh_app LOGIN PASSWORD '${decodeURIComponent(new URL(appUrl!).password).replace(/'/g, "''")}'`,
    );
    [svc, codesSvc, session, seed, lib, sync, hd, ws, dbm] = await Promise.all([
      import('@/server/auth/service'),
      import('@/server/licensing/codes'),
      import('@/server/auth/session'),
      import('@/db/seed/index'),
      import('@/server/saplib/service'),
      import('@/server/saplib/sync'),
      import('@/server/helpdesk'),
      import('@/server/workspaces'),
      import('@/db/client'),
    ]);
  });

  beforeEach(async () => {
    await admin.unsafe(
      'TRUNCATE sap_lib_posts, sap_lib_progress, sap_lib_vectors, sap_lib_items, sap_lib_sources, code_redemptions, auth_tokens, sessions, user_prefs, users, codes, tenant_modules, tenants, plan_limits, plan_modules, plans, modules RESTART IDENTITY CASCADE',
    );
    await fs.rm(outbox, { recursive: true, force: true });
    const { redis } = await import('@/lib/redis');
    const keys = await redis().keys('kh:*');
    if (keys.length) await redis().del(...keys);
    await seed.seedCatalogue();
  });

  afterAll(async () => {
    await admin?.end();
    await dbm?.sqlClient().end();
    const { redis } = await import('@/lib/redis');
    redis().disconnect();
  });

  async function signedIn(email: string, plan = 'SAP', password = 'Correct-Horse-9') {
    const c = await codesSvc.createCode({ type: 'license', planCode: plan, maxUses: 1 });
    await svc.register({ name: email.split('@')[0]!, email, password, code: c.code }, meta);
    const safe = email.replace(/[^a-z0-9@.]/gi, '_');
    const files = (await fs.readdir(outbox)).filter((f) => f.includes('-verify-') && f.includes(safe));
    const mail = JSON.parse(await fs.readFile(path.join(outbox, files.at(-1)!), 'utf8')) as { text: string };
    await svc.verifyEmail(/token=([A-Za-z0-9_-]+)/.exec(mail.text)![1]!);
    const a = await svc.login({ email, password, remember: true }, meta);
    if (!('token' in a)) throw new Error('2FA not expected');
    return { auth: (await session.resolveSession(a.token))! };
  }
  const bearer = (t: string) => new Request('http://x', { headers: { authorization: `Bearer ${t}` } });

  async function addDoc() {
    const md = [
      '<!-- loio123 -->',
      '<link rel="stylesheet" href="../css/x.css"/>',
      '# Account Model',
      '',
      'Accounts are structured according to global accounts, subaccounts, and directories.',
      '',
      '![Diagram](images/Subaccounts_bd96ff2.png)',
      '',
      'See [Entitlements](entitlements-and-quotas-00aa2c2.md) and [SAP](https://www.sap.com).',
      '',
      '<script>alert(1)</script><img src="https://evil.example/x.png" onerror="alert(2)">',
    ].join('\n');
    const r = sync.parseDoc(
      { repo: 'SAP-docs/btp-cloud-platform', module: 'btp-core', label: 'SAP BTP', dirs: ['docs/'] },
      'docs/10-concepts/account-model-8ed4a70.md',
      md,
      0,
    )!;
    const [row] =
      await admin`insert into sap_lib_items (ext, kind, area, module, sort, title, summary, url, phase, product, source, license, meta, body, hash)
      values (${r.ext}, 'doc', ${r.area}, ${r.module}, 0, ${r.title}, ${r.summary ?? ''}, ${r.url ?? ''}, ${r.phase ?? ''}, ${r.product ?? ''}, 'github', 'CC BY 4.0',
              ${JSON.stringify(r.meta)}::jsonb, ${r.body!}, 'h1') returning id`;
    await admin`insert into sap_lib_items (ext, kind, area, module, sort, title, phase, product, source, license, meta, body, hash)
      values ('doc:SAP-docs/btp-cloud-platform/docs/10-concepts/entitlements-and-quotas-00aa2c2.md', 'doc', 'BTP', 'btp-core', 1,
              'Entitlements and Quotas', 'Concepts', 'SAP BTP', 'github', 'CC BY 4.0', ${JSON.stringify({ repo: 'SAP-docs/btp-cloud-platform', path: 'docs/10-concepts/entitlements-and-quotas-00aa2c2.md' })}::jsonb, 'x', 'h2')`;
    return { id: row!.id as string, parsed: r };
  }

  it('catalogue: imported once, again only when it changes; SAP and ULTRA only', async () => {
    const first = await sync.importCatalog();
    expect(first!.changed).toBeGreaterThan(3000);
    expect(await sync.importCatalog()).toBeNull();
    const { auth } = await signedIn('ana@lib.pt');
    expect((await ws.entitlementsFor(auth)).modules).toContain('saplib');
    const pro = await signedIn('rui@lib.pt', 'PRO');
    expect((await ws.entitlementsFor(pro.auth)).modules).not.toContain('saplib');
    const ov = await lib.libraryOverview(auth);
    const ec = ov.modules.find((m) => m.key === 'sf-ec')!;
    expect(ec.certs.map((c) => c.code)).toContain('C_THR81');
    expect(ec.lessons).toBeGreaterThan(50);
    const d = await lib.moduleDetail(auth, 'sf-ec');
    expect(d.certs[0]).toMatchObject({ code: 'C_THR81', cut: 59, minutes: 180 });
    expect(((d.certs[0] as { topics?: unknown[] }).topics ?? []).length).toBe(3);
    expect(d.courses[0]!.units[0]!.lessons[0]!.url).toMatch(/^https:\/\/learning\.sap\.com\/courses\/.+\/.+/);
    expect(d.guides.some((g) => g.phase === 'Implementar')).toBe(true);
  });

  it('a page of open documentation: safe HTML, images through the proxy, links inside the app', async () => {
    await sync.importCatalog();
    const { auth } = await signedIn('ana@lib.pt');
    const { id, parsed } = await addDoc();
    expect(parsed).toMatchObject({ title: 'Account Model', phase: 'Concepts', product: 'SAP BTP' });
    expect(parsed.summary).toMatch(/^Accounts are structured/);
    const doc = await lib.readDoc(auth, id);
    expect(doc.html).toContain('<h1>Account Model</h1>');
    expect(doc.html).toContain(
      '/api/v1/saplib/img?r=SAP-docs%2Fbtp-cloud-platform&amp;p=docs%2F10-concepts%2Fimages%2FSubaccounts_bd96ff2.png',
    );
    expect(doc.html).toMatch(/href="[^"]*\/app\/saplib\?doc=[0-9a-f-]{36}"/);
    expect(doc.html).toContain('target="_blank"');
    expect(doc.html).not.toContain('<script');
    expect(doc.html).not.toContain('evil.example');
    expect(doc.html).not.toContain('onerror');
    expect(doc.license).toBe('CC BY 4.0');
    expect(doc.next?.title).toBe('Entitlements and Quotas');
    const idx = await lib.docIndex('btp-core');
    expect(idx[0]!.pages.map((p) => p.title)).toEqual(['Account Model', 'Entitlements and Quotas']);
    // search: catalogue and documentation
    const s = await lib.searchLibrary(auth, 'subaccounts directories');
    expect(s.hits.some((h) => h.id === id && h.open)).toBe(true);
    const s2 = await lib.searchLibrary(auth, 'Employee Central Core');
    expect(s2.hits.some((h) => h.kind === 'cert' && h.module === 'sf-ec')).toBe(true);
  });

  it('progress is the person’s; notes are the team’s; the extension reaches them on SAP pages', async () => {
    await sync.importCatalog();
    const { auth } = await signedIn('ana@lib.pt');
    const other = await signedIn('rui@lib.pt');
    const d = await lib.moduleDetail(auth, 'sf-ec');
    const course = d.courses[0]!;
    const lesson = course.units[0]!.lessons[0]!;
    await lib.setDone(auth, lesson.id, true);
    expect((await lib.libraryOverview(auth)).modules.find((m) => m.key === 'sf-ec')!.done).toBe(1);
    expect((await lib.libraryOverview(other.auth)).modules.find((m) => m.key === 'sf-ec')!.done).toBe(0);
    await lib.setDone(auth, lesson.id, false);
    expect((await lib.libraryOverview(auth)).modules.find((m) => m.key === 'sf-ec')!.done).toBe(0);

    const note = await lib.createPost(auth, {
      kind: 'note',
      module: 'sf-ec',
      itemId: lesson.id,
      body: 'Exportar o XML antes de mudar o CDM.',
    });
    expect(note).toMatchObject({ mine: true, itemTitle: lesson.title });
    await lib.createPost(auth, {
      kind: 'question',
      module: 'sf-ec',
      body: 'Que ferramenta?',
      answer: 'Manage Business Configuration',
    });
    expect((await lib.listPosts(auth, { module: 'sf-ec' })).length).toBe(2);
    // another tenant sees none of it, and cannot touch it
    expect(await lib.listPosts(other.auth, { module: 'sf-ec' })).toEqual([]);
    await expect(lib.updatePost(other.auth, note.id, { deleted: true })).rejects.toMatchObject({
      code: 'not_found',
    });

    // the extension: its token (paired from the library), on the lesson's SAP Learning page
    const { token } = await hd.pairExtension(auth, { ip: null });
    const ext = await hd.extAuth(bearer(token), 'saplib');
    const info = await lib.pageInfo(ext, `${lesson.url}?utm_source=x#top`);
    expect(info.item).toMatchObject({ id: lesson.id, kind: 'lesson' });
    expect(info.done).toBe(false);
    expect(info.posts.map((p) => p.body)).toEqual(['Exportar o XML antes de mudar o CDM.']);
    // a page the library does not know: posts by its address
    await lib.createPost(ext, {
      kind: 'note',
      module: 'sf-ec',
      pageUrl: 'https://help.sap.com/docs/x/y',
      body: 'Ver também o KBA.',
    });
    expect((await lib.pageInfo(ext, 'https://help.sap.com/docs/x/y')).posts.map((p) => p.body)).toEqual([
      'Ver também o KBA.',
    ]);

    // removing keeps it (deleted_at), hidden
    await lib.updatePost(auth, note.id, { deleted: true });
    expect((await lib.listPosts(auth, { module: 'sf-ec' })).map((p) => p.body)).toEqual([
      'Ver também o KBA.',
      'Que ferramenta?',
    ]);
    const [kept] = await admin`select deleted_at from sap_lib_posts where id = ${note.id}`;
    expect(kept!.deleted_at).not.toBeNull();
  });
});
