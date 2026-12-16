import { expect, test, type Page } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { dnOf, holidayOf } from '@/lib/alloc';

// Alocações v2: create by dragging on the timeline (the linked h/dia · % ·
// total fields), resize and move by dragging, Alt+drag copies, Ctrl+Z undoes,
// Shift+drag marks an absence; the grid spreads a typed week and distributes
// over a selection; Projetos assigns a person to a role "Por atribuir" by
// dragging; Capacidade shows the SAP areas.
test.use({ locale: 'pt-PT', viewport: { width: 1440, height: 900 } });
test.describe.configure({ mode: 'serial' });

const outbox = process.env.MAIL_OUTBOX_DIR;
test.skip(!outbox, 'MAIL_OUTBOX_DIR is not set');

const email = `alloc-${Date.now()}@example.com`;
const password = 'Alloc-Strong-Pass-1';
const cli = (...args: string[]) =>
  execFileSync('npx', ['tsx', 'src/cli/index.ts', ...args], { encoding: 'utf8' });

async function verifyLink(): Promise<string> {
  const safe = email.replace(/[^a-z0-9@.]/gi, '_');
  for (let i = 0; i < 40; i++) {
    const files = fs.existsSync(outbox!)
      ? fs.readdirSync(outbox!).filter((f) => f.includes('-verify-') && f.includes(safe))
      : [];
    if (files.length) {
      const msg = JSON.parse(fs.readFileSync(path.join(outbox!, files.sort().at(-1)!), 'utf8')) as {
        text: string;
      };
      const url = new URL(/https?:\/\/\S+token=[A-Za-z0-9_-]+/.exec(msg.text)![0]);
      const base = process.env.NEXT_PUBLIC_BASE_PATH || '';
      return url.pathname.replace(new RegExp(`^${base}/`), '').replace(/^\//, '') + url.search;
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error('no verify email');
}
async function login(page: Page) {
  await page.goto('login');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Entrar' }).click();
  await page.waitForURL(/\/app$/);
}

test.beforeAll(async ({ browser }) => {
  const code = /KH-LIC-\d{6}/.exec(cli('codes:create', '--type', 'license', '--plan', 'MANAGEMENT'))![0];
  const page = await browser.newPage({
    locale: 'pt-PT',
    extraHTTPHeaders: { 'x-forwarded-for': '198.51.100.141' },
  });
  await page.goto('register');
  await page.getByLabel('Nome').fill('Gestora Alocações');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByLabel('Licença').fill(code);
  await page.getByRole('button', { name: 'Criar conta' }).click();
  await expect(page.getByText('Conta criada')).toBeVisible();
  await page.goto(await verifyLink());
  await expect(page.getByRole('heading', { name: 'Email confirmado' })).toBeVisible();
  await login(page);
  // the demo data ("Repor Dados")
  expect((await page.request.post('api/v1/mg/sample')).ok()).toBe(true);
  await page.close();
});

type Bk = {
  id: string;
  person: string;
  project: string;
  role: string;
  status: string;
  from: string;
  to: string;
  mode: string;
  value: number;
  mask: number;
  days: Record<string, number>;
};
type Ab = { id: string; person: string; type: string; from: string; to: string };
type Person = { id: string; name: string; status: string };
const iso = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const addD = (s: string, k: number) => {
  const d = new Date(`${s}T12:00:00`);
  d.setDate(d.getDate() + k);
  return iso(d);
};
const range = async (page: Page, from = addD(iso(new Date()), -200), to = addD(iso(new Date()), 400)) =>
  (await (await page.request.get(`api/v1/mg/alloc?from=${from}&to=${to}`)).json()) as {
    bookings: Bk[];
    absences: Ab[];
  };
const people = async (page: Page) =>
  ((await (await page.request.get('api/v1/mg')).json()) as { people: Person[] }).people;
/** Someone with nothing booked over the next 6 weeks. */
async function freePerson(page: Page) {
  const r = await range(page);
  const t = iso(new Date());
  const busy = new Set(r.bookings.filter((b) => b.to >= t && b.from <= addD(t, 42)).map((b) => b.person));
  return (await people(page)).find((p) => p.status === 'Ativo' && !busy.has(p.id))!;
}
/** The x of a day on the timeline (the middle of its header column). */
async function dayX(page: Page, day: string) {
  const b = (await page.locator(`.al-hcol[data-day="${day}"]`).boundingBox())!;
  return b.x + b.width / 2;
}
const nextMonday = () => {
  const d = new Date();
  d.setDate(d.getDate() + ((8 - d.getDay()) % 7 || 7));
  return iso(d);
};
/** Working days from Monday to Friday of a week (a national holiday counts 0). */
const workdays = (mon: string) => [0, 1, 2, 3, 4].filter((k) => !holidayOf(dnOf(addD(mon, k)))).length;

test('timeline: drag to create with the linked fields, resize, move, Alt+drag copy, undo, absence', async ({
  page,
}) => {
  await login(page);
  const p = await freePerson(page);
  await page.goto('app/mg-alloc?v=tl');
  await page.getByRole('button', { name: 'Dias', exact: true }).click();
  await page.getByLabel('Pesquisar pessoa, projeto…').fill(p.name);
  const row = page.locator(`.al-row[data-row="${p.id}"]`);
  await expect(row).toBeVisible();
  const mon = nextMonday();
  // bring next Monday into view
  await page.locator('[data-al-scroll]').evaluate((e) => (e.scrollLeft -= 0));
  const y = (await row.boundingBox())!.y + 20;
  const x0 = await dayX(page, mon);
  const x1 = await dayX(page, addD(mon, 4));
  // the width of a day (the columns fit 30 days in the visible width)
  const pd = (await page.locator(`.al-hcol[data-day="${mon}"]`).boundingBox())!.width;
  await page.mouse.move(x0, y);
  await page.mouse.down();
  await page.mouse.move(x1, y, { steps: 10 });
  await page.mouse.up();
  const pop = page.getByRole('dialog', { name: 'Nova alocação' });
  await expect(pop).toBeVisible();
  const dm = (x: string) => `${x.slice(8, 10)}/${x.slice(5, 7)}/${x.slice(0, 4)}`;
  await expect(pop.getByLabel('De', { exact: true })).toHaveValue(dm(mon));
  await expect(pop.getByLabel('Até', { exact: true })).toHaveValue(dm(addD(mon, 4)));
  // typing 75 % gives 6 h a day and 30 h in total (5 working days, 8 h capacity; a holiday counts 0)
  const wd = workdays(mon);
  await pop.getByLabel('% capacidade').click();
  await pop.getByLabel('% capacidade').fill('75');
  await expect(pop.getByLabel('Horas/dia')).toHaveValue('6');
  await expect(pop.getByLabel('Total')).toHaveValue(String(6 * wd));
  await expect(pop.getByLabel('FTE')).toHaveValue('0,75');
  // and the total back to h/dia
  await pop.getByLabel('Total').click();
  await pop.getByLabel('Total').fill(String(4 * wd));
  await expect(pop.getByLabel('Horas/dia')).toHaveValue('4');
  await pop.getByLabel('Função').fill('Teste E2E');
  await pop.getByRole('button', { name: 'Criar alocação' }).click();
  await expect(pop).toBeHidden();
  const mine = async () => (await range(page)).bookings.filter((b) => b.person === p.id);
  await expect.poll(async () => (await mine()).length).toBe(1);
  const b0 = (await mine())[0]!;
  expect(b0).toMatchObject({ from: mon, to: addD(mon, 4), mode: 'total', value: 4 * wd, role: 'Teste E2E' });

  // resize by the right edge: two more days (the weekend is in the range, not in the mask)
  const bar = page.locator(`[data-item="${b0.id}"]`);
  await expect(bar).toBeVisible();
  const bb = (await bar.boundingBox())!;
  await page.mouse.move(bb.x + bb.width - 3, bb.y + bb.height / 2);
  await page.mouse.down();
  await page.mouse.move(bb.x + bb.width - 3 + pd * 3, bb.y + bb.height / 2, { steps: 8 });
  await page.mouse.up();
  await expect.poll(async () => (await mine())[0]?.to).toBe(addD(mon, 7));

  // move a week later
  const bb2 = (await bar.boundingBox())!;
  await page.mouse.move(bb2.x + 30, bb2.y + bb2.height / 2);
  await page.mouse.down();
  await page.mouse.move(bb2.x + 30 + pd * 7, bb2.y + bb2.height / 2, { steps: 10 });
  await page.mouse.up();
  await expect.poll(async () => (await mine())[0]?.from).toBe(addD(mon, 7));

  // Alt+drag copies; Ctrl+Z takes the copy back
  const bb3 = (await bar.boundingBox())!;
  await page.keyboard.down('Alt');
  await page.mouse.move(bb3.x + 30, bb3.y + bb3.height / 2);
  await page.mouse.down();
  await page.mouse.move(bb3.x + 30 + pd * 7, bb3.y + bb3.height / 2, { steps: 10 });
  await page.mouse.up();
  await page.keyboard.up('Alt');
  await expect.poll(async () => (await mine()).length).toBe(2);
  await page.locator('.al-well').first().focus();
  await page.keyboard.press('Control+z');
  await expect.poll(async () => (await mine()).length).toBe(1);

  // Shift+drag on the row marks an absence
  const y2 = (await row.boundingBox())!.y + (await row.boundingBox())!.height - 8;
  const a0 = await dayX(page, addD(mon, 1));
  const a1 = await dayX(page, addD(mon, 3));
  await page.keyboard.down('Shift');
  await page.mouse.move(a0, y2);
  await page.mouse.down();
  await page.mouse.move(a1, y2, { steps: 8 });
  await page.mouse.up();
  await page.keyboard.up('Shift');
  const ab = page.getByRole('dialog', { name: 'Marcar ausência' });
  await expect(ab).toBeVisible();
  await ab.getByRole('button', { name: 'Formação' }).click();
  await ab.getByRole('button', { name: 'Marcar', exact: true }).click();
  await expect
    .poll(async () =>
      (await range(page)).absences.filter((a) => a.person === p.id).map((a) => [a.type, a.from, a.to]),
    )
    .toEqual([['formacao', addD(mon, 1), addD(mon, 3)]]);
  await expect(row.locator('.al-bar.abs')).toHaveCount(1);
});

test('popover: over-allocation is a warning with one-click fixes', async ({ page }) => {
  await login(page);
  const r = await range(page);
  const t = iso(new Date());
  // someone fully booked now
  const all = await people(page);
  const b = r.bookings.find(
    (x) =>
      x.person &&
      x.status === 'confirmed' &&
      x.mode === 'hpd' &&
      x.value >= 6 &&
      x.from <= t &&
      x.to >= addD(t, 20),
  )!;
  const who = all.find((x) => x.id === b.person)!;
  await page.goto('app/mg-alloc?v=tl');
  await page.getByRole('button', { name: '+ Alocação' }).click();
  const pop = page.getByRole('dialog', { name: 'Nova alocação' });
  await pop.getByLabel('Pessoa').selectOption({ label: who.name });
  await pop.getByLabel('Horas/dia').fill('6');
  await expect(pop.getByRole('alert')).toContainText('Sobre-alocação');
  await pop.getByRole('alert').getByRole('button', { name: 'Passar a tentativo', exact: true }).click();
  await expect(pop.getByRole('alert')).toHaveCount(0);
  await pop.getByRole('button', { name: 'Cancelar' }).click();
});

test('grid: a week typed is spread over the working days; a selection distributes', async ({ page }) => {
  await login(page);
  const r = await range(page);
  const t = iso(new Date());
  const all = await people(page);
  const b = r.bookings.find(
    (x) => x.person && x.status === 'confirmed' && x.from <= t && x.to >= addD(t, 40),
  )!;
  const who = all.find((x) => x.id === b.person)!;
  await page.goto('app/mg-alloc?v=grid');
  await page.getByRole('button', { name: 'Semana', exact: true }).click();
  await page.getByRole('button', { name: 'Horas', exact: true }).click();
  await page.getByLabel('Pesquisar pessoa, projeto…').fill(who.name);
  await page.getByRole('button', { name: `Abrir ${who.name}` }).click();
  const code = (
    (await (await page.request.get('api/v1/mg')).json()) as { projects: Array<{ id: string; code: string }> }
  ).projects.find((x) => x.id === b.project)!.code;
  const sub = page.locator(`[data-sub="${who.id}|${code}"]`).first();
  await expect(sub).toBeVisible();
  // the second visible week of the row (cells are addressed by row:column)
  const cells = sub.locator('[role="gridcell"]');
  const [r0, c0] = (await cells.nth(3).getAttribute('data-cell'))!.split(':').map(Number) as [number, number];
  const cell = (k: number) => page.locator(`[data-cell="${r0}:${c0 + k}"]`);
  const c = cell(0);
  await c.click();
  await page.keyboard.type('13');
  await page.keyboard.press('Enter');
  const bk = async () =>
    (await range(page)).bookings.find(
      (x) => x.person === who.id && x.project === b.project && x.from === b.from,
    )!;
  await expect.poll(async () => Object.keys((await bk()).days).length).toBeGreaterThan(0);
  await expect(c).toContainText('13');
  // three weeks selected, 30 distributed over the period
  await c.click();
  await page.keyboard.press('Shift+ArrowRight');
  await page.keyboard.press('Shift+ArrowRight');
  await expect(page.getByRole('toolbar', { name: 'Seleção' })).toContainText('3 células');
  await page.keyboard.type('30');
  await page.keyboard.press('Enter');
  const how = page.getByRole('dialog', { name: 'Como aplicar' });
  await expect(how).toBeVisible();
  await how.getByText(/Distribuir 30h no período/).click();
  await how.getByRole('button', { name: /Aplicar/ }).click();
  // 30 h over the three weeks (by capacity: a holiday week gets less)
  const num = async (k: number) =>
    Number(((await cell(k).textContent()) ?? '').replace(',', '.').replace(/[^\d.]/g, ''));
  await expect.poll(async () => (await num(0)) + (await num(1)) + (await num(2))).toBe(30);
  // a typed cell is marked
  await expect(c.locator('.man')).toHaveCount(1);
});

test('projects: drag a person from "Quem pode ir?" onto a role "Por atribuir"', async ({ page }) => {
  await login(page);
  await page.goto('app/mg-alloc?v=proj');
  const ph = page
    .locator('.al-row[data-role-row]')
    .filter({ has: page.locator('.al-ph-av') })
    .first();
  await expect(ph).toBeVisible();
  const id = await ph.getAttribute('data-role-row');
  await ph.locator('.al-name').click();
  const cand = page.locator('.al-cand').first();
  await expect(cand).toBeVisible();
  const pid = await cand.getAttribute('data-cand');
  const from = (await cand.boundingBox())!;
  // onto the role's row (its name cell is always in view)
  const to = (await ph.locator('.al-name').boundingBox())!;
  await page.mouse.move(from.x + 40, from.y + 20);
  await page.mouse.down();
  await page.mouse.move(to.x + to.width / 2, to.y + to.height / 2, { steps: 15 });
  await page.mouse.up();
  const drop = page.getByRole('dialog', { name: 'Largar na função' });
  await expect(drop).toBeVisible();
  await expect(drop).toContainText('Custo');
  await drop.getByRole('button', { name: /Largar/ }).click();
  await expect.poll(async () => (await range(page)).bookings.find((b) => b.id === id)?.person).toBe(pid);
});

test('capacity: SAP areas over 12 months and what is still to decide', async ({ page }) => {
  await login(page);
  await page.goto('app/mg-alloc?v=cap');
  await expect(page.locator('[data-area="FI / CO"]')).toBeVisible();
  await expect(page.locator('[data-area="FI / CO"] .al-cap-cell')).toHaveCount(12);
  await expect(page.getByRole('complementary', { name: 'O que falta decidir' })).toBeVisible();
});

test('export: Exportar → the dialog → a real .xlsx with the 3 sheets (built in the browser, under the CSP)', async ({
  page,
}) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => {
    if (m.type() === 'error' && /Content Security Policy|unsafe-eval/i.test(m.text())) errors.push(m.text());
  });
  await login(page);
  await page.goto('app/mg-alloc?v=tl');
  await page.getByRole('button', { name: 'Exportar', exact: true }).click();
  const dlg = page.getByRole('dialog', { name: 'Exportar para Excel' });
  await expect(dlg).toContainText('Todas as equipas');
  await dlg.getByRole('radio', { name: 'Próximos 3 meses' }).click();
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    dlg.getByRole('button', { name: 'Exportar .xlsx' }).click(),
  ]);
  expect(download.suggestedFilename()).toMatch(/^alocacoes_todas_\d{4}-\d{2}-\d{2}_\d{4}-\d{2}-\d{2}\.xlsx$/);
  const ExcelJS = (await import('exceljs')).default;
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.readFile((await download.path())!);
  expect(wb.worksheets.map((w) => w.name)).toEqual(['Dias', 'Semanas', 'Meses']);
  expect(String(wb.getWorksheet('Semanas')!.getCell(7, 4).value)).toMatch(
    /^\d{2}\/\d{2} – \d{2}\/\d{2}\nS\d+/,
  );
  await expect(dlg).toBeHidden();
  expect(errors).toEqual([]);
});

test('mês: matrix and cards with photos and logos, the working days per country, the 5-sheet Excel', async ({
  page,
}) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await login(page);
  // a logo for a project (Projetos), shown in the month's columns
  const mg = (await (await page.request.get('api/v1/mg')).json()) as {
    projects: Array<{ id: string; name: string }>;
  };
  const ym = iso(new Date()).slice(0, 7);
  const busy = (await range(page, `${ym}-01`, `${ym}-28`)).bookings.find((b) => b.person);
  const pj = mg.projects.find((p) => p.id === busy?.project) ?? mg.projects[0]!;
  const png = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
    'base64',
  );
  const up = await page.request.put(`api/v1/mg/projects/${pj.id}/logo`, {
    data: png,
    headers: { 'Content-Type': 'image/png' },
  });
  expect(up.ok()).toBe(true);

  await page.goto('app/mg-alloc?v=month');
  await expect(page.getByRole('tab', { name: 'Mês' })).toHaveAttribute('aria-selected', 'true');
  // hours by default; this test works in days (the person's own choice, kept with the account)
  const units = page.getByRole('group', { name: 'Horas ou dias' });
  await expect(units.getByRole('button', { name: 'Em horas' })).toHaveAttribute('aria-pressed', 'true');
  await units.getByRole('button', { name: 'Em dias' }).click();
  await expect(units.getByRole('button', { name: 'Em dias' })).toHaveAttribute('aria-pressed', 'true');
  const mx = page.getByRole('table', { name: 'Alocações do mês' });
  await expect(mx).toBeVisible();
  await expect(mx.locator('.al-mo-ph img').first()).toBeVisible();
  await expect(page.getByText('Ocupação média')).toBeVisible();
  // the working days of Portugal this month, typed by hand, then back to the computed number
  const pt = page.locator('.al-mo-cal', { hasText: 'PT' });
  const auto = Number(await pt.locator('b').innerText());
  await pt.click();
  const dlg = page.getByRole('dialog', { name: /Dias úteis · Portugal/ });
  await dlg.getByLabel('Dias úteis deste mês').fill(String(auto - 3));
  await dlg.getByRole('button', { name: 'Guardar' }).click();
  await expect(pt).toHaveAttribute('data-typed', 'true');
  await expect(pt.locator('b')).toHaveText(String(auto - 3));
  await pt.click();
  await page.getByRole('dialog').getByRole('button', { name: 'Repor calculado' }).click();
  await expect(pt.locator('b')).toHaveText(String(auto));
  // the working days' chips draw their flag (emoji flags are not shown on Windows)
  await expect(pt.locator('svg')).toBeVisible();
  // a simple project (name, description, manager typed by hand), then its allocation
  await page.getByRole('button', { name: '+ Projeto' }).click();
  const np = page.getByRole('dialog', { name: 'Novo projeto' });
  await np.getByLabel('Nome *').fill('Projeto Simples E2E');
  await np.getByLabel('Descrição').fill('Só para alocar');
  await np.getByRole('combobox', { name: 'Gestor' }).click();
  await page.getByRole('option', { name: 'Outra pessoa (escrever)…' }).click();
  await np.getByLabel('Nome do gestor').fill('Hugo Faísca');
  await np
    .getByLabel('Carregar logótipo')
    .setInputFiles({ name: 'logo.png', mimeType: 'image/png', buffer: png });
  await np.getByRole('button', { name: 'Criar e alocar' }).click();
  // saved, its logo sent, then the allocation (under load this can take a few seconds)
  await expect(np).toBeHidden({ timeout: 20_000 });
  // then only the days: who, and how many days this month
  const dd = page.getByRole('dialog', { name: 'Dias no mês' });
  await expect(dd).toBeVisible({ timeout: 10_000 });
  const ppl = await people(page);
  const who = ppl.find((x) => x.status === 'Ativo')!;
  await dd.getByRole('combobox', { name: 'Pessoa' }).click();
  await page.getByRole('option', { name: who.name, exact: true }).click();
  await dd.getByRole('textbox', { name: /^Dias em/ }).fill('3');
  await dd.getByRole('button', { name: 'Guardar' }).click();
  await expect(dd).toBeHidden();
  const made = (
    (await (await page.request.get('api/v1/mg')).json()) as {
      projects: Array<{ id: string; name: string; description: string; managerName: string; logo: string }>;
    }
  ).projects.find((p) => p.name === 'Projeto Simples E2E')!;
  expect(made).toMatchObject({ description: 'Só para alocar', managerName: 'Hugo Faísca' });
  expect(made.logo).not.toBe('');
  // kept as whole days (8 h) on the first working days of the month: 3 days
  await expect
    .poll(async () =>
      (await range(page, `${ym}-01`, `${ym}-28`)).bookings
        .filter((b) => b.project === made.id && b.person === who.id)
        .map((b) => [b.from.slice(0, 7), b.to.slice(0, 7), b.mode, b.value]),
    )
    .toEqual([[ym, ym, 'hpd', 8]]);
  // the cell shows the 3 days; a click asks for the days again (here 4,5)
  const cell = page.getByRole('cell', { name: `${who.name} · Projeto Simples E2E: 3 dias` });
  await expect(cell).toBeVisible();
  await cell.click();
  await expect(dd.getByRole('textbox', { name: /^Dias em/ })).toHaveValue('3');
  await dd.getByRole('textbox', { name: /^Dias em/ }).fill('4,5');
  await dd.getByRole('button', { name: 'Guardar' }).click();
  await expect(page.getByRole('cell', { name: `${who.name} · Projeto Simples E2E: 4,5 dias` })).toBeVisible();
  // in hours the same cell reads 36 horas, and the whole page follows
  await units.getByRole('button', { name: 'Em horas' }).click();
  await expect(page.getByRole('cell', { name: `${who.name} · Projeto Simples E2E: 36 horas` })).toBeVisible();
  await units.getByRole('button', { name: 'Em dias' }).click();
  // a card per person
  await page.getByRole('button', { name: 'Pessoas', exact: true }).click();
  await expect(page.locator('.al-mo-card').first()).toBeVisible();
  await page.getByRole('button', { name: 'Matriz', exact: true }).click();

  // the simple project lives in its own tab of Projetos, with a short page
  await page.goto('app/mg-projects');
  await page.getByRole('tab', { name: /Das alocações/ }).click();
  await page
    .getByRole('button', { name: /Projeto Simples E2E/ })
    .first()
    .click();
  await expect(page.getByLabel('Nome', { exact: true })).toHaveValue('Projeto Simples E2E');
  await expect(page.getByText('Projeto das alocações')).toBeVisible();
  await page.getByRole('tab', { name: 'Projetos', exact: true }).click();
  await expect(page.getByRole('button', { name: /Projeto Simples E2E/ })).toHaveCount(0);
  await page.goto('app/mg-alloc?v=month');

  // Exportar: the language and the months (two: a sheet each)
  await page.getByRole('button', { name: 'Exportar Excel' }).click();
  const ex = page.getByRole('dialog', { name: 'Exportar Excel' });
  await ex.getByRole('radio', { name: /EN · English/ }).click();
  await expect(ex.getByRole('radio', { name: /EN · English/ })).toHaveAttribute('aria-checked', 'true');
  await expect(ex.getByRole('radio', { name: /PT · Português/ })).toHaveAttribute('aria-checked', 'false');
  const next = new Date(`${ym}-15T12:00:00`);
  next.setMonth(next.getMonth() + 1);
  const ym2 = iso(next).slice(0, 7);
  const title = (m: string, l: string) => {
    const t = new Date(`${m}-15T12:00:00`).toLocaleDateString(l, { month: 'long' });
    return `${t.charAt(0).toUpperCase()}${t.slice(1)} ${m.slice(0, 4)}`;
  };
  await ex.getByRole('combobox', { name: 'Até' }).click();
  await page.getByRole('option', { name: title(ym2, 'pt-PT') }).click();
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    ex.getByRole('button', { name: 'Exportar', exact: true }).click(),
  ]);
  expect(download.suggestedFilename()).toBe(`Allocations_${ym}_${ym2}.xlsx`);
  const ExcelJS = (await import('exceljs')).default;
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.readFile((await download.path())!);
  expect(wb.worksheets.map((w) => w.name)).toEqual([
    'Summary',
    title(ym, 'en-GB'),
    title(ym2, 'en-GB'),
    'Projects',
    'People',
  ]);
  // the Excel files have their own choice: hours by default
  expect(wb.getWorksheet('Projects')!.getCell(4, 6).value).toBe('Hours');
  // the logo is in the file
  expect(wb.model.media?.length ?? 0).toBeGreaterThan(0);
  expect(errors).toEqual([]);
});
