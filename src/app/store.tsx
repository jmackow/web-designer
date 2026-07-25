/**
 * App state. One open project, one page, one selection — shared by the preview,
 * the layers tree and the inspector so selection is bidirectional everywhere.
 *
 * Every mutation of the user's files goes through `applyClassString`, which
 * calls the main process, which calls `applyClassEdit` (§3).
 */
import * as React from 'react';
import type { PageSnapshot, ProjectState } from '../../electron/ipc.js';
import { defaultScales, type Scales } from '../core/tw/scales.js';
import type { VeElement } from '../core/types.js';

export type PreviewMode = 'edit' | 'view';

export interface AppState {
  project: ProjectState | null;
  scales: Scales;
  pagePath: string | null;
  snapshot: PageSnapshot | null;
  mode: PreviewMode;
  selection: number[];
  hover: number | null;
  /** Elements queued for the AI panel (M5). */
  aiContext: number[];
  /** Bumped after every write so the preview iframe reloads. */
  reloadKey: number;
  scroll: { x: number; y: number };
  busy: boolean;
  error: string | null;
}

const initialState: AppState = {
  project: null,
  scales: defaultScales(),
  pagePath: null,
  snapshot: null,
  mode: 'edit',
  selection: [],
  hover: null,
  aiContext: [],
  reloadKey: 0,
  scroll: { x: 0, y: 0 },
  busy: false,
  error: null,
};

type Action =
  | { type: 'project'; project: ProjectState }
  | { type: 'page'; path: string; snapshot: PageSnapshot }
  | { type: 'snapshot'; snapshot: PageSnapshot; reload: boolean }
  | { type: 'mode'; mode: PreviewMode }
  | { type: 'select'; veIds: number[] }
  | { type: 'hover'; veId: number | null }
  | { type: 'aiContext'; veIds: number[] }
  | { type: 'scroll'; x: number; y: number }
  | { type: 'busy'; busy: boolean }
  | { type: 'error'; error: string | null };

function reducer(state: AppState, action: Action): AppState {
  switch (action.type) {
    case 'project':
      return {
        ...state,
        project: action.project,
        scales: action.project.scales,
        selection: [],
        aiContext: [],
        error: null,
      };
    case 'page':
      return {
        ...state,
        pagePath: action.path,
        snapshot: action.snapshot,
        selection: [],
        hover: null,
        scroll: { x: 0, y: 0 },
        reloadKey: state.reloadKey + 1,
      };
    case 'snapshot':
      return {
        ...state,
        snapshot: action.snapshot,
        reloadKey: action.reload ? state.reloadKey + 1 : state.reloadKey,
      };
    case 'mode':
      return { ...state, mode: action.mode };
    case 'select':
      return { ...state, selection: action.veIds };
    case 'hover':
      return { ...state, hover: action.veId };
    case 'aiContext':
      return { ...state, aiContext: action.veIds };
    case 'scroll':
      return { ...state, scroll: { x: action.x, y: action.y } };
    case 'busy':
      return { ...state, busy: action.busy };
    case 'error':
      return { ...state, error: action.error };
  }
}

export interface AppActions {
  pickProject(): Promise<void>;
  openSample(): Promise<void>;
  openPage(path: string): Promise<void>;
  setMode(mode: PreviewMode): void;
  select(veIds: number[]): void;
  toggleSelect(veId: number, additive: boolean): void;
  setHover(veId: number | null): void;
  addToAiContext(veId: number): void;
  removeFromAiContext(veId: number): void;
  setScroll(x: number, y: number): void;
  /** §3 — write a new class string for an element. The one write path. */
  applyClassString(veId: number, newClassString: string): Promise<void>;
  dismissError(): void;
}

const StateContext = React.createContext<AppState>(initialState);
const ActionsContext = React.createContext<AppActions | null>(null);

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [state, dispatch] = React.useReducer(reducer, initialState);
  // Actions are created once; this ref gives them the latest state without
  // making every callback identity churn on each render.
  const stateRef = React.useRef(state);
  React.useEffect(() => {
    stateRef.current = state;
  }, [state]);

  const actions = React.useMemo<AppActions>(() => {
    const fail = (error: unknown) => dispatch({ type: 'error', error: String(error) });

    const loadProject = async (project: ProjectState | null) => {
      if (!project) return;
      dispatch({ type: 'project', project });
      const first = project.info.pages[0];
      if (!first) return;
      const snapshot = await window.ve.snapshot(first.path);
      dispatch({ type: 'page', path: first.path, snapshot });
    };

    return {
      async pickProject() {
        try {
          dispatch({ type: 'busy', busy: true });
          await loadProject(await window.ve.pickProject());
        } catch (error) {
          fail(error);
        } finally {
          dispatch({ type: 'busy', busy: false });
        }
      },

      async openSample() {
        try {
          dispatch({ type: 'busy', busy: true });
          await loadProject(await window.ve.openSample());
        } catch (error) {
          fail(error);
        } finally {
          dispatch({ type: 'busy', busy: false });
        }
      },

      async openPage(path) {
        try {
          const snapshot = await window.ve.snapshot(path, true);
          dispatch({ type: 'page', path, snapshot });
        } catch (error) {
          fail(error);
        }
      },

      setMode(mode) {
        dispatch({ type: 'mode', mode });
      },

      select(veIds) {
        dispatch({ type: 'select', veIds });
      },

      toggleSelect(veId, additive) {
        const current = stateRef.current.selection;
        if (!additive) {
          dispatch({ type: 'select', veIds: [veId] });
          return;
        }
        dispatch({
          type: 'select',
          veIds: current.includes(veId) ? current.filter((id) => id !== veId) : [...current, veId],
        });
      },

      setHover(veId) {
        dispatch({ type: 'hover', veId });
      },

      addToAiContext(veId) {
        const current = stateRef.current.aiContext;
        if (current.includes(veId)) return;
        dispatch({ type: 'aiContext', veIds: [...current, veId] });
      },

      removeFromAiContext(veId) {
        dispatch({
          type: 'aiContext',
          veIds: stateRef.current.aiContext.filter((id) => id !== veId),
        });
      },

      setScroll(x, y) {
        dispatch({ type: 'scroll', x, y });
      },

      async applyClassString(veId, newClassString) {
        const path = stateRef.current.pagePath;
        if (!path) return;
        try {
          const result = await window.ve.setClass(path, veId, newClassString);
          dispatch({ type: 'snapshot', snapshot: result.snapshot, reload: result.changed });
        } catch (error) {
          fail(error);
        }
      },

      dismissError() {
        dispatch({ type: 'error', error: null });
      },
    };
  }, []);

  return (
    <StateContext.Provider value={state}>
      <ActionsContext.Provider value={actions}>{children}</ActionsContext.Provider>
    </StateContext.Provider>
  );
}

export function useApp(): AppState {
  return React.useContext(StateContext);
}

export function useActions(): AppActions {
  const actions = React.useContext(ActionsContext);
  if (!actions) throw new Error('useActions must be used inside <AppProvider>');
  return actions;
}

/** The selected element, when exactly one is selected. */
export function useSelectedElement(): VeElement | null {
  const { snapshot, selection } = useApp();
  if (!snapshot || selection.length !== 1) return null;
  return snapshot.elements[selection[0]] ?? null;
}

export function elementOf(snapshot: PageSnapshot | null, veId: number): VeElement | null {
  return snapshot?.elements[veId] ?? null;
}

/** The element's class string exactly as it is in the file right now. */
export function classStringOf(snapshot: PageSnapshot | null, veId: number): string {
  return elementOf(snapshot, veId)?.classAttr?.raw ?? '';
}
