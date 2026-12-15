'use client';

import { useEffect, useState } from 'react';
import { Modal, Select, useToast } from '@/components/ui';
import { addMonths, monthBounds } from './monthData';
import { exportMonthXlsx, monthTitle, monthsBetween } from './monthXlsx';
import type { Mg } from '../store';

// Alocações › Mês › "Exportar Excel": the language of the file (PT or EN) and
// the months (one, or from … to …: a sheet per month).

export function MonthExportDialog({
  mg,
  ym,
  people,
  onClose,
}: {
  mg: Mg;
  ym: string;
  people: Mg['P'];
  onClose: () => void;
}) {
  const { tr, lang: uiLang } = mg;
  const toast = useToast();
  const [lang, setLang] = useState<'pt' | 'en'>(uiLang === 'en' ? 'en' : 'pt');
  const [from, setFrom] = useState(ym);
  const [to, setTo] = useState(ym);
  const [busy, setBusy] = useState(false);
  const opts = Array.from({ length: 37 }, (_, i) => addMonths(ym, i - 18)).map((m) => ({
    value: m,
    label: monthTitle(m, uiLang),
  }));
  const yms = monthsBetween(from, to < from ? from : to);
  // the months' allocations loaded before the file is made
  const ensure = mg.AL.ensure;
  const [a, b] = [monthBounds(yms[0]!)[0], monthBounds(yms.at(-1)!)[1]];
  useEffect(() => {
    void ensure(a, b);
  }, [ensure, a, b]);
  const go = async () => {
    setBusy(true);
    try {
      await ensure(a, b);
      await exportMonthXlsx(mg, yms, people, lang);
      onClose();
    } catch {
      toast({ message: tr('Não foi possível exportar. Tente de novo.'), tone: 'error' });
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal
      open
      size="sm"
      onClose={onClose}
      title={tr('Exportar Excel')}
      subtitle={tr('Uma folha por mês, mais o resumo, os projetos e as pessoas.')}
      closeLabel={tr('Fechar')}
      footer={
        <div className="al-mo-np-ft">
          <button type="button" className="al-pill" onClick={onClose}>
            {tr('Cancelar')}
          </button>
          <button type="button" className="al-btn" disabled={busy || mg.AL.pending} onClick={() => void go()}>
            {busy ? tr('A exportar…') : tr('Exportar')}
          </button>
        </div>
      }
    >
      <div className="al-mo-np-f al-mo-exp">
        <div role="radiogroup" aria-label={tr('Idioma do ficheiro')} className="al-mo-exp-lang">
          <span>{tr('Idioma do ficheiro')}</span>
          <div>
            {(
              [
                ['pt', 'Português'],
                ['en', 'English'],
              ] as const
            ).map(([k, l]) => (
              <button key={k} type="button" role="radio" aria-checked={lang === k} onClick={() => setLang(k)}>
                {k.toUpperCase()} · {l}
              </button>
            ))}
          </div>
        </div>
        <div className="al-mo-np-row">
          <label>
            <span>{tr('De')}</span>
            <Select
              value={from}
              options={opts}
              onChange={(v) => {
                setFrom(v);
                if (to < v) setTo(v);
              }}
              aria-label={tr('De')}
              searchPlaceholder={tr('Mês')}
            />
          </label>
          <label>
            <span>{tr('Até')}</span>
            <Select
              value={to}
              options={opts.filter((o) => o.value >= from)}
              onChange={setTo}
              aria-label={tr('Até')}
              searchPlaceholder={tr('Mês')}
            />
          </label>
        </div>
        <p className="al-mo-days-hint">
          {yms.length === 1
            ? tr('1 mês')
            : tr('{n} meses · uma folha por mês').replace('{n}', String(yms.length))}
        </p>
      </div>
    </Modal>
  );
}
