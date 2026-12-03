import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react';
import type { ReactElement } from 'react';
import { emptyState } from '../../shared/state.js';
import type { Draft, State } from '../../shared/state.js';
import { ActivityPage } from './pages/ActivityPage.js';
import { connect, disconnect, dispatch, readState } from './api.js';
import { Create, publishOutcome, uploadedMedia } from './pages/Create.js';
import { demoCommand, demoState } from './lib/demo.js';
import { SchedulePage } from './pages/SchedulePage.js';
import { Settings } from './pages/Settings.js';
import { Icon } from './components/icons.js';
import { applyLocale, setLocale, sourceMessage, t } from './i18n/i18n.js';
import type { Language } from './i18n/i18n.js';
import { Layout, PAGES } from './components/Layout.js';
import type { Page } from './components/Layout.js';
import { Login } from './pages/Login.js';
import { Overview } from './pages/Overview.js';
import { StudioContext } from './lib/studio.js';
import type { DraftEdit, SettingsMemory, ModalContent, Pending, SettingsIntent, Studio, UploadJob } from './lib/studio.js';
import { downloadUpload } from './lib/uploads.js';
import { sourceUrl } from './lib/utils.js';

/** What a save belongs to, so Settings can drop its unsaved edit once the save works. */
const scopeOf = (payload: Record<string, unknown>): string | null => {
  const text = (value: unknown) => typeof value === 'string' ? value : null;
  return payload.action === 'save_prompt' ? text(payload.type) : payload.action === 'save_post_type' || payload.action === 'delete_post_type' ? text(payload.post_type_id) : null;
};

const readRoute = (): Page => {
  const hash = location.hash.slice(1);
  return (PAGES as readonly string[]).includes(hash) ? hash as Page : 'overview';
};

function Dialog({ modal, onClose }: { modal: ModalContent; onClose: () => void }): ReactElement {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (typeof el.showModal === 'function') el.showModal(); else el.setAttribute('open', '');
    const cancel = (event: Event) => { event.preventDefault(); onClose(); };
    el.addEventListener('cancel', cancel);
    return () => el.removeEventListener('cancel', cancel);
  }, [onClose]);
  return (
    <dialog id="studio-dialog" ref={ref}>
      <div className="modal-heading"><div><h2>{modal.title}</h2><p>{modal.description}</p></div>
        <button className="icon-btn" data-action="close-modal" aria-label={t('Close dialog')} onClick={onClose}><Icon name="close" /></button></div>
      {modal.body}
    </dialog>
  );
}

export function App(): ReactElement {
  const [, rerender] = useReducer((n: number) => n + 1, 0);
  const [signedIn, setSignedIn] = useState(false);
  const [demo, setDemo] = useState(false);
  const [state, setState] = useState<State>(() => emptyState());
  const [page, setPage] = useState<Page>(readRoute);
  const [pending, setPendingState] = useState<Pending | null>(null);
  const [uploading, setUploadingState] = useState<UploadJob | null>(null);
  const [selectedDraft, selectDraft] = useState<string | null>(null);
  const [edits, setEdits] = useState<Record<string, DraftEdit>>({});
  const [modal, setModal] = useState<ModalContent | null>(null);
  const [seed, setSeed] = useState({ type: 'image', nonce: 0 });
  const [toastState, setToastState] = useState<{ message: string; error: boolean } | null>(null);

  const pendingRef = useRef<Pending | null>(null);
  const uploadingRef = useRef<UploadJob | null>(null);
  const signedInRef = useRef(false);
  const demoRef = useRef(false);
  const stateRef = useRef(state);
  stateRef.current = state;
  const intent = useRef<SettingsIntent | null>(null);
  const settingsMemory = useRef<SettingsMemory>({});
  const polling = useRef(false);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const mediaRequest = useRef<AbortController | null>(null);

  const setPending = (value: Pending | null) => { pendingRef.current = value; setPendingState(value); };
  const setUploading = useCallback((job: UploadJob | null) => { uploadingRef.current = job; setUploadingState(job); }, []);
  const toast = useCallback((message: string, error = false) => {
    setToastState({ message, error });
    clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToastState(null), 6500);
  }, []);
  const closeModal = useCallback(() => { mediaRequest.current?.abort(); mediaRequest.current = null; setModal(null); }, []);
  const openModal = useCallback((content: ModalContent) => { mediaRequest.current?.abort(); setModal(content); }, []);

  useEffect(() => { applyLocale(); });
  useEffect(() => {
    const onHash = () => setPage(readRoute());
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  function lock() {
    uploadingRef.current?.controller.abort();
    for (const url of uploadedMedia.values()) URL.revokeObjectURL(url);
    uploadedMedia.clear();
    disconnect();
    settingsMemory.current = {};
    signedInRef.current = false; demoRef.current = false;
    setSignedIn(false); setDemo(false); setModal(null); setPending(null); setUploading(null);
    setState(emptyState()); setEdits({}); selectDraft(null);
    window.scrollTo?.(0, 0);
  }
  useEffect(() => {
    const onLocked = () => lock();
    window.addEventListener('studio-locked', onLocked);
    return () => window.removeEventListener('studio-locked', onLocked);
  });

  const sync = useCallback(async () => {
    if (!signedInRef.current || demoRef.current || polling.current) return;
    polling.current = true;
    try {
      const next = await readState();
      setState(next);
      const p = pendingRef.current;
      const op = p ? next.operations.find(x => x.id === p.id) : undefined;
      if (p && op?.status === 'running' && p.phase !== 'running') setPending({ ...p, phase: 'running' });
      if (p && op && ['complete', 'failed'].includes(op.status)) {
        setPending(null);
        if (op.status === 'failed') toast(op.error ?? '', true);
        else finished(p, next, typeof op.result === 'string' ? op.result : null);
      }
    } catch (error) { toast((error as Error).message, true); }
    finally { polling.current = false; }
  }, [toast]); // eslint-disable-line react-hooks/exhaustive-deps

  /** A command worked: show the draft it made and say so. The demo says it is only a demo. */
  function finished(p: Pending, next: State, result: string | null) {
    if (result && next.drafts.some(d => d.id === result)) {
      selectDraft(result);
      setEdits(prev => { const { [result]: _gone, ...rest } = prev; return rest; });
      if (p.openResult) location.hash = 'create';
    }
    const outcome = p.action === 'publish' ? publishOutcome(next.drafts.find(d => d.id === (result || p.draftId))) : null;
    const message = outcome ? outcome[0] : p.success;
    toast(demoRef.current ? t('{message} (demo only)', { message: t(sourceMessage(message)) }) : message, outcome?.[1]);
  }

  useEffect(() => {
    if (!signedIn || demo) return;
    const timer = setInterval(() => void sync(), 8000);
    return () => clearInterval(timer);
  }, [signedIn, demo, sync]);

  const command = useCallback(async (payload: Record<string, unknown>, label: string, success: string) => {
    if (pendingRef.current || uploadingRef.current) { toast(t('Let the current request finish first.')); return; }
    const id = crypto.randomUUID();
    setPending({ id, action: String(payload.action), label: sourceMessage(label), success: sourceMessage(success), started: Date.now(), phase: 'sending',
      openResult: payload.action === 'recover_missed', scope: scopeOf(payload), ...(typeof payload.draft_id === 'string' ? { draftId: payload.draft_id } : {}) });
    try {
      if (demoRef.current) {
        await new Promise(resolve => setTimeout(resolve, 450));
        const p = pendingRef.current as Pending | null;
        if (!signedInRef.current || !demoRef.current || p?.id !== id) return;
        const next = structuredClone(stateRef.current);
        const result = demoCommand(next, { ...payload, id, action: String(payload.action) }) ?? null;
        setState(next);
        setPending(null);
        finished(p, next, result);
        return;
      }
      await dispatch({ ...payload, id });
      if (!signedInRef.current || (pendingRef.current as Pending | null)?.id !== id) return;
      const now = pendingRef.current as Pending | null;
      if (now?.phase === 'sending') setPending({ ...now, phase: 'queued' });
      await sync();
    } catch (error) { setPending(null); toast((error as Error).message, true); }
  }, [sync, toast]);

  async function login(password: string) {
    await connect(password);
    try { setState(await readState()); }
    catch (error) { disconnect(); throw error; }
    signedInRef.current = true;
    setSignedIn(true);
  }

  /** Look around with sample content. Nothing leaves the browser. */
  function startDemo() {
    disconnect();
    signedInRef.current = true; demoRef.current = true;
    setState(demoState()); setDemo(true); setSignedIn(true); selectDraft(null);
    setSeed(prev => ({ type: 'image', nonce: prev.nonce + 1 }));
    if (location.hash === '#overview') setPage('overview'); else location.hash = 'overview';
  }

  function changeLanguage(code: Language) { setLocale(code); applyLocale(); rerender(); }

  function watchVideo(draft: Draft) {
    const source = draft.source;
    const show = (url: string) => openModal({ title: t('Your uploaded video'), description: t('Review the original video attached to this post.'),
      body: <><video className="uploaded-player" src={url} controls playsInline preload="metadata"></video>
        <a className="text-link" href={url} download={source.name}>{t('Download video if playback is unavailable')}</a></> });
    if (source.upload_id) {
      const cached = uploadedMedia.get(source.upload_id);
      if (cached) { show(cached); return; }
      openModal({ title: t('Your uploaded video'), description: t('Loading your private video…'), body: <p role="status">{t('Downloading the saved video for playback.')}</p> });
      const request = new AbortController();
      mediaRequest.current = request;
      downloadUpload(source as Required<Pick<typeof source, 'upload_id' | 'name' | 'sha256' | 'size' | 'mime' | 'parts'>>, request.signal).then(blob => {
        if (mediaRequest.current !== request || !signedInRef.current) return;
        const url = URL.createObjectURL(blob);
        uploadedMedia.set(source.upload_id!, url); show(url);
      }, (error: Error) => {
        if (mediaRequest.current === request && signedInRef.current) openModal({ title: t('Video unavailable'), description: error.message, body: null });
      });
      return;
    }
    const id = source.id ?? '';
    if (/^[\w-]+$/.test(id) && sourceUrl(source.url))
      openModal({ title: t('Your selected video'), description: t('Playback uses your Google Drive access.'),
        body: <iframe className="drive-player" src={`https://drive.google.com/file/d/${id}/preview`} title={t('Selected video from Google Drive')} allow="fullscreen" referrerPolicy="no-referrer"></iframe> });
  }

  const studio: Studio = useMemo(() => ({
    state, pending, uploading, setUploading, blocked: Boolean(pending || uploading), command, toast,
    selectedDraft, selectDraft,
    openDraft: id => { selectDraft(id); location.hash = 'create'; },
    newPost: type => { selectDraft(null); setSeed(prev => ({ type: type || 'image', nonce: prev.nonce + 1 })); location.hash = 'create'; },
    seed, edits,
    setEdit: (id, patch) => setEdits(prev => ({ ...prev, [id]: { ...prev[id], ...patch } })),
    clearEdit: id => setEdits(prev => { const { [id]: _gone, ...rest } = prev; return rest; }),
    openModal, closeModal, watchVideo, sync,
    demo, patchState: change => setState(change), lock,
    editNewsPrompts: () => { intent.current = { view: 'prompts', format: 'news', stage: 'news_selection' }; location.hash = 'settings'; },
    settingsMemory: settingsMemory.current,
    takeIntent: () => { const taken = intent.current; intent.current = null; return taken; },
  }), [state, demo, pending, uploading, setUploading, command, toast, selectedDraft, seed, edits, openModal, closeModal, sync]); // eslint-disable-line react-hooks/exhaustive-deps

  const toastText = toastState ? t(sourceMessage(toastState.message)) : '';
  return (
    <>
      {signedIn ? (
        <StudioContext.Provider value={studio}>
          <Layout page={page} pending={pending} demo={demo} onLanguage={changeLanguage} onLock={lock}>
            {page === 'overview' && <Overview />}
            {page === 'create' && <Create />}
            {page === 'schedule' && <SchedulePage />}
            {page === 'activity' && <ActivityPage />}
            {page === 'settings' && <Settings />}
          </Layout>
          {modal && <Dialog modal={modal} onClose={closeModal} />}
        </StudioContext.Provider>
      ) : <Login onSubmit={login} onDemo={startDemo} onLanguage={changeLanguage} />}
      <div id="toast" role="status" aria-live="polite" className={toastState ? `visible ${toastState.error ? 'error' : ''}` : ''}>{toastText}</div>
    </>
  );
}
