import { createContext, useContext } from 'react';
import type { ReactNode } from 'react';
import type { ModelEdit } from '../pages/SettingsModel.js';
import type { NewsStage, PromptEdits } from '../pages/SettingsPrompts.js';
import type { Draft, Network, State } from '../../../shared/state.js';

export interface Pending {
  id: string; action: string; label: string; success: string; started: number;
  phase: 'sending' | 'queued' | 'running'; draftId?: string; openResult: boolean;
  /** What a save belongs to: a prompt key, a post type id or 'model'. Settings drops its unsaved edit when the save works. */
  scope?: string | null;
}

/** What Settings should show when it opens (from "Edit news prompts" on the Create page). */
export interface SettingsIntent { view: 'prompts'; format: 'news'; stage: 'news_selection' }

/** What Settings remembers while you visit other pages (cleared when the studio locks). */
export interface SettingsMemory {
  view?: 'connections' | 'prompts' | 'model' | 'telegram';
  promptEdits?: PromptEdits; promptType?: string | null; newsStage?: NewsStage; modelEdit?: ModelEdit | null;
}

export interface UploadJob { controller: AbortController; progress: number; replace?: boolean }

/** Unsaved changes to one draft. `revision` is the draft revision the edit started from. */
export interface DraftEdit { text?: string; targets?: Network[]; instagramText?: string; revision?: number }

export interface ModalContent { title: string; description: string; body: ReactNode }

export interface Studio {
  state: State;
  /** Demo mode: sample content, nothing leaves the browser. */
  demo: boolean;
  /** Demo only: change the sample state (the real state is always read from the server). */
  patchState(change: (state: State) => State): void;
  /** Lock the studio (or leave the demo). */
  lock(): void;
  /** Open Settings on the news selection prompt. */
  editNewsPrompts(): void;
  /** Settings reads (and clears) this when it opens. */
  takeIntent(): SettingsIntent | null;
  /** Settings keeps its tab and unsaved edits here, so they survive a visit to another page. */
  settingsMemory: SettingsMemory;
  pending: Pending | null;
  uploading: UploadJob | null;
  setUploading(job: UploadJob | null): void;
  /** A request or an upload is running, so buttons stay off. */
  blocked: boolean;
  command(payload: Record<string, unknown>, label: string, success: string): Promise<void>;
  toast(message: string, error?: boolean): void;
  selectedDraft: string | null;
  selectDraft(id: string | null): void;
  openDraft(id: string): void;
  /** Open an empty Create page for this format. `nonce` changes on every call. */
  newPost(type?: string): void;
  seed: { type: string; nonce: number };
  edits: Record<string, DraftEdit>;
  setEdit(id: string, patch: Partial<DraftEdit>): void;
  clearEdit(id: string): void;
  openModal(content: ModalContent): void;
  closeModal(): void;
  watchVideo(draft: Draft): void;
  /** Read the state from the server now. */
  sync(): Promise<void>;
}

export const StudioContext = createContext<Studio | null>(null);

export function useStudio(): Studio {
  const studio = useContext(StudioContext);
  if (!studio) throw new Error('useStudio needs a StudioContext');
  return studio;
}
