'use client';

import { ReportDialog } from './ReportDialog';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Suspense, useMemo, useState } from 'react';
import { SidebarViews } from '@/components/views/Views';
import { useI18n } from '@/i18n/client';
import type { NavEntry, NavStyle } from '@/lib/prefs';
import { normalizeNav, sideRows } from './nav';
import { Crown, Icon, NavIcon } from './icons';
import { tierGradient, tierOf } from './plan';
import { AvatarFace } from './Avatar';
import { useCounts } from './counts';
import { usePref } from './PrefsProvider';
import { useShell } from './ShellContext';

export function Sidebar({ mini = false, look }: { mini?: boolean; look?: NavStyle }) {
  const { t } = useI18n();
  const [report, setReport] = useState(false);
  const path = usePathname();
  const { me, modules, openAccount, openAbout } = useShell();
  const [saved] = usePref<NavEntry[] | undefined>('nav', undefined);
  // Open/closed groups are a view state everyone may change; the layout
  // itself (order, names, groups) needs the "Barra lateral" add-on.
  const [openMap, setOpenMap] = usePref<Record<string, boolean>>('ui.navOpen', {});
  const layout = useMemo(
    () =>
      normalizeNav(modules.has('sidebar') ? saved : undefined).map((e) =>
        e.type === 'group' && e.name in openMap ? { ...e, open: openMap[e.name]! } : e,
      ),
    [saved, modules, openMap],
  );
  const counts = useCounts();
  const rows = useMemo(() => sideRows(layout, modules, t, counts), [layout, modules, t, counts]);
  const tier = tierOf(me.tenant.planCode);

  const toggleGroup = (index: number) => {
    const g = layout[index];
    if (g?.type === 'group') setOpenMap({ ...openMap, [g.name]: !g.open });
  };
  const current = (href: string) => (path === href ? 'page' : undefined);

  return (
    <aside
      className="kh-aside"
      data-mini={mini || undefined}
      data-look={look}
      data-zs=""
      aria-label="Navigation"
    >
      <nav className="kh-nav">
        {rows.map((r, i) =>
          r.kind === 'item' ? (
            <Link
              scroll={false}
              key={r.id}
              href={r.href}
              className={`kh-nav__item${r.nested ? ' kh-nav__item--nested' : ''}`}
              aria-current={current(r.href)}
              title={mini ? r.label : undefined}
            >
              <span className="kh-nav__icon">
                <NavIcon id={r.id} />
              </span>
              <span className="kh-nav__label">{r.label}</span>
              {r.count ? <span className="kh-nav__count">{r.count}</span> : null}
            </Link>
          ) : r.kind === 'group' ? (
            <button
              key={`g${r.index}`}
              type="button"
              className="kh-nav__group"
              aria-expanded={r.open}
              onClick={() => toggleGroup(r.index)}
              title={mini ? (r.name === 'Management' ? t('nav_mgmt') : r.name) : undefined}
            >
              <span className="kh-nav__gname">
                {/* the Management group in the person's language (Gestão) */}
                {r.name === 'Management' ? t('nav_mgmt') : r.name}
              </span>
              <Icon name="chevDown" size={12} sw={2.4} />
            </button>
          ) : (
            <div key={`s${i}`} className="kh-nav__spacer" role="separator" />
          ),
        )}
      </nav>
      {modules.has('views') && !mini && (
        <Suspense>
          <SidebarViews />
        </Suspense>
      )}
      <div className="kh-aside__fill" />

      {tier === 'FREE' && !mini && (
        <div className="kh-upgrade">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <span className="kh-upgrade__crown">
              <Crown />
            </span>
            <span style={{ fontSize: 15, fontWeight: 600 }}>{t('shell_upTitle')}</span>
          </div>
          <div className="kh-upgrade__desc">{t('premiumDesc')}</div>
          <Link
            scroll={false}
            href="/app/pricing"
            className="kh-upgrade__cta"
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              textDecoration: 'none',
            }}
          >
            {t('premiumCta')}
          </Link>
        </div>
      )}

      <div className="kh-aside__foot">
        {(modules.has('notes') ||
          modules.has('tasks') ||
          modules.has('voice') ||
          modules.has('meetings') ||
          modules.has('files')) && (
          <Link
            scroll={false}
            href="/app/trash"
            className="kh-aside__btn"
            aria-current={current('/app/trash')}
            title={mini ? t('nav_trash') : undefined}
          >
            <Icon name="trash" size={17} />
            <span className="kh-nav__label">{t('nav_trash')}</span>
          </Link>
        )}
        <Link
          scroll={false}
          href="/app/settings"
          className="kh-aside__btn"
          aria-current={current('/app/settings')}
          title={mini ? t('settings') : undefined}
        >
          <Icon name="settings" size={17} />
          <span className="kh-nav__label">{t('settings')}</span>
        </Link>
        <button
          type="button"
          className="kh-aside__btn"
          onClick={openAbout}
          title={mini ? t('nav_about') : undefined}
        >
          <Icon name="about" size={17} />
          <span className="kh-nav__label">{t('nav_about')}</span>
        </button>
        <button
          type="button"
          className="kh-aside__btn"
          onClick={() => setReport(true)}
          title={mini ? t('rp_title') : undefined}
        >
          <Icon name="help" size={17} />
          <span className="kh-nav__label">{t('rp_title')}</span>
        </button>
      </div>
      <ReportDialog open={report} onClose={() => setReport(false)} />
      <button type="button" className="kh-acct" title={t('acc_title')} onClick={openAccount}>
        <span className="kh-avatar" style={{ width: 38, height: 38 }}>
          <AvatarFace name={me.user.name} photoV={me.assets.avatar} size={38} fontSize={13.5} />
          <span className="kh-avatar__dot" />
        </span>
        <span className="kh-acct__meta">
          <span className="kh-acct__name">{me.user.name}</span>
          <span className="kh-tier" style={{ background: tierGradient(tier) }}>
            {tier}
          </span>
        </span>
        <span className="kh-acct__chev">
          <Icon name="chevRight" size={14} sw={2} />
        </span>
      </button>
    </aside>
  );
}
