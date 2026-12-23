'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';
import { Logo } from '@/components/brand/Logo';
import { useI18n } from '@/i18n/client';
import { assetUrl } from './assetUrl';
import { Icon } from './icons';
import { useShell } from './ShellContext';
import { useCounts } from './counts';
import { TcodesPopup } from '@/components/sap/TcodesPopup';
import { NotificationBell } from './NotificationBell';
import { HeaderSearch } from '@/components/search/HeaderSearch';
import { WorkspaceSwitcher } from './WorkspaceSwitcher';
import { TimerButton } from '@/components/timelog/Timer';

export function Header({
  onActivity,
  activityOpen,
  mini,
  onMini,
}: {
  onActivity: () => void;
  activityOpen: boolean;
  /** the sidebar is folded to its icons */
  mini: boolean;
  onMini: () => void;
}) {
  const { t } = useI18n();
  const [tcOpen, setTcOpen] = useState(false);
  const { modules, me, focus, toggleFocus, lock, openPalette } = useShell();
  const [isMac, setIsMac] = useState(false);
  useEffect(() => setIsMac(/Mac|iP/.test(navigator.platform)), []);
  const counts = useCounts();
  const path = usePathname();
  const isOwner = me.admin?.role === 'owner';

  return (
    <header className="kh-hdr">
      <Link href="/app" className="kh-hdr__brand" aria-label="KnowledgeHub">
        {modules.has('brand') && me.assets.logo ? (
          // eslint-disable-next-line @next/next/no-img-element -- the user's logo, streamed by our API
          <img
            src={assetUrl('logo', me.assets.logo)}
            alt="Logo"
            style={{ height: 34, maxWidth: 170, objectFit: 'contain', display: 'block' }}
          />
        ) : (
          <>
            <Logo size={45} showWordmark={false} />
            <div className="kh-hdr__word">
              <span>Knowledge</span>
              <span style={{ color: 'var(--accent-text)' }}>Hub</span>
            </div>
          </>
        )}
      </Link>

      {!focus && (
        <button
          type="button"
          className="kh-hdr__fold"
          onClick={onMini}
          title={t(mini ? 'nav_unfold' : 'nav_fold')}
          aria-label={t(mini ? 'nav_unfold' : 'nav_fold')}
          aria-expanded={!mini}
        >
          <Icon name="panel" size={20} />
        </button>
      )}

      <WorkspaceSwitcher />

      <HeaderSearch className="kh-hdr__search kh-hdr__glass">
        <button
          type="button"
          className="kh-hdr__kbd"
          title={t('cmdk_title')}
          aria-label={t('cmdk_title')}
          onClick={(e) => {
            e.preventDefault();
            openPalette();
          }}
        >
          {isMac ? '⌘' : 'Ctrl'} K
        </button>
      </HeaderSearch>

      {modules.has('tcodes') && (
        <button
          type="button"
          title="SAP TCodes"
          className="kh-hdr__pill kh-hdr__glass"
          aria-haspopup="dialog"
          onClick={() => setTcOpen(true)}
        >
          <Icon name="tcodes" size={18} />
          <span>SAP TCodes</span>
        </button>
      )}
      {tcOpen && <TcodesPopup onClose={() => setTcOpen(false)} />}
      {modules.has('news') && (
        <Link href="/app/news" title="SAP News" className="kh-hdr__btn kh-hdr__glass" aria-label="SAP News">
          <Icon name="news" size={18} />
          {(counts.newsSaved ?? 0) > 0 && <span className="kh-hdr__badge">{counts.newsSaved}</span>}
        </Link>
      )}

      <div style={{ flex: 1 }} />

      {/* "Registar horas" — the date and time moved into the weather card (Início) */}
      {modules.has('timelog') && <TimerButton />}

      {modules.has('whiteboard') && (
        <Link
          href="/app/whiteboard"
          title={t('nav_whiteboard')}
          aria-label={t('nav_whiteboard')}
          className="kh-hdr__btn kh-hdr__glass"
          data-on={path === '/app/whiteboard'}
        >
          <Icon name="whiteboard" />
        </Link>
      )}
      <button
        type="button"
        onClick={onActivity}
        title={t('activity')}
        aria-label={t('activity')}
        className="kh-hdr__btn kh-hdr__glass"
        data-on={activityOpen}
      >
        <Icon name="activity" />
      </button>
      <button
        type="button"
        onClick={toggleFocus}
        title={t('focus')}
        aria-label={t('focus')}
        aria-pressed={focus}
        className="kh-hdr__btn kh-hdr__glass"
        data-on={focus}
      >
        <Icon name="focus" />
      </button>
      <NotificationBell />

      <span className="kh-hdr__sep" />
      {isOwner && (
        <Link
          href="/admin"
          title={t('shell_adminLbl')}
          aria-label={t('shell_adminLbl')}
          className="kh-hdr__btn kh-hdr__btn--admin"
        >
          <Icon name="shield" sw={1.9} />
        </Link>
      )}
      <button
        type="button"
        onClick={lock}
        title={t('lock')}
        aria-label={t('lock')}
        className="kh-hdr__btn kh-hdr__btn--lock"
      >
        <Icon name="lock" />
      </button>
    </header>
  );
}
