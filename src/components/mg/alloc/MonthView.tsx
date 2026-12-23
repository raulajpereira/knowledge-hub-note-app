'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { Modal, Popover, Select, useToast } from '@/components/ui';
import { encodeImage } from '@/components/shell/uploadImage';
import { MG_PJ_KINDS, type MgPjKind, type MgProject } from '@/lib/mg';
import { Flag } from './Flag';
import { monthWorkdays } from '@/lib/alloc';
import { MG_COUNTRY_LABEL, MG_PJ_KIND_LABEL, type MgPerson } from '@/lib/mg';
import type { Booking } from '@/lib/alloc';
import type { Mg } from '../store';
import { Av } from '../ui';
import { PjLogo } from '../ProjectLogo';
import { isoOf } from '@/lib/alloc';
import { newBooking } from './shared';
import {
  ABS_COL,
  MONTH_DAY_H,
  monthBounds,
  monthDaysBooking,
  spreadMonthBookings,
  workdaysOf,
  KIND_COLOR,
  KIND_ORDER,
  monthData,
  wdKey,
  type MonthCol,
  type MonthData,
  type MonthKind,
  type MonthRow,
} from './monthData';

// Alocações › Mês: the team's month as in its spreadsheet — days per person
// and project (with the people's photos and the projects' logos), the
// occupation against the working days of each one's country, and two ways to
// read it: the matrix (people × projects) or a card per person.

export type MonthMode = 'matrix' | 'people';

const fmt = (x: number, lang: string) =>
  x.toLocaleString(lang === 'en' ? 'en-GB' : 'pt-PT', { maximumFractionDigits: 1 });
/** days → what the person sees: hours (8 per day) or days */
const qOf = (mg: Mg) => (d: number) => (mg.du === 'h' ? d * MONTH_DAY_H : d);
const uwOf = (mg: Mg) => (mg.du === 'h' ? 'horas' : 'dias');
const pct = (a: number, b: number) => (b ? `${Math.round((100 * a) / b)}%` : '—');
const dm = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;

export function MonthView({
  mg,
  people,
  ym,
  mode,
  onOpen,
  addTick,
}: {
  mg: Mg;
  people: readonly MgPerson[];
  ym: string;
  mode: MonthMode;
  /** a person's booking on a project (the first one of the month) */
  onOpen: (b: Booking) => void;
  /** a new booking for the person and project, in this month */
  /** "+ Alocação" in the page header (a counter): asks for a person, a project and the days */
  addTick: number;
}) {
  const { tr, lang } = mg;
  const uw = uwOf(mg);
  // the country filter: only the people of one country (and its working days)
  const [cc, setCc] = useState('');
  const [newPj, setNewPj] = useState(false);
  // a person's days on a project this month (the only thing typed here)
  const [days, setDays] = useState<{ person: string; project: string } | null>(null);
  const seenTick = useRef(addTick);
  useEffect(() => {
    if (addTick === seenTick.current) return;
    seenTick.current = addTick;
    setDays({ person: '', project: '' });
  }, [addTick]);
  const countriesAll = useMemo(
    () =>
      [...new Set(people.map((p) => p.country || 'PT'))].sort((x, y) =>
        x === 'PT' ? -1 : y === 'PT' ? 1 : x.localeCompare(y),
      ),
    [people],
  );
  const shown = useMemo(() => (cc ? people.filter((p) => (p.country || 'PT') === cc) : people), [people, cc]);
  const data = useMemo(() => monthData(mg, ym, shown, mg.du === 'h' ? 1 : MONTH_DAY_H), [mg, ym, shown]);
  const [kinds, setKinds] = useState<MonthKind[]>([]);
  const cols = kinds.length ? data.cols.filter((c) => kinds.includes(c.kind)) : data.cols;
  const kindsHere = KIND_ORDER.filter((k) => data.cols.some((c) => c.kind === k));
  const totAll = data.rows.reduce((x, r) => x + r.tot, 0);
  const capAll = data.rows.reduce((x, r) => x + r.cap, 0);
  const over = data.rows.filter((r) => r.state === 'over').length;
  const under = data.rows.filter((r) => r.state === 'under').length;
  const monthName = new Date(`${ym}-15`).toLocaleDateString(lang === 'en' ? 'en-GB' : 'pt-PT', {
    month: 'long',
  });

  // allocations kept the old way (hours spread over the whole month): listed, and turned into
  // whole days at the start of the month only when asked
  const spread = useMemo(() => spreadMonthBookings(mg), [mg]);
  const [spreadList, setSpreadList] = useState(false);
  const convert = () => {
    mg.AL.change({ bk: spread.map((x) => monthDaysBooking(mg, x.bk, x.ym, x.days)) });
    setSpreadList(false);
  };

  const click = (r: MonthRow, c: MonthCol) => {
    if (c.id === ABS_COL) return;
    setDays({ person: r.p.id, project: c.id });
  };

  return (
    <div className="al-mo">
      <div className="al-mo-kpis">
        <div className="al-mo-kpi">
          <small>{tr('Equipa')}</small>
          <b>{data.rows.length}</b>
          <em>{tr('pessoas')}</em>
        </div>
        <div className="al-mo-kpi">
          <small>{tr('Ocupação média')}</small>
          <b>{pct(totAll, capAll)}</b>
          <em>
            {fmt(totAll, lang)} {tr('de')} {fmt(capAll, lang)} {tr(uw)}
          </em>
        </div>
        <div className="al-mo-kpi" data-k="over">
          <small>{tr('Sobrealocados')}</small>
          <b>{over}</b>
          <em>{tr('acima de 100%')}</em>
        </div>
        <div className="al-mo-kpi" data-k="under">
          <small>{tr('Com folga')}</small>
          <b>{under}</b>
          <em>{tr('abaixo de 95%')}</em>
        </div>
        <div className="al-mo-kpi wide">
          <small>
            {tr('Dias úteis em')} {monthName}
          </small>
          <div className="al-mo-cals">
            {(countriesAll.length ? countriesAll : ['PT']).map((c) => (
              <Workdays key={c} mg={mg} cc={c} ym={ym} />
            ))}
          </div>
        </div>
      </div>

      <div className="al-mo-fl" role="group" aria-label={tr('Tipo')}>
        <button
          type="button"
          className="al-mo-chip"
          aria-pressed={!kinds.length}
          onClick={() => setKinds([])}
        >
          {tr('Todos')}
        </button>
        {kindsHere.map((k) => (
          <button
            key={k}
            type="button"
            className="al-mo-chip"
            style={{ '--tc': KIND_COLOR[k] } as React.CSSProperties}
            aria-pressed={kinds.includes(k)}
            onClick={() => setKinds((v) => (v.includes(k) ? v.filter((x) => x !== k) : [...v, k]))}
          >
            <i />
            {tr(k === 'ABS' ? 'Ausências' : MG_PJ_KIND_LABEL[k])}
          </button>
        ))}
        <span style={{ flex: 1 }} />
        {countriesAll.length > 1 && (
          <div className="al-mo-cc-sel">
            <Select
              value={cc}
              options={[
                { value: '', label: tr('Todos os países') },
                ...countriesAll.map((c) => ({ value: c, label: tr(MG_COUNTRY_LABEL[c] ?? c) })),
              ]}
              onChange={setCc}
              aria-label={tr('País')}
              searchPlaceholder={tr('País')}
            />
          </div>
        )}
        <button type="button" className="al-pill" onClick={() => setNewPj(true)}>
          + {tr('Projeto')}
        </button>
      </div>
      {mg.du === 'd' && spread.length > 0 && (
        <div className="al-mo-spread" role="status">
          <span>
            {spread.length === 1
              ? tr('1 alocação está espalhada pelo mês inteiro (horas por dia) em vez de dias inteiros.')
              : tr(
                  '{n} alocações estão espalhadas pelo mês inteiro (horas por dia) em vez de dias inteiros.',
                ).replace('{n}', String(spread.length))}
          </span>
          <button type="button" className="al-pill" onClick={() => setSpreadList(true)}>
            {tr('Ver lista')}
          </button>
          <button type="button" className="al-btn" onClick={convert}>
            {tr('Converter')}
          </button>
        </div>
      )}
      {spreadList && (
        <Modal
          open
          onClose={() => setSpreadList(false)}
          title={tr('Alocações a converter')}
          subtitle={tr(
            'Os dias de cada uma passam a dias inteiros nos primeiros dias úteis do mês. Nada muda até carregar em Converter.',
          )}
          closeLabel={tr('Fechar')}
          footer={
            <div className="al-mo-np-ft">
              <button type="button" className="al-pill" onClick={() => setSpreadList(false)}>
                {tr('Cancelar')}
              </button>
              <button type="button" className="al-btn" onClick={convert}>
                {tr('Converter')}
              </button>
            </div>
          }
        >
          <table className="al-mo-spread-t">
            <thead>
              <tr>
                <th>{tr('Pessoa')}</th>
                <th>{tr('Projeto')}</th>
                <th>{tr('Mês')}</th>
                <th>{tr('Dias')}</th>
              </tr>
            </thead>
            <tbody>
              {spread.map((x) => (
                <tr key={x.bk.id}>
                  <td>{mg.pById[x.bk.person]?.name ?? '—'}</td>
                  <td>{mg.pjById[x.bk.project]?.name ?? '—'}</td>
                  <td>
                    {new Date(`${x.ym}-15`).toLocaleDateString(lang === 'en' ? 'en-GB' : 'pt-PT', {
                      month: 'long',
                      year: 'numeric',
                    })}
                  </td>
                  <td>{fmt(x.days, lang)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Modal>
      )}
      {days && (
        <DaysDialog
          mg={mg}
          ym={ym}
          person={days.person}
          project={days.project}
          onClose={() => setDays(null)}
          onOpen={(b) => {
            setDays(null);
            onOpen(b);
          }}
        />
      )}
      {newPj && (
        <NewProjectDialog
          mg={mg}
          ym={ym}
          onClose={() => setNewPj(false)}
          onDone={(id) => {
            setNewPj(false);
            setDays({ person: '', project: id });
          }}
        />
      )}

      {!data.rows.length ? (
        <div className="al-mo-empty">{tr('Ninguém corresponde aos filtros.')}</div>
      ) : mode === 'matrix' ? (
        <Matrix mg={mg} data={data} cols={cols} onCell={click} />
      ) : (
        <Cards mg={mg} data={data} />
      )}
    </div>
  );
}

/** A country's working days this month: computed, or typed (Enter / leaving the field saves). */
function Workdays({ mg, cc, ym }: { mg: Mg; cc: string; ym: string }) {
  const { tr } = mg;
  const btn = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const typed = mg.D.settings.workdays?.[wdKey(cc, ym)];
  const auto = monthWorkdays(cc, ym);
  const [v, setV] = useState('');
  const save = (n: number | null) => {
    mg.upd((d) => {
      const w = { ...(d.settings.workdays ?? {}) };
      if (n === null || n === auto) delete w[wdKey(cc, ym)];
      else w[wdKey(cc, ym)] = n;
      d.settings = { ...d.settings, workdays: w };
    });
    setOpen(false);
  };
  return (
    <>
      <button
        ref={btn}
        type="button"
        className="al-mo-cal"
        data-typed={typed !== undefined || undefined}
        title={tr(MG_COUNTRY_LABEL[cc] ?? cc)}
        onClick={() => {
          setV(String(typed ?? auto));
          setOpen(true);
        }}
      >
        <Flag cc={cc} /> {cc} <b>{typed ?? auto}</b>
      </button>
      {open && (
        <Popover
          anchor={btn}
          width={260}
          onClose={() => setOpen(false)}
          className="al-pop"
          role="dialog"
          aria-label={`${tr('Dias úteis')} · ${tr(MG_COUNTRY_LABEL[cc] ?? cc)}`}
        >
          <div className="al-pop-hd">
            <b>
              {tr('Dias úteis')} · {tr(MG_COUNTRY_LABEL[cc] ?? cc)}
            </b>
          </div>
          <div className="al-pop-bd al-mo-wd">
            <p>
              {tr('Calculado (fins de semana e feriados nacionais):')} <b>{auto}</b>
            </p>
            <label>
              <span>{tr('Dias úteis deste mês')}</span>
              <input
                type="number"
                min={0}
                max={31}
                step={0.5}
                value={v}
                autoFocus
                onChange={(e) => setV(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') save(Math.max(0, Math.min(31, Math.round(+v * 2) / 2)));
                }}
              />
            </label>
            <div className="al-mo-wd-ft">
              {typed !== undefined && (
                <button type="button" className="al-pill sm" onClick={() => save(null)}>
                  {tr('Repor calculado')}
                </button>
              )}
              <button
                type="button"
                className="al-btn sm"
                onClick={() => save(Math.max(0, Math.min(31, Math.round(+v * 2) / 2)))}
              >
                {tr('Guardar')}
              </button>
            </div>
          </div>
        </Popover>
      )}
    </>
  );
}

function PersonCell({ mg, r }: { mg: Mg; r: MonthRow }) {
  return (
    <div className="al-mo-pp" role="rowheader">
      <Av p={r.p} size={36} fs={13} />
      <div>
        <b>{r.p.name}</b>
        <small>{r.p.role}</small>
      </div>
      <span className="al-mo-cc" data-cc={r.cc}>
        {r.cc} · {fmt(r.cap, mg.lang).replace(/\s/g, '')}
        {mg.du === 'd' ? 'd' : 'h'}
      </span>
    </div>
  );
}

function Ring({ r }: { r: MonthRow }) {
  const q = r.cap ? r.tot / r.cap : 0;
  return (
    <span
      className="al-mo-ring"
      data-s={r.state}
      style={{ '--p': Math.min(q, 1) * 100 } as React.CSSProperties}
    >
      <span>{Math.round(q * 100)}%</span>
    </span>
  );
}

function ColHead({ mg, c }: { mg: Mg; c: MonthCol }) {
  const { tr } = mg;
  const tc = KIND_COLOR[c.kind];
  const name = c.pj?.name ?? tr('Ausências');
  return (
    <div
      className="al-mo-ph"
      role="columnheader"
      style={{ '--tc': tc } as React.CSSProperties}
      title={[name, c.client, c.gp && `${tr('Gestor')}: ${c.gp}`].filter(Boolean).join(' · ')}
    >
      {c.pj ? (
        <PjLogo p={c.pj} w={50} h={36} />
      ) : (
        <span className="mg-pjlogo al-mo-abs" style={{ width: 50, height: 36 }}>
          ☀
        </span>
      )}
      <b>{name}</b>
      <small>{c.pj ? c.client || c.pj.description || '\u00a0' : tr('Férias e outras')}</small>
      <span className="al-mo-tp">{tr(c.kind === 'ABS' ? 'Ausência' : MG_PJ_KIND_LABEL[c.kind])}</span>
      {c.pj && <em>⏱ {dm(c.pj.to)}</em>}
    </div>
  );
}

function Matrix({
  mg,
  data,
  cols,
  onCell,
}: {
  mg: Mg;
  data: MonthData;
  cols: MonthCol[];
  onCell: (r: MonthRow, c: MonthCol) => void;
}) {
  const { tr, lang } = mg;
  const uw = uwOf(mg);
  const grid = { gridTemplateColumns: `250px 136px repeat(${cols.length}, 96px)` };
  const totAll = data.rows.reduce((x, r) => x + r.tot, 0);
  const capAll = data.rows.reduce((x, r) => x + r.cap, 0);
  return (
    <div className="al-mo-mx" role="table" aria-label={tr('Alocações do mês')}>
      <div className="al-mo-hr" role="row" style={grid}>
        <div className="al-mo-pp h" role="columnheader">
          {tr('Pessoa')}
        </div>
        <div className="al-mo-tt h" role="columnheader">
          {tr('Total')}
        </div>
        {cols.map((c) => (
          <ColHead key={c.id} mg={mg} c={c} />
        ))}
      </div>
      {data.rows.map((r) => (
        <div key={r.p.id} className="al-mo-rw" role="row" style={grid}>
          <PersonCell mg={mg} r={r} />
          <div className="al-mo-tt" data-s={r.state} role="cell">
            <Ring r={r} />
            <div>
              <b>{fmt(r.tot, lang)}</b>
              <small>
                {tr('de')} {fmt(r.cap, lang)} {tr(uw)}
              </small>
            </div>
          </div>
          {cols.map((c) => {
            const v = r.days[c.id];
            const t = r.tent[c.id];
            const share = r.cap ? (v ?? t ?? 0) / r.cap : 0;
            const label = `${r.p.name} · ${c.pj?.name ?? tr('Ausências')}`;
            return (
              <button
                key={c.id}
                type="button"
                role="cell"
                className="al-mo-cl"
                data-e={!v && !t ? '' : undefined}
                data-tent={!v && t ? '' : undefined}
                disabled={c.id === ABS_COL}
                aria-label={v || t ? `${label}: ${fmt(v ?? t ?? 0, lang)} ${tr(uw)}` : label}
                style={
                  {
                    '--tc': KIND_COLOR[c.kind],
                    '--a': Math.min(0.12 + share * 0.75, 0.85).toFixed(2),
                  } as React.CSSProperties
                }
                onClick={() => onCell(r, c)}
              >
                {v || t ? (
                  <>
                    <b>{fmt(v ?? t ?? 0, lang)}</b>
                    <small>{v ? pct(v, r.cap) : tr('provisório')}</small>
                  </>
                ) : null}
              </button>
            );
          })}
        </div>
      ))}
      <div className="al-mo-rw fr" role="row" style={grid}>
        <div className="al-mo-pp h" role="rowheader">
          {tr('Total da equipa')}
        </div>
        <div className="al-mo-tt" role="cell">
          <div>
            <b>{fmt(totAll, lang)}</b>
            <small>
              {tr('de')} {fmt(capAll, lang)} {tr(uw)}
            </small>
          </div>
        </div>
        {cols.map((c) => (
          <div key={c.id} className="al-mo-ft" role="cell">
            {fmt(c.total, lang)}
            <small>{tr(uw)}</small>
          </div>
        ))}
      </div>
    </div>
  );
}

function Cards({ mg, data }: { mg: Mg; data: MonthData }) {
  const { tr, lang } = mg;
  const colOf = new Map(data.cols.map((c) => [c.id, c]));
  return (
    <div className="al-mo-cards">
      {data.rows.map((r) => {
        const items = Object.entries(r.days)
          .filter(([, v]) => v > 0)
          .sort((x, y) => y[1] - x[1]);
        const free = Math.max(0, r.cap - r.tot);
        const q = r.cap ? r.tot / r.cap : 0;
        return (
          <article key={r.p.id} className="al-mo-card" data-s={r.state}>
            <header>
              <Av p={r.p} size={46} fs={15} />
              <div>
                <b>{r.p.name}</b>
                <small>
                  {r.p.role}{' '}
                  <span className="al-mo-cc" data-cc={r.cc}>
                    {r.cc}
                  </span>
                </small>
              </div>
              <span className="al-mo-big" data-s={r.state}>
                {Math.round(q * 100)}%
                <small>
                  {fmt(r.tot, lang)} / {fmt(r.cap, lang)} {mg.du === 'd' ? 'd' : 'h'}
                </small>
              </span>
            </header>
            <div className="al-mo-bar" aria-hidden="true">
              {items.map(([k, v]) => (
                <i key={k} style={{ flex: v, background: KIND_COLOR[colOf.get(k)?.kind ?? 'PROJ'] }} />
              ))}
              {free > 0 && <i className="free" style={{ flex: free }} />}
            </div>
            <ul>
              {items.map(([k, v]) => {
                const c = colOf.get(k);
                return (
                  <li key={k}>
                    {c?.pj ? (
                      <PjLogo p={c.pj} w={32} h={24} />
                    ) : (
                      <span className="mg-pjlogo al-mo-abs" style={{ width: 32, height: 24 }}>
                        ☀
                      </span>
                    )}
                    <span>
                      {c?.pj?.name ?? tr('Ausências')}
                      <small>{c ? tr(c.kind === 'ABS' ? 'Ausência' : MG_PJ_KIND_LABEL[c.kind]) : ''}</small>
                    </span>
                    <b>
                      {fmt(v, lang)}
                      {mg.du === 'd' ? 'd' : 'h'}
                    </b>
                    <em>{pct(v, r.cap)}</em>
                  </li>
                );
              })}
              {!items.length && <li className="none">{tr('Sem alocações neste mês.')}</li>}
            </ul>
          </article>
        );
      })}
    </div>
  );
}

const PALETTE = [
  'oklch(0.72 0.145 250)',
  'oklch(0.72 0.165 300)',
  'oklch(0.74 0.147 80)',
  'oklch(0.72 0.12 190)',
  'oklch(0.72 0.19 150)',
  'oklch(0.7 0.183 25)',
];
/** A short code from the name ("Fatura Eletrónica" → "FE-01"), unique among the projects. */
function codeOf(mg: Mg, name: string) {
  const w = name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .match(/[A-Z0-9]+/g) ?? ['PRJ'];
  const base = (w.length > 1 ? w.map((x) => x[0]).join('') : w[0]!).slice(0, 6);
  const taken = new Set(mg.PJ.map((p) => p.code));
  for (let i = 1; ; i++) {
    const c = `${base}-${String(i).padStart(2, '0')}`;
    if (!taken.has(c)) return c;
  }
}

/** Alocações › Mês › "+ Projeto": a simple project (name, description, manager, logo, type). */
function NewProjectDialog({
  mg,
  ym,
  onClose,
  onDone,
}: {
  mg: Mg;
  ym: string;
  onClose: () => void;
  onDone: (id: string) => void;
}) {
  const { tr } = mg;
  const toast = useToast();
  const [name, setName] = useState('');
  const [desc, setDesc] = useState('');
  const [mgr, setMgr] = useState('');
  const [mgrName, setMgrName] = useState('');
  const [kind, setKind] = useState<MgPjKind>('PROJ');
  const [logo, setLogo] = useState<File | null>(null);
  const [preview, setPreview] = useState('');
  const [busy, setBusy] = useState(false);
  const OTHER = '\u0000other';
  const save = async () => {
    if (!name.trim()) return;
    setBusy(true);
    const id = crypto.randomUUID();
    const y = +ym.slice(0, 4);
    const pj: MgProject = {
      id,
      team: mg.team !== 'all' ? mg.team : '',
      code: codeOf(mg, name),
      name: name.trim().slice(0, 200),
      client: '',
      budget: 0,
      from: `${ym}-01`,
      to: `${y}-12-31`,
      color: PALETTE[mg.PJ.length % PALETTE.length]!,
      status: 'Ativo',
      manager: mgr && mgr !== OTHER ? mgr : '',
      phases: [],
      modules: [],
      kind,
      description: desc.trim().slice(0, 2000),
      managerName: mgr === OTHER ? mgrName.trim().slice(0, 120) : '',
      simple: true,
    };
    try {
      mg.upd((d) => void d.projects.push(pj));
      // the logo's route needs the project saved first
      await mg.flush();
      if (logo) {
        const body = await encodeImage('logo', logo);
        const res = await fetch(`${process.env.NEXT_PUBLIC_BASE_PATH || ''}/api/v1/mg/projects/${id}/logo`, {
          method: 'PUT',
          headers: { 'Content-Type': body.type },
          body,
          credentials: 'same-origin',
        });
        const r = (await res.json().catch(() => ({}))) as { logo?: string };
        if (res.ok && r.logo)
          mg.local((d) => {
            const x = d.projects.find((p) => p.id === id);
            if (x) x.logo = r.logo;
          });
        else toast({ message: tr('Não foi possível guardar o logótipo.'), tone: 'error' });
      }
      onDone(id);
    } catch {
      toast({ message: tr('Não foi possível criar o projeto.'), tone: 'error' });
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal
      open
      onClose={onClose}
      title={tr('Novo projeto')}
      subtitle={tr('Um projeto simples, também visível em Projetos (onde pode completar os dados).')}
      closeLabel={tr('Fechar')}
      footer={
        <div className="al-mo-np-ft">
          <button type="button" className="al-pill" onClick={onClose}>
            {tr('Cancelar')}
          </button>
          <button
            type="button"
            className="al-btn"
            disabled={busy || !name.trim()}
            onClick={() => void save()}
          >
            {tr('Criar e alocar')}
          </button>
        </div>
      }
    >
      <div className="al-mo-np">
        <label className="al-mo-np-logo">
          {preview ? (
            // eslint-disable-next-line @next/next/no-img-element -- a local preview (blob:)
            <img src={preview} alt="" />
          ) : (
            <span>{tr('Logótipo')}</span>
          )}
          <input
            type="file"
            accept="image/png,image/jpeg,image/webp,image/svg+xml"
            aria-label={tr('Carregar logótipo')}
            onChange={(e) => {
              const f = e.target.files?.[0] ?? null;
              setLogo(f);
              setPreview(f ? URL.createObjectURL(f) : '');
            }}
          />
        </label>
        <div className="al-mo-np-f">
          <label>
            <span>{tr('Nome')} *</span>
            <input value={name} maxLength={200} autoFocus onChange={(e) => setName(e.target.value)} />
          </label>
          <label>
            <span>{tr('Descrição')}</span>
            <textarea value={desc} maxLength={2000} rows={3} onChange={(e) => setDesc(e.target.value)} />
          </label>
          <div className="al-mo-np-row">
            <label>
              <span>{tr('Gestor')}</span>
              <Select
                value={mgr}
                options={[
                  { value: '', label: '—' },
                  ...mg.ALLP.filter((p) => p.status === 'Ativo').map((p) => ({ value: p.id, label: p.name })),
                  { value: OTHER, label: tr('Outra pessoa (escrever)…') },
                ]}
                onChange={setMgr}
                aria-label={tr('Gestor')}
                searchPlaceholder={tr('Gestor')}
              />
            </label>
            <label>
              <span>{tr('Tipo')}</span>
              <Select
                value={kind}
                options={MG_PJ_KINDS.map((k) => ({ value: k, label: tr(MG_PJ_KIND_LABEL[k]) }))}
                onChange={(v) => setKind(v as MgPjKind)}
                aria-label={tr('Tipo')}
                searchPlaceholder={tr('Tipo')}
              />
            </label>
          </div>
          {mgr === OTHER && (
            <label>
              <span>{tr('Nome do gestor')}</span>
              <input value={mgrName} maxLength={120} onChange={(e) => setMgrName(e.target.value)} />
            </label>
          )}
        </div>
      </div>
    </Modal>
  );
}

/**
 * Alocações › Mês: "in December, X days on project Y". The days are kept as an
 * allocation of that month (a total of hours, 8 h a day, over its working
 * days); an allocation that goes on into other months is left as it is, and
 * the month's days are what it already gives plus this one.
 */
function DaysDialog({
  mg,
  ym,
  person: person0,
  project: project0,
  onClose,
  onOpen,
}: {
  mg: Mg;
  ym: string;
  person: string;
  project: string;
  onClose: () => void;
  onOpen: (b: Booking) => void;
}) {
  const { tr, lang } = mg;
  const [person, setPerson] = useState(person0);
  const [project, setProject] = useState(project0);
  const [a, b] = monthBounds(ym);
  const A = isoOf(a);
  const B = isoOf(b);
  const mine = mg.BK.filter((x) => x.person === person && x.project === project && x.to >= A && x.from <= B);
  const inside = mine.filter((x) => x.from >= A && x.to <= B);
  const outside = mine.filter((x) => !inside.includes(x));
  const daysOf = (list: Booking[]) => {
    let h = 0;
    for (const x of list) {
      const s = mg.series(x);
      for (let n = Math.max(a, s.from); n <= Math.min(b, s.from + s.h.length - 1); n++) h += s.h[n - s.from]!;
    }
    return h / MONTH_DAY_H;
  };
  // typed in hours or in days (the person's choice); kept as days here
  const H = mg.du === 'h';
  const q = qOf(mg);
  const fixed = daysOf(outside);
  const now = fixed + daysOf(inside);
  const [v, setV] = useState(() => (person0 && project0 && now ? fmt(q(now), lang).replace(/\s/g, '') : ''));
  const p = mg.pById[person];
  const wd = p ? workdaysOf(mg, p.country || 'PT', ym) : 0;
  const typed = Number(v.replace(',', '.'));
  const n = H ? Math.round(typed * 2) / 2 / MONTH_DAY_H : Math.round(typed * 2) / 2;
  const valid = !!person && !!project && v.trim() !== '' && Number.isFinite(n) && n >= 0 && n <= 31;
  const tooLow = valid && n < fixed - 0.01;
  const monthName = new Date(`${ym}-15`).toLocaleDateString(lang === 'en' ? 'en-GB' : 'pt-PT', {
    month: 'long',
  });
  const save = () => {
    if (!valid || tooLow) return;
    // the days typed less what an allocation of other months already gives here, as whole days
    // from the start of the month
    const d = H
      ? Math.round((n - fixed) * MONTH_DAY_H * 2) / 2 / MONTH_DAY_H
      : Math.round((n - fixed) * 2) / 2;
    const [keep, ...rest] = inside;
    if (d <= 0) mg.AL.change({ delBk: inside.map((x) => x.id) });
    else
      mg.AL.change({
        bk: [monthDaysBooking(mg, keep ?? newBooking({ person, project, from: A, to: B }), ym, d)],
        delBk: rest.map((x) => x.id),
      });
    onClose();
  };
  return (
    <Modal
      open
      size="sm"
      onClose={onClose}
      title={tr(H ? 'Horas no mês' : 'Dias no mês')}
      subtitle={`${monthName.charAt(0).toUpperCase()}${monthName.slice(1)} ${ym.slice(0, 4)}`}
      closeLabel={tr('Fechar')}
      footer={
        <div className="al-mo-np-ft">
          {inside.length > 0 && (
            <button
              type="button"
              className="al-pill"
              style={{ marginRight: 'auto' }}
              onClick={() => {
                mg.AL.change({ delBk: inside.map((x) => x.id) });
                onClose();
              }}
            >
              {tr('Remover')}
            </button>
          )}
          <button type="button" className="al-pill" onClick={onClose}>
            {tr('Cancelar')}
          </button>
          <button type="button" className="al-btn" disabled={!valid || tooLow} onClick={save}>
            {tr('Guardar')}
          </button>
        </div>
      }
    >
      <div className="al-mo-np-f al-mo-days">
        {!person0 && (
          <label>
            <span>{tr('Pessoa')}</span>
            <Select
              value={person}
              options={[
                { value: '', label: '—' },
                ...mg.P.filter((x) => x.status === 'Ativo').map((x) => ({ value: x.id, label: x.name })),
              ]}
              onChange={setPerson}
              aria-label={tr('Pessoa')}
              searchPlaceholder={tr('Pessoa')}
            />
          </label>
        )}
        {!project0 && (
          <label>
            <span>{tr('Projeto')}</span>
            <Select
              value={project}
              options={[
                { value: '', label: '—' },
                ...mg.PJ.filter((x) => x.status !== 'Concluído').map((x) => ({ value: x.id, label: x.name })),
              ]}
              onChange={setProject}
              aria-label={tr('Projeto')}
              searchPlaceholder={tr('Projeto')}
            />
          </label>
        )}
        {(person0 || project0) && (
          <p className="al-mo-days-who">
            {[mg.pById[person]?.name, mg.pjById[project]?.name].filter(Boolean).join(' · ')}
          </p>
        )}
        <label>
          <span>
            {tr(H ? 'Horas em' : 'Dias em')} {monthName}
          </span>
          <input
            inputMode="decimal"
            value={v}
            autoFocus
            placeholder="0"
            aria-label={`${tr(H ? 'Horas em' : 'Dias em')} ${monthName}`}
            onChange={(e) => setV(e.target.value.replace(/[^0-9.,]/g, ''))}
            onKeyDown={(e) => e.key === 'Enter' && save()}
          />
        </label>
        {p && (
          <p className="al-mo-days-hint">
            {tr('Dias úteis')} ({p.country || 'PT'}): <b>{wd}</b>
            {valid && wd ? ` · ${Math.round((100 * n) / wd)}%` : ''}
          </p>
        )}
        {tooLow && (
          <p className="al-mo-days-warn">
            {tr('Este projeto tem uma alocação que continua noutros meses e já dá')} {fmt(q(fixed), lang)}{' '}
            {tr(mg.du === 'd' ? 'dias neste mês.' : 'horas neste mês.')}{' '}
            <button type="button" className="al-link" onClick={() => onOpen(outside[0]!)}>
              {tr('Abrir essa alocação')}
            </button>
          </p>
        )}
      </div>
    </Modal>
  );
}
