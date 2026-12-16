# Working in this repository

devsecopsflow draws hand-drawn system diagrams that are stepped through like slides: servers, networks, pipelines and the processes that run over them. A diagram is a *scene*: one TypeScript file of plain data. This file is for whoever writes scenes or changes the engine, a person or an AI agent.

## Map

| Path | What it is |
| --- | --- |
| `src/scenes/` | One file per scene, `defineScene({...})`. The id is the path under this folder. Loaded automatically |
| `src/model/` | Types, step resolution, validation, lint, text description. No DOM |
| `src/components/` | The component types a node can have: `catalog.ts` (the list with summaries), one file per category (the drawings), `motifs.ts` (shared parts) |
| `src/render/` | SVG stage, rough.js sketching, camera, packets |
| `src/ui/` | Viewer, side panel, index, gallery |
| `src/editor/` | The scene editor (dev server only) |
| `server/` | Node side of the editor and the CLI: reads and writes scene files |
| `scripts/` | `scene.ts` (CLI), `shots.ts` (screenshots) |
| `tests/` | `unit/` (Vitest), `e2e/` (Playwright), `fixtures/scenes/` (example scenes the tests use) |
| `docs/` | `authoring.md` (how to build a scene), `scenes.md` (every field), `components.md` (generated), `editor.md`, `viewer.md`, `private-scenes.md`, `extending.md`, `development.md` |

## Commands

| Command | Use |
| --- | --- |
| `npm run dev` | The app with the editor at `http://localhost:5173` |
| `npm run scene -- list` | Scene ids |
| `npm run scene -- new <id> [title]` | A new scene file from a template |
| `npm run scene -- check [id...]` | Errors and warnings as text. Exit code 1 on errors (`--strict`: on warnings too) |
| `npm run scene -- describe <id>` | The scene as text: a map of the grid and what every step does |
| `npm run scene -- rules` | What each warning means and how to fix it |
| `npm run scene -- components` | Rewrites `docs/components.md` from the catalog |
| `npm run shots -- <id>...` | A screenshot of every step into `shots/` (needs a Playwright browser) |
| `npm test`, `npm run typecheck` | Unit tests, types |
| `npm run e2e` | Browser tests (needs a Playwright browser: `npx playwright install chromium`). They start their own dev server on port 5198 |

Add `--fixtures` to the `scene` commands to include the example scenes in `tests/fixtures/scenes/`.

## Writing a scene

Read `docs/authoring.md` first; the fields are in `docs/scenes.md`, two complete scenes in `src/scenes/examples/`. The loop is:

1. `npm run scene -- new <id> "Title"`, then edit `src/scenes/<id>.ts`. Component types are in `docs/components.md`.
2. `npm run scene -- check <id>` until there are no errors, then deal with every warning (fix it, or know why it is fine). Then `npm run typecheck`: it finds a value of the wrong type, which `check` does not look for.
3. `npm run scene -- describe <id>` and read the result as a reader would: does each step add one idea, is anything on screen before it is explained?
4. Look at it: `npm run shots -- <id>`, or open `#/<id>` in the dev server. A person can then adjust anything in the editor (`#/edit/<id>`, or the Edit button in the viewer).

The editor and a text editor work on the same file. The editor patches only what changed and keeps comments and the layout of the rest, so both can take turns.

## If something is missing

Do not work around a missing component with a `box` and a long label. `docs/extending.md` shows how to add a component, a variant, a flow kind, a node state, a field, a lint rule or an editor control, each with the tests that keep the parts in step.

## Rules

- Nothing private in tracked files: no real host names, addresses, people, company or customer names, not in scenes, tests, docs, comments or commit messages. Private scenes go under `src/scenes/work/`, private notes under `docs/work/`: those folders are git-ignored and left out of builds.
- Scene files are data: one import of `defineScene` and one literal object. No variables, helper functions, shared catalogs, spreads or computed values, even when that repeats a node in several scenes. A person edits these files in the editor, and it changes plain data in place. It still opens a scene built by code and asks before turning it into data.
- Colors only through tones (`blue`, `green`, …); never a color value in a scene or a component.
- A change to the model (`src/model/types.ts`) is not done until `npm run typecheck` passes: the key order (`model/order.ts`) and the editor's field tables (`editor/fields.ts`) are checked against the types.
- Run `npm test` and `npm run typecheck` before calling a change done. After changing the catalog run `npm run scene -- components`.
- No new dependencies without asking the maintainer.
