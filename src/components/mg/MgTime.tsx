'use client';

import { useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { wLbl, wLblY, type MgData, type MgTs } from '@/lib/mg';
import { mgL } from '@/lib/mgText';
import { usePersistentState } from '@/components/ui';
import { useI18n } from '@/i18n/client';
import { CHEV, OPT, css } from './css';
import { Av, Glass, Split, uid } from './ui';
import type { Mg } from './store';
import { XlsxButton } from '@/components/content/XlsxButton';
import { downloadTableXlsx, xlsxName } from '@/lib/client/xlsxTable';

const SEG =
  'display:flex;gap:2px;padding:3px;border-radius:999px;background:rgb(var(--d) / calc(.22 * var(--d-k)));border:1px solid rgb(var(--w) / .12);';
const STICKY =
  'background:linear-gradient(90deg,rgb(var(--sf) / calc(.12 * var(--sf-k))),rgb(var(--sf) / calc(.07 * var(--sf-k))));backdrop-filter:blur(var(--glass-blur-user, 30px)) saturate(150%);border-right:1px solid rgb(var(--w) / .12);';
const TSGRID = 'minmax(200px,1fr) repeat(5,72px) 72px';
const stC = (s: string) =>
  s === 'Submetido'
    ? 'oklch(0.8 0.19 150)'
    : s === 'Rascunho'
      ? 'oklch(0.84 0.165 85)'
      : 'oklch(0.72 0.168 30)';

/** The timesheet of a person for a week, created as a draft on first write. */
function entryOf(d: MgData, person: string, week: string): MgTs {
  let e = d.ts.find((x) => x.person === person && x.week === week);
  if (!e) {
    e = { id: uid(), person, week, status: 'Rascunho', rows: {} };
    d.ts.push(e);
  }
  return e;
}

// Folhas de Tempos (prototype isTime): weekly timesheet per person (planned
// projects, hours per day, submit/reopen) and the grouped views by project,
// client, role or team with planned vs. logged hours.
export function MgTime({ mg }: { mg: Mg }) {
  const sp = useSearchParams();
  const { tr, lang, P, wk, dIso } = mg;
  const L = (i: number) => mgL(i, lang);
  const [w, setW] = useState(-1);
  const [vm0, setVM] = usePersistentState<string>('mg.tsView', 'person');
  const VM = vm0 === 'area' ? 'team' : vm0; // saved before "Por Equipa" grouped by team
  const [RG, setRG] = usePersistentState<string>('mg.tsRange', 'w');
  const [open, setOpen] = useState<Record<string, boolean>>({});
  const wIso = wk(w);
  const DN = ['Seg', 'Ter', 'Qua', 'Qui', 'Sex'].map((d) => tr(d));
  const days = DN.map((d, i) => `${d} ${+dIso(w, i).slice(8, 10)}`);
  const entry = (pid: string, wkIso = wIso) => mg.tsBy[`${pid}|${wkIso}`];
  /** confirmed hours planned in the allocations for week w, per project (tentative ones don't count) */
  const plannedW = (pid: string, ww: number) => {
    const m = new Map<string, number>();
    for (const a of mg.bkIn(pid, ww, ww))
      if (a.status === 'confirmed') {
        const h = mg.bkW(a, ww);
        if (h) m.set(a.project, Math.round(((m.get(a.project) ?? 0) + h) * 10) / 10);
      }
    return [...m].map(([project, hours]) => ({ project, hours }));
  };
  const planned = (pid: string) => plannedW(pid, w);
  const sum = (e?: MgTs) =>
    e ? Object.values(e.rows).reduce((s, r) => s + r.reduce((a, b) => a + (+b || 0), 0), 0) : 0;
  const team = P.filter((p) => planned(p.id).length || entry(p.id));
  const sub = team.filter((p) => entry(p.id)?.status === 'Submetido').length;
  const sel = team.find((p) => p.id === sp.get('p')) ?? team[0];
  const isPerson = VM === 'person';
  const seg = (cur: string, list: Array<[string, string]>, set: (v: string) => void) => (
    <div role="tablist" style={css(SEG)}>
      {list.map(([k, l]) => (
        <button
          key={k}
          type="button"
          role="tab"
          aria-selected={cur === k}
          onClick={() => {
            set(k);
            setOpen({});
          }}
          style={css(
            `height:28px;padding:0 12px;border-radius:999px;border:0;font:inherit;font-size:12px;font-weight:600;cursor:pointer;white-space:nowrap;background:${cur === k ? 'var(--ink)' : 'transparent'};color:${cur === k ? 'var(--ink-inv)' : 'rgb(var(--t) / calc(.8 * var(--t-k)))'};`,
          )}
        >
          {tr(l)}
        </button>
      ))}
    </div>
  );
  const weekLbl =
    RG === '4w' && !isPerson ? `${wLbl(wk(w - 3))} → ${wLblY(wIso)}` : tr(`Semana de ${wLblY(wIso)}`);

  // "Exportar .xlsx": one row per person × week × project for the weeks on screen
  // (logged hours per day, total, planned, difference and status) — easy to pivot in Excel
  const { t: tx } = useI18n();
  const exportXlsx = () => {
    const weeks = RG === '4w' && !isPerson ? [w - 3, w - 2, w - 1, w] : [w];
    type XR = {
      week: string;
      person: string;
      project: string;
      d: number[];
      plan: number;
      status: string;
    };
    const rows: XR[] = [];
    for (const wv of weeks)
      for (const p of P) {
        const e = entry(p.id, wk(wv));
        const plan = new Map(plannedW(p.id, wv).map((x) => [x.project, x.hours]));
        const prs = new Set([...Object.keys(e?.rows ?? {}), ...plan.keys()]);
        for (const pr of prs)
          rows.push({
            week: wk(wv),
            person: p.id,
            project: pr,
            d: [0, 1, 2, 3, 4].map((i) => +(e?.rows[pr]?.[i] ?? 0) || 0),
            plan: plan.get(pr) ?? 0,
            status: e?.status ?? 'Em falta',
          });
      }
    const tot = (r: XR) => r.d.reduce((a, b) => a + b, 0);
    return downloadTableXlsx({
      title: tr('Folhas de Tempos'),
      subtitle: weekLbl,
      sheet: tr('Folhas de Tempos'),
      lang,
      totalLabel: tx('xl_total'),
      generatedLabel: tx('xl_generated'),
      fileName: xlsxName(`${tr('Folhas de Tempos')} ${wk(weeks[0]!)}`),
      rows,
      columns: [
        { header: tr('Semana'), type: 'date', width: 12, value: (r) => r.week },
        { header: tr('Pessoa'), width: 22, value: (r) => mg.pById[r.person]?.name ?? '' },
        {
          header: tr('Equipa'),
          width: 20,
          value: (r) => mg.tById[mg.pById[r.person]?.team ?? '']?.name ?? '',
        },
        { header: tr('Função'), width: 22, value: (r) => mg.pById[r.person]?.role ?? '' },
        {
          header: tr('Projeto'),
          width: 30,
          value: (r) => {
            const pj = mg.pjById[r.project];
            return pj ? `${pj.code} · ${pj.name}` : r.project;
          },
        },
        {
          header: tr('Cliente'),
          width: 20,
          value: (r) => mg.cById[mg.pjById[r.project]?.client ?? '']?.name ?? '',
        },
        ...DN.map((d, i) => ({
          header: d,
          type: 'hours' as const,
          width: 9,
          total: 'sum' as const,
          value: (r: XR) => r.d[i] || null,
        })),
        { header: tr('Registado'), type: 'hours', width: 11, total: 'sum', value: (r) => tot(r) },
        { header: tr('Planeado'), type: 'hours', width: 11, total: 'sum', value: (r) => r.plan },
        { header: tr('Desvio'), type: 'hours', width: 10, total: 'sum', value: (r) => tot(r) - r.plan },
        { header: tr('Estado'), width: 12, value: (r) => tr(r.status) },
      ],
    });
  };
  let summary = tr(`${sub} de ${team.length} submetidos`);
  let body: React.ReactNode;
  if (isPerson) {
    body = (
      <PersonSheet
        mg={mg}
        sel={sel}
        team={team}
        wIso={wIso}
        days={days}
        weekLbl={weekLbl}
        entry={entry}
        planned={planned}
        sum={sum}
      />
    );
  } else {
    const weeks = RG === '4w' ? [w - 3, w - 2, w - 1, w] : [w];
    const cols = RG === '4w' ? weeks.map((x) => tr(`Sem ${wLbl(wk(x))}`)) : days;
    const N = cols.length;
    const gOf = (pid: string, pr: string) => {
      const p = mg.pById[pid];
      const pj = mg.pjById[pr];
      return VM === 'project'
        ? pr
        : VM === 'client'
          ? pj?.client || '_'
          : VM === 'role'
            ? p?.role || '—'
            : p?.team || '_';
    };
    type B = { cells: number[]; plan: number };
    const G: Record<string, B & { kids: Record<string, B> }> = {};
    const bucket = (g: string, pid: string): [B, B] => {
      const x = (G[g] ??= { cells: Array(N).fill(0), plan: 0, kids: {} });
      return [x, (x.kids[pid] ??= { cells: Array(N).fill(0), plan: 0 })];
    };
    weeks.forEach((wv, wiI) => {
      for (const p of P) {
        const e = entry(p.id, wk(wv));
        if (e)
          for (const [pr, r] of Object.entries(e.rows)) {
            const [g, k] = bucket(gOf(p.id, pr), p.id);
            r.forEach((x, di) => {
              const c = RG === '4w' ? wiI : di;
              g.cells[c]! += +x || 0;
              k.cells[c]! += +x || 0;
            });
          }
      }
      for (const p of P)
        for (const a of plannedW(p.id, wv)) {
          const [g, k] = bucket(gOf(p.id, a.project), p.id);
          g.plan += a.hours;
          k.plan += a.hours;
        }
    });
    const stOf = (pid: string) => {
      const ss = weeks.map((x) => entry(pid, wk(x))?.status ?? 'Em falta');
      return ss.every((s) => s === 'Submetido')
        ? 'Submetido'
        : ss.some((s) => s === 'Rascunho' || s === 'Submetido')
          ? 'Rascunho'
          : 'Em falta';
    };
    const fmt = (v: number) => (v ? `${Math.round(v * 10) / 10}h` : '·');
    const varC = (l: number, pl: number) =>
      !pl
        ? 'rgb(var(--t) / calc(.6 * var(--t-k)))'
        : l > pl * 1.05
          ? 'oklch(0.84 0.13 30)'
          : l < pl * 0.9
            ? 'oklch(0.86 0.148 85)'
            : 'oklch(0.86 0.19 150)';
    const row = (x: B, last: { t: string; c: string }) => {
      const l = x.cells.reduce((a, b) => a + b, 0);
      const d = l - x.plan;
      return [
        ...x.cells.map((v) => ({
          t: fmt(v),
          c: v ? 'var(--ink)' : 'rgb(var(--t) / calc(.35 * var(--t-k)))',
        })),
        { t: fmt(l), c: 'var(--ink)' },
        { t: fmt(x.plan), c: 'rgb(var(--t) / calc(.75 * var(--t-k)))' },
        { t: x.plan || l ? `${d > 0 ? '+' : ''}${Math.round(d * 10) / 10}h` : '·', c: varC(l, x.plan) },
        last,
      ];
    };
    const meta = (g: string) => {
      if (VM === 'project') {
        const pj = mg.pjById[g];
        return { name: `${pj?.code ?? '—'} · ${pj?.name ?? ''}`, dot: pj?.color ?? 'rgb(var(--w) / .4)' };
      }
      if (VM === 'client')
        return { name: mg.cById[g]?.name ?? tr('Sem cliente'), dot: 'rgb(var(--w) / .55)' };
      if (VM === 'role') return { name: tr(g), dot: `oklch(0.78 0.1 ${(g.length * 37) % 360})` };
      // Por Equipa: the person's team (the prototype grouped by main area)
      return {
        name: mg.tById[g]?.name ?? tr('Sem equipa'),
        dot: mg.tById[g]?.color ?? 'rgb(var(--w) / .4)',
      };
    };
    const groups = Object.entries(G)
      .map(([g, x]) => ({ g, x, l: x.cells.reduce((a, b) => a + b, 0) }))
      .sort((a, b) => b.l - a.l || b.x.plan - a.x.plan);
    const T: B = { cells: Array(N).fill(0), plan: 0 };
    const allP = new Set<string>();
    for (const x of Object.values(G)) {
      x.cells.forEach((v, i) => (T.cells[i]! += v));
      T.plan += x.plan;
      Object.keys(x.kids).forEach((k) => allP.add(k));
    }
    const subAll = [...allP].filter((pid) => stOf(pid) === 'Submetido').length;
    summary = tr(`${groups.length} grupos · ${allP.size} pessoas · ${subAll} de ${allP.size} submetidos`);
    // phones (D71): a narrow sticky first column, the rest slides inside the box
    const nameW = mg.vp === 'phone' ? 136 : 240;
    const gcols =
      mg.vp === 'phone'
        ? `136px repeat(${N}, minmax(56px,1fr)) repeat(3, 64px) 84px`
        : `minmax(240px,1.6fr) repeat(${N}, minmax(64px,1fr)) repeat(3, 88px) 104px`;
    const head = [...cols, tr('Total'), tr('Planeado'), tr('Desvio'), tr('Submetidos')];
    const gLabel = tr({ project: 'Projeto', client: 'Cliente', role: 'Função', team: 'Equipa' }[VM] ?? '');
    const cellsOf = (cs: Array<{ t: string; c: string }>, kid?: boolean) =>
      cs.map((c, i) => (
        <span
          key={i}
          role="gridcell"
          style={css(
            `text-align:center;font-family:'Geist Mono',monospace;font-size:${kid ? 12 : 12.5}px;${kid ? '' : 'font-weight:600;'}color:${c.c};white-space:nowrap;`,
          )}
        >
          {c.t === 'Submetido' || c.t === 'Rascunho' || c.t === 'Em falta' ? tr(c.t) : c.t}
        </span>
      ));
    body = (
      <div
        style={css(
          'flex:1;min-height:0;overflow:auto;margin:12px;border-radius:22px;background:rgb(var(--d) / calc(.18 * var(--d-k)));border:1px solid rgb(var(--w) / .1);',
        )}
      >
        <div
          role="treegrid"
          aria-label={L(48)}
          style={css(
            mg.vp === 'phone'
              ? `min-width:${nameW + N * 56 + 3 * 64 + 84}px;`
              : `min-width:${240 + N * 64 + 3 * 88 + 104}px;`,
          )}
        >
          <div
            role="row"
            style={css(
              `position:sticky;top:0;z-index:3;display:grid;grid-template-columns:${gcols};align-items:center;height:44px;background:linear-gradient(180deg,rgb(var(--sf) / calc(.2 * var(--sf-k))),rgb(var(--sf) / calc(.1 * var(--sf-k))));backdrop-filter:blur(var(--glass-blur-user, 30px)) saturate(160%);border-bottom:1px solid rgb(var(--w) / .16);font-size:12px;font-weight:600;color:rgb(var(--t) / calc(.88 * var(--t-k)));`,
            )}
          >
            <span
              role="columnheader"
              style={css(
                `position:sticky;left:0;height:100%;display:flex;align-items:center;padding:0 16px;${STICKY}`,
              )}
            >
              {gLabel}
            </span>
            {head.map((c) => (
              <span key={c} role="columnheader" style={css('text-align:center;white-space:nowrap;')}>
                {c}
              </span>
            ))}
          </div>
          {groups.map(({ g, x }) => {
            const kids = Object.entries(x.kids)
              .map(([pid, k]) => ({ pid, k, p: mg.pById[pid] }))
              .filter((o) => o.p)
              .sort((a, b) => b.k.cells.reduce((q, r) => q + r, 0) - a.k.cells.reduce((q, r) => q + r, 0));
            const subm = kids.filter((o) => stOf(o.pid) === 'Submetido').length;
            const m = meta(g);
            const isOpen = !!open[g];
            return (
              <div
                key={g}
                style={css('display:flex;flex-direction:column;border-bottom:1px solid rgb(var(--w) / .07);')}
              >
                <div
                  role="row"
                  tabIndex={0}
                  aria-expanded={isOpen}
                  className="mg-h4"
                  onClick={() => setOpen({ ...open, [g]: !isOpen })}
                  onKeyDown={(e) => e.key === 'Enter' && setOpen({ ...open, [g]: !isOpen })}
                  style={css(
                    `display:grid;grid-template-columns:${gcols};align-items:center;min-height:50px;cursor:pointer;`,
                  )}
                >
                  <span
                    role="rowheader"
                    style={css(
                      `position:sticky;left:0;z-index:1;height:100%;display:flex;align-items:center;gap:10px;padding:0 14px;min-width:0;${STICKY}`,
                    )}
                  >
                    <svg
                      width="12"
                      height="12"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2.6"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      aria-hidden="true"
                      style={css(
                        `flex:none;transform:${isOpen ? 'rotate(90deg)' : 'none'};transition:transform .15s;opacity:.75;`,
                      )}
                    >
                      <path d="M9 6l6 6-6 6" />
                    </svg>
                    <span
                      style={css(`width:9px;height:9px;flex:none;border-radius:50%;background:${m.dot};`)}
                    />
                    <span style={css('flex:1;min-width:0;display:flex;flex-direction:column;')}>
                      <span
                        style={css(
                          'font-size:13.5px;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;',
                        )}
                      >
                        {m.name}
                      </span>
                      <span
                        style={css(
                          'font-size:11.5px;color:rgb(var(--t) / calc(.62 * var(--t-k)));white-space:nowrap;',
                        )}
                      >
                        {tr(`${kids.length} pessoas`)}
                      </span>
                    </span>
                  </span>
                  {cellsOf(
                    row(x, {
                      t: `${subm}/${kids.length}`,
                      c: subm === kids.length ? 'oklch(0.86 0.19 150)' : 'oklch(0.86 0.148 85)',
                    }),
                  )}
                </div>
                {isOpen &&
                  kids.map((o) => {
                    const st = stOf(o.pid);
                    const go = () => {
                      setVM('person');
                      mg.nav('mg_time', { p: o.pid });
                    };
                    return (
                      <div
                        key={o.pid}
                        role="row"
                        tabIndex={0}
                        className="mg-h6"
                        onClick={go}
                        onKeyDown={(e) => e.key === 'Enter' && go()}
                        style={css(
                          `display:grid;grid-template-columns:${gcols};align-items:center;min-height:40px;cursor:pointer;border-top:1px solid rgb(var(--w) / .05);background:rgb(var(--w) / .02);`,
                        )}
                      >
                        <span
                          role="rowheader"
                          style={css(
                            `position:sticky;left:0;z-index:1;height:100%;display:flex;align-items:center;gap:9px;padding:0 14px 0 ${mg.vp === 'phone' ? 18 : 44}px;min-width:0;${STICKY}`,
                          )}
                        >
                          <Av
                            p={o.p}
                            size={24}
                            fs={9.5}
                            tc={mg.tOf(o.p).tc}
                            s="border:1px solid rgb(var(--w) / .2);"
                          />
                          <span
                            style={css(
                              'flex:1;min-width:0;font-size:12.5px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;',
                            )}
                          >
                            {o.p!.name}
                          </span>
                        </span>
                        {cellsOf(row(o.k, { t: st, c: stC(st) }), true)}
                      </div>
                    );
                  })}
              </div>
            );
          })}
          <div
            role="row"
            style={css(
              `position:sticky;bottom:0;z-index:2;display:grid;grid-template-columns:${gcols};align-items:center;height:44px;background:linear-gradient(180deg,rgb(var(--sf) / calc(.16 * var(--sf-k))),rgb(var(--sf) / calc(.09 * var(--sf-k))));backdrop-filter:blur(var(--glass-blur-user, 30px));border-top:1px solid rgb(var(--w) / .16);`,
            )}
          >
            <span
              role="rowheader"
              style={css(
                `position:sticky;left:0;height:100%;display:flex;align-items:center;padding:0 16px;font-size:12.5px;font-weight:600;${STICKY}`,
              )}
            >
              {tr('Total')}
            </span>
            {row(T, {
              t: `${subAll}/${allP.size}`,
              c: subAll === allP.size ? 'oklch(0.86 0.19 150)' : 'oklch(0.86 0.148 85)',
            }).map((c, i) => (
              <span
                key={i}
                role="gridcell"
                style={css(
                  `text-align:center;font-family:'Geist Mono',monospace;font-size:12.5px;font-weight:700;color:${c.c};`,
                )}
              >
                {c.t}
              </span>
            ))}
          </div>
        </div>
        {!groups.length && (
          <div style={css('padding:24px;font-size:13px;color:rgb(var(--t) / calc(.62 * var(--t-k)));')}>
            {tr('Sem horas registadas ou planeadas neste período.')}
          </div>
        )}
      </div>
    );
  }

  return (
    <Glass label={L(48)}>
      <div
        style={css(
          'flex-shrink:0;display:flex;flex-wrap:wrap;align-items:center;gap:10px 14px;padding:20px 22px 14px;border-bottom:1px solid rgb(var(--w) / .1);',
        )}
        className="mg-tshead"
      >
        <div style={css('display:flex;flex-direction:column;gap:3px;margin-right:auto;min-width:0;')}>
          <h1 style={css('margin:0;font-size:26px;font-weight:600;letter-spacing:-.02em;')}>
            {tr('Folhas de Tempos')}
          </h1>
          <span style={css('font-size:12.5px;color:rgb(var(--t) / calc(.68 * var(--t-k)));')}>{summary}</span>
        </div>
        <div style={css('display:flex;align-items:center;gap:6px;')}>
          <button
            type="button"
            title={L(73)}
            aria-label={L(73)}
            onClick={() => setW(w - 1)}
            style={css(
              'width:32px;height:32px;border-radius:50%;border:1px solid rgb(var(--w) / .16);background:rgb(var(--w) / .08);color:var(--ink);cursor:pointer;padding:0;',
            )}
          >
            ‹
          </button>
          <span
            style={css(
              'min-width:150px;text-align:center;font-size:13.5px;font-weight:600;white-space:nowrap;',
            )}
          >
            {weekLbl}
          </span>
          <button
            type="button"
            title={L(74)}
            aria-label={L(74)}
            onClick={() => setW(w + 1)}
            style={css(
              'width:32px;height:32px;border-radius:50%;border:1px solid rgb(var(--w) / .16);background:rgb(var(--w) / .08);color:var(--ink);cursor:pointer;padding:0;',
            )}
          >
            ›
          </button>
        </div>
        <XlsxButton onExport={exportXlsx} />
        {!isPerson &&
          seg(
            RG,
            [
              ['w', 'Semana'],
              ['4w', '4 semanas'],
            ],
            setRG,
          )}
        {seg(
          VM,
          [
            ['person', 'Por Pessoa'],
            ['project', 'Por Projeto'],
            ['client', 'Por Cliente'],
            ['role', 'Por Função'],
            ['team', 'Por Equipa'],
          ],
          setVM,
        )}
      </div>
      {body}
    </Glass>
  );
}

function PersonSheet({
  mg,
  sel,
  team,
  wIso,
  days,
  weekLbl,
  entry,
  planned,
  sum,
}: {
  mg: Mg;
  sel: Mg['P'][number] | undefined;
  team: Mg['P'];
  wIso: string;
  days: string[];
  weekLbl: string;
  entry: (pid: string) => MgTs | undefined;
  planned: (pid: string) => Array<{ project: string; hours: number }>;
  sum: (e?: MgTs) => number;
}) {
  const { tr, lang } = mg;
  const L = (i: number) => mgL(i, lang);
  const { t } = useI18n();
  const phone = mg.vp === 'phone';
  // phones: the day being filled in (today on a weekday of the shown week, else Monday)
  const [day, setDay] = useState(() => Math.min(4, (new Date().getDay() + 6) % 7));
  const list = (
    <div
      style={css(
        'flex:1;min-height:0;overflow:auto;padding:10px 8px 12px;display:flex;flex-direction:column;gap:2px;',
      )}
    >
      {team.map((p) => {
        const e = entry(p.id);
        const st = e ? e.status : 'Em falta';
        const on = sel && p.id === sel.id;
        return (
          <div
            key={p.id}
            role="button"
            tabIndex={0}
            aria-current={on || undefined}
            className="mg-h8"
            onClick={() => mg.nav('mg_time', { p: p.id })}
            onKeyDown={(ev) => ev.key === 'Enter' && mg.nav('mg_time', { p: p.id })}
            style={css(
              `flex-shrink:0;display:flex;align-items:center;gap:10px;min-height:46px;padding:0 10px;border-radius:14px;cursor:pointer;background:${on ? 'rgb(var(--w) / .14)' : 'transparent'};border:1px solid ${on ? 'rgb(var(--w) / .2)' : 'transparent'};`,
            )}
          >
            <Av p={p} size={30} fs={11} tc={mg.tOf(p).tc} />
            <span
              style={css(
                'flex:1;min-width:0;font-size:13.5px;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;',
              )}
            >
              {p.name}
            </span>
            <span style={css("font-family:'Geist Mono',monospace;font-size:12px;")}>{sum(e)}h</span>
            <span
              title={tr(st)}
              aria-label={tr(st)}
              style={css(`width:8px;height:8px;flex:none;border-radius:50%;background:${stC(st)};`)}
            />
          </div>
        );
      })}
    </div>
  );
  if (!sel)
    return (
      <Split page="mg_time" list={list} bare param="p">
        {null}
      </Split>
    );
  const e = entry(sel.id) ?? { status: 'Em falta', rows: {} as MgTs['rows'] };
  const pl = planned(sel.id);
  const locked = e.status === 'Submetido';
  const ids = [...new Set([...pl.map((a) => a.project), ...Object.keys(e.rows)])].filter(
    (id) => mg.pjById[id],
  );
  const setCell = (pr: string, i: number) => (v: string) =>
    mg.upd((d) => {
      const en = entryOf(d, sel.id, wIso);
      const r = (en.rows[pr] ??= [0, 0, 0, 0, 0]);
      r[i] = v === '' ? 0 : Math.min(24, Math.max(0, +v));
    });
  const dayT = [0, 1, 2, 3, 4].map((i) => ids.reduce((s, pr) => s + (+(e.rows[pr]?.[i] ?? 0) || 0), 0));
  const tot = dayT.reduce((a, b) => a + b, 0);
  const cap = +sel.cap || 40;
  const addOpts = mg.PJ.filter((p) => !ids.includes(p.id));
  const st = e.status;
  return (
    <Split page="mg_time" list={list} bare param="p" backTitle={sel.name}>
      <div style={css('display:flex;flex-direction:column;gap:16px;padding:24px 26px 30px;')}>
        <div style={css('display:flex;flex-wrap:wrap;align-items:center;gap:12px;')}>
          <div style={css('flex:1;min-width:0;display:flex;flex-direction:column;gap:4px;')}>
            <span style={css('font-size:24px;font-weight:600;letter-spacing:-.02em;')}>{sel.name}</span>
            <span style={css('font-size:13px;color:rgb(var(--t) / calc(.7 * var(--t-k)));')}>
              {weekLbl} ·{' '}
              <span
                style={css(
                  `color:${st === 'Submetido' ? 'oklch(calc(0.86 * var(--lk)) 0.19 150)' : st === 'Rascunho' ? 'oklch(calc(0.86 * var(--lk)) 0.148 85)' : 'oklch(calc(0.8 * var(--lk)) 0.14 30)'};`,
                )}
              >
                {tr(st)}
              </span>
            </span>
          </div>
          <button
            type="button"
            onClick={() =>
              mg.upd((d) => {
                const en = entryOf(d, sel.id, wIso);
                en.status = en.status === 'Submetido' ? 'Rascunho' : 'Submetido';
              })
            }
            style={css(
              'height:36px;padding:0 16px;border-radius:999px;border:0;background:var(--ink);color:var(--ink-inv);font:inherit;font-size:13px;font-weight:600;cursor:pointer;',
            )}
          >
            {locked ? L(42) : tr('Submeter Semana')}
          </button>
        </div>
        {phone ? (
          // phones (D71): one day at a time — a 44 px field per project for that day
          <div style={css('display:flex;flex-direction:column;gap:10px;')}>
            <div
              role="tablist"
              aria-label={t('mob_day')}
              style={css('display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:6px;')}
            >
              {days.map((d, i) => (
                <button
                  key={d}
                  type="button"
                  role="tab"
                  aria-selected={day === i}
                  onClick={() => setDay(i)}
                  style={css(
                    `min-height:52px;padding:4px 2px;border-radius:14px;border:1px solid ${day === i ? 'var(--ink)' : 'rgb(var(--w) / .14)'};background:${day === i ? 'var(--ink)' : 'rgb(var(--w) / .06)'};color:${day === i ? 'var(--ink-inv)' : 'var(--ink)'};font:inherit;font-size:12.5px;font-weight:600;cursor:pointer;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:2px;`,
                  )}
                >
                  <span>{d}</span>
                  <span style={css("font-family:'Geist Mono',monospace;font-size:11.5px;opacity:.8;")}>
                    {dayT[i]}h
                  </span>
                </button>
              ))}
            </div>
            {ids.map((pr) => {
              const pj = mg.pjById[pr]!;
              const r = e.rows[pr] ?? [0, 0, 0, 0, 0];
              const a = pl.find((x) => x.project === pr);
              return (
                <div
                  key={pr}
                  style={css(
                    'display:flex;align-items:center;gap:10px;min-height:60px;padding:8px 10px 8px 14px;border-radius:16px;border:1px solid rgb(var(--w) / .12);background:rgb(var(--w) / .06);',
                  )}
                >
                  <span
                    style={css(`width:4px;height:30px;flex:none;border-radius:999px;background:${pj.color};`)}
                  />
                  <span style={css('flex:1;min-width:0;display:flex;flex-direction:column;gap:2px;')}>
                    <span style={css("font-family:'Geist Mono',monospace;font-size:13.5px;font-weight:600;")}>
                      {pj.code}
                    </span>
                    <span
                      style={css(
                        'font-size:12px;color:rgb(var(--t) / calc(.65 * var(--t-k)));white-space:nowrap;overflow:hidden;text-overflow:ellipsis;',
                      )}
                    >
                      {pj.name} {L(51)} {a ? a.hours : 0}h · {r.reduce((x, y) => x + (+y || 0), 0)}h
                    </span>
                  </span>
                  <input
                    type="number"
                    inputMode="decimal"
                    min={0}
                    max={24}
                    step={0.5}
                    className="mg-in"
                    aria-label={`${pj.code} · ${days[day]}`}
                    value={r[day] || ''}
                    disabled={locked}
                    onChange={(ev) => setCell(pr, day)(ev.target.value)}
                    style={css(
                      "width:76px;height:44px;flex:none;padding:0 8px;border-radius:12px;border:1px solid rgb(var(--w) / .16);background:rgb(var(--d) / calc(.2 * var(--d-k)));color:var(--ink);font-family:'Geist Mono',monospace;text-align:center;outline:none;box-sizing:border-box;",
                    )}
                  />
                </div>
              );
            })}
            <div
              style={css(
                "display:flex;align-items:center;justify-content:space-between;min-height:44px;padding:0 14px;border-radius:14px;background:rgb(var(--w) / .06);font-family:'Geist Mono',monospace;font-size:13px;font-weight:600;",
              )}
            >
              <span>
                {L(52)} {cap}h
              </span>
              <span
                style={css(
                  `color:${tot > cap ? 'oklch(calc(.84 * var(--lk)) .13 30)' : tot >= cap * 0.9 ? 'oklch(calc(.86 * var(--lk)) .17 150)' : 'var(--ink)'};`,
                )}
              >
                {tot}h
              </span>
            </div>
          </div>
        ) : (
          <div
            style={css(
              'border-radius:20px;border:1px solid rgb(var(--w) / .12);background:rgb(var(--d) / calc(.16 * var(--d-k)));overflow:auto;',
            )}
          >
            <div role="table" aria-label={`${L(48)} · ${sel.name}`} style={css('min-width:640px;')}>
              <div
                role="row"
                style={css(
                  `display:grid;grid-template-columns:${TSGRID};align-items:center;height:42px;background:linear-gradient(180deg,rgb(var(--sf) / calc(.2 * var(--sf-k))),rgb(var(--sf) / calc(.1 * var(--sf-k))));border-bottom:1px solid rgb(var(--w) / .16);font-size:12px;font-weight:600;color:rgb(var(--t) / calc(.85 * var(--t-k)));`,
                )}
              >
                <span role="columnheader" style={css('padding:0 14px;')}>
                  {L(49)}
                </span>
                {days.map((d) => (
                  <span key={d} role="columnheader" style={css('text-align:center;')}>
                    {d}
                  </span>
                ))}
                <span role="columnheader" style={css('text-align:center;')}>
                  {L(50)}
                </span>
              </div>
              {ids.map((pr) => {
                const pj = mg.pjById[pr]!;
                const r = e.rows[pr] ?? [0, 0, 0, 0, 0];
                const a = pl.find((x) => x.project === pr);
                return (
                  <div
                    key={pr}
                    role="row"
                    style={css(
                      `display:grid;grid-template-columns:${TSGRID};align-items:center;min-height:46px;border-bottom:1px solid rgb(var(--w) / .07);`,
                    )}
                  >
                    <span
                      role="rowheader"
                      style={css('display:flex;align-items:center;gap:8px;padding:0 14px;min-width:0;')}
                    >
                      <span
                        style={css(
                          `width:4px;height:22px;flex:none;border-radius:999px;background:${pj.color};`,
                        )}
                      />
                      <span style={css('min-width:0;display:flex;flex-direction:column;')}>
                        <span
                          style={css("font-family:'Geist Mono',monospace;font-size:12.5px;font-weight:600;")}
                        >
                          {pj.code}
                        </span>
                        <span
                          style={css(
                            'font-size:11.5px;color:rgb(var(--t) / calc(.62 * var(--t-k)));white-space:nowrap;overflow:hidden;text-overflow:ellipsis;',
                          )}
                        >
                          {pj.name} {L(51)} {a ? a.hours : 0}h
                        </span>
                      </span>
                    </span>
                    {r.map((v, i) => (
                      <span key={i} role="cell" style={{ display: 'contents' }}>
                        <input
                          type="number"
                          min={0}
                          max={24}
                          step={0.5}
                          className="mg-in"
                          aria-label={`${pj.code} · ${days[i]}`}
                          value={v || ''}
                          disabled={locked}
                          onChange={(ev) => setCell(pr, i)(ev.target.value)}
                          style={css(
                            "justify-self:center;width:58px;height:32px;padding:0 6px;border-radius:9px;border:1px solid rgb(var(--w) / .12);background:rgb(var(--d) / calc(.2 * var(--d-k)));color:var(--ink);font-family:'Geist Mono',monospace;font-size:13px;text-align:center;outline:none;box-sizing:border-box;",
                          )}
                        />
                      </span>
                    ))}
                    <span
                      role="cell"
                      style={css(
                        "text-align:center;font-family:'Geist Mono',monospace;font-size:13px;font-weight:600;",
                      )}
                    >
                      {r.reduce((x, y) => x + (+y || 0), 0)}h
                    </span>
                  </div>
                );
              })}
              <div
                role="row"
                style={css(
                  `display:grid;grid-template-columns:${TSGRID};align-items:center;height:42px;background:rgb(var(--w) / .06);font-family:'Geist Mono',monospace;font-size:12.5px;font-weight:600;`,
                )}
              >
                <span style={css('padding:0 14px;font-family:inherit;')}>
                  {L(52)} {cap}h
                </span>
                {dayT.map((v, i) => (
                  <span
                    key={i}
                    style={css(
                      `text-align:center;color:${v > 8 ? 'oklch(calc(.84 * var(--lk)) .13 30)' : 'var(--ink)'};`,
                    )}
                  >
                    {v}h
                  </span>
                ))}
                <span
                  style={css(
                    `text-align:center;color:${tot > cap ? 'oklch(calc(.84 * var(--lk)) .13 30)' : tot >= cap * 0.9 ? 'oklch(calc(.86 * var(--lk)) .17 150)' : 'var(--ink)'};`,
                  )}
                >
                  {tot}h
                </span>
              </div>
            </div>
          </div>
        )}
        {!locked && (
          <select
            value=""
            aria-label={L(53)}
            onChange={(ev) => {
              const pr = ev.target.value;
              if (pr) mg.upd((d) => void (entryOf(d, sel.id, wIso).rows[pr] ??= [0, 0, 0, 0, 0]));
            }}
            style={{
              ...css(
                'align-self:flex-start;height:32px;padding:0 28px 0 12px;border-radius:999px;border:1.5px dashed rgb(var(--w) / .28);background-color:transparent;color:rgb(var(--t) / calc(.85 * var(--t-k)));font:inherit;font-size:12.5px;cursor:pointer;appearance:none;-webkit-appearance:none;color-scheme: var(--scheme);',
              ),
              backgroundImage: CHEV,
              backgroundRepeat: 'no-repeat',
              backgroundPosition: 'right 10px center',
              backgroundSize: '10px',
            }}
          >
            <option value="" style={OPT}>
              {L(53)}
            </option>
            {addOpts.map((p) => (
              <option key={p.id} value={p.id} style={OPT}>
                {p.code} · {p.name}
              </option>
            ))}
          </select>
        )}
      </div>
    </Split>
  );
}
