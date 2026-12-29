'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AmbientBackground, TagColorsProvider, useToast, useViewport } from '@/components/ui';
import type { TagColorMap } from '@/lib/tags';
import { useI18n } from '@/i18n/client';
import { COL_DEFAULTS, COL_LIMITS, effectivePrefs, type NavStyle, type Prefs } from '@/lib/prefs';
import { appearanceCss, appearanceOf } from './appearance';
import { assetUrl } from './assetUrl';
import './fonts';
import { AboutModal } from './AboutModal';
import { OfflineBar } from './OfflineBar';
import { HelpdeskPopup } from '@/components/helpdesk/HelpdeskPopup';
import { AccountModal } from './AccountModal';
import { ActivityModal } from './ActivityModal';
import { AiPanel } from '@/components/ai/AiPanel';
import { AiFab } from '@/components/ai/AiFab';
import { Header } from './Header';
import { LockScreen } from './LockScreen';
import { BottomNav, MobileHeader, NavDrawer } from './MobileShell';
import { PrefsProvider, usePref, usePrefsContext } from './PrefsProvider';
import { ShellContext, type ShellApi } from './ShellContext';
import { Sidebar } from './Sidebar';
import { StartPageTracker } from './StartPageTracker';
import { ThemeSync } from './ThemeSync';
import { Ticker } from './Ticker';
import type { ShellMe } from './types';
import './shell.css';
import './navstyles.css';
import './mobile.css';
import { CommandPalette, useCommandPaletteKey } from './CommandPalette';
import { api as apiCall, setPageWorkspace } from '@/lib/client/api';

// ZNotes root: 64px header · content · 36px ticker; sidebar + content
// columns with a drag handle (double-click resets). Pages that need the
// list/inspector columns (Notes, Tasks… — Phase 4) render them inside the
// content area with the same widths from prefs.cols.

const LOCK_KEY = 'kh.locked';
/** Sidebar width when folded to its icons. */
const MINI_W = 58;

type Cols = { side?: number; list?: number; insp?: number };

function Shell({ me, children }: { me: ShellMe; children: React.ReactNode }) {
  const { t } = useI18n();
  const toast = useToast();
  // Ambientes (fase 6): a link that names its workspace (?kh_ws=, from a push
  // notification) opens there; Alt+1…9 switch workspace, Alt+0 = all of them
  useEffect(() => {
    const u = new URL(window.location.href);
    const want = u.searchParams.get('kh_ws');
    if (!want) return;
    u.searchParams.delete('kh_ws');
    const known = want === 'all' || me.workspaces.list.some((w) => w.id === want);
    if (!known || want === me.workspaces.device) {
      window.history.replaceState(null, '', u.toString());
      return;
    }
    void apiCall('/workspaces/active', { id: want }, 'PUT')
      .then(() => window.location.replace(u.toString()))
      .catch(() => window.history.replaceState(null, '', u.toString()));
  }, [me.workspaces]);
  useEffect(() => {
    const list = me.workspaces.list;
    if (list.length < 2) return;
    const on = (e: KeyboardEvent) => {
      if (!e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
      const d = /^Digit([0-9])$/.exec(e.code)?.[1];
      if (d === undefined) return;
      const el = e.target as HTMLElement | null;
      if (el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName))) return;
      const id = d === '0' ? 'all' : list[Number(d) - 1]?.id;
      if (!id || id === me.workspaces.device) return;
      e.preventDefault();
      void apiCall('/workspaces/active', { id }, 'PUT').then(() =>
        window.location.assign(`${process.env.NEXT_PUBLIC_BASE_PATH || ''}/app`),
      );
    };
    window.addEventListener('keydown', on);
    return () => window.removeEventListener('keydown', on);
  }, [me.workspaces]);
  // "Todos os ambientes" is read only: say so when something tried to save (lib/client/api)
  useEffect(() => {
    const on = () => toast({ message: t('ws_combinedRo'), tone: 'info' });
    window.addEventListener('kh-combined-ro', on);
    return () => window.removeEventListener('kh-combined-ro', on);
  }, [toast, t]);
  const raw = usePrefsContext()!.prefs;
  const modules = useMemo(() => new Set(me.modules), [me.modules]);
  const look = useMemo(() => appearanceOf(effectivePrefs(raw, modules)), [raw, modules]);
  const photo =
    look.bg.mode === 'photo' && me.assets.background ? assetUrl('background', me.assets.background) : null;
  const [cols, setCols] = usePref<Cols>('cols', {});
  const side = cols.side ?? COL_DEFAULTS.side;
  // folded to its icons with the header button (kept per person)
  const [navStyle] = usePref<NavStyle>('navStyle', 'compact');
  const [mini, setMini] = usePref<boolean>('ui.navMini', false);
  const [dragW, setDragW] = useState<number | null>(null);
  const drag = useRef<{ x: number; w: number } | null>(null);

  const [focus, setFocus] = useState(false);
  const [locked, setLocked] = useState(false);
  const [accOpen, setAccOpen] = useState(false);
  const [aboutOpen, setAboutOpen] = useState(false);
  const [actOpen, setActOpen] = useState(false);
  const [aiOpen, setAiOpen] = useState(false);
  const toggleAi = useCallback(() => setAiOpen((o) => !o), []);
  const closeAi = useCallback(() => setAiOpen(false), []);
  const [query, setQuery] = useState('');
  const [cmdOpen, setCmdOpen] = useState(false);
  const togglePalette = useCallback(() => setCmdOpen((o) => !o), []);
  // phones/tablets (D68): compact header + drawer; phones also the bottom bar
  const vp = useViewport();
  const compact = vp !== 'desktop';
  const [navOpen, setNavOpen] = useState(false);
  const closeNav = useCallback(() => setNavOpen(false), []);

  // Locked state survives a reload in this tab (prototype kv.locked in sessionStorage).
  useEffect(() => {
    try {
      if (sessionStorage.getItem(LOCK_KEY) === '1') setLocked(true);
    } catch {
      // ignore
    }
  }, []);

  // ?account=export (the "export ready" email): opens Conta e Dados at the export
  useEffect(() => {
    const u = new URL(window.location.href);
    if (!u.searchParams.has('account')) return;
    const at = u.searchParams.get('account');
    u.searchParams.delete('account');
    window.history.replaceState(window.history.state, '', u.toString());
    setAccOpen(true);
    if (at === 'export')
      setTimeout(() => document.getElementById('kh-acc-export')?.scrollIntoView({ block: 'center' }), 300);
  }, []);

  const lock = useCallback(() => {
    setAccOpen(false);
    setAboutOpen(false);
    setActOpen(false);
    setLocked(true);
    try {
      sessionStorage.setItem(LOCK_KEY, '1');
    } catch {
      // ignore
    }
  }, []);
  const unlock = useCallback(() => {
    setLocked(false);
    try {
      sessionStorage.removeItem(LOCK_KEY);
    } catch {
      // ignore
    }
  }, []);

  const onDown = (e: React.PointerEvent) => {
    e.preventDefault();
    drag.current = { x: e.clientX, w: side };
    setDragW(side);
    document.body.style.cursor = 'col-resize';
    document.body.style.userSelect = 'none';
    const [min, max] = COL_LIMITS.side;
    const move = (ev: PointerEvent) => {
      if (!drag.current) return;
      setDragW(Math.round(Math.max(min, Math.min(max, drag.current.w + ev.clientX - drag.current.x))));
    };
    const up = (ev: PointerEvent) => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      document.body.style.cursor = '';
      document.body.style.userSelect = '';
      const d = drag.current;
      drag.current = null;
      setDragW(null);
      if (d) {
        const w = Math.round(Math.max(min, Math.min(max, d.w + ev.clientX - d.x)));
        if (w !== side) setCols({ ...cols, side: w });
      }
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  };
  const onReset = () => setCols({ ...cols, side: COL_DEFAULTS.side });

  const width = mini ? MINI_W : (dragW ?? side);
  const api = useMemo<ShellApi>(
    () => ({
      me,
      modules,
      focus,
      toggleFocus: () => {
        setFocus((f) => !f);
        setActOpen(false);
      },
      lock,
      openAccount: () => setAccOpen(true),
      openAbout: () => setAboutOpen(true),
      openPalette: () => setCmdOpen(true),
      query,
      setQuery,
    }),
    [me, modules, focus, lock, query],
  );

  return (
    <ShellContext.Provider value={api}>
      <TagColorsProvider value={raw.tagColors as TagColorMap | undefined}>
        <style>{appearanceCss(look)}</style>
        <ThemeSync />
        <StartPageTracker />
        <AmbientBackground
          ambient={look.bg.mode === 'photo' ? 'Areia' : look.bg.mode}
          photoUrl={photo}
          tone={look.bg.mode === 'photo' ? 0 : look.bg.tones?.[look.bg.mode]}
          blur={look.bg.blur}
          dim={look.bg.dim}
        />
        <div
          className="kh-shell kh-above"
          data-ai-fab={(modules.has('ai') && !focus) || undefined}
          aria-hidden={locked || undefined}
          inert={locked || undefined}
        >
          <div className="kh-shell__grid">
            {compact ? (
              <MobileHeader onMenu={() => setNavOpen(true)} menuOpen={navOpen} />
            ) : (
              <Header
                onActivity={() => setActOpen((o) => !o)}
                activityOpen={actOpen}
                mini={mini}
                onMini={() => setMini(!mini)}
              />
            )}
            <div
              className="kh-main"
              style={{ gridTemplateColumns: focus || compact ? 'minmax(0,1fr)' : `${width}px minmax(0,1fr)` }}
            >
              {!focus && !compact && !mini && (
                <div
                  className="kh-handle"
                  style={{ left: width }}
                  title={t('resize')}
                  data-drag={dragW !== null}
                  onPointerDown={onDown}
                  onDoubleClick={onReset}
                  role="separator"
                  aria-orientation="vertical"
                  aria-valuenow={width}
                  aria-valuemin={COL_LIMITS.side[0]}
                  aria-valuemax={COL_LIMITS.side[1]}
                >
                  <div className="kh-handle__bar" />
                </div>
              )}
              {!focus && !compact && <Sidebar mini={mini} look={navStyle} />}
              <main className="kh-content">{children}</main>
            </div>
            {vp !== 'phone' && <Ticker />}
          </div>
        </div>
        {me.tenant.status === 'suspended' && (
          <div className="kh-suspended" role="status">
            {t('shell_suspended')}
          </div>
        )}
        <AccountModal open={accOpen} onClose={() => setAccOpen(false)} />
        <AboutModal open={aboutOpen} onClose={() => setAboutOpen(false)} />
        <OfflineBar />
        {modules.has('helpdesk') && <HelpdeskPopup />}
        <ActivityModal open={actOpen} onClose={() => setActOpen(false)} />
        <AiPanel open={aiOpen} onClose={closeAi} />
        {!locked && <PaletteKey onToggle={togglePalette} />}
        <CommandPalette open={cmdOpen && !locked} onClose={() => setCmdOpen(false)} />
        {!locked && !focus && <AiFab open={aiOpen} onToggle={toggleAi} />}
        {compact && !locked && (
          <NavDrawer open={navOpen} onClose={closeNav} onActivity={() => setActOpen(true)} />
        )}
        {vp === 'phone' && !locked && <BottomNav />}
        {locked && (
          <LockScreen name={me.user.name} email={me.user.email} photoV={me.assets.avatar} onUnlock={unlock} />
        )}
      </TagColorsProvider>
    </ShellContext.Provider>
  );
}

export function AppShell({ me, prefs, children }: { me: ShellMe; prefs: Prefs; children: React.ReactNode }) {
  // before any request of this page: the device's workspace it was rendered
  // with (lib/client/api; the cookie as it was, so a stale one never loops)
  setPageWorkspace(me.workspaces.device);
  return (
    <PrefsProvider initial={prefs}>
      <Shell me={me}>{children}</Shell>
    </PrefsProvider>
  );
}

/** Ctrl/⌘ + K opens (or closes) the command palette while the app is unlocked. */
function PaletteKey({ onToggle }: { onToggle: () => void }) {
  useCommandPaletteKey(onToggle);
  return null;
}
