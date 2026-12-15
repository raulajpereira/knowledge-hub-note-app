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
import { ABS_COL, monthData, workdaysOf } from '@/components/mg/alloc/monthData';
import { buildMonthWorkbook } from '@/components/mg/alloc/monthXlsx';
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
  it('5 sheets; totals and percentages are formulas', async () => {
    const data = monthData(mgOf(), '2026-11', people);
    const buf = await buildMonthWorkbook(ExcelJS, {
      data,
      lang: 'pt',
      tr: (s) => s,
      scope: 'Equipa',
      typed: {},
      photos: {},
      logos: {},
      brand: null,
      now: new Date('2026-11-02T10:00:00Z'),
    }).xlsx.writeBuffer();
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(buf as ArrayBuffer);
    expect(wb.worksheets.map((w) => w.name)).toEqual([
      'Resumo',
      'Matriz',
      'Projetos',
      'Pessoas',
      'Calendário',
    ]);
    const m = wb.getWorksheet('Matriz')!;
    // the first person: days row 10, total and % as formulas
    const tot = 5 + data.cols.length;
    expect(String(m.getCell(10, tot).formula)).toMatch(/^SUM\(E10:/);
    expect(String(m.getCell(10, tot + 1).formula)).toContain('/$D$10');
    expect(m.getCell(10, 2).text).toContain(data.rows[0]!.p.name);
    const r = wb.getWorksheet('Resumo')!;
    expect(String(r.getCell(5, 3).formula)).toContain("'Matriz'!D");
    const c = wb.getWorksheet('Calendário')!;
    expect(c.getCell(5, 2).value).toBe(monthWorkdays('PT', '2026-11'));
  });
});
