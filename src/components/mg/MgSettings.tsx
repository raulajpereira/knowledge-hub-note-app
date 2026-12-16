'use client';

import { useState } from 'react';
import { MG_LV, MG_ROLE, MG_SKN, type MgData } from '@/lib/mg';
import { mgL } from '@/lib/mgText';
import { api } from '@/lib/client/api';
import { useToast } from '@/components/ui';
import { css } from './css';
import { MgProvider, useMg } from './store';
import type { AlDU } from './alloc/units';
import './mg.css';

const IN =
  'height:34px;padding:0 10px;border-radius:10px;border:1px solid rgb(var(--w) / .1);background:rgb(var(--d) / calc(.16 * var(--d-k)));color:var(--ink);font:inherit;font-size:13px;outline:none;min-width:0;box-sizing:border-box;';
const BOX =
  'display:flex;flex-direction:column;border-radius:16px;border:1px solid rgb(var(--w) / .12);background:rgb(var(--w) / .04);';
const DEL =
  'width:28px;height:28px;flex:none;border-radius:50%;border:0;background:transparent;color:rgb(var(--t) / calc(.55 * var(--t-k)));cursor:pointer;padding:0;font-size:15px;';
const ADD =
  'height:34px;padding:0 14px;border-radius:999px;border:0;background:var(--ink);color:var(--ink-inv);font:inherit;font-size:12.5px;font-weight:600;cursor:pointer;white-space:nowrap;';

/** Definições › Management (prototype page mg_settings). */
export function MgSettingsTab() {
  return (
    <div className="kh-set__card mg-page" style={{ flex: 'none' }}>
      <MgProvider>
        <MgSettings />
      </MgProvider>
    </div>
  );
}

function MgSettings() {
  const mg = useMg();
  const toast = useToast();
  const { tr, lang, ROLE, SKN, LV, LVR, NL, lvIdx, P } = mg;
  const L = (i: number) => mgL(i, lang);
  const [nA, setNA] = useState('');
  const [nR, setNR] = useState('');
  const [nL, setNL] = useState('');
  const used = (k: string) => P.filter((p) => p.area === k).length;
  const areas = Object.keys(ROLE).map((k) => ({ k, name: SKN[k] ?? k, role: ROLE[k]! }));
  const setA = (k: string, f: 'name' | 'role') => (v: string) =>
    mg.upd((d) => {
      if (f === 'role') d.settings.xrole = { ...(d.settings.xrole ?? {}), [k]: v };
      else d.settings.xskn = { ...(d.settings.xskn ?? {}), [k]: v };
    });
  const delArea = (k: string, name: string) => {
    const n = used(k);
    const rest = Object.keys(ROLE).filter((x) => x !== k);
    if (n && !mg.cf(`${n} pessoa(s) têm a área ${name}. Passam para ${SKN[rest[0]!] ?? rest[0]}. Continuar?`))
      return;
    mg.upd((d) => {
      d.people.forEach((p) => {
        if (p.area === k) {
          p.area = rest[0]!;
          p.role = ROLE[rest[0]!] ?? p.role;
        }
        delete p.skills[k];
      });
      d.reqs.forEach((r) => {
        r.skills = r.skills.map((s) => (s.k === k ? { ...s, k: rest[0]! } : s));
      });
      d.teams.forEach((t) => {
        t.areas = t.areas.filter((x) => x !== k);
      });
      const s = d.settings;
      s.xsk = (s.xsk ?? []).filter((x) => x[0] !== k);
      const r = { ...(s.xrole ?? {}) };
      delete r[k];
      s.xrole = r;
      if (MG_ROLE[k] || MG_SKN[k]) s.hiddenAreas = [...(s.hiddenAreas ?? []), k];
    });
  };
  const addArea = () => {
    const n = nA.trim();
    if (!n) return;
    const id = `x${Date.now().toString(36)}`;
    mg.upd((d) => {
      d.settings.xsk = [...(d.settings.xsk ?? []), [id, n]];
      d.settings.xrole = { ...(d.settings.xrole ?? {}), [id]: nR.trim() || `Consultor ${n}` };
    });
    setNA('');
    setNR('');
  };
  const delLevel = (l: number) => {
    const n = P.filter((p) => p.level === l).length;
    const to = l > 1 ? l - 1 : 1;
    if (n && !mg.cf(`${n} pessoa(s) estão em ${LV[l]}. Passam para ${l > 1 ? LV[l - 1] : LV[2]}. Continuar?`))
      return;
    const mv = (v: number) => (v === l ? to : v > l ? v - 1 : v);
    mg.upd((d) => {
      const lv = [...(d.settings.levels ?? MG_LV)];
      lv.splice(l, 1);
      d.settings.levels = lv;
      d.people.forEach((p) => {
        p.level = mv(p.level);
        for (const k of Object.keys(p.skills)) p.skills[k] = mv(p.skills[k]!);
      });
      d.reqs.forEach((r) => {
        r.skills = r.skills.map((s) => ({ ...s, l: mv(s.l) }));
      });
    });
  };
  const addLevel = () => {
    const n = nL.trim();
    if (!n) return;
    mg.upd((d) => void (d.settings.levels = [...(d.settings.levels ?? MG_LV), n]));
    setNL('');
  };
  const reset = async () => {
    if (
      !mg.cf(
        'Repor todos os dados do Management (pessoas, projetos, alocações, timesheets) para os dados de exemplo?',
      )
    )
      return;
    try {
      mg.setAll(await api<MgData>('/mg/sample', {}));
    } catch {
      toast({ message: tr('Não foi possível repor os dados.'), tone: 'error' });
    }
  };

  const unitRow = (label: string, hint: string, v: AlDU, set: (x: AlDU) => void) => (
    <div
      style={css(
        'display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;padding:10px 12px;',
      )}
    >
      <div style={css('display:flex;flex-direction:column;gap:2px;min-width:200px;flex:1;')}>
        <span style={css('font-size:13.5px;font-weight:600;')}>{tr(label)}</span>
        <span style={css('font-size:12px;color:rgb(var(--t) / calc(.6 * var(--t-k)));')}>{tr(hint)}</span>
      </div>
      <div className="kh-set__seg" role="group" aria-label={tr(label)}>
        {(
          [
            ['h', 'Horas'],
            ['d', 'Dias'],
          ] as const
        ).map(([k, l]) => (
          <button key={k} type="button" aria-pressed={v === k} onClick={() => set(k)}>
            {tr(l)}
          </button>
        ))}
      </div>
    </div>
  );

  return (
    <div style={css('display:flex;flex-direction:column;gap:18px;')}>
      <div style={css('display:flex;flex-direction:column;gap:8px;')}>
        <div style={css('font-size:14px;font-weight:600;')}>{tr('Alocações')}</div>
        <div style={css('font-size:12.5px;color:rgb(var(--t) / calc(.65 * var(--t-k)));')}>
          {tr('Só para si. 1 dia = 8 h; em dias aloca-se ao meio dia. Mudar não altera as alocações.')}
        </div>
        <div style={css(BOX)}>
          {unitRow('Na app', 'Pessoas, Grelha, Projetos, Capacidade e Mês', mg.du, mg.setDu)}
          <div style={css('border-top:1px solid rgb(var(--w) / .07);')} />
          {unitRow('No Excel', 'Os ficheiros exportados das Alocações', mg.xu, mg.setXu)}
        </div>
      </div>
      <div style={css('display:flex;flex-direction:column;gap:8px;')}>
        <div style={css('font-size:14px;font-weight:600;')}>{L(0)}</div>
        <div style={css('font-size:12.5px;color:rgb(var(--t) / calc(.65 * var(--t-k)));')}>{L(1)}</div>
        <div style={css(BOX)}>
          {areas.map((a, i) => (
            <div
              key={a.k}
              className="mg-arearow"
              style={css(
                `display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1.2fr) 80px 28px;align-items:center;gap:8px;min-height:44px;padding:5px 8px 5px 10px;border-top:1px solid ${i ? 'rgb(var(--w) / .07)' : 'transparent'};`,
              )}
            >
              <input
                className="mg-in"
                value={a.name}
                maxLength={80}
                aria-label={L(0)}
                onChange={(e) => setA(a.k, 'name')(e.target.value)}
                style={css(IN)}
              />
              <input
                className="mg-in"
                value={a.role}
                maxLength={80}
                placeholder={L(58)}
                aria-label={L(58)}
                onChange={(e) => setA(a.k, 'role')(e.target.value)}
                style={css(IN)}
              />
              <span
                style={css(
                  'font-size:11.5px;color:rgb(var(--t) / calc(.6 * var(--t-k)));text-align:right;white-space:nowrap;',
                )}
              >
                {tr(`${used(a.k)} pessoas`)}
              </span>
              {areas.length > 1 ? (
                <button
                  type="button"
                  className="mg-hx"
                  title={L(38)}
                  aria-label={`${L(38)}: ${a.name}`}
                  onClick={() => delArea(a.k, a.name)}
                  style={css(DEL)}
                >
                  ×
                </button>
              ) : (
                <span />
              )}
            </div>
          ))}
        </div>
        <div
          className="mg-areanew"
          style={css('display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1.2fr) auto;gap:8px;')}
        >
          <input
            className="mg-in"
            value={nA}
            maxLength={80}
            placeholder={L(59)}
            aria-label={L(59)}
            onChange={(e) => setNA(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && addArea()}
            style={css(IN)}
          />
          <input
            className="mg-in"
            value={nR}
            maxLength={80}
            placeholder={L(60)}
            aria-label={L(60)}
            onChange={(e) => setNR(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && addArea()}
            style={css(IN)}
          />
          <button type="button" onClick={addArea} style={css(ADD)}>
            {L(2)}
          </button>
        </div>
      </div>
      <div style={css('display:flex;flex-direction:column;gap:8px;')}>
        <div style={css('font-size:14px;font-weight:600;')}>{L(3)}</div>
        <div style={css('font-size:12.5px;color:rgb(var(--t) / calc(.65 * var(--t-k)));')}>{L(4)}</div>
        <div style={css(BOX)}>
          {lvIdx.map((l, i) => (
            <div
              key={l}
              style={css(
                `display:grid;grid-template-columns:28px minmax(0,1fr) 80px 28px;align-items:center;gap:8px;min-height:44px;padding:5px 8px 5px 10px;border-top:1px solid ${i ? 'rgb(var(--w) / .07)' : 'transparent'};`,
              )}
            >
              <span
                style={css(
                  "font-family:'Geist Mono',monospace;font-size:12px;color:rgb(var(--t) / calc(.6 * var(--t-k)));",
                )}
              >
                {l}
              </span>
              <input
                className="mg-in"
                value={LVR[l]}
                maxLength={40}
                aria-label={`${L(3)} ${l}`}
                onChange={(e) => {
                  const v = e.target.value;
                  mg.upd((d) => {
                    const lv = [...(d.settings.levels ?? MG_LV)];
                    lv[l] = v;
                    d.settings.levels = lv;
                  });
                }}
                style={css(IN)}
              />
              <span
                style={css(
                  'font-size:11.5px;color:rgb(var(--t) / calc(.6 * var(--t-k)));text-align:right;white-space:nowrap;',
                )}
              >
                {tr(`${P.filter((p) => p.level === l).length} pessoas`)}
              </span>
              {NL > 1 ? (
                <button
                  type="button"
                  className="mg-hx"
                  title={L(38)}
                  aria-label={`${L(38)}: ${LV[l]}`}
                  onClick={() => delLevel(l)}
                  style={css(DEL)}
                >
                  ×
                </button>
              ) : (
                <span />
              )}
            </div>
          ))}
        </div>
        <div style={css('display:grid;grid-template-columns:minmax(0,1fr) auto;gap:8px;')}>
          <input
            className="mg-in"
            value={nL}
            maxLength={40}
            placeholder={L(61)}
            aria-label={L(61)}
            onChange={(e) => setNL(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && addLevel()}
            style={css(IN)}
          />
          <button type="button" onClick={addLevel} style={css(ADD)}>
            {L(2)}
          </button>
        </div>
      </div>
      <div style={css('display:flex;align-items:center;gap:12px;padding-top:4px;')}>
        <span style={css('flex:1;font-size:12.5px;color:rgb(var(--t) / calc(.65 * var(--t-k)));')}>
          {L(5)}
        </span>
        <button
          type="button"
          onClick={() => void reset()}
          style={css(
            'height:34px;padding:0 14px;border-radius:999px;border:1px solid rgba(255,200,180,.35);background:transparent;color:var(--kh-error-text);font:inherit;font-size:12.5px;font-weight:600;cursor:pointer;',
          )}
        >
          {L(6)}
        </button>
      </div>
    </div>
  );
}
