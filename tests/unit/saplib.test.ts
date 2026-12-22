import { describe, expect, it } from 'vitest';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Readable } from 'node:stream';
import { openLicenseOf, docWebUrl, SAPLIB_MODULES, SAPLIB_REPOS, sapLibModule } from '@/lib/saplib';
import { readTarGz } from '@/server/saplib/tar';
import catalog from '@/server/saplib/catalog.json';

// Biblioteca SAP: the archive reader keeps only the wanted files (long paths
// included), the licence check accepts only CC BY 4.0 / Apache-2.0, every
// repository and every catalogue item belongs to a known module.
describe('biblioteca SAP', () => {
  it('reads a .tar.gz keeping only what is wanted, long names included', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'kh-tar-'));
    const root = path.join(dir, 'repo-main');
    const deep = path.join(root, 'docs', 'a'.repeat(60), 'b'.repeat(60));
    fs.mkdirSync(deep, { recursive: true });
    fs.writeFileSync(path.join(root, 'LICENSE'), 'Attribution 4.0 International\n');
    fs.writeFileSync(path.join(root, 'docs', 'one.md'), '# One\n\nHello.');
    fs.writeFileSync(path.join(deep, `${'c'.repeat(80)}.md`), '# Deep');
    fs.writeFileSync(path.join(root, 'docs', 'pic.png'), Buffer.alloc(5000, 1));
    const tgz = path.join(dir, 'a.tgz');
    execFileSync('tar', ['-czf', tgz, '-C', dir, 'repo-main']);
    const got = await readTarGz(
      Readable.from(fs.readFileSync(tgz)),
      (p) => p.endsWith('.md') || p.endsWith('LICENSE'),
    );
    const byName = Object.fromEntries(
      got.map((e) => [e.path.replace(/^repo-main\//, ''), e.data.toString()]),
    );
    expect(byName['LICENSE']).toMatch(/Attribution 4\.0/);
    expect(byName['docs/one.md']).toBe('# One\n\nHello.');
    expect(Object.keys(byName).find((k) => k.endsWith(`${'c'.repeat(80)}.md`))).toBeTruthy();
    expect(Object.keys(byName).some((k) => k.endsWith('.png'))).toBe(false);
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it('only open licences are read', () => {
    expect(openLicenseOf('Attribution 4.0 International\n=====')).toBe('CC BY 4.0');
    expect(
      openLicenseOf(
        '                                 Apache License\n                           Version 2.0, January 2004',
      ),
    ).toBe('Apache-2.0');
    expect(openLicenseOf('SAP DEVELOPER LICENSE AGREEMENT')).toBe('');
    expect(docWebUrl('cap-js/docs', 'guides/domain/index.md')).toBe(
      'https://cap.cloud.sap/docs/guides/domain/',
    );
    expect(docWebUrl('SAP-docs/btp-cloud-platform', 'docs/x.md')).toBe(
      'https://github.com/SAP-docs/btp-cloud-platform/blob/main/docs/x.md',
    );
  });

  it('every repository and catalogue item belongs to a known module', () => {
    for (const r of SAPLIB_REPOS) expect(sapLibModule(r.module), r.repo).toBeTruthy();
    const items = (catalog as { items: Array<{ module: string; kind: string; area: string }> }).items;
    for (const it of items) expect(sapLibModule(it.module)?.area, it.module).toBe(it.area);
    expect(items.filter((i) => i.kind === 'cert').length).toBe(31);
    expect(new Set(SAPLIB_MODULES.map((m) => m.key)).size).toBe(SAPLIB_MODULES.length);
  });
});
