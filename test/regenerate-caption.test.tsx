// @vitest-environment jsdom
import { cleanup, fireEvent, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { demoCommand, demoState } from '../web/lib/demo.ts';
import { Create } from '../web/pages/Create.tsx';
import { StudioContext, type Studio } from '../web/lib/studio.ts';
import { MediaService, Studio as Service, type StudioMedia } from '../lib/studio.ts';
import { MemoryStore } from './memory-store.ts';

beforeEach(() => { window.scrollTo = vi.fn(); });
afterEach(cleanup);

describe('regenerate caption: the server', () => {
  it('sends the hint to the AI prompt and keeps the draft source and type', async () => {
    const prompts: unknown[] = [];
    const calls: unknown[][] = [];
    const media = new MediaService({ timezone: 'Asia/Jerusalem' } as any, undefined, { text: {
      imageText: async (_c: unknown, id: string, name: string, prompt: string | null) => { calls.push([id, name]); prompts.push(prompt); return 'New caption'; },
    } as any });
    const store = new MemoryStore();
    store.state.drafts = [{ id: 'd1', type: 'image', status: 'draft', revision: 1, text: 'Old caption', caption_style: 'funny',
      source: { key: 'file-1', id: 'file-1', name: 'road.jpg', sha256: 'abc' }, preview: 'p' }];
    const app = new Service(store, () => media as unknown as StudioMedia);
    await app.command({ id: 'regen-0001', action: 'regenerate_caption', draft_id: 'd1', revision: 1, hint: 'shorter please' });
    expect(String(prompts[0])).toContain('shorter please');
    expect(String(prompts[0])).toMatch(/Caption style for this draft/);
    expect(calls[0]).toEqual(['file-1', 'road.jpg']);
    const draft = store.state.drafts[0];
    expect(draft).toMatchObject({ type: 'image', text: 'New caption', revision: 2, source: { key: 'file-1', id: 'file-1', name: 'road.jpg' } });
    await expect(app.command({ id: 'regen-0002', action: 'regenerate_caption', draft_id: 'd1', revision: 1 })).rejects.toThrow(/another session/);
  });

  it('keeps the Instagram caption lines for Instagram-only drafts', async () => {
    const prompts: unknown[] = [];
    const media = new MediaService({ timezone: 'Asia/Jerusalem' } as any, undefined, { text: {
      imageText: async (_c: unknown, _id: string, _n: string, prompt: string | null) => { prompts.push(prompt); return 'New caption'; },
    } as any });
    const store = new MemoryStore();
    store.state.post_types = [{ id: 'ig', name: 'IG', format: 'image', prompt: null, source_id: null, targets: ['instagram'],
      instagram_caption: { separate: false, lines: 'IG-LINES-XYZ' }, revision: 0 }] as any;
    store.state.drafts = [{ id: 'd1', type: 'image', status: 'draft', revision: 1, text: 'Old', post_type_id: 'ig', targets: ['instagram'],
      source: { key: 'f', id: 'f', name: 'a.jpg', sha256: 'abc' }, preview: 'p' }];
    const app = new Service(store, () => media as unknown as StudioMedia);
    await app.command({ id: 'regen-0003', action: 'regenerate_caption', draft_id: 'd1', revision: 1 });
    expect(String(prompts[0])).toContain('IG-LINES-XYZ');
  });
});

describe('regenerate caption: the page', () => {
  function setup() {
    const state = demoState();
    const draft = state.drafts.find(d => d.type === 'image' && d.status === 'draft')!;
    const edits: Record<string, any> = {};
    const studio = {
      state, demo: true, patchState: vi.fn(), editNewsPrompts: vi.fn(), takeIntent: () => null, settingsMemory: {}, lock: vi.fn(),
      pending: null, uploading: null, setUploading: vi.fn(), blocked: false, command: vi.fn(async () => {}), toast: vi.fn(), fail: vi.fn(),
      selectedDraft: draft.id, selectDraft: vi.fn(), openDraft: vi.fn(), newPost: vi.fn(), seed: { type: 'image', nonce: 0 }, edits,
      setEdit: vi.fn((id: string, patch: any) => { edits[id] = { ...edits[id], ...patch }; }),
      clearEdit: vi.fn((id: string) => { delete edits[id]; }),
      openModal: vi.fn(), closeModal: vi.fn(), watchVideo: vi.fn(), sync: vi.fn(async () => {}),
    } as unknown as Studio;
    return { studio, draft };
  }

  it('sends the hint with this draft, then undo brings the old caption back', () => {
    const { studio, draft } = setup();
    const view = render(<StudioContext.Provider value={studio}><Create /></StudioContext.Provider>);
    fireEvent.change(view.container.querySelector('#regenerate-hint')!, { target: { value: 'more formal' } });
    fireEvent.click(view.container.querySelector('[data-action="regenerate-caption"]')!);
    expect(studio.command).toHaveBeenCalledWith(
      { action: 'regenerate_caption', draft_id: draft.id, revision: draft.revision, hint: 'more formal' }, expect.any(String), expect.any(String));
    // The server replaced the caption; undo puts the old one back as an edit.
    view.rerender(<StudioContext.Provider value={{ ...studio }}><Create /></StudioContext.Provider>);
    fireEvent.click(view.container.querySelector('[data-action="undo-regenerate"]')!);
    expect(studio.setEdit).toHaveBeenCalledWith(draft.id, expect.objectContaining({ text: draft.text }));
    expect(view.container.querySelector('[data-action="undo-regenerate"]')).toBeNull();
  });

  it('works in demo mode and keeps the draft type', () => {
    const state = demoState();
    const draft = state.drafts.find(d => d.type === 'question')!;
    const before = draft.text;
    demoCommand(state, { id: 'x', action: 'regenerate_caption', draft_id: draft.id, revision: draft.revision, hint: 'shorter' });
    expect(draft.type).toBe('question');
    expect(draft.text).not.toBe(before);
    expect(draft.text).toContain('shorter');
  });
});
