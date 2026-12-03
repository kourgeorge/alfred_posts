import { useState, type FormEvent, type ReactElement } from 'react';
import { connectTelegram, saveTelegram, telegramValue, type BotStatus } from '../api.ts';
import { botChanges, botStatusText } from '../lib/forms.ts';
import { Icon } from '../components/icons.tsx';
import { sourceMessage, t, number } from '../i18n/i18n.ts';
import { useStudio } from '../lib/studio.ts';
import { ApiError, explainError } from '../lib/errors.ts';
import { formatDate } from '../lib/utils.ts';

function KeyField({ id, name, label, set, placeholder, off }: { id: string; name: string; label: string; set: boolean; placeholder: string; off: boolean }): ReactElement {
  const [show, setShow] = useState(false);
  const [value, setValue] = useState('');
  const [fetched, setFetched] = useState('');
  const { fail } = useStudio();
  const toggle = async (): Promise<void> => {
    if (!show && !value) {
      try { const got = await telegramValue(name); setValue(got); setFetched(got); } catch (failure) { fail(failure, () => void toggle()); return; }
    }
    setShow(!show);
  };
  return (
    <>
      <div className="bot-key"><label htmlFor={id}>{label}</label>
        <span className={`secret-state ${set ? 'set' : ''}`}>{set ? t('Configured') : t('Not configured')}</span><span className="visually-hidden">{label}</span></div>
      <div className="secret-input"><input id={id} type={show ? 'text' : 'password'} name={name} dir="ltr" placeholder={placeholder} autoComplete="new-password" disabled={off}
        value={value} data-revealed={fetched} onChange={e => setValue(e.target.value)} />
        <button type="button" className="text-link secret-toggle" data-action="toggle-secret" data-target={id} aria-controls={id} aria-pressed={show} disabled={off}
          aria-label={t(show ? 'Hide {label}' : 'Show {label}', { label: label.toLowerCase() })} onClick={() => void toggle()}>{show ? t('Hide') : t('Show')}</button></div>
    </>
  );
}

/** What was typed in a key field; empty when it is just the saved value that Show fetched. */
function changed(form: HTMLFormElement, name: string): string {
  const input = form.elements.namedItem(name) as HTMLInputElement;
  return input.value === input.dataset.revealed ? '' : input.value;
}

function BotForm({ bot, busy, setBusy, setBot, reload, onModel }: {
  bot: BotStatus; busy: boolean; setBusy: (busy: boolean) => void; setBot: (bot: BotStatus) => void; reload: () => void; onModel: () => void;
}): ReactElement {
  const { state, blocked, toast, fail } = useStudio();
  const off = busy || blocked;
  const [error, setError] = useState('');
  const models = [...new Set([...(state.model_catalog?.ids ?? []), bot.model].filter(Boolean))];
  const shared = state.ai_settings?.model;

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    try {
      const value = botChanges(bot, { users: String(data.get('users')), model: String(data.get('model')),
        token: changed(event.currentTarget, 'TELEGRAM_BOT_TOKEN'), openai: changed(event.currentTarget, 'OPENAI_API_KEY') });
      setBusy(true); setError('');
      setBot(await saveTelegram(value));
      setBusy(false);
      toast(t('Bot settings saved. They apply to the next message.'));
    } catch (failure) {
      setBusy(false);
      // A problem with what was typed stays next to the form; a failed call to the studio is shown as a notice.
      if (failure instanceof ApiError) fail(failure); else setError(explainError(failure).message);
    }
  }

  async function act(action: 'connect' | 'toggle') {
    setBusy(true);
    try {
      const next = action === 'connect' ? await connectTelegram() : await saveTelegram({ revision: bot.revision, enabled: !bot.enabled });
      setBot(next);
      toast(action === 'connect' ? t('The bot is connected to your studio.') : next.enabled ? t('The bot is on.') : t('The bot is paused.'));
    } catch (failure) { fail(failure, () => void act(action)); }
    setBusy(false);
  }

  return (
    <div className="settings-layout"><form id="bot-form" className="settings-form" onSubmit={e => void submit(e)}>
      <section className="panel"><div className="section-title"><div className="settings-title"><span className="service-symbol telegram-symbol"><Icon name="send" /></span>
        <div><h2>{bot.bot ? `@${bot.bot.username}` : t('Telegram bot')}</h2><p>{t('Photos and videos from Telegram, turned into posts.')}</p></div></div>
        <span className={`secret-state ${bot.connected && bot.enabled ? 'set' : ''}`}>{!bot.enabled ? t('Paused') : bot.connected ? t('Connected') : t('Not connected')}</span></div>
        <p id="bot-status" className="field-hint" role="status">{botStatusText(bot)}</p>
        {bot.last_error && <p className="form-error" dir="auto">{t('Telegram’s last delivery error ({date}): {error}', { date: formatDate(bot.last_error_at), error: bot.last_error })}</p>}
        {Boolean(bot.pending_updates) && <p className="field-hint">{t('{count} messages are waiting to be delivered.', { count: number(bot.pending_updates ?? 0) })}</p>}
        <div className="bot-row">
          <button type="button" className="btn secondary" data-action="bot-connect" disabled={off || !bot.token_set} onClick={() => void act('connect')}><Icon name="refresh" /> {t('Reconnect')}</button>
          <button type="button" className="btn secondary" data-action="bot-reload" disabled={off} onClick={reload}>{t('Check status')}</button></div>
        <div className="bot-switch"><div><strong>{t('Bot is on')}</strong><p className="field-hint">{t('When off, the bot replies that it is paused and changes nothing.')}</p></div>
          <button type="button" className={`switch ${bot.enabled ? 'on' : ''}`} role="switch" aria-checked={bot.enabled} aria-label={t('Bot is on')} data-action="bot-toggle" disabled={off} onClick={() => void act('toggle')}><span></span></button></div>
      </section>
      <section className="panel"><div className="section-title"><div><h2>{t('Who can use the bot')}</h2><p>{t('Only these Telegram accounts can talk to the bot, in private chats.')}</p></div></div>
        <label htmlFor="bot-users">{t('Telegram user IDs')}</label>
        <input id="bot-users" name="users" inputMode="numeric" dir="ltr" defaultValue={bot.users.join(', ')} placeholder="266148622, 123456789" autoComplete="off" disabled={off} />
        <p className="field-hint">{t('Separate IDs with commas. Someone not on the list who sends /start gets their ID from the bot.')}</p>
        <label htmlFor="bot-model">{t('Bot model')}</label>
        <select id="bot-model" name="model" dir="ltr" defaultValue={bot.model} disabled={off}><option value="">{shared ? t('Same as the studio ({model})', { model: shared }) : t('Same as the studio')}</option>
          {models.map(id => <option key={id} value={id}>{id}</option>)}</select>
        <p className="field-hint">{t('Captions still follow your saved Photo and Video instructions.')} <button type="button" className="text-link" data-action="settings-view" data-view="model" disabled={off} onClick={onModel}>{t('Refresh the model list')} <Icon name="chevron" /></button></p>
      </section>
      <section className="panel"><div className="section-title"><div><h2>{t('Bot keys')}</h2><p>{t('Paste a replacement to change a key. Press Show to see the saved key.')}</p></div></div>
        <KeyField id="bot-token" name="TELEGRAM_BOT_TOKEN" label={t('Bot token')} set={bot.token_set} placeholder={t('Paste a new token from @BotFather')} off={off} />
        <p className="field-hint">{t('A new token is checked with Telegram and connected automatically.')}</p>
        <KeyField id="bot-openai" name="OPENAI_API_KEY" label={t('OpenAI API key for the bot')} set={bot.openai_key_set} placeholder={t('Paste a new OpenAI API key')} off={off} />
        <p className="field-hint">{t('Saving a new OpenAI key in Connections also updates this one.')}</p>
      </section>
      <div id="bot-error" className="form-error" role="alert">{error}</div>
      <div className="settings-save"><span><Icon name="lock" /> {t('Changes apply to the next message.')}</span><button type="submit" className="btn primary" disabled={off}><Icon name="check" /> {t('Save bot settings')}</button></div></form>
      <aside className="settings-aside"><div className="panel security-note"><span className="lock-tile"><Icon name="lock" /></span><h3>{t('Nothing posts without you.')}</h3>
        <p>{t('The bot suggests a caption and a time. A post is saved, scheduled or published only after you tap Approve in Telegram.')}</p>
        <p>{t('Keys are saved as plain text on your own server. Press Show to see one.')}</p></div>
        <div className="plain-note"><Icon name="info" /> {t('Telegram lets bots download files up to 20 MB. Upload larger videos here in Create a post.')}</div></aside></div>
  );
}

/** Settings → Telegram bot. In the demo it only explains the bot; nothing is loaded. */
export function TelegramPage({ bot, error, busy, setBusy, setBot, reload, onModel }: {
  bot: BotStatus | null; error: string; busy: boolean; setBusy: (busy: boolean) => void; setBot: (bot: BotStatus) => void; reload: () => void; onModel: () => void;
}): ReactElement {
  const { demo } = useStudio();
  if (demo) {
    return <div className="panel security-note"><span className="lock-tile"><Icon name="send" /></span><h3>{t('Telegram bot')}</h3>
      <p>{t('Send photos and videos to a private Telegram bot, chat about the caption, and approve the post with a button. Available after you sign in to your studio.')}</p></div>;
  }
  if (!bot) {
    return <div className="panel"><p id="bot-status" role="status">{error || t('Loading the bot’s settings…')}</p>
      {error && <button type="button" className="btn secondary" data-action="bot-reload" onClick={reload}><Icon name="refresh" /> {t('Try again')}</button>}</div>;
  }
  return <BotForm key={`${bot.revision}:${bot.enabled}`} bot={bot} busy={busy} setBusy={setBusy} setBot={setBot} reload={reload} onModel={onModel} />;
}
