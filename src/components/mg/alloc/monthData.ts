// Alocações › Mês: days per person and project in a month (shared by the
// screen and the Excel). A day is 8 hours (the standard day); a person's
// capacity is the working days of their country in that month (computed from
// weekends and national holidays, or typed by hand in the settings) scaled by
// their weekly hours; absences count as a column of their own ("Ausências"),
// as they did in the team's spreadsheet, so 100% means a full month.
import { MG_PJ_KINDS, type MgPerson, type MgPjKind, type MgProject } from '@/lib/mg';
import {
  AL_MASK_WK,
  AL_STD_WEEK,
  absenceOff,
  baseDayCap,
  eligible,
  isoOf,
  monthWorkdays,
  wdOf,
  weeklyOf,
  type Booking,
  type Dn,
} from '@/lib/alloc';
import type { Mg } from '../store';

export const MONTH_DAY_H = AL_STD_WEEK / 5;
export const ABS_COL = 'ABS';
export type MonthKind = MgPjKind | 'ABS';
export const KIND_ORDER: MonthKind[] = [...MG_PJ_KINDS, 'ABS'];
/** The type colours (screen and Excel). */
export const KIND_COLOR: Record<MonthKind, string> = {
  PROJ: 'oklch(0.7 0.157 250)',
  UPG: 'oklch(0.72 0.165 300)',
  SUP: 'oklch(0.75 0.149 80)',
  INT: 'oklch(0.72 0.12 190)',
  FORM: 'oklch(0.72 0.19 150)',
  GERAL: 'oklch(0.72 0.08 30)',
  ABS: 'oklch(0.7 0.02 60)',
};
export const KIND_HEX: Record<MonthKind, string> = {
  PROJ: '4F8EDC',
  UPG: '9B6BD6',
  SUP: 'E0A33A',
  INT: '2FA8A0',
  FORM: '3DAA6B',
  GERAL: 'C9775A',
  ABS: '9A948E',
};

export type MonthCol = {
  id: string;
  kind: MonthKind;
  pj: MgProject | null;
  /** manager (GP) and client names */
  gp: string;
  client: string;
  total: number;
};
export type MonthRow = {
  p: MgPerson;
  cc: string;
  /** working days of the person's country in the month, and the person's capacity in days */
  wd: number;
  cap: number;
  /** confirmed days per column (ABS_COL = absences) and tentative days per project */
  days: Record<string, number>;
  tent: Record<string, number>;
  tot: number;
  state: 'over' | 'ok' | 'under';
};
export type MonthData = { ym: string; a: Dn; b: Dn; cols: MonthCol[]; rows: MonthRow[]; countries: string[] };

const r1 = (x: number) => Math.round(x * 10) / 10;
export const wdKey = (cc: string, ym: string) => `${cc}:${ym}`;
/** The working days of a country in a month: typed in the settings, else computed. */
export const workdaysOf = (mg: Mg, cc: string, ym: string) =>
  mg.D.settings.workdays?.[wdKey(cc, ym)] ?? monthWorkdays(cc, ym);
export const ymOf = (a: Dn) => new Date(a * 86_400_000).toISOString().slice(0, 7);
export const monthBounds = (ym: string): [Dn, Dn] => {
  const y = +ym.slice(0, 4);
  const m = +ym.slice(5, 7);
  return [Date.UTC(y, m - 1, 1) / 86_400_000, Date.UTC(y, m, 1) / 86_400_000 - 1];
};
export const addMonths = (ym: string, k: number) => {
  const d = new Date(Date.UTC(+ym.slice(0, 4), +ym.slice(5, 7) - 1 + k, 1));
  return d.toISOString().slice(0, 7);
};

/** per: hours in each unit (8: days, the default; 1: hours) */
export function monthData(mg: Mg, ym: string, people: readonly MgPerson[], per = MONTH_DAY_H): MonthData {
  const [a, b] = monthBounds(ym);
  const ids = new Set(people.map((p) => p.id));
  const rows: MonthRow[] = people.map((p) => {
    const cc = p.country || 'PT';
    const wd = workdaysOf(mg, cc, ym);
    const weekly = weeklyOf(p.cap);
    return {
      p,
      cc,
      wd,
      cap: r1(wd * (weekly / AL_STD_WEEK) * (MONTH_DAY_H / per)),
      days: {},
      tent: {},
      tot: 0,
      state: 'ok',
    };
  });
  const byId = new Map(rows.map((r) => [r.p.id, r]));
  const A = new Date(a * 86_400_000).toISOString().slice(0, 10);
  const B = new Date(b * 86_400_000).toISOString().slice(0, 10);
  for (const bk of mg.BK) {
    if (!ids.has(bk.person) || bk.to < A || bk.from > B) continue;
    const s = mg.series(bk);
    let h = 0;
    for (let n = Math.max(a, s.from); n <= Math.min(b, s.from + s.h.length - 1); n++) h += s.h[n - s.from]!;
    if (h <= 0) continue;
    const r = byId.get(bk.person)!;
    const t = bk.status === 'tentative' ? r.tent : r.days;
    t[bk.project] = (t[bk.project] ?? 0) + h / per;
  }
  // absences on working days (a whole day = the person's day)
  for (const r of rows) {
    const abs = mg.env.absences(r.p.id);
    if (!abs.length) continue;
    const day = baseDayCap(weeklyOf(r.p.cap), a + ((7 - wdOf(a)) % 7)) || MONTH_DAY_H;
    let h = 0;
    for (let n = a; n <= b; n++) {
      if (wdOf(n) >= 5) continue;
      const off = absenceOff(abs, n);
      if (off > 0) h += Math.min(day, off);
    }
    if (h > 0) r.days[ABS_COL] = h / per;
  }
  for (const r of rows) {
    for (const k of Object.keys(r.days)) r.days[k] = r1(r.days[k]!);
    for (const k of Object.keys(r.tent)) r.tent[k] = r1(r.tent[k]!);
    r.tot = r1(Object.values(r.days).reduce((x, y) => x + y, 0));
    const q = r.cap ? r.tot / r.cap : 0;
    r.state = q > 1.001 ? 'over' : q < 0.95 ? 'under' : 'ok';
  }
  // the columns: the projects with days this month, by type, then the most days first; absences last
  const tot = new Map<string, number>();
  for (const r of rows)
    for (const [k, v] of [...Object.entries(r.days), ...Object.entries(r.tent)])
      tot.set(k, (tot.get(k) ?? 0) + v);
  const cols: MonthCol[] = [...tot.keys()]
    .map((id): MonthCol => {
      if (id === ABS_COL) return { id, kind: 'ABS', pj: null, gp: '', client: '', total: 0 };
      const pj = mg.pjById[id] ?? null;
      return {
        id,
        kind: (pj?.kind ?? 'PROJ') as MonthKind,
        pj,
        gp: pj ? (mg.pById[pj.manager]?.name ?? pj.managerName ?? '') : '',
        client: pj ? (mg.cById[pj.client]?.name ?? '') : '',
        total: 0,
      };
    })
    .map((c) => ({ ...c, total: r1(rows.reduce((x, r) => x + (r.days[c.id] ?? 0), 0)) }))
    .sort(
      (x, y) =>
        KIND_ORDER.indexOf(x.kind) - KIND_ORDER.indexOf(y.kind) ||
        y.total - x.total ||
        (x.pj?.name ?? '').localeCompare(y.pj?.name ?? ''),
    );
  const countries = [...new Set(rows.map((r) => r.cc))].sort((x, y) =>
    x === 'PT' ? -1 : y === 'PT' ? 1 : x.localeCompare(y),
  );
  return { ym, a, b, cols, rows, countries };
}

// ── "X days this month" as whole days at the start of the month ───────────────
/**
 * The month's days of a person on a project as a booking: whole days (8 h) on
 * the first working days of the month (weekends, national holidays and whole-day
 * absences skipped), a half day last when the number has one. When the month has
 * fewer working days than asked, the hours are spread over the whole month.
 */
export function monthDaysBooking(mg: Pick<Mg, 'env'>, base: Booking, ym: string, days: number): Booking {
  const [a, b] = monthBounds(ym);
  const hours = Math.round(days * MONTH_DAY_H * 2) / 2;
  return (
    wholeDaysBooking(mg, base, a, b, hours) ?? {
      ...base,
      mask: AL_MASK_WK,
      hol: false,
      days: {},
      from: isoOf(a),
      to: isoOf(b),
      mode: 'total',
      value: hours,
    }
  );
}

/**
 * Hours from a to b as whole days (8 h) on the first working days of the period (weekends,
 * national holidays and whole-day absences skipped), what is left of a day on the last one.
 * null when the period has too few working days (or no hours): then it is spread as before.
 */
export function wholeDaysBooking(
  mg: Pick<Mg, 'env'>,
  base: Booking,
  a: Dn,
  b: Dn,
  hours: number,
): Booking | null {
  const shape = { ...base, mask: AL_MASK_WK, hol: false, days: {} as Record<string, number> };
  const free: Dn[] = [];
  for (let n = a; n <= b; n++) if (eligible(shape, n, mg.env)) free.push(n);
  const whole = Math.floor(hours / MONTH_DAY_H + 1e-9);
  const rest = Math.round((hours - whole * MONTH_DAY_H) * 2) / 2;
  const need = whole + (rest > 0 ? 1 : 0);
  if (!need || need > free.length) return null;
  const last = free[need - 1]!;
  return {
    ...shape,
    from: isoOf(free[0]!),
    to: isoOf(last),
    mode: 'hpd',
    value: MONTH_DAY_H,
    days: rest > 0 ? { [isoOf(last)]: rest } : {},
  };
}

/**
 * The month's days kept the old way (a total of hours spread over every working
 * day of the month, as Mês did at first): shown in Mês to be turned into whole days.
 */
export function spreadMonthBookings(mg: Pick<Mg, 'BK' | 'env'>) {
  return (
    mg.BK.filter((bk) => {
      if (bk.mode !== 'total' || !bk.person || bk.from.slice(8) !== '01') return false;
      const ym = bk.from.slice(0, 7);
      return bk.to === isoOf(monthBounds(ym)[1]) && Object.keys(bk.days).length === 0;
    })
      .map((bk) => ({ bk, ym: bk.from.slice(0, 7), days: Math.round((bk.value / MONTH_DAY_H) * 2) / 2 }))
      // more days than the month has stay spread: nothing to convert
      .filter((x) => x.days > 0 && monthDaysBooking(mg, x.bk, x.ym, x.days).mode === 'hpd')
  );
}
