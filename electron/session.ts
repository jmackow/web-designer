/**
 * The main process's view of the open project: parsed pages, the theme scales
 * read from the project's own CSS, and the one write path onto disk.
 *
 * The renderer never writes a file itself. It sends `{ veId, newClassString }`
 * and this calls `applyClassEdit` (§3) — the same function the AI tools will
 * call in M5.
 */
import { applyClassEdit, applySourceEdit } from '../src/core/edit.js';
import { annotatePage } from '../src/core/annotate.js';
import { buildLayerTree } from '../src/core/layers.js';
import { parsePage } from '../src/core/source-map.js';
import { defaultScales, type Scales } from '../src/core/tw/scales.js';
import { scalesFromStylesheets } from '../src/core/tw/theme.js';
import type { LayerNode, PageModel, Span, VeElement } from '../src/core/types.js';
import { readProjectFile, scanProject, writeProjectFile, type ProjectInfo } from './project.js';

/** What the renderer gets: everything it needs, all structured-cloneable. */
export interface PageSnapshot {
  path: string;
  source: string;
  elements: VeElement[];
  layers: LayerNode[];
}

function snapshot(path: string, page: PageModel): PageSnapshot {
  return {
    path,
    source: page.source,
    elements: page.elements,
    layers: buildLayerTree(page),
  };
}

export class ProjectSession {
  readonly info: ProjectInfo;
  private readonly pages = new Map<string, PageModel>();
  private scales: Scales = defaultScales();

  private constructor(info: ProjectInfo) {
    this.info = info;
  }

  static async open(dir: string): Promise<ProjectSession> {
    const info = await scanProject(dir);
    const session = new ProjectSession(info);
    await session.refreshScales();
    return session;
  }

  get dir(): string {
    return this.info.dir;
  }

  /** §7 — "read Tailwind's scales from the project config". */
  async refreshScales(): Promise<Scales> {
    const sheets: string[] = [];
    for (const sheet of this.info.stylesheets) {
      try {
        sheets.push(await readProjectFile(this.dir, sheet));
      } catch {
        // A stylesheet we can't read simply contributes nothing.
      }
    }
    this.scales = sheets.length ? scalesFromStylesheets(sheets) : defaultScales();
    return this.scales;
  }

  getScales(): Scales {
    return this.scales;
  }

  /** Parse (and cache) a page. Always reads through to disk on a miss. */
  async load(path: string, force = false): Promise<PageModel> {
    if (!force) {
      const cached = this.pages.get(path);
      if (cached) return cached;
    }
    const source = await readProjectFile(this.dir, path);
    const page = parsePage(source);
    this.pages.set(path, page);
    return page;
  }

  async snapshot(path: string, force = false): Promise<PageSnapshot> {
    return snapshot(path, await this.load(path, force));
  }

  /** Edit-mode HTML: annotated + instrumented, served, never saved. */
  async annotated(path: string): Promise<string> {
    return annotatePage(await this.load(path));
  }

  /**
   * THE write path. Returns the new snapshot so the renderer can re-render the
   * layers tree and inspector from the file that is now on disk.
   */
  async setClass(
    path: string,
    veId: number,
    newClassString: string,
  ): Promise<{ changed: boolean; snapshot: PageSnapshot }> {
    const page = await this.load(path);
    const result = applyClassEdit(page, veId, newClassString);
    if (!result.changed) return { changed: false, snapshot: snapshot(path, page) };

    await writeProjectFile(this.dir, path, result.source);
    this.pages.set(path, result.page);
    return { changed: true, snapshot: snapshot(path, result.page) };
  }

  /**
   * Structural edits by span. Not reachable from the UI yet — this is the seam
   * the AI panel's `editSource` tool (M5) and section insertion (M8) plug into.
   */
  async setSource(
    path: string,
    span: Span,
    text: string,
  ): Promise<{ changed: boolean; snapshot: PageSnapshot }> {
    const page = await this.load(path);
    const result = applySourceEdit(page, span, text);
    if (!result.changed) return { changed: false, snapshot: snapshot(path, page) };

    await writeProjectFile(this.dir, path, result.source);
    this.pages.set(path, result.page);
    return { changed: true, snapshot: snapshot(path, result.page) };
  }
}
