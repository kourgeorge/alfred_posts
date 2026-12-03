import type { ReactElement } from 'react';
import { Icon } from '../components/icons.tsx';
import { t } from '../i18n/i18n.ts';
import { useStudio } from '../lib/studio.ts';
import { formatDate } from '../lib/utils.ts';

export interface ModelEdit { model: string; revision: number }

/** Settings → AI model: one OpenAI model for every kind of post. */
export function ModelPage({ edit, setEdit }: { edit: ModelEdit | null; setEdit: (edit: ModelEdit | null) => void }): ReactElement {
  const { state, demo, pending, blocked, command } = useStudio();
  const revision = edit?.revision ?? state.ai_settings?.revision ?? 0;
  const values = state.connection_settings?.values ?? {};
  const legacy = [values.OPENAI_MODEL, values.OPENAI_MODEL_VIDEO, values.OPENAI_MODEL_QUESTION].filter(Boolean) as string[];
  const current = state.ai_settings?.model ?? (legacy.length === 3 && new Set(legacy).size === 1 ? legacy[0]! : '');
  const selected = edit?.model ?? current;
  const catalog = state.model_catalog;
  const ids = [...new Set([...(catalog?.ids ?? []), current, selected].filter(Boolean))];
  return (
    <div className="settings-layout"><section className="panel model-panel">
      <div className="section-title"><div><h2>{t('One model for every post')}</h2><p>{t('Used for photos, videos, questions, uploaded media, news selection and news captions, including scheduled generation.')}</p></div><Icon name="spark" /></div>
      <p id="model-list-status" className="field-hint" role="status">{catalog ? t('Models retrieved from OpenAI: {date}.', { date: formatDate(catalog.refreshed_at) }) : t('Refresh to load the text models available to your OpenAI account.')}</p>
      <button type="button" className="btn secondary" data-action="refresh-models" disabled={blocked}
        onClick={() => void command({ action: 'refresh_models' }, t('Loading models from OpenAI…'), t('OpenAI model list refreshed'))}><Icon name="refresh" /> {t('Refresh models')}</button>
      <label htmlFor="ai-model">{t('Shared OpenAI model')}</label>
      <select id="ai-model" dir="ltr" aria-describedby="model-help" disabled={blocked} value={selected} onChange={e => { if (!pending) setEdit({ model: e.target.value, revision }); }}>
        <option value="">{t('Choose a model')}</option>
        {ids.map(id => <option key={id} value={id}>{id}{!catalog?.ids.includes(id) ? ` (${t('current / saved choice')})` : ''}</option>)}</select>
      <p id="model-help" className="field-hint">{t('The list includes text-model candidates. Saving checks compatibility with a small OpenAI request, which may incur a small API charge. Your current model stays active if the check fails.')}</p>
      {!state.ai_settings?.model ? (
        <>
          <p className="field-hint">{t('Until you save a shared model, existing per-format settings remain active.')}</p>
          {legacy.length > 0 && <p className="field-hint" dir="auto">{t('Photo')}: <bdi>{values.OPENAI_MODEL || '—'}</bdi> · {t('Video')}: <bdi>{values.OPENAI_MODEL_VIDEO || '—'}</bdi> · {t('Question')}: <bdi>{values.OPENAI_MODEL_QUESTION || '—'}</bdi></p>}
        </>) : <p className="field-hint">{t('Active model')}: <bdi>{current}</bdi></p>}
      <div className="settings-save">
        <button type="button" className="text-link" data-action="discard-model" disabled={Boolean(pending) || !edit} onClick={() => setEdit(null)}>{t('Discard changes')}</button>
        <button type="button" className="btn primary" data-action="save-model" disabled={Boolean(pending) || !selected || (!edit && Boolean(state.ai_settings?.model))}
          onClick={() => { if (selected) void command({ action: 'save_model', model: selected, revision }, t('Checking and saving your model…'), t('Model saved for all future posts')); }}><Icon name="check" /> {t('Save model')}</button></div>
    </section>
    <aside className="settings-aside"><div className="panel security-note"><h3>{t('Fresh from your OpenAI account')}</h3>
      <p>{t('Refresh uses your saved API key in the private worker. Only model names return to this page. Loading may take a minute while the worker starts.')}</p>
      <p>{demo ? t('Demo model options are samples. No OpenAI request is made.') : t('Saving affects future generation. Existing drafts and work already in progress keep their current content and model.')}</p></div></aside></div>
  );
}
