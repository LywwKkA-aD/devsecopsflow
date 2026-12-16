# Working on the code

## Scripts

| Script | What it does |
| --- | --- |
| `npm run dev` | Vite dev server with the editor (private scenes included) |
| `npm run scene -- <command>` | Scene tools without a browser: `list`, `new <id> [title]`, `check [id...]` (errors and warnings, exit code 1 on errors, `--strict` on warnings too), `describe <id>` (the scene as text), `rules` (what each warning means), `components` (regenerates `docs/components.md`). `--fixtures` includes the example scenes |
| `npm run build` | `tsc --noEmit` then `vite build` into `dist/` (private scenes excluded) |
| `npm test` | Vitest unit tests (`tests/unit`) |
| `npm run e2e` | Playwright end-to-end tests (`tests/e2e`) against their own dev server on port 5198 with `VITE_TEST_SCENES=1`, which loads the fixture scenes from `tests/fixtures/scenes/`. Needs a browser once: `npx playwright install chromium` |
| `npm run typecheck` | `tsc --noEmit` |
| `npm run shots` | Screenshots of the gallery and every step of every scene into `shots/` (git-ignored); starts its own dev server. `npm run shots -- <scene-id>...` shoots only those scenes. Needs the Playwright browser, as `e2e` does |

Add `--fixtures` to the `scene` commands to include the scenes the tests use (`tests/fixtures/scenes/`).

## Before a change is done

- `npm test` and `npm run typecheck` pass. CI runs them on every push to `main` and on every pull request, with `scene -- check`, `scene -- components --check`, `glyph-widths.ts --check` and the build.
- After a change to the catalog: `npm run scene -- components`.
- After an update of the Inter font package: `npx tsx scripts/glyph-widths.ts`. It reads the width of every glyph from the font files, and labels are measured with that table. CI fails when the table is stale, and a browser test compares it with the real thing.
- After a change to what is drawn or to the editor: `npm run e2e`. It starts its own dev server on port 5198, next to yours if one is running. The editor tests rewrite a fixture scene and put it back, so a page of your own dev server may reload meanwhile.
- No new dependencies without asking the maintainer.

## Layout

| Path | What it is |
| --- | --- |
| `src/scenes/` | One file per scene. `examples/` are the public ones |
| `src/model/` | Types, steps, validation, warnings, text description. No DOM |
| `src/components/` | The catalog of blocks and their drawings |
| `src/render/` | SVG stage, rough.js sketching, camera, packets |
| `src/ui/` | Viewer, side panel, index, gallery |
| `src/editor/` | The scene editor (dev server only) |
| `server/` | Node side of the editor and the CLI: reads and writes scene files |
| `scripts/` | `scene.ts` (CLI), `shots.ts` (screenshots), `glyph-widths.ts` (the width table for labels) |
| `tests/` | `unit/` (Vitest), `e2e/` (Playwright), `fixtures/scenes/` (scenes the tests use) |

How to add a block, a variant, a packet kind, a status, a field, a warning or an editor control: [extending.md](extending.md). The short guide for agents is [AGENTS.md](../AGENTS.md).
