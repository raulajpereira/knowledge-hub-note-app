import { expect, test, type Page } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

// Biblioteca SAP: the home by goal and area, a module's exam and study
// programme (a lesson marked done moves the progress), the team's notes and
// practice questions, one search over everything, and the extension's view of
// an SAP Learning lesson (played through its API with the token the page hands it).
test.use({ locale: 'pt-PT', viewport: { width: 1440, height: 900 } });
test.describe.configure({ mode: 'serial' });

const outbox = process.env.MAIL_OUTBOX_DIR;
test.skip(!outbox, 'MAIL_OUTBOX_DIR is not set');

const email = `saplib-${Date.now()}@example.com`;
const password = 'Saplib-Strong-Pass-1';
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
  const code = /KH-LIC-\d{6}/.exec(cli('codes:create', '--type', 'license', '--plan', 'SAP'))![0];
  const page = await browser.newPage({
    locale: 'pt-PT',
    extraHTTPHeaders: { 'x-forwarded-for': '198.51.100.151' },
  });
  await page.goto('register');
  await page.getByLabel('Nome').fill('Consultora SAP');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByLabel('Licença').fill(code);
  await page.getByRole('button', { name: 'Criar conta' }).click();
  await expect(page.getByText('Conta criada')).toBeVisible();
  await page.goto(await verifyLink());
  await expect(page.getByRole('heading', { name: 'Email confirmado' })).toBeVisible();
  await page.close();
});

test('biblioteca: home, exam, study progress, team notes and questions, search, the extension on SAP Learning', async ({
  page,
}) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await login(page);
  // the worker imports the shipped catalogue when it starts
  await expect
    .poll(
      async () =>
        (
          (await (await page.request.get('api/v1/saplib')).json()) as { modules: Array<{ lessons: number }> }
        ).modules.reduce((a, m) => a + m.lessons, 0),
      { timeout: 60_000 },
    )
    .toBeGreaterThan(1000);

  await page.goto('app/saplib');
  await expect(page.getByRole('heading', { name: 'Biblioteca SAP' })).toBeVisible();
  // a goal narrows the modules: "Vou certificar-me" keeps only those with an exam
  await page.getByRole('button', { name: /Vou certificar-me/ }).click();
  await expect(page.getByRole('link', { name: /Integração EC ↔ SAP S\/4HANA/ })).toHaveCount(0);
  await page.getByRole('link', { name: /Employee Central — Core e Position Management/ }).click();

  // the exam: duration, pass score, weighted topics
  await expect(
    page.getByRole('heading', { name: 'Employee Central — Core e Position Management' }),
  ).toBeVisible();
  await page.getByRole('tab', { name: 'Certificação' }).click();
  await expect(page.getByText('59%').first()).toBeVisible();
  await expect(page.getByText('Configure HR and Foundation Objects')).toBeVisible();

  // study: a lesson done moves the progress
  await page.getByRole('tab', { name: 'Estudar' }).click();
  const unit = page.locator('.sl-unit > button').first();
  await unit.click();
  const cb = page.getByRole('checkbox', { name: 'Lição feita' }).first();
  await cb.click();
  await expect(cb).toHaveAttribute('aria-checked', 'true');
  await expect
    .poll(
      async () =>
        (
          (await (await page.request.get('api/v1/saplib')).json()) as {
            modules: Array<{ key: string; done: number }>;
          }
        ).modules.find((m) => m.key === 'sf-ec')!.done,
    )
    .toBe(1);
  const lessonUrl = await page.locator('.sl-lesson a').first().getAttribute('href');

  // the team: a note, and a practice question
  await page.getByRole('tab', { name: 'Equipa' }).click();
  await page
    .getByPlaceholder('Dica, armadilha ou decisão de projeto…')
    .fill('Exportar o XML do CDM antes de mudar campos.');
  await page.getByRole('button', { name: 'Guardar nota' }).click();
  await expect(page.locator('.sl-note').filter({ hasText: 'Exportar o XML do CDM' })).toBeVisible();
  await page.getByRole('button', { name: 'Nova pergunta' }).click();
  await page.getByPlaceholder('Pergunta').fill('Onde se ajusta o Corporate Data Model sem XML?');
  await page.getByPlaceholder('Resposta').fill('Manage Business Configuration');
  await page.getByRole('button', { name: 'Adicionar' }).click();
  await expect(page.locator('.sl-note').filter({ hasText: 'Corporate Data Model sem XML' })).toBeVisible();

  // the question bank: practise it
  await page.getByRole('button', { name: 'Banco de perguntas' }).click();
  await expect(page.getByText('Onde se ajusta o Corporate Data Model sem XML?')).toBeVisible();
  await page.getByRole('button', { name: 'Mostrar resposta' }).click();
  await expect(page.getByText('Manage Business Configuration', { exact: true })).toBeVisible();

  // one search: the exam, the team's note, guides and lessons
  await page.getByRole('button', { name: 'Pesquisar' }).click();
  await page.locator('#sl-q').fill('Employee Central');
  await expect(
    page
      .locator('.sl-res')
      .filter({ hasText: 'SAP SuccessFactors Employee Central Core and Position Management' })
      .first(),
  ).toBeVisible();
  await page.locator('#sl-q').fill('XML do CDM');
  await expect(page.locator('.sl-res').filter({ hasText: 'Exportar o XML do CDM' })).toBeVisible();

  // the extension: the token the page hands it, then the lesson's page on SAP Learning
  const { token } = (await (await page.request.post('api/v1/saplib/pair', { data: {} })).json()) as {
    token: string;
  };
  const info = (await (
    await page.request.get(`api/ext/v1/saplib/page?url=${encodeURIComponent(lessonUrl!)}`, {
      headers: { Authorization: `Bearer ${token}`, Origin: 'chrome-extension://abc' },
    })
  ).json()) as { item: { kind: string } | null; done: boolean };
  expect(info.item?.kind).toBe('lesson');
  expect(info.done).toBe(true);
  const post = await page.request.post('api/ext/v1/saplib/posts', {
    headers: { Authorization: `Bearer ${token}`, Origin: 'chrome-extension://abc' },
    data: {
      kind: 'note',
      module: 'sf-ec',
      pageUrl: 'https://help.sap.com/docs/x/y',
      body: 'Nota escrita no painel da extensão.',
    },
  });
  expect(post.status()).toBe(201);
  // without the token: nothing
  expect(
    (await page.request.get('api/ext/v1/saplib/page?url=https%3A%2F%2Fhelp.sap.com%2Fdocs')).status(),
  ).toBe(401);

  expect(errors).toEqual([]);
});
