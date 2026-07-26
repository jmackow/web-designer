# Visual HTML Editor

A local, AI-assisted visual editor for hand-written HTML/Tailwind websites — "Framer, but the files
stay plain HTML/CSS". Open a folder of `.html` files and it becomes a project: no manifest, no build
step, no lock-in. The centre pane is a live preview you can click around in (Edit mode) or use as
the real site (View mode); the right pane turns the selected element's `class` attribute into
Tailwind slots. The governing rule is that **the files on disk are the source of truth and the
editor is a lens over them**: every change is a minimal, surgical text edit to the source, so
formatting, comments and class order survive untouched, and classes the editor doesn't recognise
are shown faithfully rather than dropped. The full specification is in [`BUILD.md`](BUILD.md);
what is built so far, and what isn't, is in [`NOTES.md`](NOTES.md).

## Run it

```bash
npm install
npm run dev
```

The Electron window opens; click **Open the sample project** (or **Open folder…** and pick any
folder of HTML files). The sample lives in [`examples/sample-site/`](examples/sample-site) and is
deliberately messy — odd class order, comments, multi-line class attributes and non-Tailwind
project classes — so you can watch them survive editing.

## Verify it

```bash
npm run build      # typecheck + renderer bundle + Electron bundles
npm test           # 115 Vitest cases
npm run lint
npm run verify     # all three
npm run smoke      # end-to-end: drives the real Electron window and checks the file on disk
```

`npm run smoke` needs a display and a built app (`npm run build` first); on a headless Linux box use
`xvfb-run -a npm run smoke`. It opens the sample, edits it through the UI, asserts the change landed
as a one-token diff, and restores the file.

The test suite is the proof that edits are surgical: it drives the source-mapping engine and the
inspector's class logic over fixture files and asserts that each change lands on disk as a
one-token diff, with everything else byte-identical.

## What's in the box

| Milestone | State |
| --- | --- |
| M1 — open a folder, list pages, preview (View + Edit) | done |
| M2 — source-mapping engine + surgical class write-back | done, unit-tested |
| M3 — layers tree + bidirectional selection | done |
| M4 — inspector (slots, variants, custom values, unknown classes) | done, unit-tested |
| M5+ — AI panel, style browser, sections, new-project scaffold | not started |
