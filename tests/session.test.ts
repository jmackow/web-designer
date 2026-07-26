/**
 * M1/M2 plumbing, exercised without Electron: open a real folder, serve it,
 * fetch both preview modes over HTTP, and write an edit through to disk.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { cp, mkdtemp, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { previewUrl, startPreviewServer, type PreviewServer } from '../electron/preview-server.js';
import { ProjectSession } from '../electron/session.js';
import { scanProject } from '../electron/project.js';
import { setSlotValue } from '../src/core/tw/model.js';
import { expectSingleTokenDiff } from './helpers/diff.js';

let dir: string;
let session: ProjectSession;
let server: PreviewServer;
let original: string;

beforeAll(async () => {
  dir = await mkdtemp(join(tmpdir(), 've-test-'));
  await cp(join(import.meta.dirname, '..', 'examples', 'sample-site'), dir, { recursive: true });
  session = await ProjectSession.open(dir);
  server = await startPreviewServer(session);
  original = await readFile(join(dir, 'index.html'), 'utf8');
});

afterAll(async () => {
  await server?.close();
});

describe('scanProject', () => {
  it('lists the pages with index first, and the stylesheets', async () => {
    const info = await scanProject(dir);
    expect(info.pages.map((p) => p.path)).toEqual(['index.html', 'about.html']);
    expect(info.stylesheets).toEqual(['styles.css']);
  });

  it('refuses paths that escape the project', async () => {
    await expect(session.load('../../etc/passwd')).rejects.toThrow(/escapes the project/);
  });
});

describe('preview server', () => {
  it('serves the raw file in view mode, byte for byte', async () => {
    const response = await fetch(previewUrl(server.origin, 'index.html', 'view'));
    expect(response.status).toBe(200);
    expect(await response.text()).toBe(original);
  });

  it('serves the annotated copy in edit mode', async () => {
    const response = await fetch(previewUrl(server.origin, 'index.html', 'edit'));
    const html = await response.text();
    expect(html).toContain('data-ve-id="');
    expect(html).toContain('__veOverlayInstalled');
    // …and the file on disk is untouched by having been annotated.
    expect(await readFile(join(dir, 'index.html'), 'utf8')).toBe(original);
  });

  it('serves project assets', async () => {
    const css = await fetch(`${server.origin}/styles.css`);
    expect(css.status).toBe(200);
    expect(await css.text()).toContain('--brand');
    expect((await fetch(`${server.origin}/nope.html`)).status).toBe(404);
  });
});

describe('ProjectSession.setClass', () => {
  it('writes a one-token change through to the file and re-snapshots', async () => {
    const page = await session.load('index.html');
    const header = page.elements.find((el) => el.tagName === 'header')!;
    const next = setSlotValue(header.classAttr!.raw, 'paddingY', '', '8', session.getScales());

    const result = await session.setClass('index.html', header.veId, next);

    expect(result.changed).toBe(true);
    const onDisk = await readFile(join(dir, 'index.html'), 'utf8');
    expectSingleTokenDiff(original, onDisk, 'py-4', 'py-8');
    expect(result.snapshot.source).toBe(onDisk);
    expect(result.snapshot.layers.length).toBeGreaterThan(0);
  });

  it('serves the edited file immediately afterwards', async () => {
    const response = await fetch(previewUrl(server.origin, 'index.html', 'view'));
    expect(await response.text()).toContain('py-8');
  });

  it('reports no change when the class string is identical', async () => {
    const page = await session.load('index.html');
    const header = page.elements.find((el) => el.tagName === 'header')!;
    const before = await readFile(join(dir, 'index.html'), 'utf8');

    const result = await session.setClass('index.html', header.veId, header.classAttr!.raw);

    expect(result.changed).toBe(false);
    expect(await readFile(join(dir, 'index.html'), 'utf8')).toBe(before);
  });

  it('puts it back exactly as it was', async () => {
    const page = await session.load('index.html');
    const header = page.elements.find((el) => el.tagName === 'header')!;
    const restored = setSlotValue(header.classAttr!.raw, 'paddingY', '', '4', session.getScales());

    await session.setClass('index.html', header.veId, restored);

    expect(await readFile(join(dir, 'index.html'), 'utf8')).toBe(original);
  });
});
