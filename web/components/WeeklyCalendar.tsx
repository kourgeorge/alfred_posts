import type { ReactElement } from 'react';
import { Icon } from './icons.tsx';
import { t } from '../i18n/i18n.ts';
import { openScheduleModal } from './ScheduleForm.tsx';
import { TargetIcons } from './Shared.tsx';
import { useTypeLabel } from './useTypeLabel.ts';
import { useStudio } from '../lib/studio.ts';
import { dayNames, postTargets } from '../lib/utils.ts';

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
