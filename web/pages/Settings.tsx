import { useCallback, useEffect, useRef, useState, type ReactElement } from 'react';
import { secretsStatus, telegramStatus, type BotStatus } from '../api.ts';
import { postTypeList } from '../lib/postTypes.ts';
import { Connections, SourcesPanel } from './SettingsConnections.tsx';
import { ModelPage, type ModelEdit } from './SettingsModel.tsx';
import { Prompts, type NewsStage, type PromptEdits } from './SettingsPrompts.tsx';
import { TelegramPage } from './SettingsTelegram.tsx';
import { Heading } from '../components/Shared.tsx';
import { t } from '../i18n/i18n.ts';
import { useStudio } from '../lib/studio.ts';
import { explainError } from '../lib/errors.ts';

type View = 'connections' | 'prompts' | 'model' | 'telegram';

/** The Settings page: connections, AI prompts, AI model and the Telegram bot. Unsaved edits stay while the tabs change. */
export function Settings(): ReactElement {
  const { state, demo, pending, takeIntent, settingsMemory: memory } = useStudio();
  const [intent] = useState(takeIntent);
  const [view, setView] = useState<View>(intent?.view ?? memory.view ?? 'connections');
  const [promptEdits, setPromptEdits] = useState<PromptEdits>(memory.promptEdits ?? {});
  const [promptType, setPromptType] = useState<string | null>(intent ? postTypeList(state).find(type => type.format === intent.format)?.id ?? null : memory.promptType ?? null);
  const [newsStage, setNewsStage] = useState<NewsStage>(intent?.stage ?? memory.newsStage ?? 'caption');
  const [modelEdit, setModelEdit] = useState<ModelEdit | null>(memory.modelEdit ?? null);
  const [secretNames, setSecretNames] = useState<Set<string>>(new Set());
  const [secretsLoaded, setSecretsLoaded] = useState(false);
  const [secretsError, setSecretsError] = useState('');
  const [bot, setBot] = useState<BotStatus | null>(null);
  const [botError, setBotError] = useState('');
  const [botBusy, setBotBusy] = useState(false);
  Object.assign(memory, { view, promptEdits, promptType, newsStage, modelEdit });
  const live = useRef(true);
  useEffect(() => { live.current = true; return () => { live.current = false; }; }, []);

  // Which credentials are saved (names only), loaded when Connections is first shown.
  useEffect(() => {
    if (demo || secretsLoaded || (view !== 'connections' && view !== 'model')) return;
    secretsStatus().then(names => { if (live.current) { setSecretNames(names); setSecretsLoaded(true); setSecretsError(''); } },
      (error: unknown) => { if (live.current) setSecretsError(explainError(error).message); });
  }, [demo, secretsLoaded, view]);

  const loadBot = useCallback(async () => {
    if (demo) return;
    setBotError('');
    try { const next = await telegramStatus(); if (live.current) setBot(next); }
    catch (error) { if (live.current) { setBot(null); setBotError(explainError(error).message); } }
  }, [demo]);
  useEffect(() => { if (view === 'telegram' && !bot && !botError) void loadBot(); }, [view, bot, botError, loadBot]);

  // After a save works, the unsaved edit it came from is dropped; a new post type is opened.
  const before = useRef(pending);
  useEffect(() => {
    const was = before.current;
    before.current = pending;
    if (!was || pending) return;
    const op = state.operations.find(item => item.id === was.id);
    if (op?.status !== 'complete') return;
    const drop = (key: string | null | undefined) => { if (key) setPromptEdits(prev => { const { [key]: _gone, ...rest } = prev; return rest; }); };
    if (was.action === 'save_prompt' || was.action === 'delete_post_type') drop(was.scope);
    if (was.action === 'save_post_type') {
      if (was.scope) drop(was.scope);
      else if (typeof op.result === 'string') { setPromptType(op.result); setNewsStage('caption'); }
    }
    if (was.action === 'save_model') setModelEdit(null);
  }, [pending, state.operations]);

  const prompts = view === 'prompts';
  const views: [View, string][] = [['connections', t('Accounts')], ['prompts', t('Post types')], ['model', t('AI')], ['telegram', t('Telegram')]];
  return (
    <>
      <Heading title={prompts ? t('Your voice, in every post.') : t('The keys to your studio.')}
        description={prompts ? t('Shape the tone, language, and style of each kind of post.') : t('Update your connections in one place. Saved keys stay private.')} />
      <div className="filter-bar settings-views" role="group" aria-label={t('Settings sections')}>{views.map(([value, label]) => (
        <button key={value} data-action="settings-view" data-view={value} aria-pressed={view === value} className={view === value ? 'selected' : ''} onClick={() => setView(value)}>{label}</button>))}</div>
      {view === 'connections' && <Connections section="accounts" secretNames={secretNames} secretsLoaded={secretsLoaded} secretsError={secretsError} />}
      {view === 'prompts' && <>
        <Prompts edits={promptEdits} setEdits={change => setPromptEdits(change)} typeId={promptType} setTypeId={setPromptType} stage={newsStage} setStage={setNewsStage} />
        <SourcesPanel /></>}
      {view === 'model' && <><Connections section="ai" secretNames={secretNames} secretsLoaded={secretsLoaded} secretsError={secretsError} />
        <ModelPage edit={modelEdit} setEdit={setModelEdit} /></>}
      {view === 'telegram' && <TelegramPage bot={bot} error={botError} busy={botBusy} setBusy={setBotBusy} setBot={setBot} reload={() => { setBot(null); setBotError(''); }} onModel={() => setView('model')} />}
    </>
  );
}
