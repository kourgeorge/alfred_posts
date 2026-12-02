import { useEffect, useState } from 'react';
import type { ReactElement, ReactNode } from 'react';
import { Icon } from './icons.js';
import { LanguagePicker } from './LanguagePicker.js';
import { locale, number, t } from './i18n.js';
import type { Language } from './i18n.js';
import { Brand } from './Shared.js';
import type { Pending } from './studio.js';

export const PAGES = ['overview', 'create', 'schedule', 'activity', 'settings'] as const;
export type Page = typeof PAGES[number];

function PendingBanner({ pending }: { pending: Pending }): ReactElement {
  const [now, setNow] = useState(Date.now());
  useEffect(() => { const timer = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(timer); }, []);
  const seconds = Math.max(0, Math.floor((now - pending.started) / 1000));
  const slow = seconds >= 180;
  const stage = { sending: t('Sending request'), queued: t('Starting'), running: t('In progress') }[pending.phase];
  const message = pending.phase === 'sending' ? t('Sending your request to the studio. Please keep this tab open.')
    : pending.phase === 'running' ? (slow ? t('Still running. Some requests take longer; the result will appear here automatically.') : t('Your request has started. The result will appear here automatically.'))
      : slow ? t('The studio is taking longer to start. Your request is already sent; no need to submit it again.') : t('Your request is starting. Keep this tab open; it updates automatically.');
  const elapsed = t('Elapsed {minutes}m {seconds}s', { minutes: number(Math.floor(seconds / 60)), seconds: new Intl.NumberFormat(locale(), { minimumIntegerDigits: 2 }).format(seconds % 60) });
  return (
    <aside className="pending-banner" aria-label={t('Request progress')}><span className="spinner" aria-hidden="true"></span>
      <div className="pending-copy" role="status" aria-live="polite" aria-atomic="true"><span className="pending-stage">{stage}</span><strong>{t(pending.label)}</strong><p className="pending-message">{message}</p></div>
      <div className="pending-meta"><span className="pending-elapsed" role="timer" aria-live="off">{elapsed}</span></div></aside>
  );
}

export function Layout({ page, pending, onLanguage, onLock, children }: {
  page: Page; pending: Pending | null; onLanguage: (language: Language) => void; onLock: () => void; children: ReactNode;
}): ReactElement {
  const [navOpen, setNavOpen] = useState(false);
  const labels: Record<Page, string> = { overview: t('Overview'), create: t('Create a post'), schedule: t('Schedule'), activity: t('Activity'), settings: t('Settings') };
  const nav: [Page, string][] = [['create', 'plus'], ['overview', 'grid'], ['schedule', 'calendar'], ['activity', 'activity']];

  useEffect(() => { setNavOpen(false); window.scrollTo?.(0, 0); }, [page]);
  useEffect(() => {
    document.documentElement.classList.toggle('mobile-nav-open', navOpen);
    if (!navOpen) return;
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') setNavOpen(false); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [navOpen]);

  return (
    <div className={`app-layout ${navOpen ? 'nav-open' : ''}`}>
      <div className="nav-scrim" aria-hidden="true" onClick={() => setNavOpen(false)}></div>
      <aside className="sidebar" id="studio-navigation"><Brand />
        <div className="workspace-card"><div className="avatar">AK</div><div><strong>Alfred Kour</strong><span><b className="facebook-mini">f</b> {t('Facebook page')}</span></div><Icon name="chevron" /></div>
        <span className="nav-label">{t('WORKSPACE')}</span>
        <nav aria-label={t('Main navigation')}>{nav.map(([id, ico]) => (
          <a key={id} href={`#${id}`} className={`nav-link ${id === 'create' ? 'nav-create' : ''} ${page === id ? 'active' : ''}`} {...(page === id ? { 'aria-current': 'page' as const } : {})}>
            <Icon name={ico} />{labels[id]}{id === 'create' && <span className="nav-shortcut" aria-hidden="true">+</span>}</a>))}</nav>
        <div className="sidebar-bottom">
          <div className="sidebar-note"><Icon name="leaf" /><strong>{t('A good rhythm goes a long way.')}</strong><p>{t('Keep your page active.')}<br />{t('Keep your time for you.')}</p></div>
          <a href="#settings" className={`nav-link ${page === 'settings' ? 'active' : ''}`}><Icon name="settings" />{t('Settings')}</a>
          <button className="nav-link" data-action="logout" onClick={onLock}><Icon name="logout" />{t('Lock studio')}</button>
          <div className="connection-status"><i></i>{t('Studio connected')}</div></div>
      </aside>
      <div className="workspace">
        <header className="topbar"><div className="breadcrumb">
          <button className="icon-btn mobile-menu" data-action="menu" aria-label={t('Toggle navigation')} aria-controls="studio-navigation" aria-expanded={navOpen} onClick={() => setNavOpen(open => !open)}><Icon name="menu" /></button>
          <span>{t('Workspace')}</span><Icon name="chevron" /><strong>{labels[page]}</strong></div>
          <div className="topbar-end"><LanguagePicker onChange={onLanguage} /><span className="timezone"><Icon name="globe" /> Asia/Jerusalem</span>
            <span className="session-pill"><Icon name="lock" />{t('Private studio')}</span><div className="small-avatar">AK</div></div></header>
        <main id="main-content">{pending && <PendingBanner pending={pending} />}{children}</main>
        <footer className="workspace-footer"><span>Alfred Studio <span className="footer-dot">·</span> {t('A little more consistent.')}</span><span><Icon name="clock" /> {t('Times shown in Israel time unless specified')}</span></footer>
      </div>
    </div>
  );
}
