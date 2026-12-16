import { fmtNum } from '@/lib/alloc';

/**
 * Hours or days: how a person sees and types allocations (their choice, kept with their account;
 * a separate one for the Excel files). Everything is kept in hours; a day is always 8 h and days
 * are typed in halves.
 */
export type AlDU = 'h' | 'd';
export const AL_DAY_H = 8;

/** hours → the unit shown */
export const toDU = (du: AlDU, h: number) => (du === 'd' ? h / AL_DAY_H : h);
/** the unit typed → hours (days in halves) */
export const fromDU = (du: AlDU, v: number) => (du === 'd' ? (Math.round(v * 2) / 2) * AL_DAY_H : v);
/** an amount of hours as the unit: "24h" or "3 d" */
export const fmtDU = (du: AlDU, h: number, lang: string, max = 1) =>
  du === 'd' ? `${fmtNum(h / AL_DAY_H, lang, max)} d` : `${fmtNum(h, lang, max)}h`;
/** hours per day / per week: "8h/d" or "1 d/d", "40h/sem" or "5 d/sem" */
export const fmtRateDU = (du: AlDU, h: number, per: 'd' | 'w', lang: string) => {
  const p = per === 'd' ? 'd' : lang === 'en' ? 'wk' : 'sem';
  return du === 'd' ? `${fmtNum(h / AL_DAY_H, lang)} d/${p}` : `${fmtNum(h, lang)}h/${p}`;
};
