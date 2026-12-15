// Alocações › Mês → Excel (.xlsx), 5 sheets: Resumo (the team's month at a
// glance), Matriz (people × projects, days and % as in the team's own
// spreadsheet, with photos and logos), Projetos, Pessoas and Calendário (the
// working days used). Totals and percentages are formulas, so the sheet stays
// right when a number is changed by hand. Built in the browser with exceljs
// (loaded on click); the pictures are fetched from the app and embedded.
import type { Fill, Font, Workbook, Worksheet } from 'exceljs';
import { countryHolidays, holidayName, isoOf, monthWorkdays, ptHolidays, wdOf, type Dn } from '@/lib/alloc';
import { MG_COUNTRY_LABEL, MG_PJ_KIND_LABEL } from '@/lib/mg';
import type { Mg } from '../store';
import { ABS_COL, KIND_HEX, monthData, type MonthData } from './monthData';

type ExcelJSModule = { Workbook: new () => Workbook };
export type Pic = { base64: string; extension: 'png' | 'jpeg' };
export type MonthXlsxInput = {
  data: MonthData;
  lang: string;
  tr: (s: string) => string;
  /** the team / workspace the export is about (title bar) */
  scope: string;
  typed: Record<string, number>;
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
const DAYS = '0.#;-0.#;""';
const PCT = '0%;-0%;""';
const dmy = (iso: string) => iso.split('-').reverse().join('/');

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
    const id = wb.addImage(brand);
    ws.addImage(id, { tl: { col: 0.2, row: 0.15 }, ext: { width: 96, height: 40 }, editAs: 'oneCell' });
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
const pic = (
  wb: Workbook,
  ws: Worksheet,
  p: Pic | undefined,
  col: number,
  row: number,
  w: number,
  h: number,
) => {
  if (!p) return;
  const id = wb.addImage(p);
  ws.addImage(id, { tl: { col, row }, ext: { width: w, height: h }, editAs: 'oneCell' });
};

export function buildMonthWorkbook(ExcelJS: ExcelJSModule, x: MonthXlsxInput): Workbook {
  const { data, tr, lang } = x;
  const wb = new ExcelJS.Workbook();
  wb.creator = 'KnowledgeHub';
  wb.created = x.now;
  const monthName = new Date(`${data.ym}-15`).toLocaleDateString(lang === 'en' ? 'en-GB' : 'pt-PT', {
    month: 'long',
    year: 'numeric',
  });
  const stamp = `${tr('gerado a')} ${x.now.toLocaleDateString(lang === 'en' ? 'en-GB' : 'pt-PT')} · KnowledgeHub`;
  const cols = data.cols;
  const projCols = cols.filter((c) => c.id !== ABS_COL);
  const kindLabel = (k: string) =>
    tr(k === 'ABS' ? 'Ausência' : MG_PJ_KIND_LABEL[k as keyof typeof MG_PJ_KIND_LABEL]);

  // the sheets in order (Matriz is filled first: the others point to it)
  const wsR = wb.addWorksheet(tr('Resumo'), { views: [{ showGridLines: false }] });
  const wsM = wb.addWorksheet(tr('Matriz'), { views: [{ showGridLines: false }] });
  const wsP = wb.addWorksheet(tr('Projetos'), { views: [{ showGridLines: false }] });
  const wsT = wb.addWorksheet(tr('Pessoas'), { views: [{ showGridLines: false }] });
  const wsC = wb.addWorksheet(tr('Calendário'), { views: [{ showGridLines: false }] });
  for (const ws of [wsR, wsM, wsP, wsT, wsC]) {
    ws.pageSetup = {
      orientation: 'landscape',
      paperSize: 9,
      fitToPage: true,
      fitToWidth: 1,
      fitToHeight: 0,
      margins: { left: 0.3, right: 0.3, top: 0.4, bottom: 0.4, header: 0.2, footer: 0.2 },
    };
    ws.headerFooter = { oddFooter: `&L${x.scope} · ${monthName}&R&P / &N` };
  }

  // ── Matriz ────────────────────────────────────────────────────────────────
  // A photo · B person · C country · D days available, then a column per project, Total, %
  const M0 = 5; // first project column
  const mTot = M0 + cols.length;
  const mPct = mTot + 1;
  titleBand(
    wb,
    wsM,
    mPct,
    `${tr('Matriz de alocação')} · ${monthName}`,
    `${x.scope} · ${tr('dias por pessoa e projeto · % sobre os dias úteis do país de cada pessoa')} · ${stamp}`,
    x.brand,
  );
  wsM.getColumn(1).width = 6;
  wsM.getColumn(2).width = 26;
  wsM.getColumn(3).width = 7;
  wsM.getColumn(4).width = 9;
  cols.forEach((_, i) => (wsM.getColumn(M0 + i).width = 12));
  wsM.getColumn(mTot).width = 10;
  wsM.getColumn(mPct).width = 10;
  // header: logos (4), name (5), type (6), manager (7), closing date (8)
  const H = 4;
  wsM.getRow(H).height = 40;
  const metaLabels = [tr('Projeto'), tr('Tipo'), tr('Gestor de projeto'), tr('Fecho previsto')];
  metaLabels.forEach((l, i) => {
    const c = wsM.getCell(H + 1 + i, 2);
    c.value = l;
    c.font = font({ size: 9, bold: true, color: { argb: `FF${MUTED}` } });
  });
  cols.forEach((c, i) => {
    const col = M0 + i;
    const hex = KIND_HEX[c.kind];
    pic(wb, wsM, c.pj ? x.logos[c.id] : undefined, col - 1 + 0.12, H - 1 + 0.12, 76, 44);
    const n = wsM.getCell(H + 1, col);
    n.value = c.pj?.name ?? tr('Ausências');
    n.font = font({ size: 9, bold: true });
    n.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
    const t = wsM.getCell(H + 2, col);
    t.value = kindLabel(c.kind).toUpperCase();
    t.font = font({ size: 8, bold: true, color: { argb: 'FFFFFFFF' } });
    t.fill = solid(hex);
    t.alignment = { horizontal: 'center' };
    const g = wsM.getCell(H + 3, col);
    g.value = c.gp || '—';
    g.font = font({ size: 8, color: { argb: `FF${MUTED}` } });
    g.alignment = { horizontal: 'center', shrinkToFit: true };
    const f = wsM.getCell(H + 4, col);
    f.value = c.pj ? dmy(c.pj.to) : '—';
    f.font = font({ size: 8, color: { argb: `FF${MUTED}` } });
    f.alignment = { horizontal: 'center' };
    for (let r = H; r <= H + 4; r++) wsM.getCell(r, col).border = { left: thin(), right: thin() };
  });
  wsM.getRow(H + 1).height = 28;
  const R0 = H + 6; // first person row (a row of days, then a row of %)
  headRow(wsM, R0 - 1, ['', tr('Pessoa'), tr('País'), tr('Disp.')]);
  cols.forEach((c, i) => {
    const h = wsM.getCell(R0 - 1, M0 + i);
    h.fill = solid(KIND_HEX[c.kind]);
    h.border = box('FFFFFF');
  });
  headRow(wsM, R0 - 1, [tr('Total'), '%'], mTot);
  const personRow = new Map<string, number>();
  data.rows.forEach((r, k) => {
    const row = R0 + 2 * k;
    personRow.set(r.p.id, row);
    const pr = row + 1;
    wsM.getRow(row).height = 22;
    wsM.getRow(pr).height = 13;
    wsM.mergeCells(row, 1, pr, 1);
    pic(wb, wsM, x.photos[r.p.id], 0.18, row - 1 + 0.12, 30, 30);
    // the name on the days row, the role under it (on the % row)
    const nm = wsM.getCell(row, 2);
    nm.value = r.p.name;
    nm.font = font({ bold: true });
    nm.alignment = { vertical: 'bottom' };
    const rl = wsM.getCell(pr, 2);
    rl.value = r.p.role;
    rl.font = font({ size: 8, color: { argb: `FF${MUTED}` } });
    rl.alignment = { vertical: 'top' };
    wsM.mergeCells(row, 3, pr, 3);
    const cc = wsM.getCell(row, 3);
    cc.value = r.cc;
    cc.alignment = { horizontal: 'center', vertical: 'middle' };
    cc.font = font({ size: 9, bold: true });
    wsM.mergeCells(row, 4, pr, 4);
    const cap = wsM.getCell(row, 4);
    cap.value = r.cap;
    cap.numFmt = DAYS;
    cap.alignment = { horizontal: 'center', vertical: 'middle' };
    const capRef = `$D$${row}`;
    cols.forEach((c, i) => {
      const col = M0 + i;
      const v = r.days[c.id];
      const d = wsM.getCell(row, col);
      if (v) d.value = v;
      d.numFmt = DAYS;
      d.font = font({ bold: true, size: 11 });
      d.alignment = { horizontal: 'center', vertical: 'middle' };
      const p = wsM.getCell(pr, col);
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
    const tot = wsM.getCell(row, mTot);
    tot.value = { formula: `SUM(${colL(M0)}${row}:${colL(mTot - 1)}${row})`, result: r.tot };
    tot.numFmt = DAYS;
    tot.font = font({ bold: true, size: 11 });
    wsM.mergeCells(row, mPct, pr, mPct);
    const pc = wsM.getCell(row, mPct);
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
      wsM.getCell(row, c).border = { top: thin(), left: thin(), right: thin() };
      wsM.getCell(pr, c).border = { bottom: thin(), left: thin(), right: thin() };
    }
  });
  const last = R0 + 2 * data.rows.length - 1;
  const ft = last + 1;
  wsM.getRow(ft).height = 22;
  wsM.getCell(ft, 2).value = tr('Total por projeto');
  for (let c = 1; c <= mPct; c++) {
    const cell = wsM.getCell(ft, c);
    cell.fill = solid(NAVY);
    cell.font = font({ bold: true, color: { argb: 'FFFFFFFF' } });
    cell.alignment = { horizontal: c <= 2 ? 'left' : 'center', vertical: 'middle' };
  }
  const dayRows = data.rows.map((_, k) => R0 + 2 * k);
  cols.forEach((c, i) => {
    const L = colL(M0 + i);
    const cell = wsM.getCell(ft, M0 + i);
    cell.value = {
      formula: dayRows.length ? `SUM(${dayRows.map((r) => `${L}${r}`).join(',')})` : '0',
      result: c.total,
    };
    cell.numFmt = DAYS;
  });
  const capSum = data.rows.reduce((a, r) => a + r.cap, 0);
  const totSum = data.rows.reduce((a, r) => a + r.tot, 0);
  wsM.getCell(ft, 4).value = {
    formula: dayRows.length ? `SUM(${dayRows.map((r) => `D${r}`).join(',')})` : '0',
    result: capSum,
  };
  wsM.getCell(ft, mTot).value = {
    formula: dayRows.length ? `SUM(${dayRows.map((r) => `${colL(mTot)}${r}`).join(',')})` : '0',
    result: totSum,
  };
  wsM.getCell(ft, mPct).value = {
    formula: `IF(D${ft}=0,"",${colL(mTot)}${ft}/D${ft})`,
    result: capSum ? totSum / capSum : '',
  };
  wsM.getCell(ft, mPct).numFmt = PCT;
  // colours that follow edits: a day cell in its type's tint, the % over / under
  if (data.rows.length) {
    cols.forEach((c, i) => {
      const L = colL(M0 + i);
      wsM.addConditionalFormatting({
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
    const P = `${colL(mPct)}${R0}:${colL(mPct)}${last}`;
    wsM.addConditionalFormatting({
      ref: P,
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
  wsM.views = [{ state: 'frozen', xSplit: 4, ySplit: R0 - 1, showGridLines: false }];
  wsM.pageSetup.printTitlesRow = `${H}:${R0 - 1}`;

  // ── Resumo ────────────────────────────────────────────────────────────────
  titleBand(wb, wsR, 9, `${tr('Alocações da equipa')} · ${monthName}`, `${x.scope} · ${stamp}`, x.brand);
  const widths = [6, 26, 8, 10, 10, 11, 15, 15, 60];
  widths.forEach((w, i) => (wsR.getColumn(i + 1).width = w));
  const M = `'${tr('Matriz')}'!`;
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
  // KPI tiles: label (row 4) and value (row 5), in pairs of merged columns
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
      wsR.mergeCells(4, a, 4, b);
      wsR.mergeCells(5, a, 5, b);
    }
    const lc = wsR.getCell(4, a);
    lc.value = l.toUpperCase();
    lc.font = font({ size: 8, bold: true, color: { argb: `FF${MUTED}` } });
    const vc = wsR.getCell(5, a);
    vc.value = { formula: f, result: v };
    if (fmt) vc.numFmt = fmt;
    vc.font = font({
      size: 18,
      bold: true,
      color: { argb: `FF${i === 4 ? 'C2410C' : i === 5 ? 'B45309' : NAVY}` },
    });
    vc.alignment = { horizontal: 'left' };
    for (let c = a; c <= b; c++)
      for (const r of [4, 5]) {
        wsR.getCell(r, c).fill = solid(SOFT);
        wsR.getCell(r, c).border = {
          top: r === 4 ? thin() : undefined,
          bottom: r === 5 ? thin() : undefined,
          left: c === a ? thin() : undefined,
          right: c === b ? thin() : undefined,
        };
      }
  });
  wsR.getRow(5).height = 28;
  const rs = wsR.getCell(7, 1);
  rs.value = tr('Por pessoa').toUpperCase();
  rs.font = font({ size: 9, bold: true, color: { argb: `FF${NAVY2}` } });
  headRow(wsR, 8, [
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
  data.rows.forEach((r, k) => {
    const row = 9 + k;
    const mr = personRow.get(r.p.id)!;
    wsR.getRow(row).height = 24;
    pic(wb, wsR, x.photos[r.p.id], 0.2, row - 1 + 0.1, 26, 26);
    wsR.getCell(row, 2).value = {
      richText: [
        { text: `${r.p.name}  `, font: font({ bold: true }) },
        { text: r.p.role, font: font({ size: 8, color: { argb: `FF${MUTED}` } }) },
      ],
    };
    wsR.getCell(row, 3).value = r.cc;
    wsR.getCell(row, 4).value = { formula: `${M}D${mr}`, result: r.cap };
    const absCol = cols.findIndex((c) => c.id === ABS_COL);
    const abs = r.days[ABS_COL] ?? 0;
    wsR.getCell(row, 5).value = {
      formula: `${M}${colL(mTot)}${mr}${absCol >= 0 ? `-N(${M}${colL(M0 + absCol)}${mr})` : ''}`,
      result: r.tot - abs,
    };
    wsR.getCell(row, 6).value =
      absCol >= 0 ? { formula: `N(${M}${colL(M0 + absCol)}${mr})`, result: abs } : 0;
    wsR.getCell(row, 7).value = { formula: `${M}${colL(mPct)}${mr}`, result: r.cap ? r.tot / r.cap : 0 };
    wsR.getCell(row, 8).value = { formula: `G${row}`, result: r.cap ? r.tot / r.cap : 0 };
    const top = projCols
      .filter((c) => (r.days[c.id] ?? 0) > 0)
      .sort((a, b) => (r.days[b.id] ?? 0) - (r.days[a.id] ?? 0))
      .slice(0, 4)
      .map((c) => `${c.pj?.name ?? ''} ${String(r.days[c.id]).replace('.', lang === 'en' ? '.' : ',')}`);
    wsR.getCell(row, 9).value = top.join('  ·  ');
    for (let c = 1; c <= 9; c++) {
      const cell = wsR.getCell(row, c);
      cell.border = { bottom: thin() };
      cell.alignment = { vertical: 'middle', horizontal: c >= 3 && c <= 8 ? 'center' : 'left' };
      if (!cell.font?.bold) cell.font = cell.font ?? font();
    }
    for (const c of [4, 5, 6]) wsR.getCell(row, c).numFmt = DAYS;
    wsR.getCell(row, 7).numFmt = PCT;
    wsR.getCell(row, 8).numFmt = PCT;
    wsR.getCell(row, 7).font = font({ color: { argb: 'FFFFFFFF' } });
  });
  if (data.rows.length) {
    const lastR = 8 + data.rows.length;
    wsR.addConditionalFormatting({
      ref: `G9:G${lastR}`,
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
      ref: `H9:H${lastR}`,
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
    const lg = wsR.getCell(lastR + 2, 2);
    lg.value = `${tr('Verde: 95–100%')} · ${tr('Vermelho: acima de 100%')} · ${tr('Âmbar: abaixo de 95%')} · ${tr('Dias úteis')}: ${data.countries.map((cc) => `${cc} ${data.rows.find((r) => r.cc === cc)?.wd ?? monthWorkdays(cc, data.ym)}`).join(' · ')}`;
    lg.font = font({ size: 8, color: { argb: `FF${MUTED}` } });
  }
  wsR.views = [{ state: 'frozen', ySplit: 8, showGridLines: false }];

  // ── Projetos ──────────────────────────────────────────────────────────────
  titleBand(wb, wsP, 10, `${tr('Projetos')} · ${monthName}`, `${x.scope} · ${stamp}`, x.brand);
  [12, 28, 22, 12, 22, 12, 14, 12, 10, 10].forEach((w, i) => (wsP.getColumn(i + 1).width = w));
  headRow(wsP, 4, [
    '',
    tr('Projeto'),
    tr('Cliente'),
    tr('Tipo'),
    tr('Gestor de projeto'),
    tr('Início'),
    tr('Fecho previsto'),
    tr('Estado'),
    tr('Dias'),
    tr('Pessoas'),
  ]);
  projCols.forEach((c, k) => {
    const row = 5 + k;
    const i = cols.indexOf(c);
    const L = colL(M0 + i);
    wsP.getRow(row).height = 30;
    pic(wb, wsP, x.logos[c.id], 0.12, row - 1 + 0.1, 72, 32);
    const vals: Array<string | number | { formula: string; result: number }> = [
      '',
      c.pj?.name ?? '',
      c.client,
      kindLabel(c.kind),
      c.gp,
      c.pj ? dmy(c.pj.from) : '',
      c.pj ? dmy(c.pj.to) : '',
      tr(c.pj?.status ?? ''),
      { formula: `${M}${L}${ft}`, result: c.total },
      {
        formula: dayRows.length ? `COUNT(${dayRows.map((r) => `${M}${L}${r}`).join(',')})` : '0',
        result: data.rows.filter((r) => r.days[c.id]).length,
      },
    ];
    vals.forEach((v, j) => {
      const cell = wsP.getCell(row, j + 1);
      cell.value = v as never;
      cell.font = font(j === 1 ? { bold: true } : {});
      cell.alignment = { vertical: 'middle', horizontal: j >= 5 ? 'center' : 'left' };
      cell.border = { bottom: thin() };
    });
    wsP.getCell(row, 4).font = font({ bold: true, color: { argb: `FF${KIND_HEX[c.kind]}` } });
    wsP.getCell(row, 9).numFmt = DAYS;
  });
  wsP.views = [{ state: 'frozen', ySplit: 4, showGridLines: false }];

  // ── Pessoas ───────────────────────────────────────────────────────────────
  titleBand(wb, wsT, 10, `${tr('Pessoas')} · ${monthName}`, `${x.scope} · ${stamp}`, x.brand);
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
  data.rows.forEach((r, k) => {
    const row = 5 + k;
    const mr = personRow.get(r.p.id)!;
    wsT.getRow(row).height = 24;
    pic(wb, wsT, x.photos[r.p.id], 0.2, row - 1 + 0.1, 26, 26);
    const vals: Array<unknown> = [
      '',
      r.p.name,
      r.p.role,
      tr(MG_COUNTRY_LABEL[r.cc] ?? r.cc),
      r.p.cap,
      r.wd,
      { formula: `${M}D${mr}`, result: r.cap },
      { formula: `${M}${colL(mTot)}${mr}`, result: r.tot },
      { formula: `MAX(0,G${row}-H${row})`, result: Math.max(0, r.cap - r.tot) },
      { formula: `IF(G${row}=0,"",H${row}/G${row})`, result: r.cap ? r.tot / r.cap : '' },
    ];
    vals.forEach((v, j) => {
      const cell = wsT.getCell(row, j + 1);
      cell.value = v as never;
      cell.font = font(j === 1 ? { bold: true } : {});
      cell.alignment = { vertical: 'middle', horizontal: j >= 3 ? 'center' : 'left' };
      cell.border = { bottom: thin() };
      if (j >= 5 && j <= 8) cell.numFmt = DAYS;
    });
    wsT.getCell(row, 10).numFmt = PCT;
  });
  wsT.views = [{ state: 'frozen', ySplit: 4, showGridLines: false }];

  // ── Calendário ────────────────────────────────────────────────────────────
  titleBand(
    wb,
    wsC,
    6,
    `${tr('Calendário')} · ${monthName}`,
    `${tr('Dias úteis por país: calculados (fins de semana e feriados nacionais) ou definidos à mão')} · ${stamp}`,
    x.brand,
  );
  [22, 14, 14, 14, 40, 6].forEach((w, i) => (wsC.getColumn(i + 1).width = w));
  headRow(wsC, 4, [tr('País'), tr('Calculado'), tr('Definido à mão'), tr('Usado'), tr('Feriados no mês')]);
  const [a, b] = [data.a, data.b];
  (data.countries.length ? data.countries : ['PT']).forEach((cc, k) => {
    const row = 5 + k;
    const auto = monthWorkdays(cc, data.ym);
    const typed = x.typed[`${cc}:${data.ym}`];
    const hol: string[] = [];
    const set = countryHolidays(cc, +data.ym.slice(0, 4));
    const pt = ptHolidays(+data.ym.slice(0, 4));
    for (let n: Dn = a; n <= b; n++)
      if (set.has(n) && wdOf(n) < 5)
        hol.push(
          `${isoOf(n).slice(8, 10)}/${isoOf(n).slice(5, 7)}${cc === 'PT' && pt.get(n) ? ` ${holidayName(pt.get(n)!, lang)}` : ''}`,
        );
    const vals: Array<unknown> = [
      `${cc} · ${tr(MG_COUNTRY_LABEL[cc] ?? cc)}`,
      auto,
      typed ?? '—',
      { formula: `IF(ISNUMBER(C${row}),C${row},B${row})`, result: typed ?? auto },
      hol.join(' · ') || '—',
    ];
    vals.forEach((v, j) => {
      const cell = wsC.getCell(row, j + 1);
      cell.value = v as never;
      cell.font = font(j === 0 || j === 3 ? { bold: true } : {});
      cell.alignment = {
        vertical: 'middle',
        horizontal: j >= 1 && j <= 3 ? 'center' : 'left',
        wrapText: j === 4,
      };
      cell.border = { bottom: thin() };
    });
    wsC.getRow(row).height = 22;
  });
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
    const buf = new Uint8Array(await blob.arrayBuffer());
    let s = '';
    for (let i = 0; i < buf.length; i += 0x8000) s += String.fromCharCode(...buf.subarray(i, i + 0x8000));
    return { base64: btoa(s), extension };
  } catch {
    return null;
  }
}

export async function exportMonthXlsx(mg: Mg, ym: string, people: Mg['P']) {
  const data = monthData(mg, ym, people);
  const photos: Record<string, Pic> = {};
  const logos: Record<string, Pic> = {};
  await Promise.all([
    ...data.rows
      .filter((r) => r.p.photo)
      .map(async (r) => {
        const p = await fetchPic(`/api/v1/mg/people/${r.p.id}/photo?v=${r.p.photo}`);
        if (p) photos[r.p.id] = p;
      }),
    ...data.cols
      .filter((c) => c.pj?.logo)
      .map(async (c) => {
        const p = await fetchPic(`/api/v1/mg/projects/${c.id}/logo?v=${c.pj!.logo}`);
        if (p) logos[c.id] = p;
      }),
  ]);
  const brand = await fetchPic('/api/v1/me/assets/logo');
  const mod = await import('exceljs');
  const ExcelJS = ((mod as { default?: unknown }).default ?? mod) as ExcelJSModule;
  const team = mg.D.teams.find((t) => t.id === mg.team);
  const wb = buildMonthWorkbook(ExcelJS, {
    data,
    lang: mg.lang,
    tr: mg.tr,
    scope: team?.name ?? mg.tr('Todas as equipas'),
    typed: mg.D.settings.workdays ?? {},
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
  a.download = `Alocacoes_${ym}.xlsx`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
