/**
 * End-to-end smoke test: drives the real Electron app with Playwright.
 *
 * This is the check the unit tests can't make — that the window boots, the
 * panels render, and a click in the UI lands on disk as a one-token diff. It
 * found a renderer crash (a Radix `SelectLabel` outside a `SelectGroup`) that
 * typechecking and 115 unit tests all passed straight over.
 *
 *   npm run build && npm run smoke
 *
 * Requirements: a display (on a headless Linux box, prefix with `xvfb-run -a`)
 * and Electron's binary, which `npm install` normally fetches.
 *
 * It drives the bundled `examples/sample-site`, then restores it byte-for-byte.
 * Screenshots land in `tests/e2e/shots/`.
 */
import { _electron as electron } from 'playwright-core';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const SHOTS = join(ROOT, 'tests', 'e2e', 'shots');
const INDEX = join(ROOT, 'examples', 'sample-site', 'index.html');

const results = [];
function check(name, pass, detail = '') {
  results.push({ name, pass });
  console.log(`${pass ? 'PASS' : 'FAIL'}  ${name}${detail ? ` — ${detail}` : ''}`);
}

/** The single contiguous region in which two strings differ. */
function charDiff(before, after) {
  let p = 0;
  const max = Math.min(before.length, after.length);
  while (p < max && before[p] === after[p]) p++;
  let s = 0;
  while (s < max - p && before[before.length - 1 - s] === after[after.length - 1 - s]) s++;
  return { removed: before.slice(p, before.length - s), inserted: after.slice(p, after.length - s) };
}

/** Widen a char diff to token boundaries, as tests/helpers/diff.ts does. */
function tokenDiff(before, after) {
  const BOUNDARY = /[\s"'<>=]/;
  const { removed } = charDiff(before, after);
  let p = 0;
  const max = Math.min(before.length, after.length);
  while (p < max && before[p] === after[p]) p++;
  let s = 0;
  while (s < max - p && before[before.length - 1 - s] === after[after.length - 1 - s]) s++;
  let start = p;
  while (start > 0 && !BOUNDARY.test(before[start - 1])) start--;
  let endBefore = before.length - s;
  let endAfter = after.length - s;
  while (endBefore < before.length && !BOUNDARY.test(before[endBefore])) {
    endBefore++;
    endAfter++;
  }
  return {
    removed: before.slice(start, endBefore),
    inserted: after.slice(start, endAfter),
    rawRemoved: removed,
  };
}

await mkdir(SHOTS, { recursive: true });
const pristine = await readFile(INDEX, 'utf8');

const app = await electron.launch({
  executablePath: join(ROOT, 'node_modules', 'electron', 'dist', 'electron'),
  args: [ROOT, '--no-sandbox', '--disable-gpu'],
  cwd: ROOT,
});

try {
  const page = await app.firstWindow();
  await page.waitForLoadState('domcontentloaded');

  // A blocked Tailwind CDN (offline, or a locked-down network) is not an app error.
  const isNetworkNoise = (text) =>
    /ERR_TUNNEL_CONNECTION_FAILED|Failed to load resource|ERR_NAME_NOT_RESOLVED|ERR_INTERNET_DISCONNECTED/.test(
      text,
    );
  const errors = [];
  page.on('pageerror', (e) => {
    if (!isNetworkNoise(String(e))) errors.push(String(e));
  });
  page.on('console', (m) => {
    if (m.type() === 'error' && !isNetworkNoise(m.text())) errors.push(m.text());
  });

  await page.waitForTimeout(1500);
  await page.screenshot({ path: join(SHOTS, '01-empty.png') });
  check('window opens', (await page.title()) === 'Visual HTML Editor');
  check('empty state renders', await page.getByText('Open the sample project').isVisible());

  await page.getByRole('button', { name: 'Open the sample project' }).click();
  await page.waitForTimeout(3000);
  await page.screenshot({ path: join(SHOTS, '02-project-open.png') });
  check('pages listed', await page.getByRole('button', { name: 'about.html' }).isVisible());

  // --- Edit mode: the served copy is annotated, the file is not ------------
  const preview = page.frames().filter((f) => f !== page.mainFrame())[0];
  const annotated = await preview.locator('[data-ve-id]').count();
  check('edit mode annotates the served copy', annotated > 10, `${annotated} elements`);
  check('overlay installed', await preview.evaluate(() => Boolean(window.__veOverlayInstalled)));
  check('the file itself is untouched', (await readFile(INDEX, 'utf8')) === pristine);

  // --- Selection propagates from the preview -------------------------------
  await preview.locator('header').click();
  await page.waitForTimeout(600);
  await page.screenshot({ path: join(SHOTS, '03-selected.png') });
  const heading = () => page.locator('p.font-mono.text-xs').first().innerText().catch(() => '');
  check('click in the preview fills the inspector', (await heading()).trim().length > 0,
    `inspector shows "${(await heading()).trim()}"`);

  // --- …and from the layers tree -------------------------------------------
  await page.getByRole('tab', { name: 'Layers' }).click();
  await page.waitForTimeout(400);
  const rows = await page.locator('li').count();
  check('layers tree renders', rows > 5, `${rows} rows`);

  await page.locator('button', { hasText: /^header/ }).first().click();
  await page.waitForTimeout(500);
  check('layers click fills the inspector', (await heading()).trim().startsWith('header'));
  check('unknown class shown as a chip',
    await page.getByRole('button', { name: 'site-header', exact: true }).isVisible().catch(() => false));
  await page.screenshot({ path: join(SHOTS, '04-header-selected.png') });

  // --- One control, one token on disk --------------------------------------
  const before = await readFile(INDEX, 'utf8');
  await page.getByRole('combobox').nth(6).click(); // Padding X
  await page.waitForTimeout(300);
  await page.screenshot({ path: join(SHOTS, '05-slot-open.png') });
  await page.getByRole('option', { name: '12', exact: true }).click();
  await page.waitForTimeout(900);
  const after = await readFile(INDEX, 'utf8');

  const diff = tokenDiff(before, after);
  check('the change reached disk', before !== after);
  check('it was a one-token swap', diff.removed === 'px-6' && diff.inserted === 'px-12',
    `${diff.removed} -> ${diff.inserted} (raw: "${diff.rawRemoved}")`);
  const changedLines = before.split('\n').filter((l, i) => l !== after.split('\n')[i]).length;
  check('one line changed', changedLines === 1, `${changedLines} line(s)`);
  check('class order preserved',
    after.includes('site-header  px-12 border-b flex border-slate-200 items-center justify-between py-4'));
  check('comments preserved',
    (after.match(/<!--[\s\S]*?-->/g) || []).length === (pristine.match(/<!--[\s\S]*?-->/g) || []).length);
  check('unknown project class survived', after.includes('site-header'));
  await page.screenshot({ path: join(SHOTS, '06-after-edit.png') });

  // --- View mode serves the raw file ---------------------------------------
  await page.getByRole('tab', { name: 'View' }).click();
  await page.waitForTimeout(1800);
  await page.screenshot({ path: join(SHOTS, '07-view-mode.png') });
  const viewFrame = page.frames().filter((f) => f !== page.mainFrame())[0];
  const rawAnnotations = await viewFrame.locator('[data-ve-id]').count().catch(() => -1);
  check('view mode serves the raw file', rawAnnotations === 0, `${rawAnnotations} annotations`);

  check('no uncaught renderer errors', errors.length === 0, errors.slice(0, 3).join(' | '));
} finally {
  await app.close();
  // Put the sample back exactly as it was.
  await writeFile(INDEX, pristine, 'utf8');
}

const failed = results.filter((r) => !r.pass).length;
console.log(`\n${results.length - failed}/${results.length} checks passed`);
process.exit(failed ? 1 : 0);
