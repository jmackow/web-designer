> **READ FIRST — this whole message is your spec.** §A is your task; §0–§14 below it is the detailed spec it refers to. **Your very first step: save this entire message verbatim as `BUILD.md` in the repo root and commit it**, so the spec lives in the repo and the PR. Then carry out §A. Wherever §A or the spec says "this file," it means this message. Don't wait for confirmation.

---

# Visual HTML Editor — Build Spec + Claude Code Kickoff

A local, AI-assisted visual editor for hand-written HTML/Tailwind websites.
Think "Framer, but the files stay plain HTML/CSS and it works like VS Code with a Claude panel open."

> **How to use this (autonomous cloud run):** start a Claude Code **web session** (claude.ai/code) against an empty GitHub repo and paste this whole message as the task. It runs headless on Anthropic's cloud VM; monitor from the mobile app. It commits this spec as `BUILD.md`, builds M1–M4, and opens a PR you review and run locally on your PC.

---

## §A. Task prompt — AUTONOMOUS MODE (paste this to the cloud session)

You're building the app described in the rest of this file (§0–§14). Read the whole thing first, then **work autonomously to completion of the scope below and open a PR.** This is an unattended overnight run — **do not stop to ask for approval.** When something is ambiguous, make the most reasonable decision, write it down in `NOTES.md` under "Decisions", and keep going. Park anything you genuinely can't resolve under "Open questions" in `NOTES.md` and continue with the rest.

**The one rule that governs every decision:** the files on disk are the source of truth; the visual editor is a lens over them. Every edit is a **minimal, surgical text edit** to the source — never a full regeneration. **Never silently drop a class or attribute you don't recognize.** If an implementation choice would violate this, pick a different approach and note why.

**You are headless — no display.** You can't launch the Electron window or click the UI. So:
- **Prove the risky logic with tests, not by eye.** The source-mapping engine (§3) and the inspector's class parsing/write-back (§7) must have a real **unit-test suite** (Vitest) over fixture HTML files, asserting that a single class change yields a **one-token diff** with formatting, comments, and class order preserved. These tests are your proof, in place of interactive checking.
- **Build the visual parts but don't try to verify them at runtime.** Wire them up, typecheck, lint; leave runtime/visual verification to the human's local run.

### Scope for this run (do all of it)
1. **Scaffold** Electron + Vite + React + TS + Tailwind + shadcn (default theme: `npx shadcn@latest init`, no preset). App builds and typechecks.
2. **M1** — open a project folder, list pages, render selected page in the preview (View mode). Use the sample project you create in step 0 below.
3. **M2 (top priority)** — the source-mapping engine + the surgical class-span write-back, **with the Vitest suite** described above. This is the thing to get right; spend the most effort here.
4. **M3** — layers tree from the AST + bidirectional selection wiring.
5. **M4** — the inspector per §7 (slot parsing, side-aware spacing, variant switcher, custom-value escape hatch, unknown-classes bucket), its class logic unit-tested, wired to the write-back path.
6. Keep the surgical write-back a **single code path** that the inspector uses now and the AI panel will use later. Don't build two.

**Stop at M4.** Do **not** start M5+ (the AI panel spawns the `claude` CLI and needs local models — out of scope for a cloud run). Leave clear TODOs where those hook in.

### Before you finish
0. Create a small **sample project** in `examples/sample-site/` (a couple of hand-written HTML pages using Tailwind via CDN, deliberately including comments, unusual class order, and a few custom/unknown classes) so the tests and the human's local run have realistic input.
- Ensure `npm install && npm run build && npm test` all pass from a clean clone.
- Write `NOTES.md`: what's done, the Decisions log, Open questions, and **exact commands to run it locally** (`npm install`, `npm run dev`, how to open the sample project).
- Update `README.md` with a one-paragraph overview and the same run commands.
- Commit in logical chunks (one per milestone) and **open a PR** summarizing what's built, what's tested, and what's deferred to M5+.

Begin now. Don't wait for confirmation.

---

## §0. The one non-negotiable principle

**The files on disk are the source of truth. The visual editor is a lens over them.**

- Every visual edit becomes a **minimal, surgical text edit** to the source file — never a full regeneration.
- Preserve the user's formatting, comments, and class order. Small edit → small diff.
- **Never silently drop a class or attribute you don't recognize.** Unknown classes are shown faithfully, always.

If a feature can't respect this, it doesn't ship in v1.

## §1. Stack (decided — don't re-litigate)

- **Shell:** Electron
- **App UI:** React + TypeScript + Vite
- **App styling/components:** Tailwind + **shadcn/ui**, default theme (`npx shadcn@latest init`, no preset) — app chrome only
- **User site output:** plain **HTML + Tailwind** (never shadcn/React in the user's files)
- **HTML parsing w/ source positions:** `parse5`
- **CSS parsing:** `postcss`
- **Local static server for preview:** `express` or `sirv`
- **AI providers:** Claude Code CLI (subprocess) · Anthropic/OpenAI SDKs (API) · Ollama HTTP (local)

## §2. What a "project" is on disk

Just a folder:

```
my-site/
  index.html
  about.html
  styles.css
  assets/…
```

- [ ] Open a folder → it's a project. No proprietary format.
- [ ] v1 loads **Tailwind via CDN** in each page's `<head>` → zero build step. (Use the tag matching the current Tailwind version; don't hardcode from memory.)

## §3. The source-mapping engine (the crux — build first)

Makes "click a box → edit the right line in the file" work.

**On load, per page:**
- [ ] Parse the HTML with `parse5` **with source-location info**.
- [ ] Walk the AST; give every element an incrementing stable id.
- [ ] Keep, per element: its source span, and its `class` attribute's exact source span (start/end offsets).

**For the preview (edit mode):**
- [ ] Serve a transformed copy where each element gets `data-ve-id="<id>"` + the overlay script (§5).
- [ ] The saved file is **never** modified by this — annotation is on the served copy only.

**Applying an edit:**
- [ ] Edit arrives as `{ veId, newClassString }`.
- [ ] Look up that element's `class` source span → **string-replace just that span** in the file text.
- [ ] Re-parse, re-serve. Everything outside the span is untouched.

> The inspector and the AI both write through this one path. Minimal diffs, guaranteed.

## §4. Layout

```
┌──────────┬───────────────────────────┬──────────────┐
│ LEFT     │        PREVIEW            │  RIGHT       │
│ ┌──────┐ │  [ Edit | View ]  mode    │  Inspector   │
│ │Pages │ │                           │  (Tailwind   │
│ │Layers│ │   iframe of the page      │   slots +    │
│ └──────┘ │                           │   chips)     │
│          │                           │  Style       │
│          │                           │  browser     │
├──────────┴───────────────────────────┴──────────────┤
│  AI PANEL (prompt input · model picker · context)    │
└──────────────────────────────────────────────────────┘
```

Use shadcn `Resizable` panels, `Tabs`, `ScrollArea`.

## §5. Center: Preview + two modes

Preview = an `<iframe>` pointed at `http://localhost:PORT/<page>.html` served from the project folder.

**View mode**
- [ ] Serves the **raw** file, untouched. No ids, no overlay.
- [ ] Behaves exactly like the real site — links, hover, JS all work. This is the "test it" mode.

**Edit mode**
- [ ] Serves the **annotated + instrumented** copy (`data-ve-id`, overlay script).
- [ ] Overlay script (inside the iframe, talks to the app via `postMessage`):
  - [ ] Hover → highlight box on the hovered element.
  - [ ] Click → select; send `ve-id` to the app.
  - [ ] Modifier-click → multi-select.
  - [ ] "Add to AI context" affordance on the selection (feeds §8).
- [ ] Selection is shared: selecting here highlights the Layers node and fills the Inspector.

One toggle switches modes; keep scroll position if possible.

## §6. Left panel — two tabs

**Pages tab**
- [ ] Lists the `.html` files (each = a separate page).
- [ ] Click → loads that page into the preview.
- [ ] (Later: new / rename / delete page.)

**Layers tab**
- [ ] Tree of the **current page's** elements from the AST (div/span/p/…), nested.
- [ ] Shows tag + a hint (id / first class / text snippet) per node.
- [ ] Click a layer → selects that element (highlights in preview, fills Inspector).
- [ ] Bidirectional with the preview.

## §7. Right panel — Inspector

Edits the **selected element's class string** as a set of slots. All write-backs go through §3.

**Model**
- [ ] Parse the class string into tokens; sort each into a **slot**. A slot is `(property × variant)`.
- [ ] Read Tailwind's scales from the project config (fall back to sensible defaults).

**Slots to support (v1)**
- [ ] Layout: display, flex-direction, justify, align-items, gap
- [ ] Spacing: padding, margin — **side-aware** (All · X · Y · T/R/B/L)
- [ ] Sizing: width, height
- [ ] Typography: font-size, font-weight, text-align, text-color
- [ ] Appearance: background-color, border-radius

**Controls (build with shadcn)**
- [ ] Each slot = a `Select` driven by the relevant Tailwind scale.
- [ ] Color slots = palette + shade selectors, plus specials (white/black/transparent).
- [ ] Side-aware padding/margin = a small cluster: All, X, Y, and per-side T/R/B/L.

**Variant switcher**
- [ ] Tabs on top: base / hover / focus / md / lg / dark (+ any variant found in the string).
- [ ] Controls read/write the **active** variant layer (writing under `hover` produces `hover:…`).
- [ ] Mark tabs that carry an override with a dot.

**Escape hatch**
- [ ] Any scale/color slot has a **"custom…"** option → detach to an arbitrary value (`text-[15px]`, `bg-[#0af]`) via a small text input.

**Unknown-classes bucket (trust anchor)**
- [ ] Any token not claimed by a slot shows as an **editable chip** (edit/remove), plus an "+ add class" input.
- [ ] These are **never dropped or reordered**. Also surface them visibly in the class-string readout.

**Editing behavior**
- [ ] Every change = **one in-place token swap** (replace/insert/remove a single token, preserve order) → routed through §3 → minimal diff.

## §8. AI panel

**Providers (pluggable interface):**
- [ ] `ClaudeCode` — spawn the `claude` CLI as a subprocess in the project dir; stream output.
- [ ] `API` — Anthropic / OpenAI SDKs.
- [ ] `Local` — Ollama HTTP.
- [ ] Model picker switches between them.

**Tools the agent gets:**
- [ ] `listPages`, `readFile`
- [ ] `editClass(veId, newClassString)` → routes through §3
- [ ] `editSource(span, text)` for structural edits
- [ ] Current selection passed as context.

**Element referencing:**
- [ ] Highlight element(s) in the preview → added to the prompt as `{ veId, selector, outerHTML snippet }`, shown as removable chips. Multi-select supported.

**Master prompt (prepended to every call):**
- [ ] Enforce Tailwind conventions and the project's utility scale.
- [ ] Make **minimal, in-place edits**; don't reorder or reformat unrelated code.
- [ ] Never remove classes/attributes it doesn't understand.
- [ ] Prefer editing the class string of the referenced element(s).

## §9. Style browser (lighter for v1)

Visual view of `styles.css`, not raw code.

- [ ] Parse with `postcss`.
- [ ] Show `:root` **CSS variables** (name → value, with color swatches).
- [ ] Show **class rules** as cards.
- [ ] v1: editing variables writes back (surgical, via source spans). Full rule editor later — Tailwind carries most styling.

## §10. Sections + themes

- [ ] `/sections` registry: each = an HTML snippet (Tailwind classes) + thumbnail + name.
- [ ] Insert = paste the snippet's HTML at a chosen location (via §3).
- [ ] **Theme** = a set of CSS variables/tokens applied to the project; sections reference tokens so a theme re-skins them.

## §11. New project scaffold

- [ ] "New project" creates a folder with `index.html` (Tailwind CDN in `<head>`), `styles.css` with a `:root` token block, and `assets/`.
- [ ] Optionally seed with a starter section from §10.

## §12. Build order (thin vertical slice first)

> **Autonomous overnight run = M1–M4 only** (headless-verifiable). M5+ is for a local session.

1. [ ] **M1** Open folder → Pages list → render selected page in preview (View mode).
2. [ ] **M2 (risky slice)** Edit mode: click element → select → **source-mapping engine** → edit a raw class string → surgical write-back. **Prove tiny diffs with a Vitest suite** (headless).
3. [ ] **M3** Layers tree + bidirectional selection.
4. [ ] **M4** Inspector per §7, class logic unit-tested, wired to selection + write-back.
5. [ ] **M5** *(local)* AI panel with Claude Code provider + element referencing + master prompt.
6. [ ] **M6** *(local)* Add API + Ollama providers and the model picker.
7. [ ] **M7** *(local)* Style browser (variables).
8. [ ] **M8** *(local)* Sections + themes.
9. [ ] **M9** *(local)* New-project scaffold.

Ship M1–M4 as the usable core; everything after is additive.

## §13. Out of scope for v1

- Framer URL import (generated/hashed output — a separate "de-Framer" project; defer).
- Compiled Tailwind pipeline (CDN is fine for v1).
- Full CSS rule editor (variables only in v1).
- Multiplayer / cloud sync.

## §14. Confirmed decisions

- [x] Electron shell.
- [x] Tailwind **CDN** for user projects in v1.
- [x] shadcn **default theme** (`npx shadcn@latest init`, no preset).
