'use client';
import { SvgIcon } from '@/components/ui/SvgIcon';

import { useState } from 'react';
import { useToast } from '@/components/ui';
import { encodeImage } from '@/components/shell/uploadImage';
import { api } from '@/lib/client/api';
import type { MgProject } from '@/lib/mg';
import type { Mg } from './store';

// Projetos › the project's logo: shown on a white tile (logos are made for a
// light background) in Alocações › Mês and in the Excel; uploaded here.

const BASE = process.env.NEXT_PUBLIC_BASE_PATH || '';
const UP = '<path d="M12 16V4"></path><path d="M7 9l5-5 5 5"></path><path d="M4 20h16"></path>';
const X = '<line x1="6" y1="6" x2="18" y2="18"></line><line x1="18" y1="6" x2="6" y2="18"></line>';

export const projectLogo = (id: string, v: string) => `${BASE}/api/v1/mg/projects/${id}/logo?v=${v}`;

/** The logo on its tile, or the project's initials in its colour. */
export function PjLogo({
  p,
  w,
  h,
  title,
}: {
  p: Pick<MgProject, 'id' | 'logo' | 'name' | 'code' | 'color'>;
  w: number;
  h: number;
  title?: string;
}) {
  const ini = (p.code || p.name)
    .replace(/[^A-Za-z0-9À-ÿ]/g, '')
    .slice(0, 2)
    .toUpperCase();
  return (
    <span
      className="mg-pjlogo"
      title={title}
      aria-hidden={title ? undefined : true}
      style={{ width: w, height: h, ...(p.logo ? {} : { background: p.color, color: '#fff' }) }}
    >
      {p.logo ? (
        // eslint-disable-next-line @next/next/no-img-element -- private image streamed by the API
        <img src={projectLogo(p.id, p.logo)} alt="" />
      ) : (
        <b style={{ fontSize: h * 0.36 }}>{ini}</b>
      )}
    </span>
  );
}

/** Projetos › the logo with upload (PNG, JPEG, WebP or SVG: the browser makes a PNG) and remove. */
export function ProjectLogoEdit({ mg, p }: { mg: Mg; p: MgProject }) {
  const { tr } = mg;
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const setLogo = (v: string) =>
    mg.local((d) => {
      const x = d.projects.find((y) => y.id === p.id);
      if (x) x.logo = v;
    });
  const fail = () => toast({ message: tr('Não foi possível guardar o logótipo.'), tone: 'error' });
  const upload = async (file: File) => {
    setBusy(true);
    try {
      const body = await encodeImage('logo', file);
      const res = await fetch(`${BASE}/api/v1/mg/projects/${p.id}/logo`, {
        method: 'PUT',
        headers: { 'Content-Type': body.type },
        body,
        credentials: 'same-origin',
      });
      const data = (await res.json().catch(() => ({}))) as { logo?: string };
      if (!res.ok || !data.logo) throw new Error('upload');
      setLogo(data.logo);
    } catch {
      fail();
    } finally {
      setBusy(false);
    }
  };
  const remove = async () => {
    setBusy(true);
    try {
      await api(`/mg/projects/${p.id}/logo`, undefined, 'DELETE');
      setLogo('');
    } catch {
      fail();
    } finally {
      setBusy(false);
    }
  };
  const up = p.logo ? tr('Mudar logótipo') : tr('Carregar logótipo');
  return (
    <span className="mg-pjlogo-edit" aria-busy={busy || undefined}>
      <PjLogo p={p} w={92} h={60} />
      <label className="mg-photo__btn mg-photo__up" title={up}>
        <SvgIcon d={UP} size="13" sw="2.2" />
        <input
          type="file"
          accept="image/png,image/jpeg,image/webp,image/svg+xml"
          aria-label={up}
          disabled={busy}
          onChange={(e) => {
            const f = e.target.files?.[0];
            e.target.value = '';
            if (f) void upload(f);
          }}
        />
      </label>
      {p.logo && (
        <button
          type="button"
          className="mg-photo__btn mg-photo__rm"
          title={tr('Remover logótipo')}
          aria-label={tr('Remover logótipo')}
          disabled={busy}
          onClick={() => void remove()}
        >
          <SvgIcon d={X} size="13" sw="2.2" />
        </button>
      )}
    </span>
  );
}
