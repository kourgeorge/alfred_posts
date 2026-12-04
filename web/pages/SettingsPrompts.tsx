import { useState, type FormEvent, type ReactElement } from 'react';
import type { Network, PostFormat, PostType } from '../../lib/state.ts';
import defaultPrompts from '../../config/prompts.json' with { type: 'json' };
import { NetworkChoices } from '../components/NetworkChoices.tsx';
import { FORMATS, PROMPT_LIMIT, POST_TYPE_NAME_ERROR, postTypeNameError, promptCountText, promptReady, type PromptEdit } from '../lib/forms.ts';
import { Icon } from '../components/icons.tsx';
import { t } from '../i18n/i18n.ts';
import { isBuiltIn, postTypeLabel, postTypeList, resolveSource, schedulesUsingPostType, sourceList } from '../lib/postTypes.ts';
import { SourceSelect } from '../components/ScheduleForm.tsx';
import { useStudio } from '../lib/studio.ts';
import { typeName } from '../lib/utils.ts';

const prompts = defaultPrompts as Record<string, string>;
const formatPromptLabels: Record<string, string> = { image: 'Photo prompt', video: 'Video prompt', question: 'Question prompt', news: 'News prompt' };

export type NewsStage = 'caption' | 'news_selection';
export type PromptEdits = Record<string, PromptEdit>;

function PostTypeForm(): ReactElement {
  const { state, command, closeModal } = useStudio();
  const [name, setName] = useState('');
  const [format, setFormat] = useState<PostFormat>('image');
  const [error, setError] = useState('');
  function submit(event: FormEvent) {
    event.preventDefault();
    const clean = name.trim();
    const problem = postTypeNameError(state, clean, null);
    if (problem) { setError(t(problem)); return; }
    closeModal();
    void command({ action: 'save_post_type', post_type: { name: clean, format } }, t('Adding your post type…'), t('Post type added. Write its prompt and choose its source.'));
  }
  return (
    <form id="post-type-form" onSubmit={submit}>
      <label htmlFor="new-post-type-name">{t('Post type name')}</label>
      <input id="new-post-type-name" name="name" dir="auto" maxLength={100} required value={name} onChange={e => setName(e.target.value)} placeholder={t('e.g. Simulator posts')} />
      <label htmlFor="new-post-type-format">{t('Format')}</label>
      <select id="new-post-type-format" name="format" value={format} onChange={e => setFormat(e.target.value as PostFormat)}>{FORMATS.map(f => <option key={f} value={f}>{typeName(f)}</option>)}</select>
      <p className="field-hint">{t('It starts with the built-in prompt for this format and the first source of its kind. You can change both after you add it.')}</p>
      <div id="post-type-error" className="form-error" role="alert">{error}</div>
      <div className="modal-actions"><button type="button" className="btn secondary" data-action="close-modal" onClick={closeModal}>{t('Cancel')}</button>
        <button type="submit" className="btn primary"><Icon name="check" /> {t('Add post type')}</button></div>
    </form>
  );
}

export function Prompts({ edits, setEdits, typeId, setTypeId, stage, setStage }: {
  edits: PromptEdits; setEdits: (change: (edits: PromptEdits) => PromptEdits) => void;
  typeId: string | null; setTypeId: (id: string | null) => void; stage: NewsStage; setStage: (stage: NewsStage) => void;
}): ReactElement {
  const studio = useStudio();
  const [error, setError] = useState('');
  const { state, demo, pending, blocked, command, openModal, closeModal, newPost } = studio;
  const types = postTypeList(state);
  const type: PostType | null = types.find(item => item.id === typeId) ?? types[0] ?? null;
  const format = type?.format;
  const key = type ? (format === 'news' && stage === 'news_selection' ? 'news_selection' : type.id) : '';
  const selection = key === 'news_selection';
  const edit = type ? edits[key] : undefined;
  const fallback = selection ? prompts.news_selection! : prompts[format ?? 'image']!;
  const text = !type ? '' : edit?.text ?? (selection ? state.prompts?.news_selection ?? fallback : type.prompt || fallback);
  const sourceId = edit?.source_id ?? (type && format && format !== 'news' ? resolveSource(sourceList(state).filter(s => s.kind === format), format, type.source_id ?? null)?.id ?? null : null);
  const name = edit?.name ?? type?.name ?? '';
  const targets = edit?.targets ?? type?.targets ?? null;
  const igCaption = edit?.instagram_caption ?? type?.instagram_caption ?? null;
  const revision = edit?.revision ?? (selection ? state.prompt_revisions?.news_selection ?? 0 : type?.revision ?? 0);
  const caption = { separate: igCaption?.separate ?? false, lines: String(igCaption?.lines ?? '') };

  const change = (patch: Partial<PromptEdit>) => {
    if (!type || pending) return;
    setError('');
    setEdits(prev => ({ ...prev, [key]: selection ? { text, revision, ...patch } : { text, name, source_id: sourceId, revision, targets, instagram_caption: igCaption, ...patch } }));
  };
  const edited = (item: PostType) => item.id in edits || (item.format === 'news' && 'news_selection' in edits);

  function submit(event: FormEvent) {
    event.preventDefault();
    if (!type || pending) return;
    setError('');
    const value = text.trim();
    if (!value || value.length > PROMPT_LIMIT) { setError(t('Enter a prompt of 1–8,000 characters.')); return; }
    if (selection) {
      void command({ action: 'save_prompt', type: 'news_selection', prompt: value, revision }, t('Saving your prompt…'), t('Prompt saved. New posts will use these instructions.'));
      return;
    }
    const clean = name.trim();
    if (!clean || clean.length > 100) { setError(t(POST_TYPE_NAME_ERROR)); return; }
    const problem = postTypeNameError(state, clean, type.id);
    if (problem) { setError(t(problem)); return; }
    void command({ action: 'save_post_type', post_type_id: type.id, revision, post_type: { name: clean, format: type.format, prompt: value,
      source_id: type.format === 'news' ? null : sourceId || null,
      ...(targets ? { targets } : {}), instagram_caption: type.format === 'news' ? null : igCaption } },
    t('Saving your prompt…'), t('Prompt saved. New posts will use these instructions.'));
  }

  function askDelete() {
    if (!type) return;
    const users = schedulesUsingPostType(state, type.id);
    if (users.length) {
      openModal({ title: t('This post type is still in use'), description: t('This post type is used by: {names}. Change or delete those schedules first.', { names: users.map(s => s.name).join(', ') }),
        body: <div className="modal-actions"><button className="btn primary" data-action="close-modal" onClick={closeModal}>{t('Got it')}</button></div> });
      return;
    }
    openModal({ title: t('Delete this post type?'), description: t('“{name}” and its prompt will be removed. Posts you already made are not changed.', { name: postTypeLabel(type) }),
      body: (
        <div className="modal-actions"><button className="btn secondary" data-action="close-modal" onClick={closeModal}>{t('Keep post type')}</button>
          <button className="btn danger-solid" data-action="confirm-delete-post-type" onClick={() => { closeModal(); void command({ action: 'delete_post_type', post_type_id: type.id }, t('Deleting your post type…'), t('Post type deleted')); }}>{t('Delete post type')}</button></div>) });
  }

  const picker = (
    <>
      <div className="post-types-head"><h3>{t('Post types')}</h3>
        <button type="button" className="btn secondary" data-action="new-post-type" disabled={blocked}
          onClick={() => openModal({ title: t('Add a post type'), description: t('A kind of post with its own prompt and source, for example Arabic videos or Simulator posts.'), body: <PostTypeForm /> })}><Icon name="plus" /> {t('Add a post type')}</button></div>
      <div className="format-picker post-type-picker" role="group" aria-label={t('Post types')}>{types.map(item => (
        <button type="button" key={item.id} className={`format-option ${item.id === type?.id ? 'selected' : ''}`} data-action="prompt-type" data-id={item.id} aria-pressed={item.id === type?.id} disabled={blocked}
          onClick={() => { setError(''); setTypeId(item.id); setStage('caption'); }}>
          <Icon name={item.format} /><span dir="auto">{postTypeLabel(item)}</span>{edited(item) && <span className="prompt-unsaved" title={t('Unsaved changes')}>{t('Edited')}</span>}</button>))}</div>
    </>);
  const heading = (
    <div className="section-title"><div><h2>{t('Caption instructions')}</h2><p>{t('Each post type has its own prompt and source.')}</p></div><Icon name="spark" /></div>);

  if (!type || !format) {
    return <div className="settings-layout"><section className="panel prompt-panel">{heading}{picker}<p className="field-hint">{t('No post types yet. Add one to write its caption instructions.')}</p></section></div>;
  }
  const label = selection ? t('News selection prompt') : isBuiltIn({ ...type, name }) ? t(formatPromptLabels[format]!) : t('Prompt for {name}', { name });
  const hint = selection ? t('Tell Alfred which stories to prioritize: topics, local or global relevance, and editorial preferences. Search filters and the ranking output format are applied automatically. Caption style affects writing only.')
    : format === 'news' ? t('News captions use the selected reporting. The source link and accuracy rules are added automatically.')
      : format === 'question' ? t('This prompt controls the introduction. The original question, every answer choice, and course links are added automatically.')
        : t('The current date and selected media details are added automatically. Write instructions for the caption you want.');
  const previewOff = Boolean(pending || edit || (format === 'news' && (type.id in edits || 'news_selection' in edits)));

  return (
    <div className="settings-layout"><form id="prompt-form" className="panel prompt-panel" onSubmit={submit}>
      {heading}{picker}
      {format === 'news' && (
        <div className="filter-bar prompt-stages" role="group" aria-label={t('News prompt stage')}>{([['news_selection', 'Select news'], ['caption', 'Write caption']] as [NewsStage, string][]).map(([s, label]) => {
          const on = (s === 'news_selection') === selection;
          const k = s === 'caption' ? type.id : 'news_selection';
          return <button type="button" key={s} data-action="prompt-stage" data-stage={s} className={on ? 'selected' : ''} aria-pressed={on} disabled={blocked} onClick={() => { setError(''); setStage(s); }}>{t(label)}{k in edits ? ` · ${t('Edited')}` : ''}</button>;
        })}</div>)}
      {!selection && (
        <>
          <div className="form-grid post-type-fields">
            <div><label htmlFor="post-type-name">{t('Post type name')}</label>
              <input id="post-type-name" name="post_type_name" dir="auto" maxLength={100} required value={name} readOnly={Boolean(pending)} onChange={e => change({ name: e.target.value })} /></div>
            {format !== 'news' && <div><label htmlFor="post-type-source">{t('Source')}</label>
              <SourceSelect id="post-type-source" name="post_type_source" format={format} chosen={sourceId} disabled={blocked} onChange={value => change({ source_id: value })} /></div>}
          </div>
          <NetworkChoices targets={(targets ?? ['facebook']) as Network[]} idPrefix="post-type-target" disabled={Boolean(pending)} news={format === 'news'} onChange={chosen => change({ targets: chosen })} />
          {format !== 'news' && (
            <>
              <label htmlFor="post-type-ig-lines">{t('Instagram caption lines (optional)')}</label>
              <textarea id="post-type-ig-lines" dir="auto" rows={3} maxLength={2000} readOnly={Boolean(pending)} aria-describedby="post-type-ig-hint" value={caption.lines}
                onChange={e => change({ instagram_caption: { separate: caption.separate, lines: e.target.value } })}></textarea>
              <p className="field-hint" id="post-type-ig-hint">{t('Extra instructions for the Instagram caption, for example hashtags. Instagram captions can have up to 2,200 characters.')}</p>
              <label className="target-option" htmlFor="post-type-ig-separate"><input id="post-type-ig-separate" type="checkbox" checked={caption.separate} disabled={Boolean(pending)}
                onChange={e => change({ instagram_caption: { separate: e.target.checked, lines: caption.lines } })} /><span>{t('Write a separate Instagram caption when posting to both')}</span></label>
            </>)}
          <p className="field-hint">{t('Format: {format}.', { format: typeName(format) })} {format === 'news' ? t('News posts search the web, so they have no Drive source.') : t('New posts of this type are picked from this Google Drive folder. Add folders under Google Drive sources below.')}</p>
        </>)}
      <label htmlFor="prompt-text">{label}</label>
      <textarea id="prompt-text" name="prompt" dir="auto" maxLength={PROMPT_LIMIT} rows={16} required spellCheck={false} readOnly={Boolean(pending)} value={text} onChange={e => change({ text: e.target.value })}></textarea>
      <div className="caption-meta"><span id="prompt-count">{promptCountText(text.length)}</span>
        <span id="prompt-state" role="status">{edit ? t('Unsaved changes') : text === fallback ? t('Default prompt') : t('Saved custom prompt')}</span></div>
      <p className="field-hint">{hint}</p>
      <div className="prompt-tools">
        <button type="button" className="text-link" data-action="default-prompt" disabled={blocked}
          onClick={() => { setError(''); setEdits(prev => ({ ...prev, [key]: selection ? { text: fallback, revision } : { text: fallback, name, source_id: sourceId, revision } })); }}><Icon name="refresh" /> {t('Restore default')}</button>
        <button type="button" className="text-link" data-action="discard-prompt" disabled={Boolean(pending) || !edit}
          onClick={() => { setError(''); setEdits(prev => { const { [key]: _gone, ...rest } = prev; return rest; }); }}>{t('Discard changes')}</button>
        {!selection && <button type="button" className="text-link danger" data-action="delete-post-type" data-id={type.id} disabled={blocked} onClick={askDelete}><Icon name="trash" /> {t('Delete post type')}</button>}</div>
      <div id="prompt-error" className="form-error" role="alert">{error}</div>
      <div className="settings-save prompt-save"><span><Icon name="lock" /> {t('Saved privately for future posts.')}</span>
        <button type="submit" className="btn primary" disabled={Boolean(pending) || !edit || !promptReady(text, name)}><Icon name="check" /> {t('Save prompt')}</button></div>
    </form>
    <aside className="settings-aside">
      <div className="panel security-note"><span className="lock-tile"><Icon name="spark" /></span><h3>{t('Make it sound like you.')}</h3>
        <p>{t('Describe your preferred language, tone, caption length, contact details, and call to action.')}</p>
        <p>{t('Save each post type separately. Restoring a default takes effect after you save it.')}</p></div>
      <div className="panel security-note"><h3>{t('Save. Generate. Preview.')}</h3>
        <p>{t('New drafts and recurring posts use the latest saved prompt. Existing drafts keep the captions you already reviewed.')}</p>
        <button id="prompt-preview" type="button" className="btn secondary" data-action="new" data-type={format} disabled={previewOff} onClick={() => newPost(format)}><Icon name="edit" /> {t('Preview a new post')}</button>
        <p>{demo ? t('Demo saves are temporary. Generated demo captions remain sample text.') : t('A generation already in progress keeps the prompt it started with.')}</p></div>
    </aside></div>
  );
}
