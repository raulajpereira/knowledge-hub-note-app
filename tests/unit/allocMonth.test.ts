import ExcelJS from 'exceljs';
import { describe, expect, it } from 'vitest';
import {
  bookingSeries,
  countryHolidays,
  dnOf,
  monthWorkdays,
  weeklyOf,
  type Absence,
  type CalcEnv,
} from '@/lib/alloc';
import { MgSchemas, mgSample } from '@/lib/mg';
import {
  ABS_COL,
  monthData,
  monthDaysBooking,
  wholeDaysBooking,
  spreadMonthBookings,
  workdaysOf,
} from '@/components/mg/alloc/monthData';
import { buildMonthWorkbook } from '@/components/mg/alloc/monthXlsx';
import { mgTr } from '@/lib/mgText';
import type { Mg } from '@/components/mg/store';

// Alocações › Mês: days per person and project in a month, the working days per
// country and the 5-sheet Excel, from the demo data.
const D = mgSample(() => crypto.randomUUID(), new Date('2026-10-30T10:00:00Z'));
const pById = Object.fromEntries(D.people.map((p) => [p.id, p]));
const absBy = new Map<string, Absence[]>();
for (const a of D.absences) absBy.set(a.person, [...(absBy.get(a.person) ?? []), a]);
const env: CalcEnv = { weekly: (p) => weeklyOf(pById[p]?.cap), absences: (p) => absBy.get(p) ?? [] };
const mgOf = (workdays: Record<string, number> = {}) =>
  ({
    D: { ...D, settings: { workdays } },
    BK: D.bookings,
    env,
    series: (b: (typeof D.bookings)[number]) => bookingSeries(b, env),
    pjById: Object.fromEntries(D.projects.map((p) => [p.id, p])),
    pById,
    cById: Object.fromEntries(D.clients.map((c) => [c.id, c])),
  }) as unknown as Mg;
const people = D.people.filter((p) => p.status === 'Ativo');

describe('working days per country', () => {
  it('weekdays less national holidays (PT, AO, MZ)', () => {
    // January 2027: 21 weekdays, 1 Jan is a Friday everywhere
    expect(monthWorkdays('PT', '2027-01')).toBe(20);
    expect(monthWorkdays('AO', '2027-01')).toBe(20);
    expect(monthWorkdays('MZ', '2027-01')).toBe(20);
    // December 2026: PT 1, 8 and 25 off; AO / MZ only the 25th
    expect(monthWorkdays('PT', '2026-12')).toBe(20);
    expect(monthWorkdays('AO', '2026-12')).toBe(22);
    // Angola's Carnival (Tuesday before Ash Wednesday) and Good Friday
    expect(countryHolidays('AO', 2027).has(dnOf('2027-02-09'))).toBe(true);
    expect(countryHolidays('AO', 2027).has(dnOf('2027-03-26'))).toBe(true);
    // Moçambique: a holiday on a Sunday is taken on the Monday (25 Jun 2028 → 26)
    expect(countryHolidays('MZ', 2028).has(dnOf('2028-06-26'))).toBe(true);
    // an unknown country: weekdays only
    expect(monthWorkdays('XX', '2027-01')).toBe(21);
  });
  it('a number typed in the settings wins over the computed one, and is validated', () => {
    expect(workdaysOf(mgOf({ 'PT:2026-12': 17 }), 'PT', '2026-12')).toBe(17);
    expect(workdaysOf(mgOf(), 'PT', '2026-12')).toBe(20);
    expect(MgSchemas.settings.safeParse({ workdays: { 'PT:2026-12': 17.5 } }).success).toBe(true);
    expect(MgSchemas.settings.safeParse({ workdays: { 'PT:2026-13': 17 } }).success).toBe(false);
    expect(MgSchemas.settings.safeParse({ workdays: { 'PT:2026-12': 40 } }).success).toBe(false);
  });
});

describe('the month', () => {
  const d = monthData(mgOf(), '2026-11', people);
  it('a row per person, capacity from their country and hours, totals from the bookings', () => {
    expect(d.rows).toHaveLength(people.length);
    for (const r of d.rows) {
      expect(r.cap).toBeCloseTo(r.wd * (weeklyOf(r.p.cap) / 40), 1);
      const sum = Object.values(r.days).reduce((a, b) => a + b, 0);
      expect(r.tot).toBeCloseTo(sum, 0);
    }
    expect(d.cols.length).toBeGreaterThan(0);
    // the columns: projects first, absences last
    const abs = d.cols.findIndex((c) => c.id === ABS_COL);
    if (abs >= 0) expect(abs).toBe(d.cols.length - 1);
  });
  it('a person in Angola uses Angola’s working days', () => {
    const ao = { ...people[0]!, country: 'AO' };
    const r = monthData(mgOf(), '2026-12', [ao]).rows[0]!;
    expect(r.wd).toBe(22);
  });
});

describe('the Excel', () => {
  const build = async (yms: string[], lang = 'pt') => {
    const months = yms.map((ym) => monthData(mgOf(), ym, people));
    const buf = await buildMonthWorkbook(ExcelJS, {
      months,
      lang,
      tr: (s) => mgTr(s, lang),
      scope: 'Equipa',
      photos: {},
      logos: {},
      brand: null,
      now: new Date('2026-11-02T10:00:00Z'),
    }).xlsx.writeBuffer();
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(buf as ArrayBuffer);
    return { wb, months };
  };
  it('a sheet per month named after it; totals and percentages are formulas; days as typed', async () => {
    const { wb, months } = await build(['2026-11']);
    expect(wb.worksheets.map((w) => w.name)).toEqual(['Resumo', 'Novembro 2026', 'Projetos', 'Pessoas']);
    const m = wb.getWorksheet('Novembro 2026')!;
    const data = months[0]!;
    // the first person: days row 10, total and % as formulas
    const tot = 5 + data.cols.length;
    expect(String(m.getCell(10, tot).formula)).toMatch(/^SUM\(E10:/);
    expect(String(m.getCell(10, tot + 1).formula)).toContain('/$D$10');
    expect(m.getCell(10, 2).text).toContain(data.rows[0]!.p.name);
    // no trailing separator on whole days ("17," / "17.")
    expect(m.getCell(10, 4).numFmt ?? 'General').toBe('General');
    // the project columns are wide enough for the logos
    expect(m.getColumn(5).width).toBe(20);
    const r = wb.getWorksheet('Resumo')!;
    expect(String(r.getCell(6, 3).formula)).toContain("'Novembro 2026'!D");
    // Projetos: no dates nor status
    const p = wb.getWorksheet('Projetos')!;
    const heads = (p.getRow(4).values as unknown[]).map(String);
    expect(heads).not.toContain('Início');
    expect(heads).not.toContain('Estado');
  });
  it('a logo is centred in its column (offset in EMU, its own proportions)', async () => {
    const data = monthData(mgOf(), '2026-11', people);
    const c = data.cols.find((x) => x.pj)!;
    // a 1×1 PNG said to be 200×50: it fits in 110×50 as 110×28 (wide logo)
    const png =
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
    const buf = await buildMonthWorkbook(ExcelJS, {
      months: [data],
      lang: 'pt',
      tr: (s) => s,
      scope: 'Equipa',
      photos: {},
      logos: { [c.id]: { base64: png, extension: 'png', w: 200, h: 50 } },
      brand: null,
      now: new Date('2026-11-02T10:00:00Z'),
    }).xlsx.writeBuffer();
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(buf as ArrayBuffer);
    const img = wb.getWorksheet('Novembro 2026')!.getImages()[0]!;
    const tl = img.range.tl as unknown as { nativeColOff: number; nativeRowOff: number };
    const ext = (img.range as unknown as { ext: { width: number; height: number } }).ext;
    expect(ext.width).toBe(110);
    expect(ext.height).toBe(28);
    // column 20 wide = 145 px: (145 - 110) / 2 = 17.5 px; row 46 pt = 61 px: (61 - 28) / 2 = 16.5 px
    expect(tl.nativeColOff).toBe(Math.round(17.5 * 9525));
    expect(tl.nativeRowOff).toBe(Math.round(16.5 * 9525));
  });
  it('several months and in English: a sheet each, Summary per month, Projects and People together', async () => {
    const { wb } = await build(['2026-11', '2026-12'], 'en');
    expect(wb.worksheets.map((w) => w.name)).toEqual([
      'Summary',
      'November 2026',
      'December 2026',
      'Projects',
      'People',
    ]);
    const s = wb.getWorksheet('Summary')!;
    const firstCol = (s.getColumn(1).values as unknown[]).map(String);
    expect(firstCol).toContain('NOVEMBER 2026');
    expect(firstCol).toContain('DECEMBER 2026');
    // People: the days of both months
    const pp = wb.getWorksheet('People')!;
    expect(String(pp.getCell(5, 7).formula)).toMatch(/^'November 2026'!D\d+\+'December 2026'!D\d+$/);
  });
});

describe('days in the month as whole days', () => {
  const noAbs: CalcEnv = { weekly: () => 40, absences: () => [] };
  const mg = { env: noAbs } as unknown as Mg;
  const base = {
    ...D.bookings[0]!,
    person: 'p-x',
    mode: 'total' as const,
    from: '2026-12-01',
    to: '2026-12-31',
    value: 3.5 * 8,
    days: {},
  };
  it('fills the first working days of the month, skipping holidays and weekends', () => {
    // December 2026: Tue 1 (Restauração), Wed 2, Thu 3, Fri 4, Mon 7, Tue 8 (Imaculada)
    const b = monthDaysBooking(mg, base, '2026-12', 3.5);
    expect([b.from, b.to, b.mode, b.value]).toEqual(['2026-12-02', '2026-12-07', 'hpd', 8]);
    expect(b.days).toEqual({ '2026-12-07': 4 });
    const s = bookingSeries(b, noAbs);
    expect(s.h.reduce((x, h) => x + h, 0)).toBe(28);
    expect(Math.max(...s.h)).toBe(8);
  });
  it('more days than the month has: spread over the month', () => {
    const b = monthDaysBooking(mg, base, '2026-12', 30);
    expect([b.from, b.to, b.mode, b.value]).toEqual(['2026-12-01', '2026-12-31', 'total', 240]);
  });
  it('lists the month allocations kept as hours over the whole month', () => {
    const list = spreadMonthBookings({
      env: noAbs,
      BK: [base, monthDaysBooking(mg, base, '2026-12', 2), monthDaysBooking(mg, base, '2026-12', 30)],
    } as unknown as Mg);
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({ ym: '2026-12', days: 3.5 });
  });
});

describe('hours or days', () => {
  const noAbs: CalcEnv = { weekly: () => 40, absences: () => [] };
  const mg = { env: noAbs } as unknown as Mg;
  const base = { ...D.bookings[0]!, person: 'p-x', days: {} };
  it('hours as whole days from the start of any period, what is left on the last day', () => {
    // week of 14 Dec 2026 (Mon–Fri): 19 h = 8 + 8 + 3
    const b = wholeDaysBooking(mg, base, dnOf('2026-12-14'), dnOf('2026-12-20'), 19)!;
    expect([b.from, b.to, b.mode, b.value, b.days]).toEqual([
      '2026-12-14',
      '2026-12-16',
      'hpd',
      8,
      { '2026-12-16': 3 },
    ]);
    // more than the week holds: nothing (spread as before)
    expect(wholeDaysBooking(mg, base, dnOf('2026-12-14'), dnOf('2026-12-20'), 48)).toBeNull();
  });
  it('the month in hours is the month in days × 8', () => {
    const d = monthData(mgOf(), '2026-11', people);
    const h = monthData(mgOf(), '2026-11', people, 1);
    const r = d.rows.findIndex((x) => x.tot > 0);
    expect(h.rows[r]!.cap).toBeCloseTo(d.rows[r]!.cap * 8, 0);
    expect(h.rows[r]!.tot).toBeCloseTo(d.rows[r]!.tot * 8, 0);
  });
});
