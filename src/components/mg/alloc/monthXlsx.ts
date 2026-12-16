// Alocações › Mês → Excel (.xlsx), in Portuguese or English, for one month or
// several: Resumo (each month at a glance), a sheet per month named after it
// ("Dezembro 2026": people × projects, days and % as in the team's own
// spreadsheet, with photos and logos), then Projetos and Pessoas (all the
// months together). Totals and percentages are formulas, so the file stays
// right when a number is changed by hand. Built in the browser with exceljs
// (loaded on click); the pictures are fetched from the app and embedded, the
// logos at their own proportions, centred in their column.
import type { Fill, Font, Workbook, Worksheet } from 'exceljs';
import { MG_COUNTRY_LABEL, MG_PJ_KIND_LABEL } from '@/lib/mg';
import { mgTr } from '@/lib/mgText';
import type { Mg } from '../store';
import {
  ABS_COL,
  KIND_HEX,
  KIND_ORDER,
  MONTH_DAY_H,
  monthData,
  type MonthCol,
  type MonthData,
} from './monthData';

type ExcelJSModule = { Workbook: new () => Workbook };
/** a picture and its size in pixels (to keep its proportions) */
export type Pic = { base64: string; extension: 'png' | 'jpeg'; w?: number; h?: number };
export type MonthXlsxInput = {
  /** one or more months, in order */
  months: MonthData[];
  lang: string;
  tr: (s: string) => string;
  /** the team / workspace the export is about (title bar) */
  scope: string;
  photos: Record<string, Pic>;
  logos: Record<string, Pic>;
  brand: Pic | null;
  now: Date;
};

const NAVY = '14213D';
const NAVY2 = '1F3A68';
const INK = '1F2937';
const MUTED = '64748B';
const LINE = 'E2E8F0';
const SOFT = 'F8FAFC';
const OK = '22C55E';
const OVER = 'EF4444';
const UNDER = 'F59E0B';
const solid = (argb: string): Fill => ({ type: 'pattern', pattern: 'solid', fgColor: { argb: `FF${argb}` } });
const font = (o: Partial<Font> = {}): Partial<Font> => ({
  name: 'Calibri',
  size: 10,
  color: { argb: `FF${INK}` },
  ...o,
});
const thin = (argb = LINE) => ({ style: 'thin' as const, color: { argb: `FF${argb}` } });
const box = (argb = LINE) => ({ top: thin(argb), left: thin(argb), bottom: thin(argb), right: thin(argb) });
/** a light tint of a colour ('RRGGBB'), for cells */
const tint = (hex: string, k: number) =>
  [0, 2, 4]
    .map((i) =>
      Math.round(255 - (255 - parseInt(hex.slice(i, i + 2), 16)) * k)
        .toString(16)
        .padStart(2, '0'),
    )
    .join('')
    .toUpperCase();
const colL = (n: number) => {
  let s = '';
  for (let k = n; k > 0; k = Math.floor((k - 1) / 26)) s = String.fromCharCode(65 + ((k - 1) % 26)) + s;
  return s;
};
/** days: as typed (17, 4.5), never a trailing separator ("17,") */
const DAYS = 'General';
const PCT = '0%;-0%;""';
/** a column's width (characters) and a row's height (points) in pixels */
const colPx = (w: number) => Math.round(w * 7 + 5);
const rowPx = (h: number) => Math.round((h * 96) / 72);
/** "dezembro de 2026" → "Dezembro 2026" (the month sheets' names) */
export const monthTitle = (ym: string, lang: string) => {
  const d = new Date(`${ym}-15T12:00:00`);
  const m = d.toLocaleDateString(lang === 'en' ? 'en-GB' : 'pt-PT', { month: 'long' });
  return `${m.charAt(0).toUpperCase()}${m.slice(1)} ${ym.slice(0, 4)}`;
};

/** The title band of a sheet: brand logo, title and subtitle over `cols` columns. */
function titleBand(wb: Workbook, ws: Worksheet, cols: number, title: string, sub: string, brand: Pic | null) {
  for (const r of [1, 2]) {
    ws.getRow(r).height = r === 1 ? 30 : 18;
    for (let c = 1; c <= cols; c++) ws.getCell(r, c).fill = solid(r === 1 ? NAVY : NAVY2);
  }
  const at = brand ? 3 : 1;
  ws.getCell(1, at).value = title;
  ws.getCell(1, at).font = font({ size: 16, bold: true, color: { argb: 'FFFFFFFF' } });
  ws.getCell(1, at).alignment = { vertical: 'middle' };
  ws.getCell(2, at).value = sub;
  ws.getCell(2, at).font = font({ size: 9, color: { argb: 'FFC7D2EA' } });
  if (brand) {
    const { w, h } = fit(brand, 96, 40);
    const id = wb.addImage(brand);
    ws.addImage(id, { tl: { col: 0.2, row: 0.15 }, ext: { width: w, height: h }, editAs: 'oneCell' });
  }
}
const headRow = (ws: Worksheet, r: number, labels: string[], from = 1) => {
  labels.forEach((l, i) => {
    const c = ws.getCell(r, from + i);
    c.value = l;
    c.font = font({ size: 9, bold: true, color: { argb: 'FFFFFFFF' } });
    c.fill = solid(NAVY2);
    c.alignment = { vertical: 'middle', horizontal: i < 2 ? 'left' : 'center', wrapText: true };
    c.border = box(NAVY2);
  });
  ws.getRow(r).height = 22;
};
/** the picture's size within a box, keeping its proportions */
function fit(p: Pic, maxW: number, maxH: number) {
  if (!p.w || !p.h) return { w: maxW, h: maxH };
  const k = Math.min(maxW / p.w, maxH / p.h);
  return { w: Math.max(1, Math.round(p.w * k)), h: Math.max(1, Math.round(p.h * k)) };
}
/** a picture centred in a cell (1-based column and row, sizes in pixels) */
function picIn(
  wb: Workbook,
  ws: Worksheet,
  p: Pic | undefined,
  col: number,
  row: number,
  cellW: number,
  cellH: number,
  maxW: number,
  maxH: number,
) {
  if (!p) return;
  const { w, h } = fit(p, maxW, maxH);
  const id = wb.addImage(p);
  // the offset inside the cell in EMU (9525 a pixel), given as such: exceljs's own conversion of a
  // fractional column / row uses a much smaller cell, which put the pictures near the left edge
  const EMU = 9525;
  ws.addImage(id, {
    tl: {
      nativeCol: col - 1,
      nativeColOff: Math.max(0, Math.round(((cellW - w) / 2) * EMU)),
      nativeRow: row - 1,
      nativeRowOff: Math.max(0, Math.round(((cellH - h) / 2) * EMU)),
    } as never,
    ext: { width: w, height: h },
    editAs: 'oneCell',
  });
}
const pageSetup = (ws: Worksheet, footer: string) => {
  ws.pageSetup = {
    orientation: 'landscape',
    paperSize: 9,
    fitToPage: true,
    fitToWidth: 1,
    fitToHeight: 0,
    margins: { left: 0.3, right: 0.3, top: 0.4, bottom: 0.4, header: 0.2, footer: 0.2 },
  };
  ws.headerFooter = { oddFooter: `&L${footer}&R&P / &N` };
};

/** Where a month's sheet keeps its numbers (for the formulas of the other sheets). */
type MonthRefs = {
  data: MonthData;
  /** "'Dezembro 2026'!" */
  ref: string;
  title: string;
  M0: number;
  mTot: number;
  mPct: number;
  R0: number;
  last: number;
  ft: number;
  personRow: Map<string, number>;
  colOf: Map<string, number>;
};

const PJ_COL_W = 20;

function monthSheet(wb: Workbook, x: MonthXlsxInput, data: MonthData, stamp: string): MonthRefs {
  const { tr } = x;
  const title = monthTitle(data.ym, x.lang);
  const ws = wb.addWorksheet(title, { views: [{ showGridLines: false }] });
  pageSetup(ws, `${x.scope} · ${title}`);
  const cols = data.cols;
  const kindLabel = (k: string) =>
    tr(k === 'ABS' ? 'Ausência' : MG_PJ_KIND_LABEL[k as keyof typeof MG_PJ_KIND_LABEL]);
  // A photo · B person · C country · D days available, then a column per project, Total, %
  const M0 = 5;
  const mTot = M0 + cols.length;
  const mPct = mTot + 1;
  titleBand(
    wb,
    ws,
    mPct,
    `${tr('Matriz de alocação')} · ${title}`,
    `${x.scope} · ${tr('dias por pessoa e projeto · % sobre os dias úteis do país de cada pessoa')} · ${stamp}`,
    x.brand,
  );
  ws.getColumn(1).width = 6;
  ws.getColumn(2).width = 26;
  ws.getColumn(3).width = 7;
  ws.getColumn(4).width = 9;
  cols.forEach((_, i) => (ws.getColumn(M0 + i).width = PJ_COL_W));
  ws.getColumn(mTot).width = 10;
  ws.getColumn(mPct).width = 10;
  // header: logos (4), name (5), type (6), manager (7), closing date (8)
  const H = 4;
  const logoRowH = 46;
  ws.getRow(H).height = logoRowH;
  [tr('Projeto'), tr('Tipo'), tr('Gestor de projeto'), tr('Fecho previsto')].forEach((l, i) => {
    const c = ws.getCell(H + 1 + i, 2);
    c.value = l;
    c.font = font({ size: 9, bold: true, color: { argb: `FF${MUTED}` } });
  });
  const colOf = new Map<string, number>();
  cols.forEach((c, i) => {
    const col = M0 + i;
    colOf.set(c.id, col);
    const hex = KIND_HEX[c.kind];
    picIn(wb, ws, c.pj ? x.logos[c.id] : undefined, col, H, colPx(PJ_COL_W), rowPx(logoRowH), 110, 50);
    const n = ws.getCell(H + 1, col);
    n.value = c.pj?.name ?? tr('Ausências');
    n.font = font({ size: 9, bold: true });
    n.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
    const t = ws.getCell(H + 2, col);
    t.value = kindLabel(c.kind).toUpperCase();
    t.font = font({ size: 8, bold: true, color: { argb: 'FFFFFFFF' } });
    t.fill = solid(hex);
    t.alignment = { horizontal: 'center' };
    const g = ws.getCell(H + 3, col);
    g.value = c.gp || '—';
    g.font = font({ size: 8, color: { argb: `FF${MUTED}` } });
    g.alignment = { horizontal: 'center', shrinkToFit: true };
    const f = ws.getCell(H + 4, col);
    f.value = c.pj?.to ? c.pj.to.split('-').reverse().join('/') : '—';
    f.font = font({ size: 8, color: { argb: `FF${MUTED}` } });
    f.alignment = { horizontal: 'center' };
    for (let r = H; r <= H + 4; r++) ws.getCell(r, col).border = { left: thin(), right: thin() };
  });
  ws.getRow(H + 1).height = 28;
  const R0 = H + 6; // first person row (a row of days, then a row of %)
  headRow(ws, R0 - 1, ['', tr('Pessoa'), tr('País'), tr('Disp.')]);
  cols.forEach((c, i) => {
    const h = ws.getCell(R0 - 1, M0 + i);
    h.fill = solid(KIND_HEX[c.kind]);
    h.border = box('FFFFFF');
  });
  headRow(ws, R0 - 1, [tr('Total'), '%'], mTot);
  const personRow = new Map<string, number>();
  data.rows.forEach((r, k) => {
    const row = R0 + 2 * k;
    personRow.set(r.p.id, row);
    const pr = row + 1;
    ws.getRow(row).height = 22;
    ws.getRow(pr).height = 13;
    ws.mergeCells(row, 1, pr, 1);
    picIn(wb, ws, x.photos[r.p.id], 1, row, colPx(6), rowPx(22) + rowPx(13), 30, 30);
    // the name on the days row, the role under it (on the % row)
    const nm = ws.getCell(row, 2);
    nm.value = r.p.name;
    nm.font = font({ bold: true });
    nm.alignment = { vertical: 'bottom' };
    const rl = ws.getCell(pr, 2);
    rl.value = r.p.role;
    rl.font = font({ size: 8, color: { argb: `FF${MUTED}` } });
    rl.alignment = { vertical: 'top' };
    ws.mergeCells(row, 3, pr, 3);
    const cc = ws.getCell(row, 3);
    cc.value = r.cc;
    cc.alignment = { horizontal: 'center', vertical: 'middle' };
    cc.font = font({ size: 9, bold: true });
    ws.mergeCells(row, 4, pr, 4);
    const cap = ws.getCell(row, 4);
    cap.value = r.cap;
    cap.numFmt = DAYS;
    cap.alignment = { horizontal: 'center', vertical: 'middle' };
    const capRef = `$D$${row}`;
    cols.forEach((c, i) => {
      const col = M0 + i;
      const v = r.days[c.id];
      const d = ws.getCell(row, col);
      if (v) d.value = v;
      d.numFmt = DAYS;
      d.font = font({ bold: true, size: 11 });
      d.alignment = { horizontal: 'center', vertical: 'middle' };
      const p = ws.getCell(pr, col);
      p.value = {
        formula: `IF(${colL(col)}${row}="","",${colL(col)}${row}/${capRef})`,
        result: v ? v / r.cap : '',
      };
      p.numFmt = PCT;
      p.font = font({ size: 8, color: { argb: `FF${MUTED}` } });
      p.alignment = { horizontal: 'center', vertical: 'top' };
      for (const cell of [d, p])
        cell.border = { left: thin(), right: thin(), ...(cell === p ? { bottom: thin() } : {}) };
    });
    const tot = ws.getCell(row, mTot);
    tot.value = cols.length
      ? { formula: `SUM(${colL(M0)}${row}:${colL(mTot - 1)}${row})`, result: r.tot }
      : 0;
    tot.numFmt = DAYS;
    tot.font = font({ bold: true, size: 11 });
    ws.mergeCells(row, mPct, pr, mPct);
    const pc = ws.getCell(row, mPct);
    pc.value = {
      formula: `IF(${capRef}=0,"",${colL(mTot)}${row}/${capRef})`,
      result: r.cap ? r.tot / r.cap : '',
    };
    pc.numFmt = PCT;
    pc.font = font({ bold: true, size: 11 });
    for (const cell of [tot, pc]) {
      cell.alignment = { horizontal: 'center', vertical: 'middle' };
      cell.fill = solid(SOFT);
      cell.border = box();
    }
    for (let c = 1; c <= 4; c++) {
      ws.getCell(row, c).border = { top: thin(), left: thin(), right: thin() };
      ws.getCell(pr, c).border = { bottom: thin(), left: thin(), right: thin() };
    }
  });
  const last = R0 + 2 * data.rows.length - 1;
  const ft = last + 1;
  ws.getRow(ft).height = 22;
  ws.getCell(ft, 2).value = tr('Total por projeto');
  for (let c = 1; c <= mPct; c++) {
    const cell = ws.getCell(ft, c);
    cell.fill = solid(NAVY);
    cell.font = font({ bold: true, color: { argb: 'FFFFFFFF' } });
    cell.alignment = { horizontal: c <= 2 ? 'left' : 'center', vertical: 'middle' };
  }
  const dayRows = data.rows.map((_, k) => R0 + 2 * k);
  const sumOf = (L: string) => (dayRows.length ? `SUM(${dayRows.map((r) => `${L}${r}`).join(',')})` : '0');
  cols.forEach((c, i) => {
    const cell = ws.getCell(ft, M0 + i);
    cell.value = { formula: sumOf(colL(M0 + i)), result: c.total };
    cell.numFmt = DAYS;
  });
  const capSum = data.rows.reduce((a, r) => a + r.cap, 0);
  const totSum = data.rows.reduce((a, r) => a + r.tot, 0);
  ws.getCell(ft, 4).value = { formula: sumOf('D'), result: capSum };
  ws.getCell(ft, mTot).value = { formula: sumOf(colL(mTot)), result: totSum };
  ws.getCell(ft, mPct).value = {
    formula: `IF(D${ft}=0,"",${colL(mTot)}${ft}/D${ft})`,
    result: capSum ? totSum / capSum : '',
  };
  ws.getCell(ft, mPct).numFmt = PCT;
  // colours that follow edits: a day cell in its type's tint, the % over / under
  if (data.rows.length) {
    cols.forEach((c, i) => {
      const L = colL(M0 + i);
      ws.addConditionalFormatting({
        ref: `${L}${R0}:${L}${last}`,
        rules: [
          {
            type: 'expression',
            priority: 10 + i,
            formulae: [`AND(ISNUMBER(${L}${R0}),MOD(ROW()-${R0},2)=0)`],
            style: {
              fill: {
                type: 'pattern',
                pattern: 'solid',
                bgColor: { argb: `FF${tint(KIND_HEX[c.kind], 0.28)}` },
              },
            },
          },
        ],
      });
    });
    ws.addConditionalFormatting({
      ref: `${colL(mPct)}${R0}:${colL(mPct)}${last}`,
      rules: [
        {
          type: 'cellIs',
          operator: 'greaterThan',
          formulae: ['1.001'],
          priority: 1,
          style: {
            fill: { type: 'pattern', pattern: 'solid', bgColor: { argb: 'FFFEE2E2' } },
            font: { color: { argb: 'FFB91C1C' }, bold: true },
          },
        },
        {
          type: 'cellIs',
          operator: 'lessThan',
          formulae: ['0.95'],
          priority: 2,
          style: {
            fill: { type: 'pattern', pattern: 'solid', bgColor: { argb: 'FFFEF3C7' } },
            font: { color: { argb: 'FF92400E' }, bold: true },
          },
        },
        {
          type: 'cellIs',
          operator: 'between',
          formulae: ['0.95', '1.001'],
          priority: 3,
          style: {
            fill: { type: 'pattern', pattern: 'solid', bgColor: { argb: 'FFDCFCE7' } },
            font: { color: { argb: 'FF166534' }, bold: true },
          },
        },
      ],
    });
  }
  ws.views = [{ state: 'frozen', xSplit: 4, ySplit: R0 - 1, showGridLines: false }];
  ws.pageSetup.printTitlesRow = `${H}:${R0 - 1}`;
  return {
    data,
    ref: `'${title}'!`,
    title,
    M0,
    mTot,
    mPct,
    R0,
    last,
    ft,
    personRow,
    colOf,
  };
}

export function buildMonthWorkbook(ExcelJS: ExcelJSModule, x: MonthXlsxInput): Workbook {
  const { tr, lang } = x;
  const wb = new ExcelJS.Workbook();
  wb.creator = 'KnowledgeHub';
  wb.created = x.now;
  const loc = lang === 'en' ? 'en-GB' : 'pt-PT';
  const stamp = `${tr('gerado a')} ${x.now.toLocaleDateString(loc)} · KnowledgeHub`;
  const months = x.months;
  const period =
    months.length > 1
      ? `${monthTitle(months[0]!.ym, lang)} – ${monthTitle(months.at(-1)!.ym, lang)}`
      : monthTitle(months[0]!.ym, lang);
  const kindLabel = (k: string) =>
    tr(k === 'ABS' ? 'Ausência' : MG_PJ_KIND_LABEL[k as keyof typeof MG_PJ_KIND_LABEL]);
  const fmtDays = (v: number) => String(v).replace('.', lang === 'en' ? '.' : ',');

  // the sheets in order: Resumo, a sheet per month, Projetos, Pessoas (the month sheets are
  // filled first: the others point to them)
  const wsR = wb.addWorksheet(tr('Resumo'), { views: [{ showGridLines: false }] });
  pageSetup(wsR, `${x.scope} · ${period}`);
  const refs = months.map((m) => monthSheet(wb, x, m, stamp));
  const wsP = wb.addWorksheet(tr('Projetos'), { views: [{ showGridLines: false }] });
  pageSetup(wsP, `${x.scope} · ${period}`);
  const wsT = wb.addWorksheet(tr('Pessoas'), { views: [{ showGridLines: false }] });
  pageSetup(wsT, `${x.scope} · ${period}`);

  // ── Resumo: a block per month ─────────────────────────────────────────────
  titleBand(wb, wsR, 9, `${tr('Alocações da equipa')} · ${period}`, `${x.scope} · ${stamp}`, x.brand);
  [6, 26, 8, 10, 10, 11, 15, 15, 60].forEach((w, i) => (wsR.getColumn(i + 1).width = w));
  let r0 = 4;
  for (const m of refs) {
    const { data, ref: M, ft, mTot, mPct, R0, last } = m;
    const capSum = data.rows.reduce((a, r) => a + r.cap, 0);
    const totSum = data.rows.reduce((a, r) => a + r.tot, 0);
    // the month's band
    wsR.getRow(r0).height = 22;
    for (let c = 1; c <= 9; c++) wsR.getCell(r0, c).fill = solid(NAVY2);
    const mt = wsR.getCell(r0, 1);
    mt.value = m.title.toUpperCase();
    mt.font = font({ size: 11, bold: true, color: { argb: 'FFFFFFFF' } });
    mt.alignment = { vertical: 'middle' };
    const kr = r0 + 1;
    const kpis: Array<[string, string, number | string, string?]> = [
      [tr('Pessoas'), `${data.rows.length}`, data.rows.length],
      [tr('Dias disponíveis'), `${M}D${ft}`, capSum, DAYS],
      [tr('Dias alocados'), `${M}${colL(mTot)}${ft}`, totSum, DAYS],
      [tr('Ocupação média'), `${M}${colL(mPct)}${ft}`, capSum ? totSum / capSum : '', PCT],
      [
        tr('Sobrealocados'),
        data.rows.length ? `COUNTIF(${M}${colL(mPct)}${R0}:${colL(mPct)}${last},">1.001")` : '0',
        data.rows.filter((r) => r.state === 'over').length,
      ],
      [
        tr('Com folga'),
        data.rows.length ? `COUNTIF(${M}${colL(mPct)}${R0}:${colL(mPct)}${last},"<0.95")` : '0',
        data.rows.filter((r) => r.state === 'under').length,
      ],
    ];
    const spans: Array<[number, number]> = [
      [1, 2],
      [3, 4],
      [5, 6],
      [7, 7],
      [8, 8],
      [9, 9],
    ];
    kpis.forEach(([l, f, v, fmt], i) => {
      const [a, b] = spans[i]!;
      if (a !== b) {
        wsR.mergeCells(kr, a, kr, b);
        wsR.mergeCells(kr + 1, a, kr + 1, b);
      }
      const lc = wsR.getCell(kr, a);
      lc.value = l.toUpperCase();
      lc.font = font({ size: 8, bold: true, color: { argb: `FF${MUTED}` } });
      const vc = wsR.getCell(kr + 1, a);
      vc.value = { formula: f, result: v };
      if (fmt) vc.numFmt = fmt;
      vc.font = font({
        size: 18,
        bold: true,
        color: { argb: `FF${i === 4 ? 'C2410C' : i === 5 ? 'B45309' : NAVY}` },
      });
      vc.alignment = { horizontal: 'left' };
      for (let c = a; c <= b; c++)
        for (const rr of [kr, kr + 1]) {
          wsR.getCell(rr, c).fill = solid(SOFT);
          wsR.getCell(rr, c).border = {
            top: rr === kr ? thin() : undefined,
            bottom: rr === kr + 1 ? thin() : undefined,
            left: c === a ? thin() : undefined,
            right: c === b ? thin() : undefined,
          };
        }
    });
    wsR.getRow(kr + 1).height = 28;
    const hr = kr + 3;
    headRow(wsR, hr, [
      '',
      tr('Pessoa'),
      tr('País'),
      tr('Disp.'),
      tr('Alocado'),
      tr('Ausências'),
      tr('Ocupação'),
      '%',
      tr('Principais projetos (dias)'),
    ]);
    const absCol = m.colOf.get(ABS_COL);
    data.rows.forEach((r, k) => {
      const row = hr + 1 + k;
      const mr = m.personRow.get(r.p.id)!;
      wsR.getRow(row).height = 24;
      picIn(wb, wsR, x.photos[r.p.id], 1, row, colPx(6), rowPx(24), 26, 26);
      wsR.getCell(row, 2).value = {
        richText: [
          { text: `${r.p.name}  `, font: font({ bold: true }) },
          { text: r.p.role, font: font({ size: 8, color: { argb: `FF${MUTED}` } }) },
        ],
      };
      wsR.getCell(row, 3).value = r.cc;
      wsR.getCell(row, 4).value = { formula: `${M}D${mr}`, result: r.cap };
      const abs = r.days[ABS_COL] ?? 0;
      wsR.getCell(row, 5).value = {
        formula: `${M}${colL(mTot)}${mr}${absCol ? `-N(${M}${colL(absCol)}${mr})` : ''}`,
        result: r.tot - abs,
      };
      wsR.getCell(row, 6).value = absCol ? { formula: `N(${M}${colL(absCol)}${mr})`, result: abs } : 0;
      wsR.getCell(row, 7).value = { formula: `${M}${colL(mPct)}${mr}`, result: r.cap ? r.tot / r.cap : 0 };
      wsR.getCell(row, 8).value = { formula: `G${row}`, result: r.cap ? r.tot / r.cap : 0 };
      wsR.getCell(row, 9).value = data.cols
        .filter((c) => c.id !== ABS_COL && (r.days[c.id] ?? 0) > 0)
        .sort((a, b) => (r.days[b.id] ?? 0) - (r.days[a.id] ?? 0))
        .slice(0, 4)
        .map((c) => `${c.pj?.name ?? ''} ${fmtDays(r.days[c.id]!)}`)
        .join('  ·  ');
      for (let c = 1; c <= 9; c++) {
        const cell = wsR.getCell(row, c);
        cell.border = { bottom: thin() };
        cell.alignment = { vertical: 'middle', horizontal: c >= 3 && c <= 8 ? 'center' : 'left' };
      }
      for (const c of [4, 5, 6]) wsR.getCell(row, c).numFmt = DAYS;
      wsR.getCell(row, 7).numFmt = PCT;
      wsR.getCell(row, 8).numFmt = PCT;
      wsR.getCell(row, 7).font = font({ color: { argb: 'FFFFFFFF' } });
    });
    const lastR = hr + data.rows.length;
    if (data.rows.length) {
      wsR.addConditionalFormatting({
        ref: `G${hr + 1}:G${lastR}`,
        rules: [
          {
            type: 'dataBar',
            priority: 1,
            cfvo: [
              { type: 'num', value: 0 },
              { type: 'num', value: 1.25 },
            ],
            color: { argb: `FF${NAVY2}` },
            gradient: false,
          } as never,
        ],
      });
      wsR.addConditionalFormatting({
        ref: `H${hr + 1}:H${lastR}`,
        rules: [
          {
            type: 'cellIs',
            operator: 'greaterThan',
            formulae: ['1.001'],
            priority: 2,
            style: { font: { color: { argb: `FF${OVER}` }, bold: true } },
          },
          {
            type: 'cellIs',
            operator: 'lessThan',
            formulae: ['0.95'],
            priority: 3,
            style: { font: { color: { argb: `FF${UNDER}` }, bold: true } },
          },
          {
            type: 'cellIs',
            operator: 'between',
            formulae: ['0.95', '1.001'],
            priority: 4,
            style: { font: { color: { argb: `FF${OK}` }, bold: true } },
          },
        ],
      });
    }
    const lg = wsR.getCell(lastR + 1, 2);
    lg.value = `${tr('Dias úteis')}: ${data.countries
      .map((cc) => `${cc} ${data.rows.find((r) => r.cc === cc)?.wd ?? ''}`)
      .join(' · ')}`;
    lg.font = font({ size: 8, color: { argb: `FF${MUTED}` } });
    r0 = lastR + 3;
  }
  const lg = wsR.getCell(r0, 2);
  lg.value = `${tr('Verde: 95–100%')} · ${tr('Vermelho: acima de 100%')} · ${tr('Âmbar: abaixo de 95%')}`;
  lg.font = font({ size: 8, color: { argb: `FF${MUTED}` } });

  // ── Projetos: all the months together ─────────────────────────────────────
  titleBand(wb, wsP, 7, `${tr('Projetos')} · ${period}`, `${x.scope} · ${stamp}`, x.brand);
  const pjW = [18, 30, 24, 12, 24, 10, 10];
  pjW.forEach((w, i) => (wsP.getColumn(i + 1).width = w));
  headRow(wsP, 4, [
    '',
    tr('Projeto'),
    tr('Cliente'),
    tr('Tipo'),
    tr('Gestor de projeto'),
    tr('Dias'),
    tr('Pessoas'),
  ]);
  const byId = new Map<string, { c: MonthCol; total: number; people: Set<string> }>();
  for (const m of refs)
    for (const c of m.data.cols) {
      if (c.id === ABS_COL) continue;
      const e = byId.get(c.id) ?? { c, total: 0, people: new Set<string>() };
      e.total += c.total;
      for (const r of m.data.rows) if (r.days[c.id]) e.people.add(r.p.id);
      byId.set(c.id, e);
    }
  const pjs = [...byId.values()].sort(
    (a, b) => KIND_ORDER.indexOf(a.c.kind) - KIND_ORDER.indexOf(b.c.kind) || b.total - a.total,
  );
  pjs.forEach(({ c, total, people }, k) => {
    const row = 5 + k;
    wsP.getRow(row).height = 34;
    picIn(wb, wsP, x.logos[c.id], 1, row, colPx(pjW[0]!), rowPx(34), 110, 38);
    const days = refs
      .filter((m) => m.colOf.has(c.id))
      .map((m) => `${m.ref}${colL(m.colOf.get(c.id)!)}${m.ft}`);
    const vals: Array<unknown> = [
      '',
      c.pj?.name ?? '',
      c.client,
      kindLabel(c.kind),
      c.gp,
      { formula: days.join('+') || '0', result: Math.round(total * 10) / 10 },
      people.size,
    ];
    vals.forEach((v, j) => {
      const cell = wsP.getCell(row, j + 1);
      cell.value = v as never;
      cell.font = font(j === 1 ? { bold: true } : {});
      cell.alignment = { vertical: 'middle', horizontal: j >= 5 ? 'center' : 'left' };
      cell.border = { bottom: thin() };
    });
    wsP.getCell(row, 4).font = font({ bold: true, color: { argb: `FF${KIND_HEX[c.kind]}` } });
    wsP.getCell(row, 6).numFmt = DAYS;
  });
  wsP.views = [{ state: 'frozen', ySplit: 4, showGridLines: false }];

  // ── Pessoas: all the months together ──────────────────────────────────────
  titleBand(wb, wsT, 10, `${tr('Pessoas')} · ${period}`, `${x.scope} · ${stamp}`, x.brand);
  [6, 26, 22, 12, 9, 11, 11, 11, 11, 11].forEach((w, i) => (wsT.getColumn(i + 1).width = w));
  headRow(wsT, 4, [
    '',
    tr('Pessoa'),
    tr('Função'),
    tr('País'),
    tr('h/sem'),
    tr('Dias úteis'),
    tr('Disponível'),
    tr('Alocado'),
    tr('Livre'),
    tr('Ocupação'),
  ]);
  const first = refs[0]!;
  first.data.rows.forEach((r, k) => {
    const row = 5 + k;
    const ms = refs.filter((m) => m.personRow.has(r.p.id));
    const cap = ms.reduce((a, m) => a + (m.data.rows.find((y) => y.p.id === r.p.id)?.cap ?? 0), 0);
    const tot = ms.reduce((a, m) => a + (m.data.rows.find((y) => y.p.id === r.p.id)?.tot ?? 0), 0);
    const wd = ms.reduce((a, m) => a + (m.data.rows.find((y) => y.p.id === r.p.id)?.wd ?? 0), 0);
    wsT.getRow(row).height = 24;
    picIn(wb, wsT, x.photos[r.p.id], 1, row, colPx(6), rowPx(24), 26, 26);
    const vals: Array<unknown> = [
      '',
      r.p.name,
      r.p.role,
      tr(MG_COUNTRY_LABEL[r.cc] ?? r.cc),
      r.p.cap,
      wd,
      { formula: ms.map((m) => `${m.ref}D${m.personRow.get(r.p.id)}`).join('+') || '0', result: cap },
      {
        formula: ms.map((m) => `${m.ref}${colL(m.mTot)}${m.personRow.get(r.p.id)}`).join('+') || '0',
        result: tot,
      },
      { formula: `MAX(0,G${row}-H${row})`, result: Math.max(0, cap - tot) },
      { formula: `IF(G${row}=0,"",H${row}/G${row})`, result: cap ? tot / cap : '' },
    ];
    vals.forEach((v, j) => {
      const cell = wsT.getCell(row, j + 1);
      cell.value = v as never;
      cell.font = font(j === 1 ? { bold: true } : {});
      cell.alignment = { vertical: 'middle', horizontal: j >= 3 ? 'center' : 'left' };
      cell.border = { bottom: thin() };
      if (j >= 4 && j <= 8) cell.numFmt = DAYS;
    });
    wsT.getCell(row, 10).numFmt = PCT;
  });
  wsT.views = [{ state: 'frozen', ySplit: 4, showGridLines: false }];
  return wb;
}

// ── in the browser: the pictures, the workbook and the download ─────────────
const BASE = process.env.NEXT_PUBLIC_BASE_PATH || '';
async function fetchPic(url: string): Promise<Pic | null> {
  try {
    const r = await fetch(`${BASE}${url}`, { credentials: 'same-origin' });
    if (!r.ok) return null;
    const blob = await r.blob();
    const extension = blob.type === 'image/png' ? 'png' : blob.type === 'image/jpeg' ? 'jpeg' : null;
    if (!extension) return null;
    // its size, to keep the proportions in the file
    let w: number | undefined;
    let h: number | undefined;
    try {
      const bmp = await createImageBitmap(blob);
      w = bmp.width;
      h = bmp.height;
      bmp.close();
    } catch {
      /* the box's size then */
    }
    const buf = new Uint8Array(await blob.arrayBuffer());
    let s = '';
    for (let i = 0; i < buf.length; i += 0x8000) s += String.fromCharCode(...buf.subarray(i, i + 0x8000));
    return { base64: btoa(s), extension, w, h };
  } catch {
    return null;
  }
}

/** The months from `from` to `to` ('YYYY-MM'), at most 24. */
export function monthsBetween(from: string, to: string): string[] {
  const out: string[] = [];
  let y = +from.slice(0, 4);
  let m = +from.slice(5, 7);
  const end = to < from ? from : to;
  while (out.length < 24) {
    const ym = `${y}-${String(m).padStart(2, '0')}`;
    out.push(ym);
    if (ym >= end) break;
    m++;
    if (m > 12) {
      m = 1;
      y++;
    }
  }
  return out;
}

/** the labels that name days, when the file is in hours */
const IN_HOURS: Record<string, string> = {
  'dias por pessoa e projeto · % sobre os dias úteis do país de cada pessoa':
    'horas por pessoa e projeto · % sobre os dias úteis do país de cada pessoa',
  'Dias disponíveis': 'Horas disponíveis',
  'Dias alocados': 'Horas alocadas',
  'Principais projetos (dias)': 'Principais projetos (horas)',
  Dias: 'Horas',
  Disponível: 'Disponível (h)',
  Alocado: 'Alocado (h)',
  Livre: 'Livre (h)',
};
export async function exportMonthXlsx(mg: Mg, yms: string[], people: Mg['P'], lang: 'pt' | 'en') {
  // in hours or days: the person's choice for the Excel files
  const inH = mg.xu !== 'd';
  const months = yms.map((ym) => monthData(mg, ym, people, inH ? 1 : MONTH_DAY_H));
  const photos: Record<string, Pic> = {};
  const logos: Record<string, Pic> = {};
  const pjs = new Map(months.flatMap((d) => d.cols.filter((c) => c.pj?.logo).map((c) => [c.id, c.pj!])));
  await Promise.all([
    ...people
      .filter((p) => p.photo)
      .map(async (p) => {
        const pic = await fetchPic(`/api/v1/mg/people/${p.id}/photo?v=${p.photo}`);
        if (pic) photos[p.id] = pic;
      }),
    ...[...pjs.values()].map(async (pj) => {
      const pic = await fetchPic(`/api/v1/mg/projects/${pj.id}/logo?v=${pj.logo}`);
      if (pic) logos[pj.id] = pic;
    }),
  ]);
  const brand = await fetchPic('/api/v1/me/assets/logo');
  const mod = await import('exceljs');
  const ExcelJS = ((mod as { default?: unknown }).default ?? mod) as ExcelJSModule;
  const tr = (s: string) => mgTr(inH ? (IN_HOURS[s] ?? s) : s, lang);
  const team = mg.D.teams.find((t) => t.id === mg.team);
  const wb = buildMonthWorkbook(ExcelJS, {
    months,
    lang,
    tr,
    scope: team?.name ?? tr('Todas as equipas'),
    photos,
    logos,
    brand,
    now: new Date(),
  });
  const buf = await wb.xlsx.writeBuffer();
  const url = URL.createObjectURL(
    new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }),
  );
  const a = document.createElement('a');
  a.href = url;
  a.download = `${lang === 'en' ? 'Allocations' : 'Alocacoes'}_${yms[0]}${yms.length > 1 ? `_${yms.at(-1)}` : ''}.xlsx`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
