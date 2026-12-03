import { useCallback, useEffect, useRef, useState } from 'react';
import type { ReactElement } from 'react';
import { secretsStatus, telegramStatus } from '../api.js';
import type { BotStatus } from '../api.js';
import { postTypeList } from '../lib/postTypes.js';
import { Connections } from './SettingsConnections.js';
import { ModelPage } from './SettingsModel.js';
import type { ModelEdit } from './SettingsModel.js';
import { Prompts } from './SettingsPrompts.js';
import type { NewsStage, PromptEdits } from './SettingsPrompts.js';
import { TelegramPage } from './SettingsTelegram.js';
import { Heading } from '../components/Shared.js';
import { t } from '../i18n/i18n.js';
import { useStudio } from '../lib/studio.js';

type View = 'connections' | 'prompts' | 'model' | 'telegram';

/** The Settings page: connections, AI prompts, AI model and the Telegram bot. Unsaved edits stay while the tabs change. */
export function Settings(): ReactElement {
  const { state, demo, pending, blocked, takeIntent, settingsMemory: memory } = useStudio();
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
    if (demo || secretsLoaded || view !== 'connections') return;
    secretsStatus().then(names => { if (live.current) { setSecretNames(names); setSecretsLoaded(true); setSecretsError(''); } },
      (error: Error) => { if (live.current) setSecretsError(error.message); });
  }, [demo, secretsLoaded, view]);

  const loadBot = useCallback(async () => {
    if (demo) return;
    setBotError('');
    try { const next = await telegramStatus(); if (live.current) setBot(next); }
    catch (error) { if (live.current) { setBot(null); setBotError((error as Error).message); } }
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
  const views: [View, string][] = [['connections', t('Connections')], ['prompts', t('AI prompts')], ['model', t('AI model')], ['telegram', t('Telegram bot')]];
  return (
    <>
      <Heading kicker={t('MAKE YOURSELF AT HOME')} title={prompts ? t('Your voice, in every post.') : t('The keys to your studio.')}
        description={prompts ? t('Shape the tone, language, and style of each kind of post.') : t('Update your connections in one place. Saved keys stay private.')} />
      <div className="filter-bar settings-views" role="group" aria-label={t('Settings sections')}>{views.map(([value, label]) => (
        <button key={value} data-action="settings-view" data-view={value} aria-pressed={view === value} className={view === value ? 'selected' : ''} disabled={blocked} onClick={() => setView(value)}>{label}</button>))}</div>
      {view === 'connections' && <Connections secretNames={secretNames} secretsLoaded={secretsLoaded} secretsError={secretsError} bot={bot} setBot={setBot} setView={setView} />}
      {view === 'prompts' && <Prompts edits={promptEdits} setEdits={change => setPromptEdits(change)} typeId={promptType} setTypeId={setPromptType} stage={newsStage} setStage={setNewsStage} />}
      {view === 'model' && <ModelPage edit={modelEdit} setEdit={setModelEdit} />}
      {view === 'telegram' && <TelegramPage bot={bot} error={botError} busy={botBusy} setBusy={setBotBusy} setBot={setBot} reload={() => { setBot(null); setBotError(''); }} onModel={() => setView('model')} />}
    </>
  );
}
