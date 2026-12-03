import type { ReactElement } from 'react';
import { Icon } from './icons.tsx';
import { t } from '../i18n/i18n.ts';
import { TypeIcon } from './Shared.tsx';
import { useStudio } from '../lib/studio.ts';
import { dueTasks, formatDate } from '../lib/utils.ts';

/** Asks first, then starts a check of the schedules (the same as the old "Run due tasks now"). */
export function RunDueButton({ className = 'btn secondary' }: { className?: string }): ReactElement {
  const { state, demo, blocked, sync, openModal, closeModal, command } = useStudio();
  async function ask() {
    await sync();
    const tasks = dueTasks(state);
    openModal({ title: t('Run due tasks now?'), description: demo ? t('This is a demo. No post will be sent to Facebook.') : t('Due posts set to publish will be sent to Facebook. Draft-only tasks will prepare a draft for review.'),
      body: (
        <>
          {tasks.length ? <div className="run-due-list">{tasks.map(task => (
            <div className="run-due-item" key={`${task.kind}:${task.id}`}><TypeIcon type={task.type} />
              <div><strong>{task.name}</strong><span>{formatDate(task.date)} · {task.mode === 'draft' ? t('Prepare a draft') : task.kind === 'draft' ? t('Publish saved post') : t('Generate and publish')}</span></div></div>))}</div>
            : <p className="field-hint">{t('No tasks are currently due. You can still request a fresh check.')}</p>}
          <p className="field-hint">{t('The check uses your saved schedules when it starts. Paused, future, and expired recurring tasks are not forced to run.')}</p>
          <div className="modal-actions"><button className="btn secondary" onClick={closeModal}>{t('Cancel')}</button>
            <button className="btn primary" data-action="confirm-run-due" onClick={() => { closeModal(); void command({ action: 'run_due' }, t('Running due tasks…'), t('Schedule check finished. Review the results in Schedule and Activity.')); }}><Icon name="send" /> {demo ? t('Simulate due tasks') : t('Run due tasks')}</button></div>
        </>) });
  }
  return <button className={className} data-action="run-due" disabled={blocked} onClick={() => void ask()}><Icon name="send" /> {t('Run due tasks now')}</button>;
}
