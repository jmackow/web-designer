# NOTES

Status of the autonomous build described in [`BUILD.md`](BUILD.md) §A. Scope for this run was
M1–M4; M5+ was explicitly out of scope and has not been started.

## Run it locally

```bash
npm install
npm run dev
```

An Electron window opens. Either:

- click **Open the sample project** — loads `examples/sample-site/`, which ships with the app; or
- click **Open folder…** and pick any folder containing `.html` files.

Then: pick a page in the **Pages** tab, click an element in the preview (Edit mode) or in the
**Layers** tab, and change something in the inspector on the right. Watch the file with
`git diff` or `git status` in the project folder — a control change should be one token.

Other commands:

```bash
npm run build      # typecheck + renderer bundle + Electron main/preload bundles
npm test           # 115 Vitest cases
npm run lint
npm run verify     # lint + typecheck + test
npm run smoke      # end-to-end: drives the real Electron window (see below)
```

All of `npm install && npm run build && npm test` pass from a clean clone.

## What's done

**M1 — open a project, list pages, preview.** `electron/project.ts` scans a folder (up to 4 levels,
skipping `node_modules`/dotfiles) and returns its pages and stylesheets. `electron/preview-server.ts`
serves the folder over loopback: `/<page>.html` is the raw file byte-for-byte (View mode — the real
site, links and JS working), `/__ve/edit/<page>.html` is the annotated copy (Edit mode). The window,
IPC and the folder picker are in `electron/main.ts`; the renderer reaches all of it through the one
`contextBridge` surface in `electron/preload.ts`.

**M2 — the source-mapping engine and the write-back.** `src/core/source-map.ts` parses with parse5
(source locations on), assigns every element a document-order `veId`, and records its span, its
start-tag span, an attribute insert offset, and the exact span of its `class` attribute *value*
(handling double quotes, single quotes, unquoted values and the valueless `<div class>` form).
`src/core/edit.ts` turns an edit into a span replacement and splices it — this is the single write
path. `src/core/annotate.ts` produces the Edit-mode copy by inserting `data-ve-id` attributes and
the overlay script into the same source string, so the served HTML differs from the file only by
the injections (asserted in `tests/annotate.test.ts`).

**M3 — layers and selection.** `src/core/layers.ts` builds the tree from the AST, rooted at `<body>`
and skipping document chrome. Selection lives in one store (`src/app/store.tsx`) shared by the
preview overlay, the tree and the inspector, so it is bidirectional.

**M4 — the inspector.** `src/core/tw/` holds the class model: token parsing (variants,
arbitrary variants, negatives, both important-marker styles), the slot definitions, the scales
(with project `@theme` tokens merged in), and the operations that produce a new class string.
`src/app/components/Inspector.tsx` renders it: variant tabs with override dots, side-aware
padding/margin clusters, colour family+shade pickers with swatches, a "custom…" escape hatch on
every scale and colour slot, and the unknown-classes bucket as editable chips plus an
"+ add class" input and a full class-string readout with the unclaimed tokens highlighted.

**One write path.** The inspector computes a new class string with pure functions and calls
`window.ve.setClass` → `ProjectSession.setClass` → `applyClassEdit`. `ProjectSession.setSource` is
the same path for span edits and is already exposed over IPC, unused by the UI, ready for the AI
panel's `editSource` tool. There is no second way to write a file.

**Tests (115).** `tests/edit.test.ts` and `tests/inspector.test.ts` are the proof that stands in for
clicking the UI: they assert one-token diffs on real fixture files, with comments, class order,
inner runs of spaces, single quotes and multi-line class attributes all preserved, plus a
ten-edits-in-a-row run that checks only the intended tokens ever move. `tests/session.test.ts`
exercises the main process for real — it copies the sample site to a temp dir, starts the preview
server, fetches both modes over HTTP and writes an edit through to disk.

## Runtime verification (added after the first build)

`npm run smoke` (`tests/e2e/smoke.mjs`) launches the actual Electron app with Playwright and drives
it: opens the sample, checks the Edit-mode copy is annotated while the file on disk is not, clicks
an element in the preview, selects `header` in the layers tree, changes Padding X in the inspector,
and then reads the file back — asserting a one-token `px-6` → `px-12` diff with class order and
comments intact. It restores the sample byte-for-byte afterwards and writes screenshots to
`tests/e2e/shots/`. 18 checks, all passing.

It needs a display and Electron's binary. On a headless Linux box:

```bash
npm run build && xvfb-run -a npm run smoke
```

**It immediately found a real bug that 115 unit tests and a clean typecheck had all missed:** the
inspector rendered a Radix `SelectLabel` outside a `SelectGroup`, which throws — so selecting *any*
element blanked the entire window. Fixed by wrapping the grouped options in `SelectGroup`
(`src/app/components/inspector-controls.tsx`). This is exactly the class of failure the headless
build could not have caught, and the reason the harness now lives in the repo.

## Decisions

Judgement calls made while building, per §A.

1. **shadcn components are hand-authored, not installed.** `npx shadcn@latest init` fails in this
   sandbox: the network policy blocks `ui.shadcn.com` (403 at the proxy), so the CLI cannot fetch
   the registry. The components in `src/components/ui/` are therefore written in place on Radix
   primitives with the default neutral theme, and `components.json` is committed so
   `npx shadcn@latest add …` works locally. Base UI was the CLI's recommended default; Radix was
   chosen instead because the components had to be written by hand either way and Radix is the
   better-documented target for that.
2. **Tailwind for the sample site is the v4 browser CDN** (`@tailwindcss/browser@4`, resolved from
   the registry rather than from memory, per §2).
3. **Conservative slot matching.** A slot only claims a class it fully understands. `bg-cover`,
   `bg-gradient-to-r`, `rounded-t-lg`, `font-mono`, `flex-1` and the like are deliberately *not*
   claimed and land in the unknown-classes bucket, where they stay visible and untouched. Being
   unhelpful is recoverable; silently mangling a class is not.
4. **`text-` disambiguation.** `text-center` → align, `text-lg` → size, `text-slate-600` → colour.
   For arbitrary values the content decides: `text-[15px]` is a size, `text-[#0af]` is a colour
   (a value starting with `#`, `rgb`, `hsl`, `oklch`, `color-mix` or `var(` reads as a colour).
5. **Off-scale values are accepted, not rejected.** `p-13` fills the padding slot and is flagged
   as custom rather than being dumped into the unknown bucket.
6. **Duplicate utilities: the later token wins** and is the one an edit replaces. Earlier
   duplicates are left alone rather than being swept up, so clearing a slot twice removes them one
   at a time — visible and minimal, instead of a multi-token diff the user didn't ask for.
7. **Removing the last class leaves `class=""`** rather than deleting the attribute; deleting it
   would be a larger diff than the change the user made. Writing an empty class onto an element
   that has no `class` attribute is a no-op.
8. **`&` is never escaped** when writing a class string. Tailwind arbitrary variants (`[&>*]:mt-2`)
   are written unescaped in real projects and an ampersand that isn't a valid entity is literal per
   the HTML spec. Only the enclosing quote character is escaped.
9. **Quote style is preserved.** An edit inside a single-quoted attribute stays single-quoted; an
   unquoted value stays unquoted unless the new value needs quoting, in which case the whole
   attribute is rewritten as `class="…"`.
10. **Project theme is read from CSS, not from a JS config.** v1 targets Tailwind v4/CDN projects,
    so `@theme { --color-brand-500: … }` and `:root` custom properties are parsed with postcss and
    merged over the defaults (`src/core/tw/theme.ts`). Legacy `tailwind.config.js` parsing is
    deferred — see Open questions.
11. **Layer hints are id > own text > first class.** For a heading or a link the words are what you
    are looking for; wrappers have no own text and fall through to their first class.
12. **Variant layers are matched on the exact variant string** as written (`md:hover` ≠
    `hover:md`). Normalising the order would mean rewriting tokens the user didn't touch.
13. **Multi-select edits nothing.** The overlay supports modifier-click multi-select and the
    selection feeds the AI panel's context chips, but the inspector edits one element at a time —
    a bulk class editor is not in the M1–M4 scope and would need its own conflict semantics.
14. **Preview reload after a write** is a nonce on the iframe URL rather than a hot patch of the
    live DOM: the preview is then always showing the file that is now on disk, which is the whole
    premise. Scroll position is captured from the overlay and restored on reload in Edit mode; in
    View mode there is no overlay to report it, so switching modes returns to the top.
15. **The e2e harness drives the bundled sample and restores it** rather than working on a temp
    copy, because "Open the sample project" is the real path a user takes and there is no IPC to
    open an arbitrary folder without the OS dialog. It writes the pristine contents back in a
    `finally` block.
16. **Elements with no source location** (implied `<tbody>`, a synthesised `<head>`) get no id and
    no annotation — they don't exist in the file, so they can't be edited surgically. Their
    children are walked normally.

## Open questions

Parked; none of them block M1–M4.

1. **Legacy `tailwind.config.js`.** Reading a project's scales from a JS/TS config means executing
   (or statically analysing) user code in the main process. Worth doing for v3 projects, but it
   needs a decision on sandboxing before it goes in.
2. **External file changes.** If a file is edited outside the app while a project is open, the
   cached parse goes stale. `ProjectSession` re-reads on `snapshot(path, force)` and pages are
   reloaded when switched, but there is no watcher. `fs.watch` + invalidate is the obvious fix; it
   needs a rule for what happens to the current selection when ids shift.
3. **Undo.** Every write is a `SourceEdit`, so an undo stack is a small addition, but it should
   probably interoperate with the AI panel's edits (M5) rather than being built twice.
4. **Structural editing in the UI.** `setSource` exists and is tested, but nothing in the UI moves,
   duplicates or deletes elements yet. Doing so shifts every subsequent `veId`, so it needs the
   selection-remapping rule that (2) also wants.
5. **Opacity modifiers on colours.** `bg-white/80` is parsed and the modifier is preserved when
   only the family or shade changes, but there is no control for editing the modifier itself.
6. **Multi-select in the inspector** — see Decision 13.

## Not started (M5+)

Deferred by §A, with the seams left in place:

- **M5 — AI panel.** `src/app/components/AiPanel.tsx` renders the model picker, the context chips
  (already fed by the preview's "+ AI" affordance and the current selection) and a disabled prompt
  box. `electron/main.ts` carries a TODO where the `claude` CLI subprocess hooks in. The tools
  `editClass` / `editSource` map onto `ProjectSession.setClass` / `setSource`, which already exist
  and are tested — the AI writes through the same path the inspector uses.
- **M6 — API and Ollama providers**, behind the same picker.
- **M7 — style browser.** `src/core/tw/theme.ts` already extracts `:root` variables *with source
  spans* and summarises class rules, which is the data the panel needs; the surgical write-back for
  a variable value is the same `applyEdits` call.
- **M8 — sections and themes**, inserted via `setSource`.
- **M9 — new-project scaffold.**
