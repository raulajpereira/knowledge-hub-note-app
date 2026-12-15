'use client';

import { useState } from 'react';
import { Select } from '@/components/ui';
import { MG_PJ_KIND_LABEL, MG_PJ_KINDS, type MgPjKind, type MgProject } from '@/lib/mg';
import { ProjectLogoEdit } from './ProjectLogo';
import type { Mg } from './store';

// Projetos › "Das alocações": a project created in Alocações › Mês only has a
// name, a description, a manager (of the team or typed) and a logo, plus its
// type — so its page is just that, apart from the full projects.

const OTHER = '\u0000other';

export function SimpleProject({ mg, p, onRemove }: { mg: Mg; p: MgProject; onRemove: () => void }) {
  const { tr } = mg;
  const set = (patch: Partial<MgProject>) =>
    mg.upd(
      (d) =>
        void Object.assign(
          d.projects.find((x) => x.id === p.id)!,
          patch,
        ),
    );
  // "someone else": the typed name (kept while it is still empty)
  const [other, setOther] = useState(!p.manager && !!p.managerName);
  const mgrVal = other ? OTHER : p.manager;
  return (
    <div className="mg-spj">
      <div className="mg-spj-head">
        <ProjectLogoEdit mg={mg} p={p} />
        <div>
          <span className="mg-spj-tag">{tr('Projeto das alocações')}</span>
          <input
            className="mg-spj-name"
            value={p.name}
            maxLength={200}
            aria-label={tr('Nome')}
            onChange={(e) => set({ name: e.target.value })}
          />
        </div>
      </div>
      <label className="mg-spj-f">
        <span>{tr('Descrição')}</span>
        <textarea
          value={p.description ?? ''}
          maxLength={2000}
          rows={4}
          onChange={(e) => set({ description: e.target.value })}
        />
      </label>
      <div className="mg-spj-row">
        <label className="mg-spj-f">
          <span>{tr('Gestor')}</span>
          <Select
            value={mgrVal}
            options={[
              { value: '', label: '—' },
              ...mg.ALLP.filter((x) => x.status === 'Ativo' || x.id === p.manager).map((x) => ({
                value: x.id,
                label: x.name,
              })),
              { value: OTHER, label: tr('Outra pessoa (escrever)…') },
            ]}
            onChange={(v) => {
              setOther(v === OTHER);
              set(v === OTHER ? { manager: '' } : { manager: v, managerName: '' });
            }}
            aria-label={tr('Gestor')}
            searchPlaceholder={tr('Gestor')}
          />
        </label>
        <label className="mg-spj-f">
          <span>{tr('Tipo')}</span>
          <Select
            value={p.kind ?? 'PROJ'}
            options={MG_PJ_KINDS.map((k) => ({ value: k, label: tr(MG_PJ_KIND_LABEL[k]) }))}
            onChange={(v) => set({ kind: v as MgPjKind })}
            aria-label={tr('Tipo')}
            searchPlaceholder={tr('Tipo')}
          />
        </label>
      </div>
      {mgrVal === OTHER && (
        <label className="mg-spj-f">
          <span>{tr('Nome do gestor')}</span>
          <input
            value={p.managerName ?? ''}
            maxLength={120}
            onChange={(e) => set({ managerName: e.target.value })}
          />
        </label>
      )}
      <p className="mg-spj-note">
        {tr('Os dias deste projeto marcam-se em Alocações › Mês.')}{' '}
        <button type="button" className="mg-spj-link" onClick={() => mg.nav('mg_alloc', { v: 'month' })}>
          {tr('Abrir Alocações › Mês')}
        </button>
      </p>
      <div className="mg-spj-ft">
        <button type="button" className="mg-spj-btn" onClick={() => set({ simple: false })}>
          {tr('Passar a projeto completo')}
        </button>
        <button type="button" className="mg-spj-btn danger" onClick={onRemove}>
          {tr('Remover projeto')}
        </button>
      </div>
    </div>
  );
}
