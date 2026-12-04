import { useState, type FormEvent, type ReactElement } from 'react';
import type { Network, Schedule, ScheduleMode } from '../../lib/state.ts';
import { scheduleFromForm } from '../lib/forms.ts';
import { Icon } from './icons.tsx';
import { sourceMessage, t } from '../i18n/i18n.ts';
import { postTypeLabel, postTypeList, resolvePostType, resolveSource, sourceList } from '../lib/postTypes.ts';
import { NetworkChoices } from './NetworkChoices.tsx';
import { useStudio, type Studio } from '../lib/studio.ts';
import { dayNames, postTargets } from '../lib/utils.ts';
import { studioProfile } from './Layout.tsx';

/** Every IANA timezone this browser knows (a short list where the browser cannot list them), plus the one in use. */
export function timezoneList(current = ''): string[] {
  const all = (Intl as unknown as { supportedValuesOf?: (key: string) => string[] }).supportedValuesOf?.('timeZone')
    ?? ['Asia/Jerusalem', 'Europe/London', 'Europe/Paris', 'America/New_York', 'America/Los_Angeles', 'Asia/Dubai'];
  return [...new Set([...all, 'UTC', current].filter(Boolean))].sort();
}

/** A dropdown of timezones. */
export function TimezoneSelect({ id, name, value, onChange, disabled = false }: {
  id: string; name?: string; value: string; onChange: (value: string) => void; disabled?: boolean;
}): ReactElement {
  return (
    <select id={id} name={name} value={value} disabled={disabled} dir="ltr" onChange={e => onChange(e.target.value)}>
      {timezoneList(value).map(zone => <option key={zone} value={zone}>{zone}</option>)}
    </select>
  );
}

/** A picker of the Drive folders of one format; `chosen` is used when it exists, else the first one. */
export function SourceSelect({ id, name, format, chosen, onChange, describedBy, disabled = false }: {
  id: string; name?: string; format: string; chosen: string | null | undefined; onChange: (value: string) => void; describedBy?: string; disabled?: boolean;
}): ReactElement {
  const { state } = useStudio();
  const list = sourceList(state).filter(source => source.kind === format);
  const current = resolveSource(list, format, chosen ?? null);
  return (
    <select id={id} name={name} value={current?.id ?? ''} disabled={disabled} aria-describedby={describedBy} onChange={e => onChange(e.target.value)}>
      {list.length ? list.map(source => <option key={source.id} value={source.id}>{source.name}</option>) : <option value="">{t('No source for this format yet')}</option>}
    </select>
  );
}

const NEW_SCHEDULE: Pick<Schedule, 'name' | 'type' | 'time' | 'mode' | 'days' | 'enabled'> =
  { name: '', type: 'image', time: '09:00', mode: 'draft', days: [0, 1, 2, 3, 4], enabled: true };

/** The add / edit form of a recurring schedule, shown in the dialog. */
export function ScheduleForm({ id }: { id?: string }): ReactElement {
  const studio = useStudio();
  const { state, command, closeModal } = studio;
  const saved = state.schedules.find(s => s.id === id);
  const schedule = saved ?? { ...NEW_SCHEDULE, timezone: studioProfile(state).timezone };
  const types = postTypeList(state);
  const mediaTypes = types.filter(type => ['image', 'video', 'question'].includes(type.format));
  // The schedule's post type (old schedules: the first of their format) gives the default source.
  const chosen = resolvePostType(types, schedule.type, saved?.post_type_id ?? null) ?? mediaTypes[0] ?? null;
  const [name, setName] = useState(schedule.name);
  const [postTypeId, setPostTypeId] = useState(chosen?.id ?? '');
  const [time, setTime] = useState(schedule.time);
  const [sourceId, setSourceId] = useState<string>(saved?.source_id ?? chosen?.source_id ?? '');
  const [instructions, setInstructions] = useState(saved?.instructions ?? '');
  const [targets, setTargets] = useState<Network[]>(postTargets(saved));
  const [days, setDays] = useState<number[]>(schedule.days);
  const [timezone, setTimezone] = useState(schedule.timezone);
  const [mode, setMode] = useState<ScheduleMode>(schedule.mode);
  const [error, setError] = useState('');
  const postType = types.find(item => item.id === postTypeId) ?? chosen;
  const format = postType?.format ?? schedule.type;

  async function submit(event: FormEvent) {
    event.preventDefault();
    try {
      const value = scheduleFromForm({ name, postTypeId, time, timezone, mode, days, instructions, sourceId, targets }, state, saved);
      setError('');
      // The dialog closes only when the save worked; otherwise it stays open with what was typed.
      const result = (await command({ action: 'save_schedule', schedule: value, schedule_id: id || undefined }, t('Saving your schedule…'), t('Schedule saved'))) as unknown;
      if (typeof result === 'string') setError(result); else closeModal();
    } catch (failure) { setError(t(sourceMessage((failure as Error).message))); }
  }

  return (
    <form id="schedule-form" data-id={id ?? ''} onSubmit={e => void submit(e)}>
      <label htmlFor="schedule-name">{t('Schedule name')}</label>
      <input id="schedule-name" name="name" dir="auto" value={name} onChange={e => setName(e.target.value)} placeholder={t('e.g. Morning driving tips')} maxLength={100} required />
      <div className="form-grid">
        <div><label htmlFor="schedule-type">{t('Post type')}</label>
          <select id="schedule-type" name="post_type_id" value={postType?.id ?? ''} onChange={e => {
            const next = types.find(item => item.id === e.target.value);
            setPostTypeId(e.target.value);
            if (next) setSourceId(next.source_id ?? '');
          }}>{mediaTypes.map(item => <option key={item.id} value={item.id}>{postTypeLabel(item)}</option>)}</select></div>
        <div><label htmlFor="schedule-time">{t('Preferred time')}</label>
          <input id="schedule-time" type="time" name="time" value={time} onChange={e => setTime(e.target.value)} required /></div>
      </div>
      <label htmlFor="schedule-source">{t('Source')}</label>
      <SourceSelect id="schedule-source" name="source_id" format={format} chosen={sourceId} onChange={setSourceId} describedBy="schedule-source-hint" />
      <p className="field-hint" id="schedule-source-hint">{t('The Google Drive folder this schedule picks from. It starts as the post type’s source. Add folders in Settings.')}</p>
      <label htmlFor="schedule-instructions">{t('Extra instructions (optional)')}</label>
      <textarea id="schedule-instructions" name="instructions" dir="auto" rows={4} maxLength={2000} value={instructions} onChange={e => setInstructions(e.target.value)} aria-describedby="schedule-instructions-hint"></textarea>
      <p className="field-hint" id="schedule-instructions-hint">{t('Added to the caption prompt for posts from this schedule only, e.g. audience, topic or a signature.')}</p>
      <NetworkChoices targets={targets} onChange={setTargets} idPrefix="schedule-target" />
      <label>{t('Repeat on')}</label>
      <div className="day-picker">{dayNames().map((day, i) => (
        <label key={i}><input type="checkbox" name="days" value={i} checked={days.includes(i)}
          onChange={e => setDays(prev => e.target.checked ? [...prev, i].sort() : prev.filter(d => d !== i))} /><span>{day}</span></label>))}</div>
      <label htmlFor="schedule-zone">{t('Timezone')}</label>
      <TimezoneSelect id="schedule-zone" name="timezone" value={timezone} onChange={setTimezone} />
      <label htmlFor="schedule-mode">{t('When it’s time')}</label>
      <select id="schedule-mode" name="mode" value={mode} onChange={e => setMode(e.target.value as ScheduleMode)}>
        <option value="draft">{t('Prepare a draft for me to review')}</option><option value="publish">{t('Generate and publish automatically')}</option></select>
      <p className="field-hint" id="mode-hint">{mode === 'publish' ? t(targets.length > 1 ? 'This schedule publishes to Facebook and Instagram without a manual review.' : targets[0] === 'instagram' ? 'This schedule publishes to Instagram without a manual review.' : 'This schedule publishes to Facebook without a manual review.') : t('The post will wait in your drafts until you choose to publish.')}</p>
      <div id="schedule-error" className="form-error" role="alert">{error}</div>
      <div className="modal-actions">
        {id && <button type="button" className="icon-btn danger" data-action="delete-schedule" aria-label={t('Delete schedule')} onClick={() => askDelete(studio, id)}><Icon name="trash" /></button>}
        <button type="button" className="btn secondary" data-action="close-modal" onClick={closeModal}>{t('Cancel')}</button>
        <button type="submit" className="btn primary"><Icon name="check" /> {t('Save schedule')}</button>
      </div>
    </form>
  );
}

/** The question before a schedule is removed. */
function askDelete(studio: Studio, id: string): void {
  studio.openModal({ title: t('Remove this schedule?'), description: t('Future recurring runs will stop. Drafts already created will stay in your workspace.'), body: (
    <div className="modal-actions"><button className="btn secondary" data-action="close-modal" onClick={studio.closeModal}>{t('Keep schedule')}</button>
      <button className="btn danger-solid" data-action="confirm-delete-schedule" onClick={() => { studio.closeModal(); void studio.command({ action: 'delete_schedule', schedule_id: id }, t('Removing your schedule…'), t('Schedule removed')); }}>{t('Delete schedule')}</button></div>) });
}

/** Opens the schedule dialog: a new schedule, or the one with this id. */
export function openScheduleModal(studio: Studio, id?: string): void {
  studio.openModal({ title: id ? t('Edit your rhythm') : t('Make consistency simple'), description: t('A recurring time for your next great post.'), body: <ScheduleForm id={id} /> });
}
