import { useState, type FormEvent, type ReactElement } from 'react';
import type { SourceKind } from '../../lib/state.ts';
import { saveSecrets, saveTelegram, secretValue, telegramStatus, type BotStatus } from '../api.ts';
import { changedValues, checkConnectionValues, checkKind, checkText, openaiTestText, parseDriveFolder, SOURCE_NAME_ERROR } from '../lib/forms.ts';
import { Icon } from '../components/icons.tsx';
import { sourceMessage, t } from '../i18n/i18n.ts';
import { folderLink, schedulesUsingSource, sourceList } from '../lib/postTypes.ts';
import { TypeIcon } from '../components/Shared.tsx';
import { useStudio, type Studio } from '../lib/studio.ts';
import { formatDate } from '../lib/utils.ts';

const kindNames = (): Record<SourceKind, string> => ({ image: t('Photos'), video: t('Videos'), question: t('Question forms') });
const inUseMessage = (names: string[]): string => t('This source is used by: {names}. Choose another source for those schedules first.', { names: names.join(', ') });

// ---- Google Drive sources ----

function SourceForm({ id }: { id?: string }): ReactElement {
  const { state, command, closeModal } = useStudio();
  const source = sourceList(state).find(s => s.id === id);
  const [name, setName] = useState(source?.name ?? '');
  const [link, setLink] = useState(source ? (/^[A-Za-z0-9_-]{1,200}$/.test(source.folder_id) ? folderLink(source.folder_id) : source.folder_id) : '');
  const [kind, setKind] = useState<SourceKind>(source?.kind ?? 'image');
  const [error, setError] = useState('');
  function submit(event: FormEvent) {
    event.preventDefault();
    try {
      const clean = name.trim();
      if (!clean || [...clean].length > 100) throw new Error(SOURCE_NAME_ERROR);
      parseDriveFolder(link);
      if (source && source.kind !== kind) {
        const users = schedulesUsingSource(state, source.id).filter(s => s.type === source.kind);
        if (users.length) throw new Error(inUseMessage(users.map(s => s.name)));
      }
      closeModal();
      void command({ action: 'save_source', source_id: id || undefined, source: { name: clean, link: link.trim(), kind } }, t('Saving your source…'), t('Source saved'));
    } catch (failure) { setError(t(sourceMessage((failure as Error).message))); }
  }
  return (
    <form id="source-form" data-id={id ?? ''} onSubmit={submit}>
      <label htmlFor="source-name">{t('Source name')}</label>
      <input id="source-name" name="name" dir="auto" maxLength={100} required value={name} onChange={e => setName(e.target.value)} placeholder={t('e.g. Lesson photos')} />
      <label htmlFor="source-link">{t('Google Drive folder link')}</label>
      <input id="source-link" name="link" dir="ltr" required autoComplete="off" value={link} onChange={e => setLink(e.target.value)} placeholder="https://drive.google.com/drive/folders/…" />
      <p className="field-hint">{t('Paste the folder’s share link or its folder ID. Share the folder with the service account email.')}</p>
      <label htmlFor="source-kind">{t('What it holds')}</label>
      <select id="source-kind" name="kind" value={kind} onChange={e => setKind(e.target.value as SourceKind)}>
        {(['image', 'video', 'question'] as const).map(k => <option key={k} value={k}>{kindNames()[k]}</option>)}</select>
      <div id="source-error" className="form-error" role="alert">{error}</div>
      <div className="modal-actions"><button type="button" className="btn secondary" data-action="close-modal" onClick={closeModal}>{t('Cancel')}</button>
        <button type="submit" className="btn primary"><Icon name="check" /> {t('Save source')}</button></div>
    </form>
  );
}

function openSourceModal(studio: Studio, id?: string): void {
  studio.openModal({ title: id ? t('Edit source') : t('Add a source'), description: t('A shared Google Drive folder for one post format.'), body: <SourceForm id={id} /> });
}

function askDeleteSource(studio: Studio, id: string): void {
  const source = sourceList(studio.state).find(s => s.id === id);
  if (!source) return;
  const users = schedulesUsingSource(studio.state, id);
  if (users.length) {
    studio.openModal({ title: t('This source is still in use'), description: inUseMessage(users.map(s => s.name)),
      body: <div className="modal-actions"><button className="btn primary" data-action="close-modal" onClick={studio.closeModal}>{t('Got it')}</button></div> });
    return;
  }
  studio.openModal({ title: t('Delete this source?'), description: t('New posts will no longer be picked from “{name}”. The Google Drive folder itself is not changed.', { name: source.name }),
    body: (
      <div className="modal-actions"><button className="btn secondary" data-action="close-modal" onClick={studio.closeModal}>{t('Keep source')}</button>
        <button className="btn danger-solid" data-action="confirm-delete-source" onClick={() => { studio.closeModal(); void studio.command({ action: 'delete_source', source_id: id }, t('Deleting your source…'), t('Source deleted')); }}>{t('Delete source')}</button></div>) });
}

function SourcesPanel(): ReactElement {
  const studio = useStudio();
  const { state, blocked } = studio;
  const sources = sourceList(state);
  const href = (folder: string) => /^[A-Za-z0-9_-]{1,200}$/.test(folder) ? folderLink(folder) : '';
  return (
    <div className="sources-block"><div className="sources-head"><h3>{t('Sources')}</h3>
      <button type="button" className="btn secondary" data-action="new-source" disabled={blocked} onClick={() => openSourceModal(studio)}><Icon name="plus" /> {t('Add a source')}</button></div>
      <p className="field-hint">{t('Shared Google Drive folders. Each holds photos, videos or question forms. You choose one when you create a post or a schedule.')}</p>
      {sources.length ? (
        <ul className="source-list">{sources.map(s => (
          <li className="source-row" data-source-id={s.id} key={s.id}><TypeIcon type={s.kind} />
            <div className="source-row-main"><strong dir="auto">{s.name}</strong><span>{kindNames()[s.kind] ?? s.kind}</span>
              {href(s.folder_id) && <a href={href(s.folder_id)} target="_blank" rel="noopener noreferrer" dir="ltr">{href(s.folder_id)}</a>}</div>
            <div className="source-row-actions">
              <button type="button" className="icon-btn" data-action="edit-source" data-id={s.id} aria-label={t('Edit {name}', { name: s.name })} disabled={blocked} onClick={() => openSourceModal(studio, s.id)}><Icon name="edit" /></button>
              <button type="button" className="icon-btn danger" data-action="delete-source" data-id={s.id} aria-label={t('Delete {name}', { name: s.name })} disabled={blocked} onClick={() => askDeleteSource(studio, s.id)}><Icon name="trash" /></button></div></li>))}</ul>)
        : <p className="field-hint">{t('No sources yet. Add a shared Google Drive folder to get started.')}</p>}
      {!Array.isArray(state.sources) && sources.length > 0 && <p className="field-hint">{t('These come from your earlier folder settings. They are saved as sources the first time you change one.')}</p>}
    </div>
  );
}

// ---- Connection checks ----

function ConnectionTest({ network }: { network: 'facebook' | 'instagram' }): ReactElement {
  const { state, blocked, command } = useStudio();
  const result = state.connection_check;
  const rows = (result?.checks ?? []).filter(c => c.network === network);
  return (
    <div className="connection-test" data-network={network}>
      <button type="button" className="btn secondary" data-action="check-connection" disabled={blocked}
        onClick={() => void command({ action: 'check_connection' }, t('Testing the Facebook and Instagram connection…'), t('Connection test finished'))}><Icon name="check" /> {t('Test connection')}</button>
      {rows.length > 0 && result && (
        <>
          <p className={`connection-check-summary ${result.ok ? 'pass' : 'fail'}`}>{result.ok ? t('All checks passed.') : t('Some checks need attention. See what to do below each one.')} <span>{t('Last test: {date}', { date: formatDate(result.checked_at) })}</span></p>
          <ul className="connection-checks">{rows.map(c => {
            const [text, fix] = checkText(c);
            const kind = checkKind(c);
            const mark = { pass: ['✓', 'Passed'], fail: ['✗', 'Failed'], warn: ['✗', 'Missing (optional)'], skip: ['–', 'Not checked'] }[kind];
            return <li className={`check-${kind}`} data-check={c.id} key={`${c.id}:${c.permission ?? ''}`}><span className="check-mark" role="img" aria-label={t(mark[1]!)}>{mark[0]}</span>
              <span><strong>{text}</strong>{fix && <small>{fix}</small>}</span></li>;
          })}</ul>
        </>)}
    </div>
  );
}

function OpenAiTest(): ReactElement {
  const { state, blocked, command } = useStudio();
  const r = state.openai_test;
  return (
    <div className="connection-test" data-network="openai">
      <button type="button" className="btn secondary" data-action="test-openai" disabled={blocked}
        onClick={() => void command({ action: 'test_openai' }, t('Testing the OpenAI server…'), t('OpenAI test finished'))}><Icon name="check" /> {t('Test')}</button>
      {r && <p className={`connection-check-summary ${r.ok ? 'pass' : 'fail'}`} data-openai-test={r.ok ? 'ok' : r.reason}>{openaiTestText(r)} <span>{t('Last test: {date}', { date: formatDate(r.checked_at) })}</span></p>}
      <p className="field-hint">{t('Save the key and address first; the test uses the saved values.')}</p>
    </div>
  );
}

// ---- The credentials form ----

const SETTING_FIELDS = ['FB_PAGE_ID', 'IG_USER_ID', 'OPENAI_BASE_URL'];

export function Connections({ secretNames, secretsLoaded, secretsError, bot, setBot, setView }: {
  secretNames: Set<string>; secretsLoaded: boolean; secretsError: string;
  bot: BotStatus | null; setBot: (bot: BotStatus) => void; setView: (view: 'model') => void;
}): ReactElement {
  const studio = useStudio();
  const { state, demo, blocked, toast, command, patchState } = studio;
  const saved = (name: string): string => state.connection_settings?.values?.[name] ?? '';
  // What the owner typed: settings only once they differ from what is saved; replacement keys as typed.
  const [typed, setTyped] = useState<Record<string, string>>({});
  const [shown, setShown] = useState<Record<string, boolean>>({});
  // The saved value fetched by Show (never sent back when saving).
  const [revealed, setRevealed] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [added, setAdded] = useState<Set<string>>(new Set());

  const configured = (name: string): ReactElement => {
    const set = demo || secretNames.has(name) || added.has(name);
    return <span data-secret={name} className={`secret-state ${set ? 'set' : ''}`}>{demo ? t('Demo') : !secretsLoaded && !added.has(name) ? t('Not checked') : set ? t('Configured') : t('Not configured')}</span>;
  };
  const field = (id: string, name: string, label: string): ReactElement => (
    <>
      <label htmlFor={id}>{label}</label>
      <input id={id} name={name} value={typed[name] ?? saved(name)} placeholder={state.connection_settings ? t('Not configured') : t('Load saved values to view')}
        inputMode={['FB_PAGE_ID', 'IG_USER_ID'].includes(name) ? 'numeric' : undefined} autoComplete="off" disabled={blocked}
        onChange={e => setTyped(prev => ({ ...prev, [name]: e.target.value }))} />
    </>);
  async function toggle(id: string, name: string, show: boolean) {
    if (show) { setShown(prev => ({ ...prev, [id]: false })); return; }
    if (!demo && revealed[name] === undefined) {
      try { const value = await secretValue(name); setRevealed(prev => ({ ...prev, [name]: value })); }
      catch (failure) { setError(t(sourceMessage((failure as Error).message))); return; }
    }
    setShown(prev => ({ ...prev, [id]: true }));
  }
  const secret = (id: string, name: string, label: string, placeholder: string): ReactElement => {
    const show = Boolean(shown[id]);
    return (
      <>
        <label htmlFor={id}>{label}</label>
        <div className="secret-input"><input id={id} type={show ? 'text' : 'password'} name={name} placeholder={placeholder} autoComplete="new-password" disabled={blocked}
          value={typed[name] ?? revealed[name] ?? ''} onChange={e => setTyped(prev => ({ ...prev, [name]: e.target.value }))} />
          <button type="button" className="text-link secret-toggle" data-action="toggle-secret" data-target={id} aria-controls={id} aria-pressed={show} disabled={blocked}
            aria-label={t(show ? 'Hide {label}' : 'Show {label}', { label: label.toLowerCase() })}
            onClick={() => void toggle(id, name, show)}>{show ? t('Hide') : t('Show')}</button></div>
      </>);
  };

  const fieldsNow = (): Record<string, { value: string; saved?: string }> => Object.fromEntries(Object.entries(typed).map(([name, value]) =>
    [name, SETTING_FIELDS.includes(name) ? { value, saved: saved(name) } : { value }]));
  const hasChanges = (): boolean => Object.entries(typed).some(([name, value]) => value !== (SETTING_FIELDS.includes(name) ? saved(name) : ''));

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    try {
      const values = checkConnectionValues(changedValues(fieldsNow()));
      setBusy(true); setError('');
      if (!demo) await saveSecrets(values);
      // The bot keeps its own copy of the OpenAI key.
      if (!demo && (values.OPENAI_API_KEY || values.OPENAI_BASE_URL)) {
        await (async () => {
          const next = await saveTelegram({ revision: (bot ?? await telegramStatus()).revision,
            ...(values.OPENAI_API_KEY ? { OPENAI_API_KEY: values.OPENAI_API_KEY } : {}), ...(values.OPENAI_BASE_URL ? { OPENAI_BASE_URL: values.OPENAI_BASE_URL } : {}) });
          setBot(next);
        })().catch(() => toast(t('The OpenAI key was saved, but the Telegram bot still has the old key. Update it in Settings → Telegram bot.'), true));
      }
      setAdded(prev => new Set([...prev, ...Object.keys(values)]));
      setTyped({}); setShown({}); setRevealed({});
      const changedSettings = Object.fromEntries(Object.entries(values).filter(([name]) => SETTING_FIELDS.includes(name)));
      if (demo && Object.keys(changedSettings).length)
        patchState(s => ({ ...s, connection_settings: { values: { ...s.connection_settings?.values, ...changedSettings }, updated_at: new Date().toISOString() } }));
      setBusy(false);
      toast(demo ? t('Credentials simulated. Nothing was saved.') : t('Credentials saved securely'));
      if (!demo && Object.keys(changedSettings).length) await command({ action: 'refresh' }, t('Refreshing saved connection settings…'), t('Saved connection settings refreshed'));
    } catch (failure) { setBusy(false); setError(t(sourceMessage((failure as Error).message))); }
  }

  function refresh() {
    if (hasChanges()) { toast(t('Save or clear your changes before refreshing saved values.')); return; }
    void command({ action: 'refresh' }, t('Loading saved connection settings…'), t('Saved connection settings refreshed'));
  }

  return (
    <>
      <div className="settings-values-info"><div><strong>{t('Saved connection settings')}</strong>
        <p id="settings-values-status">{state.connection_settings?.updated_at ? t('Page, folder and model values from the last worker check: {date}.', { date: formatDate(state.connection_settings.updated_at) })
          : t('Use Refresh saved values to load your page, folder and model settings. Keys and tokens remain private.')}</p>
        <p>{t('Show reveals the saved key or token.')}</p></div>
        <button type="button" className="btn secondary" data-action="refresh-settings" disabled={blocked} onClick={refresh}><Icon name="refresh" /> {t('Refresh saved values')}</button></div>
      <div className="settings-layout">
        <form id="settings-form" className="settings-form" onSubmit={e => void submit(e)}>
          <section className="panel"><div className="section-title"><div className="settings-title"><span className="service-symbol facebook-symbol">f</span><div><h2>Facebook</h2><p>{t('The page you’re sharing with.')}</p></div></div>{configured('FB_PAGE_ACCESS_TOKEN')}</div>
            {secret('fb-token', 'FB_PAGE_ACCESS_TOKEN', t('Page access token'), t('Paste a new page access token'))}
            <p className="field-hint">{t('Needs pages_manage_posts and pages_read_engagement permission.')}</p>
            {field('fb-page', 'FB_PAGE_ID', t('Facebook page ID'))}<ConnectionTest network="facebook" /></section>
          <section className="panel"><div className="section-title"><div className="settings-title"><span className="service-symbol instagram-symbol" aria-hidden="true">◎</span><div><h2>Instagram</h2><p>{t('Your Instagram business or creator account.')}</p></div></div></div>
            {field('ig-user', 'IG_USER_ID', t('Instagram account ID'))}
            <p className="field-hint">{t('Instagram uses the Facebook page access token above. Create that token with the instagram_basic and instagram_content_publish permissions.')}</p>
            <ConnectionTest network="instagram" /></section>
          <section className="panel"><div className="section-title"><div className="settings-title"><span className="service-symbol openai-symbol"><Icon name="spark" /></span><div><h2>OpenAI</h2><p>{t('A little help finding the right words.')}</p></div></div>{configured('OPENAI_API_KEY')}</div>
            {secret('openai-key', 'OPENAI_API_KEY', t('API key'), t('Paste a new OpenAI API key'))}
            {field('openai-base', 'OPENAI_BASE_URL', t('API base URL (optional)'))}
            <p className="field-hint">{t('For LiteLLM or another OpenAI-compatible server. Leave empty to use OpenAI. To go back to OpenAI, enter https://api.openai.com/v1.')}</p>
            <OpenAiTest /><p className="field-hint">{t('Used to generate Hebrew captions. API usage is billed to your OpenAI account.')}</p>
            <button type="button" className="text-link" data-action="settings-view" data-view="model" disabled={blocked} onClick={() => setView('model')}>{t('Choose the model for all posts')} <Icon name="chevron" /></button></section>
          <section className="panel"><div className="section-title"><div className="settings-title"><span className="service-symbol news-symbol"><Icon name="news" /></span><div><h2>Tavily</h2><p>{t('Recent stories, ready to share.')}</p></div></div>{configured('TAVILY_API_KEY')}</div>
            {secret('tavily-key', 'TAVILY_API_KEY', t('Tavily API key'), t('Paste a new Tavily API key'))}
            <p className="field-hint">{t('Used to search news and find article images. Search usage is billed to your Tavily account.')}</p></section>
          <section className="panel"><div className="section-title"><div className="settings-title"><span className="service-symbol google-symbol"><Icon name="image" /></span><div><h2>Google Drive & Forms</h2><p>{t('Your library of photos, videos, and questions.')}</p></div></div>{configured('GOOGLE_SERVICE_ACCOUNT_JSON')}</div>
            <SourcesPanel />
            <details><summary>{t('Replace service account')} <Icon name="chevron" /></summary>
              <label htmlFor="google-key">{t('Service account JSON')}</label>
              <textarea id="google-key" name="GOOGLE_SERVICE_ACCOUNT_JSON" className="credential-textarea" placeholder={t('Paste the new service account JSON')} spellCheck={false} autoComplete="off" disabled={blocked}
                value={typed.GOOGLE_SERVICE_ACCOUNT_JSON ?? ''} onChange={e => setTyped(prev => ({ ...prev, GOOGLE_SERVICE_ACCOUNT_JSON: e.target.value }))}></textarea>
              <p className="field-hint">{t('Share each media folder and question form with the service account email.')}</p></details></section>
          <div id="settings-error" className="form-error" role="alert">{error ? error : t(sourceMessage(secretsError))}</div>
          <div className="settings-save"><span><Icon name="lock" /> {t('Blank fields keep existing values.')}</span>
            <button type="submit" className="btn primary" disabled={blocked || busy}>{busy ? t('Saving securely…') : <><Icon name="check" /> {t('Save credentials')}</>}</button></div>
        </form>
        <aside className="settings-aside">
          <div className="panel security-note"><span className="lock-tile"><Icon name="lock" /></span><h3>{t('Private by design.')}</h3>
            <p>{t('Credentials travel over a secure connection and are saved on your own server.')}</p>
            <p>{t('They’re never saved in this website. Press Show to see a saved key. To change a key, simply enter a replacement.')}</p>
            <div className="soft-note"><Icon name="check" /> {t('No database. No extra account.')}</div></div>
          <div className="panel connection-panel"><span className="eyebrow">{t('YOUR CONNECTION')}</span>
            <h3><Icon name="globe" /> {t('Your own server')}</h3><p className="repo-name">{demo ? t('Demo workspace') : location.host}</p>
            <span className="connection-inline"><i></i>{demo ? t('Sample data only') : t('Password session active')}</span>
            <button className="btn secondary" data-action="logout" type="button" onClick={studio.lock}><Icon name="lock" /> {t('Lock studio')}</button></div>
          <div className="plain-note"><Icon name="info" /> {t('Saving credentials affects future runs. A workflow already in progress keeps its current keys.')}</div>
        </aside>
      </div>
    </>
  );
}
