import type { ReactElement } from 'react';
import { INSTAGRAM_STATS_DAYS, type Draft } from '../../lib/state.ts';
import { Icon } from '../components/icons.tsx';
import { locale, t } from '../i18n/i18n.ts';
import { postTypeLabel, postTypeList, resolvePostType } from '../lib/postTypes.ts';
import { openScheduleModal } from '../components/ScheduleForm.tsx';
import { Badge, EmptyState, FacebookLink, Heading, InstagramLink, InstagramResult, NetworkBadges, TargetIcons, TypeIcon } from '../components/Shared.tsx';
import { useStudio } from '../lib/studio.ts';
import { dayNames, formatDate, nextOccurrence, postTargets, scheduleRun, typeName } from '../lib/utils.ts';

export function useTypeLabel(): (format: string, id?: string | null) => string {
  const { state } = useStudio();
  return (format, id) => {
    const type = resolvePostType(postTypeList(state), format, id ?? null);
    return type ? postTypeLabel(type) : typeName(format);
  };
}

export function DraftRow({ draft }: { draft: Draft }): ReactElement {
  const { openDraft } = useStudio();
  return (
    <button className="draft-row" data-action="open-draft" data-id={draft.id} onClick={() => openDraft(draft.id)}>
      <TypeIcon type={draft.type} />
      <div className="draft-row-main"><strong dir="auto">{draft.source.name}</strong><span>{typeName(draft.type)} <b>·</b> {formatDate(draft.created_at)}</span></div>
      <TargetIcons targets={postTargets(draft)} /><Badge status={draft.status} draft={draft} />
      <span className="draft-open">{t('Review')} <Icon name="arrow" /></span>
    </button>
  );
}

/** The week at a glance: every enabled recurring schedule under its days. */
export function WeeklyCalendar({ onOverview = false }: { onOverview?: boolean }): ReactElement {
  const studio = useStudio();
  const { state } = studio;
  const typeLabel = useTypeLabel();
  return (
    <section className="panel week-panel">
      <div className="section-title"><div><h2>{onOverview ? t('Publishing calendar') : t('Your weekly rhythm')}</h2><p>{t('Recurring schedules · each schedule’s local time')}</p></div>
        {onOverview && <a href="#schedule" className="text-link">{t('Manage schedules')} <Icon name="arrow" /></a>}</div>
      <div className="week-grid">{dayNames().map((day, i) => {
        const events = state.schedules.filter(s => s.enabled && s.days.includes(i));
        return (
          <div className="week-day" key={i}>
            <div className="week-day-label">{day}<span>{events.length || '—'}</span></div>
            {events.map(s => (
              <button className={`week-event ${s.type}`} key={s.id} data-action="edit-schedule" data-id={s.id} disabled={studio.blocked} onClick={() => openScheduleModal(studio, s.id)}><span><Icon name={s.type} />{s.time}</span><strong dir="auto">{s.name}</strong>
                <small><span className="post-type-name" dir="auto">{typeLabel(s.type, s.post_type_id)}</span> · {s.mode === 'draft' ? t('Draft') : t('Publish')} <TargetIcons targets={postTargets(s)} /></small></button>))}
          </div>);
      })}</div>
    </section>
  );
}

export function instagramTotals(drafts: Draft[], now: Date = new Date()): { posts: number; likes: number; comments: number; reach: number } {
  const totals = { posts: 0, likes: 0, comments: 0, reach: 0 };
  const since = now.getTime() - INSTAGRAM_STATS_DAYS * 86_400_000;
  for (const d of drafts) {
    const s = d.instagram?.status === 'published' ? d.instagram.stats : undefined;
    const at = d.published_at ? new Date(d.published_at).getTime() : NaN;
    if (s && at >= since) { totals.posts++; totals.likes += s.like_count || 0; totals.comments += s.comments_count || 0; totals.reach += s.reach || 0; }
  }
  return totals;
}

function InstagramTotals(): ReactElement | null {
  const { state } = useStudio();
  const totals = instagramTotals(state.drafts);
  if (!totals.posts) return null;
  const fmt = (n: number) => new Intl.NumberFormat(locale()).format(n);
  return (
    <p className="instagram-note instagram-totals" id="instagram-totals"><Icon name="info" /> <span><strong>{t('Instagram, last 30 days')}</strong>{' '}
      {t('Likes')}: {fmt(totals.likes)} · {t('Comments')}: {fmt(totals.comments)} · {t('Reach')}: {fmt(totals.reach)}</span></p>
  );
}

function UpcomingRows(): ReactElement {
  const { state } = useStudio();
  const typeLabel = useTypeLabel();
  const items = [
    ...state.schedules.filter(s => s.enabled).map(s => {
      const run = scheduleRun(s, state.drafts);
      const pendingRun = Boolean(run && ['waiting', 'overdue', 'missed'].includes(run.status));
      return { name: s.name, type: s.type, label: typeLabel(s.type, s.post_type_id), date: pendingRun ? run!.date : nextOccurrence(s),
        mode: s.mode, targets: postTargets(s), status: pendingRun ? run!.status : null };
    }),
    ...state.drafts.filter(d => d.status === 'scheduled').map(d => ({ name: d.source.name ?? '', type: d.type,
      label: typeLabel(d.type, d.post_type_id), date: new Date(d.scheduled_at!), mode: 'publish', targets: postTargets(d), status: null as string | null })),
  ].filter((x): x is typeof x & { date: Date } => Boolean(x.date)).sort((a, b) => a.date.getTime() - b.date.getTime()).slice(0, 3);
  if (!items.length) return <EmptyState icon="calendar" title={t('Find your rhythm')} description={t('Add a recurring schedule or choose a time for a finished draft.')} />;
  const statusText: Record<string, string> = { waiting: t('Waiting for the next check'), overdue: t('Overdue · waiting for the next check'), missed: t('Missed · needs attention') };
  return (
    <>{items.map((item, i) => (
      <div className="upcoming-row" key={i}><TypeIcon type={item.type} />
        <div><strong dir="auto">{item.name}</strong><span><span className="post-type-name" dir="auto">{item.label}</span> <b>·</b> {formatDate(item.date)} <b>·</b>{' '}
          {item.status ? statusText[item.status] : item.mode === 'draft' ? t('Prepare draft') : t('Auto-publish')}</span></div>
        <TargetIcons targets={item.targets} /></div>))}</>
  );
}

function RecentPosts(): ReactElement | null {
  const { state } = useStudio();
  const recent = state.drafts.filter(d => ['published', 'failed', 'uncertain', 'processing'].includes(d.status))
    .sort((a, b) => new Date(b.published_at || b.created_at).getTime() - new Date(a.published_at || a.created_at).getTime()).slice(0, 3);
  if (!recent.length) return null;
  return (
    <section className="panel recent-panel">
      <div className="section-title"><h2>{t('Recent posts')}</h2><a href="#activity" className="text-link">{t('View all')} <Icon name="arrow" /></a></div>
      {recent.map(d => (
        <div className="recent-post" data-post-id={d.id} key={d.id}><TypeIcon type={d.type} />
          <div className="recent-post-main"><strong dir="auto">{d.source.name}</strong>
            <span>{typeName(d.type)} <b>·</b> {formatDate(d.published_at || d.created_at)}</span>
            {NetworkBadges({ draft: d }) ?? <Badge status={d.status} draft={d} />}<InstagramResult draft={d} />
            <div className="recent-links"><FacebookLink draft={d} /><InstagramLink draft={d} /></div></div>
        </div>))}
    </section>
  );
}

export function Overview(): ReactElement {
  const { state, newPost } = useStudio();
  const drafts = state.drafts.filter(d => ['draft', 'failed'].includes(d.status));
  const published = state.drafts.filter(d => d.status === 'published');
  const scheduled = state.schedules.filter(s => s.enabled);
  const two = new Intl.NumberFormat(locale(), { minimumIntegerDigits: 2 });
  const stats: [number, string, string, string][] = [
    [published.length, t('Posts published'), 'send', t('Your ideas, out in the world')],
    [drafts.length, t('Drafts to review'), 'edit', t('A fresh perspective is waiting')],
    [scheduled.length, t('Active schedules'), 'calendar', t('A rhythm that works for you')],
  ];
  return (
    <>
      <Heading title={t('Your content, on autopilot.')} description={t('A clear head. A full content calendar. A little time back.')}
        action={<button className="btn primary" data-action="new" onClick={() => newPost()}><Icon name="plus" /> {t('Create a post')}</button>} />
      <section className="stats-grid" aria-label={t('Workspace totals')}>{stats.map(([n, label, icon, note]) => (
        <div className="stat-card" key={label}><div><span className="stat-label">{label}</span><strong>{two.format(n)}</strong><small>{note}</small></div><span className="stat-icon"><Icon name={icon} /></span></div>))}</section>
      <InstagramTotals /><WeeklyCalendar onOverview />
      <div className="overview-grid">
        <section className="panel next-panel"><div className="section-title"><h2>{t('Coming up next')}</h2><a href="#schedule" className="text-link">{t('View all')} <Icon name="arrow" /></a></div>
          <UpcomingRows /><div className="cadence-note"><Icon name="clock" /> {t('The studio checks for due posts every minute. Delayed posts can catch up within 24 hours.')}</div></section>
        <RecentPosts />
        <section className="panel drafts-panel"><div className="section-title"><div><h2>{t('On your desk')} <span className="count-chip">{drafts.length}</span></h2><p>{t('A few words away from ready.')}</p></div>
          <a className="text-link" href="#activity?filter=drafts">{t('Open drafts')} <Icon name="arrow" /></a></div>
          {drafts.length ? drafts.slice(0, 3).map(d => <DraftRow key={d.id} draft={d} />) : <EmptyState icon="edit" title={t('Room for your next idea')} description={t('Create a photo, video, or question post to get started.')} />}</section>
      </div>
    </>
  );
}
