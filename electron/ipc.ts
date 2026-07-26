/**
 * The IPC contract, shared by the main process and the renderer.
 *
 * The renderer imports these as types only; `window.ve` (see preload.ts) is the
 * single surface between the UI and the filesystem.
 */
import type { Scales } from '../src/core/tw/scales.js';
import type { Span } from '../src/core/types.js';
import type { ProjectInfo } from './project.js';
import type { PageSnapshot } from './session.js';

export type { PageSnapshot } from './session.js';
export type { PageEntry, ProjectInfo } from './project.js';

export interface ProjectState {
  info: ProjectInfo;
  /** Origin of the preview server, e.g. http://127.0.0.1:53421 */
  origin: string;
  scales: Scales;
}

export interface EditResult {
  changed: boolean;
  snapshot: PageSnapshot;
}

export interface VeApi {
  /** Open the folder picker. Resolves to null when the user cancels. */
  pickProject(): Promise<ProjectState | null>;
  /** Open a folder by path (used by "Open the sample project"). */
  openProject(dir: string): Promise<ProjectState>;
  /** The sample site that ships with the app. */
  openSample(): Promise<ProjectState>;
  snapshot(path: string, force?: boolean): Promise<PageSnapshot>;
  /** §3 — the one write path. */
  setClass(path: string, veId: number, newClassString: string): Promise<EditResult>;
  /** §3 — structural edits by span (wired for M5/M8; unused by the UI today). */
  setSource(path: string, span: Span, text: string): Promise<EditResult>;
  previewUrl(page: string, mode: 'view' | 'edit'): Promise<string>;
}

export const CHANNELS = {
  pickProject: 've:pickProject',
  openProject: 've:openProject',
  openSample: 've:openSample',
  snapshot: 've:snapshot',
  setClass: 've:setClass',
  setSource: 've:setSource',
  previewUrl: 've:previewUrl',
} as const;
