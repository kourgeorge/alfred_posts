import { useEffect, useRef, useState, type ReactElement, type ReactNode } from 'react';
import { Icon } from './icons.tsx';
import { LanguagePicker } from './LanguagePicker.tsx';
import { t, type Language } from '../i18n/i18n.ts';
import { ProgressNotice } from './Notice.tsx';
import { Brand } from './Shared.tsx';
import type { Pending } from '../lib/studio.ts';

export const PAGES = ['overview', 'create', 'schedule', 'activity', 'settings'] as const;
export type Page = typeof PAGES[number];

function PendingBanner({ pending, demo }: { pending: Pending; demo: boolean }): ReactElement {
  const stage = demo ? t('Demo in progress') : pending.phase === 'sending' ? t('Sending request') : t('In progress');
  // The step comes from the studio while it works; until then a short plain line.
  const step = demo ? t('Simulating your request. No real post will be sent.') : pending.phase === 'sending' ? t('Sending your request to the studio. Please keep this tab open.')
    : t(pending.step || 'Working on it. The result will appear here when it is ready.');
  return <ProgressNotice stage={stage} title={t(pending.label)} step={step} started={pending.started} />;
}

export function Layout({ page, pending, demo = false, onLanguage, onLock, children }: {
  page: Page; pending: Pending | null; demo?: boolean; onLanguage: (language: Language) => void; onLock: () => void; children: ReactNode;
}): ReactElement {
  const [navOpen, setNavOpen] = useState(false);
  const [mobile, setMobile] = useState(() => window.matchMedia?.('(max-width: 650px)').matches ?? false);
  const sidebar = useRef<HTMLElement>(null);
  const toggle = useRef<HTMLButtonElement>(null);
  const labels: Record<Page, string> = { overview: t('Overview'), create: t('Create a post'), schedule: t('Schedule'), activity: t('Activity'), settings: t('Settings') };
  const nav: [Page, string][] = [['create', 'plus'], ['overview', 'grid'], ['schedule', 'calendar'], ['activity', 'activity']];
  const open = navOpen && mobile;

  /** Close the menu; focus goes back to the menu button unless a link was chosen. */
  const closeNav = (moveFocus = true) => { setNavOpen(false); if (moveFocus && mobile) toggle.current?.focus({ preventScroll: true }); };

  useEffect(() => { setNavOpen(false); window.scrollTo?.(0, 0); }, [page]);
  useEffect(() => () => document.documentElement.classList.remove('mobile-nav-open'), []);
  useEffect(() => {
    const query = window.matchMedia?.('(max-width: 650px)');
    if (!query) return;
    const change = () => { setMobile(query.matches); setNavOpen(false); };
    query.addEventListener('change', change);
    return () => query.removeEventListener('change', change);
  }, []);
  useEffect(() => {
    document.documentElement.classList.toggle('mobile-nav-open', open);
    if (!open) return;
    (sidebar.current?.querySelector<HTMLElement>('.nav-link.active') ?? sidebar.current?.querySelector<HTMLElement>('.nav-link'))?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') { event.preventDefault(); closeNav(); }
      if (event.key === 'Tab') {
        // Focus stays inside the menu while it is open.
        const controls = [toggle.current, ...(sidebar.current?.querySelectorAll<HTMLElement>('a[href], button:not(:disabled)') ?? [])].filter((el): el is HTMLElement => Boolean(el));
        const index = controls.indexOf(document.activeElement as HTMLElement);
        event.preventDefault();
        controls[(index + (event.shiftKey ? -1 : 1) + controls.length) % controls.length]?.focus();
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className={`app-layout ${open ? 'nav-open' : ''}`}>
      <div className="nav-scrim" aria-hidden="true" onClick={() => closeNav()}></div>
      <aside className="sidebar" id="studio-navigation" ref={sidebar} inert={mobile && !open}><Brand />
        <div className="workspace-card"><div className="avatar">AK</div><div><strong>Alfred Kour</strong><span><b className="facebook-mini">f</b> {t('Facebook page')}</span></div></div>
        <span className="nav-label">{t('WORKSPACE')}</span>
        <nav aria-label={t('Main navigation')}>{nav.map(([id, ico]) => (
          <a key={id} href={`#${id}`} onClick={() => closeNav(false)} className={`nav-link ${id === 'create' ? 'nav-create' : ''} ${page === id ? 'active' : ''}`} {...(page === id ? { 'aria-current': 'page' as const } : {})}>
            <Icon name={ico} />{labels[id]}{id === 'create' && <span className="nav-shortcut" aria-hidden="true">+</span>}</a>))}</nav>
        <div className="sidebar-bottom">
          <a href="#settings" onClick={() => closeNav(false)} className={`nav-link ${page === 'settings' ? 'active' : ''}`}><Icon name="settings" />{t('Settings')}</a>
          <button className="nav-link" data-action="logout" onClick={onLock}><Icon name="logout" />{demo ? t('Exit demo') : t('Lock studio')}</button>
          <div className="connection-status"><i></i>{demo ? t('Demo workspace') : t('Studio connected')}</div></div>
      </aside>
      <div className="workspace">
        <header className="topbar"><div className="breadcrumb">
          <button className="icon-btn mobile-menu" ref={toggle} data-action="menu" aria-label={t('Toggle navigation')} aria-controls="studio-navigation" aria-expanded={open} onClick={() => open ? closeNav() : setNavOpen(true)}><Icon name="menu" /></button>
          <span>{t('Workspace')}</span><Icon name="chevron" /><strong>{labels[page]}</strong></div>
          <div className="topbar-end"><LanguagePicker onChange={onLanguage} onOpen={() => setNavOpen(false)} />{demo && <span className="session-pill"><Icon name="info" />{t('Demo mode')}</span>}</div></header>
        {demo && <div className="demo-banner" inert={open}><span><strong>{t('A look around your future studio.')}</strong> {t('You’re using sample content.')}</span>
          <button data-action="logout" onClick={onLock}>{t('Open your studio')} <Icon name="arrow" /></button></div>}
        <main id="main-content" inert={open}>{pending && <PendingBanner pending={pending} demo={demo} />}{children}</main>
        <footer className="workspace-footer" inert={open}><span>Alfred Studio</span><span><Icon name="clock" /> {t('Times shown in Israel time unless specified')}</span></footer>
      </div>
    </div>
  );
}
