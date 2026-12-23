'use client';

import { addDays, effortLabel, fmtDay, type Absence } from '@/lib/alloc';
import { AbsencePop, newAbsence } from './alloc/Popovers';
import { ABS_LABEL } from './alloc/shared';
import './alloc/alloc.css';
import { useId, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import {
  MG_COST,
  MG_COUNTRIES,
  MG_COUNTRY_LABEL,
  MG_PERSON_STATUS,
  MG_RATE,
  mgAv,
  mgIso,
  mgTenure,
  mgTenureText,
  wLbl,
  wLblY,
  type MgExpPart,
  type MgPerson,
} from '@/lib/mg';
import { mgL } from '@/lib/mgText';
import { CHEV, OPT, css } from './css';
import { Av, Chip, Fields, Sel, Split, Trash, uid } from './ui';
import type { Mg } from './store';
import { useI18n } from '@/i18n/client';
import { XlsxButton } from '@/components/content/XlsxButton';
import { downloadTableXlsx, xlsxName } from '@/lib/client/xlsxTable';
import { PersonPhoto } from './PersonPhoto';

// Recursos (prototype isPeople): people with role, team, area, seniority,
// cost/price, capacity, skills, 12-week load and allocations.
export function MgPeople({ mg }: { mg: Mg }) {
  const sp = useSearchParams();
  const { tr, lang, LV, SKN, ROLE, lvIdx } = mg;
  const L = (i: number) => mgL(i, lang);
  const [q, setQ] = useState('');
  const [lvF, setLvF] = useState(0);
  const [ppTeam, setPpTeam] = useState('');
  const [stF, setStF] = useState('');
  const qq = q.trim().toLowerCase();
  const list = mg.P.filter(
    (p) =>
      (!ppTeam || p.team === ppTeam) &&
      (!stF || (p.status ?? 'Ativo') === stF) &&
      (!lvF || p.level === lvF) &&
      (!qq ||
        [p.name, p.role, ...Object.keys(p.skills).map((k) => SKN[k])].join(' ').toLowerCase().includes(qq)),
  );
  const sel = mg.pById[sp.get('p') ?? ''] ?? list[0];
  const select = (id: string) => mg.nav('mg_people', { p: id });

  // "Exportar .xlsx": the people of the list with their rates, capacity, load and skills
  const { t: tx } = useI18n();
  const exportXlsx = () =>
    downloadTableXlsx({
      title: tr('Recursos'),
      subtitle: [ppTeam && mg.tById[ppTeam]?.name, stF && tr(stF), lvF ? LV[lvF] : '', qq && `“${q.trim()}”`]
        .filter(Boolean)
        .join(' · '),
      sheet: tr('Recursos'),
      lang,
      totalLabel: tx('xl_total'),
      generatedLabel: tx('xl_generated'),
      fileName: xlsxName(tr('Recursos')),
      rows: list,
      columns: [
        { header: tr('Nome'), width: 24, value: (p) => p.name },
        { header: tr('Equipa'), width: 22, value: (p) => mg.tOf(p).tn },
        { header: tr('Função'), width: 24, value: (p) => p.role },
        { header: tr('Área principal'), width: 14, value: (p) => SKN[p.area] ?? p.area },
        { header: tr('Senioridade'), width: 12, value: (p) => LV[p.level] ?? '' },
        { header: tr('Estado'), width: 11, value: (p) => tr(p.status ?? 'Ativo') },
        { header: tr('Custo interno'), type: 'eur', total: 'avg', value: (p) => p.cost },
        { header: tr('Preço de venda'), type: 'eur', total: 'avg', value: (p) => p.rate },
        { header: tr('Horas semanais'), type: 'hours', total: 'sum', value: (p) => p.cap },
        {
          header: tr('Ocupação (4 semanas)'),
          type: 'pct',
          value: (p) => {
            const c = mg.avgCap(p.id, 0, 3);
            return c ? mg.avgLoad(p.id, 0, 3) / c : null;
          },
        },
        { header: tr('Localização'), width: 14, value: (p) => p.loc },
        { header: tr('Data de contratação'), type: 'date', width: 13, value: (p) => p.hired },
        {
          header: tr('Anos de experiência'),
          type: 'int',
          value: (p) => (p.expYears === '' ? null : p.expYears),
        },
        { header: tr('Email'), width: 26, value: (p) => p.email },
        { header: tr('Telefone'), width: 16, value: (p) => p.phone },
        {
          header: tr('Competências'),
          width: 40,
          value: (p) =>
            Object.entries(p.skills)
              .filter(([, v]) => v > 0)
              .sort((a, b) => b[1] - a[1])
              .map(([k, v]) => `${SKN[k] ?? k} ${v}`)
              .join(', '),
        },
      ],
    });

  /** prototype addArea / addLevel (the "+ Nova…" option of the selects) */
  const addArea = () => {
    const n = (window.prompt(tr('Nome da nova área principal (ex.: SAP IBP)')) || '').trim();
    if (!n) return null;
    const id = `x${Date.now().toString(36)}`;
    const role = (
      window.prompt(tr('Função por omissão para esta área'), `Consultor ${n}`) || `Consultor ${n}`
    ).trim();
    return { id, n, role };
  };
  const set = (k: keyof MgPerson, num?: boolean) => (raw: string) => {
    if (!sel) return;
    if (raw === '__new') {
      if (k === 'area') {
        const r = addArea();
        if (!r) return;
        mg.upd((d) => {
          d.settings.xsk = [...(d.settings.xsk ?? []), [r.id, r.n]];
          d.settings.xrole = { ...(d.settings.xrole ?? {}), [r.id]: r.role };
          const p = d.people.find((x) => x.id === sel.id)!;
          p.area = r.id;
          p.role = r.role;
          p.skills[r.id] = p.skills[r.id] || p.level;
        });
      } else if (k === 'level') {
        const n = (window.prompt(tr('Nome do novo nível de senioridade (ex.: Principal)')) || '').trim();
        if (!n) return;
        mg.upd((d) => {
          d.settings.levels = [...(d.settings.levels ?? mg.LVR), n];
          d.people.find((x) => x.id === sel.id)!.level = LV.length;
        });
      }
      return;
    }
    let v = num ? (raw === '' ? 0 : +raw) : k === 'expYears' ? (raw === '' ? '' : +raw) : raw;
    // weekly hours: an open number, within a week
    if (k === 'cap') v = Math.min(168, Math.max(0, Number.isFinite(+v) ? +v : 40));
    mg.upd((d) => {
      const p = d.people.find((x) => x.id === sel.id)!;
      (p as Record<string, unknown>)[k] = v;
      if (k === 'area') {
        p.role = ROLE[raw] || p.role;
        p.skills[raw] = p.skills[raw] || p.level;
      }
    });
  };

  const side = (
    <>
      <div style={css('flex-shrink:0;display:flex;flex-direction:column;gap:10px;padding:20px 16px 12px;')}>
        <div style={css('display:flex;align-items:center;gap:10px;')}>
          <h1 style={css('margin:0;font-size:24px;font-weight:600;letter-spacing:-.02em;margin-right:auto;')}>
            {tr('Recursos')}
          </h1>
          <span
            style={css('font-size:12.5px;color:rgb(var(--t) / calc(.65 * var(--t-k)));white-space:nowrap;')}
          >
            {tr(`${list.length} pessoas`)}
          </span>
          <XlsxButton compact onExport={exportXlsx} />
          <button
            type="button"
            title={L(62)}
            aria-label={L(62)}
            onClick={() => {
              const id = uid();
              mg.upd(
                (d) =>
                  void d.people.unshift({
                    id,
                    team: mg.gTeam !== 'all' ? mg.gTeam : (mg.TEAMS[0]?.id ?? ''),
                    name: tr('Nova Pessoa'),
                    area: 'abap',
                    role: ROLE.abap ?? '',
                    level: 2,
                    cost: MG_COST[2]!,
                    rate: MG_RATE[2]!,
                    cap: 40,
                    loc: 'Lisboa',
                    status: 'Ativo',
                    statusNote: '',
                    hired: new Date().toISOString().slice(0, 10),
                    expYears: '',
                    expSplit: [],
                    email: '',
                    phone: '',
                    av: mgAv(d.people.length + 3),
                    skills: { abap: 2 },
                  }),
              );
              setQ('');
              setLvF(0);
              setStF('');
              select(id);
            }}
            style={css(
              'width:32px;height:32px;border-radius:50%;border:0;background:var(--ink);color:var(--ink-inv);cursor:pointer;font-size:18px;line-height:1;',
            )}
          >
            +
          </button>
        </div>
        <input
          value={q}
          placeholder={L(63)}
          aria-label={L(63)}
          onChange={(e) => setQ(e.target.value)}
          style={css(
            'height:38px;padding:0 14px;border-radius:999px;border:1px solid rgb(var(--w) / .14);background:rgb(var(--d) / calc(.22 * var(--d-k)));color:var(--ink);font:inherit;font-size:13.5px;outline:none;',
          )}
        />
        <div role="group" aria-label={tr('Senioridade')} style={css('display:flex;flex-wrap:wrap;gap:4px;')}>
          {[0, ...lvIdx].map((l) => (
            <Chip key={l} on={lvF === l} label={l ? LV[l]! : tr('Todos')} onClick={() => setLvF(l)} />
          ))}
        </div>
        <div style={css('display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:8px;')}>
          <Sel
            value={ppTeam}
            onChange={setPpTeam}
            label={tr('Equipa')}
            opts={mg.teamOpts.map((o) => ({ ...o, l: o.v ? o.l : tr(o.l) }))}
            pos="right 10px center"
            size="10px"
            s="height:34px;padding:0 28px 0 12px;border-radius:999px;border:1px solid rgb(var(--w) / .14);background-color:rgb(var(--w) / .06);color:var(--ink);font:inherit;font-size:12.5px;outline:none;width:100%;"
          />
          <Sel
            value={stF}
            onChange={setStF}
            label={tr('Filtrar por estado')}
            opts={[
              { v: '', l: tr('Todos os estados') },
              ...MG_PERSON_STATUS.map((x) => ({ v: x, l: tr(x) })),
            ]}
            pos="right 10px center"
            size="10px"
            s="height:34px;padding:0 28px 0 12px;border-radius:999px;border:1px solid rgb(var(--w) / .14);background-color:rgb(var(--w) / .06);color:var(--ink);font:inherit;font-size:12.5px;outline:none;width:100%;"
          />
        </div>
      </div>
      <div
        style={css(
          'flex:1;min-height:0;overflow:auto;padding:0 8px 12px;display:flex;flex-direction:column;gap:2px;',
        )}
      >
        {list.map((p) => {
          const l = Math.round(mg.avgLoad(p.id, 0, 3));
          const lcap = mg.avgCap(p.id, 0, 3);
          const on = sel && p.id === sel.id;
          const t = mg.tOf(p);
          return (
            <div
              key={p.id}
              role="button"
              tabIndex={0}
              aria-current={on || undefined}
              className="mg-h8"
              onClick={() => select(p.id)}
              onKeyDown={(e) => e.key === 'Enter' && select(p.id)}
              style={css(
                `flex-shrink:0;display:flex;align-items:center;gap:10px;min-height:52px;padding:0 10px;border-radius:16px;cursor:pointer;background:${on ? 'rgb(var(--w) / .14)' : 'transparent'};border:1px solid ${on ? 'rgb(var(--w) / .2)' : 'transparent'};`,
              )}
            >
              <Av p={p} size={34} fs={12} tc={t.tc} />
              <span style={css('flex:1;min-width:0;display:flex;flex-direction:column;gap:1px;')}>
                <span
                  style={css(
                    'font-size:14px;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;',
                  )}
                >
                  {p.name}
                </span>
                <span
                  style={css(
                    'font-size:12px;color:rgb(var(--t) / calc(.64 * var(--t-k)));white-space:nowrap;overflow:hidden;text-overflow:ellipsis;',
                  )}
                >
                  {tr(p.role)}
                  {t.tn && (
                    <>
                      {' · '}
                      <span style={css(`color:oklch(from ${t.tc} calc(l * var(--lk)) c h);font-weight:600;`)}>
                        {tr(t.tn)}
                      </span>
                    </>
                  )}
                  {' · '}
                  {LV[p.level]}
                </span>
              </span>
              {(p.status ?? 'Ativo') !== 'Ativo' && <StatusBadge status={p.status} tr={tr} />}
              <span
                title={L(64)}
                style={css(
                  `font-family:'Geist Mono',monospace;font-size:12px;font-weight:600;color:${mg.lc(l, lcap)};`,
                )}
              >
                {l}h
              </span>
            </div>
          );
        })}
      </div>
    </>
  );

  if (!sel)
    return (
      <Split page="mg_people" list={side} param="p">
        {null}
      </Split>
    );
  const t = mg.tOf(sel);
  const my = mg.BK.filter((a) => a.person === sel.id && a.to >= mg.wk(0));
  let tsh = 0;
  for (let w = -4; w <= -1; w++) {
    const e = mg.tsBy[`${sel.id}|${mg.wk(w)}`];
    if (e) Object.values(e.rows).forEach((r) => r.forEach((x) => (tsh += +x || 0)));
  }
  const areaOpts = [
    ...Object.keys(ROLE).map((k) => ({ v: k, l: tr(SKN[k] ?? k) })),
    { v: '__new', l: tr('+ Nova área…') },
  ];
  const levelOpts = [
    ...lvIdx.map((l) => ({ v: String(l), l: LV[l]! })),
    { v: '__new', l: tr('+ Novo nível…') },
  ];
  return (
    <Split page="mg_people" list={side} param="p" backTitle={sel.name}>
      <div style={css('display:flex;flex-direction:column;gap:18px;padding:24px 26px 30px;')}>
        <div style={css('display:flex;align-items:center;gap:16px;min-width:0;')}>
          <PersonPhoto mg={mg} p={sel} size={56} fs={19} tc={t.tc} />
          <div style={css('flex:1;min-width:0;display:flex;flex-direction:column;gap:4px;')}>
            <input
              value={sel.name}
              maxLength={120}
              aria-label={tr('Nome')}
              onChange={(e) => set('name')(e.target.value)}
              style={css(
                'width:100%;padding:0;border:0;background:transparent;color:var(--ink);font:inherit;font-size:26px;font-weight:600;letter-spacing:-.02em;outline:none;',
              )}
            />
            <span style={css('font-size:13px;color:rgb(var(--t) / calc(.7 * var(--t-k)));')}>
              {tr(sel.role)}
              {t.tn && (
                <>
                  {' · '}
                  <span style={css(`color:oklch(from ${t.tc} calc(l * var(--lk)) c h);font-weight:600;`)}>
                    {tr(t.tn)}
                  </span>
                </>
              )}
              {` · ${LV[sel.level]}`}
              {sel.hired && ` ${L(18)} ${sel.hired.slice(0, 4)}`}
              {(sel.status ?? 'Ativo') !== 'Ativo' && (
                <>
                  {' '}
                  <StatusBadge status={sel.status} tr={tr} />
                </>
              )}
            </span>
          </div>
          <button
            type="button"
            className="mg-round"
            title={L(65)}
            aria-label={L(65)}
            style={{ color: 'var(--kh-error-text)' }}
            onClick={() => {
              if (!mg.cf(`Remover ${sel.name} e as suas alocações?`)) return;
              mg.upd((d) => {
                d.people = d.people.filter((x) => x.id !== sel.id);
                d.teams.forEach((x) => {
                  if (x.lead === sel.id) x.lead = '';
                });
                d.projects.forEach((x) => {
                  if (x.manager === sel.id) x.manager = '';
                });
                d.reqs.forEach((x) => {
                  if (x.assigned === sel.id) x.assigned = '';
                });
                d.ts = d.ts.filter((x) => x.person !== sel.id);
              });
              mg.AL.forget({ person: sel.id });
              mg.nav('mg_people');
            }}
          >
            <Trash />
          </button>
        </div>
        {/* two columns of blocks (one on narrow screens) */}
        <div
          style={css(
            'display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,340px),1fr));gap:12px;align-items:start;',
          )}
        >
          <div style={css('display:flex;flex-direction:column;gap:12px;min-width:0;')}>
            <Fields
              labelW="38%"
              title={tr('Disponibilidade')}
              fields={[
                {
                  label: tr('Estado'),
                  val: sel.status ?? 'Ativo',
                  opts: MG_PERSON_STATUS.map((x) => ({ v: x, l: tr(x) })),
                  onChange: set('status'),
                },
                {
                  label: tr('Motivo / observações'),
                  val: sel.statusNote ?? '',
                  placeholder:
                    (sel.status ?? 'Ativo') === 'Suspenso'
                      ? tr('Ex.: baixa médica até 30/11')
                      : tr('Opcional'),
                  onChange: set('statusNote'),
                },
              ]}
            />
            <Fields
              labelW="38%"
              title={tr('Função e equipa')}
              fields={[
                { label: tr('Função'), val: sel.role, onChange: set('role') },
                {
                  label: tr('Equipa'),
                  val: sel.team,
                  opts: mg.TEAMS.map((x) => ({ v: x.id, l: tr(x.name) })),
                  onChange: set('team'),
                },
                { label: tr('Área principal'), val: sel.area, opts: areaOpts, onChange: set('area') },
                {
                  label: tr('Senioridade'),
                  val: String(sel.level),
                  opts: levelOpts,
                  onChange: set('level', true),
                },
              ]}
            />
            <Fields
              labelW="38%"
              title={tr('Custos e capacidade')}
              fields={[
                {
                  label: tr('Custo interno'),
                  val: sel.cost,
                  type: 'number',
                  unit: '€/h',
                  onChange: set('cost', true),
                },
                {
                  label: tr('Preço de venda'),
                  val: sel.rate,
                  type: 'number',
                  unit: '€/h',
                  onChange: set('rate', true),
                },
                {
                  // the person's normal week: weekdays get a fifth each (8h a day for 40h), weekends 0
                  label: tr('Horas semanais'),
                  val: sel.cap,
                  type: 'number',
                  unit: tr('h/semana'),
                  onChange: set('cap', true),
                },
              ]}
            />
          </div>
          <div style={css('display:flex;flex-direction:column;gap:12px;min-width:0;')}>
            <Fields
              labelW="38%"
              title={tr('Experiência')}
              fields={[
                {
                  label: tr('Data de contratação'),
                  val: sel.hired ?? '',
                  type: 'date',
                  pick: tr('Escolher no calendário'),
                  clearable: true,
                  onChange: set('hired'),
                },
                {
                  label: tr('Anos na empresa'),
                  val: (() => {
                    const tn = sel.hired ? mgTenure(sel.hired, mgIso(new Date())) : null;
                    return tn ? mgTenureText(tn, lang) : '—';
                  })(),
                  readOnly: true,
                  title: tr('Calculado a partir da data de contratação'),
                  onChange: () => {},
                },
                {
                  label: tr('Anos de experiência'),
                  val: sel.expYears ?? '',
                  type: 'number',
                  unit: tr('anos'),
                  onChange: (v) =>
                    set('expYears')(v === '' ? '' : String(Math.max(0, Math.min(70, Number(v))))),
                },
              ]}
            >
              <ExpSplit mg={mg} p={sel} />
            </Fields>
            <Fields
              labelW="38%"
              title={tr('Contacto')}
              fields={[
                { label: tr('Localização'), val: sel.loc, onChange: set('loc') },
                {
                  label: tr('País (dias úteis)'),
                  val: sel.country ?? 'PT',
                  opts: MG_COUNTRIES.map((c) => ({ v: c, l: tr(MG_COUNTRY_LABEL[c]!) })),
                  onChange: set('country'),
                },
                { label: tr('Email'), val: sel.email, type: 'email', onChange: set('email') },
                {
                  label: tr('Telefone'),
                  val: sel.phone ?? '',
                  type: 'tel',
                  placeholder: '+351 912 345 678',
                  onChange: set('phone'),
                },
              ]}
            />
          </div>
        </div>
        <div style={css('display:flex;flex-direction:column;gap:10px;')}>
          <div style={css('display:flex;align-items:center;gap:10px;')}>
            <span style={css('font-size:16px;font-weight:600;margin-right:auto;')}>{L(19)}</span>
            <span style={css('font-size:12px;color:rgb(var(--t) / calc(.6 * var(--t-k)));')}>{L(20)}</span>
          </div>
          <div style={css('display:flex;flex-wrap:wrap;gap:6px;align-items:center;')}>
            {Object.entries(sel.skills)
              .sort((a, b) => b[1] - a[1])
              .map(([k, l]) => (
                <span
                  key={k}
                  style={css(
                    `display:flex;align-items:center;height:30px;border-radius:999px;background:${mg.LVC[l]};border:1px solid rgb(var(--w) / .16);overflow:hidden;`,
                  )}
                >
                  <button
                    type="button"
                    onClick={() =>
                      mg.upd((d) => {
                        const p = d.people.find((x) => x.id === sel.id)!;
                        p.skills[k] = (p.skills[k]! % mg.NL) + 1;
                      })
                    }
                    style={css(
                      'height:100%;padding:0 6px 0 12px;border:0;background:transparent;color:var(--ink);font:inherit;font-size:12.5px;cursor:pointer;display:flex;align-items:center;gap:7px;',
                    )}
                  >
                    <span style={css('font-weight:600;')}>{tr(SKN[k] ?? k)}</span>
                    <span style={css('font-size:11px;opacity:.85;')}>{LV[l]}</span>
                  </button>
                  <button
                    type="button"
                    className="mg-hx"
                    title={L(38)}
                    aria-label={`${L(38)} ${SKN[k] ?? k}`}
                    onClick={() =>
                      mg.upd((d) => {
                        delete d.people.find((x) => x.id === sel.id)!.skills[k];
                      })
                    }
                    style={css(
                      'height:100%;width:24px;border:0;background:transparent;color:rgb(var(--t) / calc(.6 * var(--t-k)));cursor:pointer;padding:0;font-size:13px;',
                    )}
                  >
                    ×
                  </button>
                </span>
              ))}
            <select
              value=""
              aria-label={L(21)}
              onChange={(e) => {
                const k = e.target.value;
                if (k) mg.upd((d) => void (d.people.find((x) => x.id === sel.id)!.skills[k] = 1));
              }}
              style={{
                ...css(
                  'height:30px;padding:0 26px 0 12px;border-radius:999px;border:1.5px dashed rgb(var(--w) / .28);background-color:transparent;color:rgb(var(--t) / calc(.85 * var(--t-k)));font:inherit;font-size:12.5px;cursor:pointer;appearance:none;-webkit-appearance:none;color-scheme: var(--scheme);',
                ),
                backgroundImage: CHEV,
                backgroundRepeat: 'no-repeat',
                backgroundPosition: 'right 9px center',
                backgroundSize: '10px',
              }}
            >
              <option value="" style={OPT}>
                {L(21)}
              </option>
              {mg.SKL.filter(([k]) => !sel.skills[k]).map(([v, l]) => (
                <option key={v} value={v} style={OPT}>
                  {tr(l)}
                </option>
              ))}
            </select>
          </div>
        </div>
        <div style={css('display:flex;flex-direction:column;gap:10px;')}>
          <span style={css('font-size:16px;font-weight:600;')}>{L(22)}</span>
          <div style={css('display:grid;grid-template-columns:repeat(12,minmax(0,1fr));gap:4px;')}>
            {Array.from({ length: 12 }, (_, w) => {
              const h = mg.loadW(sel.id, w);
              const c = mg.heat(h, mg.capW(sel.id, w));
              return (
                <div
                  key={w}
                  title={tr(`${h}h na semana de ${wLblY(mg.wk(w))}`)}
                  style={css('display:flex;flex-direction:column;gap:4px;align-items:stretch;min-width:0;')}
                >
                  <div
                    style={css(
                      `height:34px;border-radius:9px;background:${c.bg};display:flex;align-items:center;justify-content:center;font-family:'Geist Mono',monospace;font-size:11.5px;font-weight:600;color:${c.fg};`,
                    )}
                  >
                    {h || '·'}
                  </div>
                  <span
                    style={css(
                      'font-size:10.5px;text-align:center;color:rgb(var(--t) / calc(.55 * var(--t-k)));white-space:nowrap;',
                    )}
                  >
                    {wLbl(mg.wk(w))}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
        <div style={css('display:flex;flex-direction:column;gap:8px;')}>
          <div style={css('display:flex;align-items:center;gap:10px;')}>
            <span style={css('font-size:16px;font-weight:600;margin-right:auto;')}>{L(23)}</span>
            <span style={css('font-size:12px;color:rgb(var(--t) / calc(.62 * var(--t-k)));')}>
              {tr(`${tsh}h registadas nas últimas 4 semanas`)}
            </span>
          </div>
          {my.map((a) => {
            const pj = mg.pjById[a.project];
            return (
              <div
                key={a.id}
                role="button"
                tabIndex={0}
                className="mg-h10"
                onClick={() => mg.nav('mg_projects', { pj: a.project })}
                onKeyDown={(e) => e.key === 'Enter' && mg.nav('mg_projects', { pj: a.project })}
                style={css(
                  'display:flex;align-items:center;gap:12px;min-height:48px;padding:0 14px;border-radius:16px;background:rgb(var(--w) / .05);border:1px solid rgb(var(--w) / .1);cursor:pointer;',
                )}
              >
                <span
                  style={css(
                    `width:4px;height:26px;flex:none;border-radius:999px;background:${pj?.color ?? 'transparent'};`,
                  )}
                />
                <span style={css('flex:1;min-width:0;display:flex;flex-direction:column;')}>
                  <span
                    style={css(
                      'font-size:13.5px;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;',
                    )}
                  >
                    <span style={css("font-family:'Geist Mono',monospace;")}>{pj?.code}</span> · {pj?.name}
                  </span>
                  <span style={css('font-size:12px;color:rgb(var(--t) / calc(.62 * var(--t-k)));')}>
                    {fmtDay(a.from)} → {fmtDay(a.to)}
                    {a.role && ` · ${a.role}`}
                    {a.status === 'tentative' && ` · ${tr('tentativo')}`}
                  </span>
                </span>
                <span style={css("font-family:'Geist Mono',monospace;font-size:13px;font-weight:600;")}>
                  {effortLabel(a, lang)}
                </span>
              </div>
            );
          })}
          {!my.length && (
            <div style={css('font-size:13px;color:rgb(var(--t) / calc(.62 * var(--t-k)));')}>{L(24)}</div>
          )}
        </div>
        <PersonAbsences mg={mg} pid={sel.id} />
      </div>
    </Split>
  );
}

/** Vacation and other absences of the person (marked by the manager; they take capacity off). */
function PersonAbsences({ mg, pid }: { mg: Mg; pid: string }) {
  const { tr } = mg;
  const [pop, setPop] = useState<{ a: Absence; isNew: boolean } | null>(null);
  const today = mg.wk(0);
  const list = mg.AB.filter((a) => a.person === pid && a.to >= today).sort((a, b) =>
    a.from.localeCompare(b.from),
  );
  return (
    <div style={css('display:flex;flex-direction:column;gap:8px;')}>
      <div style={css('display:flex;align-items:center;gap:10px;')}>
        <span style={css('font-size:16px;font-weight:600;margin-right:auto;')}>{tr('Ausências')}</span>
        <button
          type="button"
          className="mg-h12"
          onClick={() => setPop({ a: newAbsence(pid, today, addDays(today, 4)), isNew: true })}
          style={css(
            'height:32px;padding:0 14px;border-radius:999px;border:1px solid rgb(var(--w) / .16);background:rgb(var(--w) / .06);color:var(--ink);font:inherit;font-size:12.5px;font-weight:600;cursor:pointer;',
          )}
        >
          {tr('Marcar ausência')}
        </button>
      </div>
      {list.map((a) => (
        <div
          key={a.id}
          role="button"
          tabIndex={0}
          className="mg-h10"
          onClick={() => setPop({ a, isNew: false })}
          onKeyDown={(e) => e.key === 'Enter' && setPop({ a, isNew: false })}
          style={css(
            'display:flex;align-items:center;gap:12px;min-height:44px;padding:0 14px;border-radius:16px;background:repeating-linear-gradient(135deg,rgb(var(--w) / .08) 0 3px,rgb(var(--w) / .03) 3px 8px);border:1px solid rgb(var(--w) / .14);cursor:pointer;',
          )}
        >
          <span style={css('flex:1;font-size:13.5px;font-weight:600;')}>
            {tr(ABS_LABEL[a.type] ?? a.type)}
          </span>
          <span style={css("font-family:'Geist Mono',monospace;font-size:12.5px;")}>
            {fmtDay(a.from)} → {fmtDay(a.to)}
            {a.hours != null && ` · ${a.hours}h`}
          </span>
        </div>
      ))}
      {!list.length && (
        <div style={css('font-size:13px;color:rgb(var(--t) / calc(.62 * var(--t-k)));')}>
          {tr('Sem ausências marcadas.')}
        </div>
      )}
      {pop && (
        <AbsencePop
          key={pop.a.id}
          mg={mg}
          draft={pop.a}
          isNew={pop.isNew}
          onClose={() => setPop(null)}
          onSave={(a) => {
            mg.AL.change({ ab: [a] });
            setPop(null);
          }}
          onDelete={
            pop.isNew
              ? undefined
              : () => {
                  mg.AL.change({ delAb: [pop.a.id] });
                  setPop(null);
                }
          }
        />
      )}
    </div>
  );
}

const ST_C: Record<string, string> = {
  Inativo: 'rgb(var(--w) / .16)',
  Suspenso: 'oklch(0.7 0.178 50 / .35)',
};
/** "Inativo" / "Suspenso" next to a person (Ativo shows nothing). */
export function StatusBadge({ status, tr }: { status: string; tr: (s: string) => string }) {
  return (
    <span
      style={css(
        `flex:none;display:inline-flex;align-items:center;height:20px;padding:0 8px;border-radius:999px;font-size:11px;font-weight:700;color:var(--ink);background:${ST_C[status] ?? 'rgb(var(--w) / .16)'};vertical-align:middle;`,
      )}
    >
      {tr(status)}
    </span>
  );
}

const EXP_C = [
  'oklch(0.78 0.12 250)',
  'oklch(0.8 0.19 150)',
  'oklch(0.83 0.142 75)',
  'oklch(0.76 0.19 320)',
  'oklch(0.8 0.131 200)',
  'oklch(0.78 0.14 30)',
];
const fmtY = (n: number) => String(Math.round(n * 10) / 10);
/** "1 ano" / "3 anos" */
const yrsOf = (n: number, tr: (s: string) => string) => `${fmtY(n)} ${tr(n === 1 ? 'ano' : 'anos')}`;

/**
 * Optional breakdown of the years of experience by area (e.g. 10 = 5 HCM +
 * 2 project management + 3 ABAP): a proportional bar, editable chips and an
 * inline "+ Especificar" row; says what is left to place or what goes over.
 */
function ExpSplit({ mg, p }: { mg: Mg; p: MgPerson }) {
  const { tr, SKN } = mg;
  const listId = useId();
  const parts = p.expSplit ?? [];
  const total = p.expYears === '' || p.expYears == null ? null : Number(p.expYears);
  const sum = parts.reduce((n, x) => n + (Number(x.years) || 0), 0);
  const [adding, setAdding] = useState(false);
  const [area, setArea] = useState('');
  const [yrs, setYrs] = useState('');
  const save = (next: MgExpPart[]) =>
    mg.upd((d) => {
      d.people.find((x) => x.id === p.id)!.expSplit = next;
    });
  const add = () => {
    const a = area.trim().slice(0, 80);
    const y = Math.max(0, Math.min(70, Number(yrs) || 0));
    if (!a || !y) return;
    const i = parts.findIndex((x) => x.area.toLowerCase() === a.toLowerCase());
    save(
      i >= 0 ? parts.map((x, j) => (j === i ? { ...x, years: y } : x)) : [...parts, { area: a, years: y }],
    );
    setArea('');
    setYrs('');
  };
  const sugg = [
    ...new Set([
      ...Object.values(SKN).map((n) => tr(n)),
      ...mg.P.flatMap((x) => (x.expSplit ?? []).map((e) => e.area)),
      tr('Gestão de projeto'),
    ]),
  ].filter((n) => !parts.some((x) => x.area.toLowerCase() === n.toLowerCase()));
  const scale = Math.max(sum, total ?? 0) || 1;
  const left = total == null ? null : Math.round((total - sum) * 10) / 10;
  const inS =
    'height:30px;padding:0 10px;border-radius:999px;border:1px solid rgb(var(--w) / .16);background:rgb(var(--d) / calc(.2 * var(--d-k)));color:var(--ink);font:inherit;font-size:12.5px;outline:none;box-sizing:border-box;';
  return (
    <div
      role="group"
      aria-label={tr('Repartição da experiência')}
      style={css(
        'display:flex;flex-direction:column;gap:10px;padding:10px 14px 13px;border-top:1px solid rgb(var(--w) / .07);',
      )}
    >
      <div style={css('display:flex;align-items:center;gap:10px;')}>
        <span style={css('font-size:12.5px;color:rgb(var(--t) / calc(.72 * var(--t-k)));margin-right:auto;')}>
          {tr('Repartição da experiência')}
        </span>
        {parts.length > 0 && (
          <span
            style={css(
              `font-size:12px;color:${left != null && left < 0 ? 'var(--kh-error-text)' : 'rgb(var(--t) / calc(.6 * var(--t-k)))'};`,
            )}
          >
            {left == null
              ? yrsOf(sum, tr)
              : left < 0
                ? tr('{s} de {t} — excede').replace('{s}', fmtY(sum)).replace('{t}', yrsOf(total!, tr))
                : left > 0
                  ? tr('{l} por especificar').replace('{l}', yrsOf(left, tr))
                  : tr('Tudo especificado')}
          </span>
        )}
      </div>
      {parts.length > 0 && (
        <div
          aria-hidden="true"
          style={css(
            'display:flex;height:8px;border-radius:8px;overflow:hidden;background:rgb(var(--w) / .08);gap:2px;',
          )}
        >
          {parts.map((x, i) => (
            <span
              key={x.area}
              title={`${x.area} · ${fmtY(x.years)} ${tr('anos')}`}
              style={css(
                `flex:none;width:${(x.years / scale) * 100}%;background:${EXP_C[i % EXP_C.length]};`,
              )}
            />
          ))}
        </div>
      )}
      <div style={css('display:flex;flex-wrap:wrap;gap:6px;align-items:center;')}>
        {parts.map((x, i) => (
          <span
            key={x.area}
            style={css(
              'display:flex;align-items:center;gap:6px;height:30px;padding:0 4px 0 10px;border-radius:999px;border:1px solid rgb(var(--w) / .16);background:rgb(var(--w) / .06);font-size:12.5px;',
            )}
          >
            <span
              style={css(
                `width:8px;height:8px;border-radius:50%;background:${EXP_C[i % EXP_C.length]};flex:none;`,
              )}
            />
            <span style={css('font-weight:600;')}>{x.area}</span>
            <input
              type="number"
              min={0}
              max={70}
              step={0.5}
              value={x.years}
              aria-label={`${tr('Anos em')} ${x.area}`}
              onChange={(e) =>
                save(
                  parts.map((y, j) =>
                    j === i ? { ...y, years: Math.max(0, Math.min(70, Number(e.target.value) || 0)) } : y,
                  ),
                )
              }
              style={css(
                'width:44px;height:22px;padding:0 4px;border-radius:7px;border:1px solid rgb(var(--w) / .12);background:rgb(var(--d) / calc(.2 * var(--d-k)));color:var(--ink);font:inherit;font-size:12px;text-align:right;outline:none;',
              )}
            />
            <span style={css('font-size:11.5px;color:rgb(var(--t) / calc(.6 * var(--t-k)));')}>
              {tr('anos')}
            </span>
            <button
              type="button"
              className="mg-hx"
              aria-label={`${tr('Remover')} ${x.area}`}
              onClick={() => save(parts.filter((_, j) => j !== i))}
              style={css(
                'width:22px;height:22px;border:0;border-radius:50%;background:transparent;color:rgb(var(--t) / calc(.6 * var(--t-k)));cursor:pointer;padding:0;font-size:13px;',
              )}
            >
              ×
            </button>
          </span>
        ))}
        {adding ? (
          <span style={css('display:flex;align-items:center;gap:6px;flex-wrap:wrap;')}>
            <input
              autoFocus
              list={listId}
              value={area}
              maxLength={80}
              placeholder={tr('Área (ex.: HCM)')}
              aria-label={tr('Área')}
              onChange={(e) => setArea(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') add();
                if (e.key === 'Escape') setAdding(false);
              }}
              style={css(inS + 'width:170px;')}
            />
            <datalist id={listId}>
              {sugg.map((n) => (
                <option key={n} value={n} />
              ))}
            </datalist>
            <input
              type="number"
              min={0}
              max={70}
              step={0.5}
              value={yrs}
              placeholder={left != null && left > 0 ? fmtY(left) : '0'}
              aria-label={tr('Anos')}
              onChange={(e) => setYrs(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') add();
                if (e.key === 'Escape') setAdding(false);
              }}
              style={css(inS + 'width:72px;')}
            />
            <button
              type="button"
              onClick={add}
              style={css(
                'height:30px;padding:0 12px;border-radius:999px;border:0;background:var(--ink);color:var(--ink-inv);font:inherit;font-size:12.5px;font-weight:600;cursor:pointer;',
              )}
            >
              {tr('Adicionar')}
            </button>
            <button
              type="button"
              onClick={() => setAdding(false)}
              style={css(
                'height:30px;padding:0 10px;border-radius:999px;border:0;background:transparent;color:rgb(var(--t) / calc(.7 * var(--t-k)));font:inherit;font-size:12.5px;cursor:pointer;',
              )}
            >
              {tr('Fechar')}
            </button>
          </span>
        ) : (
          parts.length < 20 && (
            <button
              type="button"
              onClick={() => setAdding(true)}
              style={css(
                'height:30px;padding:0 12px;border-radius:999px;border:1.5px dashed rgb(var(--w) / .28);background:transparent;color:rgb(var(--t) / calc(.85 * var(--t-k)));font:inherit;font-size:12.5px;cursor:pointer;',
              )}
            >
              {parts.length ? tr('+ Área') : tr('+ Especificar por área')}
            </button>
          )
        )}
      </div>
    </div>
  );
}
