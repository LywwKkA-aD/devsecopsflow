# devsecopsflow

A small TypeScript engine, viewer and editor for hand-drawn, step-through system diagrams: servers, networks, pipelines and DevSecOps *processes* (requests, deploys, attacks, failovers). Scenes are declarative data (nodes on a grid, edges, groups, steps); rendering is SVG + [rough.js](https://roughjs.com), stable between steps (strokes are seeded, nothing re-jitters). Packets run along edges, nodes change state, text and tags appear per step. Runtime dependencies: `roughjs` and two fonts.

Scenes are plain TypeScript files, so they can be written by hand, by an AI agent, or in the built-in editor, in any mix: [AGENTS.md](AGENTS.md) is the short guide, [docs/authoring.md](docs/authoring.md) how to build a good scene, [docs/extending.md](docs/extending.md) how to add what is missing.

## Quick start

```
npm install
npm run dev        # open http://localhost:5173
```

Routes: `#/` scene index, `#/gallery` every component, `#/<scene-id>/<step>` a scene at a 1-based step (deep links; scene ids may contain `/`), `#/edit/<scene-id>/<step>` the editor (dev server only).

A fresh clone has no scenes. Make one with **+ New scene** on the index page or `npm run scene -- new my-scene "My scene"`, or look at the examples the tests use: `VITE_TEST_SCENES=1 npm run dev`.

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

## Scenes

A scene is one file `src/scenes/<id>.ts` with a default export of `defineScene({...})`; the id is the path, so `src/scenes/shop/checkout.ts` is the scene `shop/checkout`. It is picked up automatically (no registry to edit). Positions are grid cells (`[col, row]`, fractions allowed, default cell 140 px); there are no pixel coordinates. Complete examples live with the tests: `tests/fixtures/scenes/request-lifecycle.ts` (the app shows them only when `VITE_TEST_SCENES=1`).

```ts
import { defineScene } from '../model/defineScene'

export default defineScene({
  id: 'mini',
  title: 'Mini',
  nodes: {
    user: { type: 'user', at: [0, 0], label: 'Anna' },
    web: { type: 'server', at: [2, 0], label: 'Web' },
  },
  edges: { https: { from: 'user', to: 'web', label: 'HTTPS' } },
  steps: [
    { title: 'Hello', body: 'Anna opens the **site**.', show: ['user', 'web', 'https'],
      flows: [{ path: ['user', 'web'], kind: 'req' }] },
  ],
})
```

### Scene

| Field | Meaning |
| --- | --- |
| `id` | The file's path under `src/scenes/` without `.ts`; becomes the URL (`#/<id>/<step>`). Letters, digits, `.`, `_`, `-`, with `/` between folders. It may not start with `folder/`, `edit/` or `gallery/`, and its last part may not be a number |
| `title`, `summary` | Card title and one-line description on the index |
| `tags` | Free-form tags for the index |
| `folder`, `order` | Folder the scene belongs to and its place inside it (lower first, then id). The index shows one card per folder (by name), then the scenes without one; a folder opens at `#/folder/<name>` and the scene panel links back to it |
| `private` | Shows a 'private' tag on the index card. It is only a label: it must be `true` exactly for scenes under `src/scenes/work/` (a test checks this), and only that folder is kept out of public builds (see Private scenes) |
| `grid.cell` | Cell size in px (default 140) |
| `nodes`, `edges`, `groups` | Records keyed by id. Ids are unique across all three. |
| `steps` | Non-empty list of steps |

### NodeDef

| Field | Meaning |
| --- | --- |
| `type` | Component type (see the list below) |
| `at` | `[col, row]` of the top-left cell, fractions allowed |
| `size` | `[w, h]` in cells; defaults to `[1, 1]` (grid cells). Nodes must not overlap. |
| `label`, `sublabel` | Text under the shape (sublabel is smaller) |
| `variant` | Component-specific variant (drawn via `s.sub`) |
| `badge` | Small badge text on the node |
| `stack` | Draw as a stack of N copies |
| `link` | Scene id to open on click |

### EdgeDef

| Field | Meaning |
| --- | --- |
| `from`, `to` | Node ids (different positions) |
| `label` | Text on the line |
| `style` | `solid` (default), `dashed`, `dotted` |
| `weight` | Line thickness `1`, `2` or `3` |
| `dir` | Arrowheads: `forward`, `back`, `both`, `none` |
| `via` | Waypoints as grid positions |
| `bend` | `h` or `v`: which way an elbow route starts |
| `fromSide`, `toSide` | Force the exit/entry side: `top`, `right`, `bottom`, `left` |

### GroupDef (zones)

| Field | Meaning |
| --- | --- |
| `label` | Zone caption |
| `nodes`, `groups` | Member node ids and nested group ids (no cycles) |
| `tone` | Color tone (see Tones) |
| `style` | `solid` or `dashed` border |
| `hatch` | Hachure-filled background |
| `link` | Scene id to open on click |

### Step

Every step is a cumulative edit of the previous picture.

| Field | Meaning |
| --- | --- |
| `title`, `short` | Heading; `short` is the compact label in the step list |
| `body` | Text: a string or an array of paragraphs (markup below) |
| `callout` | `{ kind: 'tip' \| 'insight' \| 'warn' \| 'danger', text }` |
| `show` | Ids to reveal (nodes, edges, groups), or `'*'` for everything. An edge appears only when both its ends are shown. |
| `hide` | Ids to remove again |
| `state` | `{ id: NodeState \| null }`; `null` clears the state |
| `tags` | `{ id: Tag[] \| null }` with `Tag = { text, tone? }`; replaces that node's tags, `null` clears |
| `labels` | `{ id: text }` overrides a node's label |
| `metrics` | `{ name: string \| number \| null }` shown in the side panel; `null` removes |
| `flows` | Packets that run in parallel (not cumulative: each step lists its own) |
| `sequence` | Flows that run one after another, each starting when the previous arrives (not cumulative) |
| `repeat` | Replay the timeline when it ends (default `true`) |
| `duration` | Seconds a step is shown during autoplay (default 4, or the timeline length plus a pause) |
| `focus` | Ids the camera zooms to. A step without it shows the whole scene (unless you zoomed or panned during the step before) |

`show`, `hide`, `state`, `tags`, `labels` and `metrics` accumulate across steps. `flows`, `sequence` and `focus` apply to the current step only.

### Flow

| Field | Meaning |
| --- | --- |
| `path` | Node ids; consecutive nodes must be joined by an edge (either direction). A single edge id also works. |
| `kind` | Packet look, default `req` (list below) |
| `label` | Text carried by the packet |
| `id` | Name other flows can reference in `after` |
| `bounce` | Go there and back |
| `loop` | Repeat forever (default for `flows` without `count`; off in `sequence`) |
| `count` | Send exactly N packets (integer, 1 to 500) |
| `rate` | Packets per second (finite, > 0 and <= 20, default 1) |
| `delay` | Start delay in seconds (finite, >= 0) |
| `after` | Id of an earlier flow in the same step: start when it arrives |
| `color` | A tone (`neutral`, `blue`, `green`, `amber`, `red`, `violet`, `teal`, `orange`) that overrides the kind's color; anything else is a type and validation error |
| `on.arrive` | `{ state, tags, labels }` applied when the flow's first packet arrives; a repeating step starts again from its own picture. Reduced motion, and the next step, use the end state |

Flow kinds (packet shape): `req` (dot), `res` (dot), `data` (square), `ping` (ring), `event` (diamond), `secret` (diamond), `alert` (diamond), `attack` (cross), `blocked` (cross), `email` (envelope), `metric` (dot), `log` (square), `git` (diamond), `image` (square), `deploy` (square), `approval` (ring), `token` (diamond), `query` (dot), `retry` (ring). Defined in `src/render/flowKinds.ts`.

Node states: `ok`, `busy`, `warn`, `error`, `off`, `focus`, `queued`, `running`, `done`, `failed`, `degraded`, `locked`, `planned`, `legacy`.

Tones: `neutral`, `blue`, `green`, `amber`, `red`, `violet`, `teal`, `orange`.

### Body markup

Text is escaped, then a tiny subset is applied:

- `**bold**` and `` `code` `` (code is literal)
- `[[term]]` renders a highlighted term
- `[[text|id]]` is a term linked to node/edge/group `id`: hovering it highlights that element in the diagram (the id is validated)
- lines starting with `- ` form a bullet list; a blank line starts a new paragraph

### Validation

A broken scene never renders silently wrong: the viewer shows an error overlay listing every problem with its path (and, on the dev server, a link that opens the scene in the editor, which draws what it can and points at each problem), for example `steps[2].flows[0].path[1]`, `nodes.db.type`: `unknown component type "dbase"`. Checked: no steps; unknown component types; overlapping nodes; ids reused across nodes/edges/groups; unknown edge ends or group members; group cycles; unknown ids in `show`/`hide`/`focus`/`state`/`tags`/`labels`/markup refs; invalid states; paths that are too short or not connected by edges; bad `rate`/`count`/`delay`; a flow `color` that is not a tone; duplicate flow ids, unknown or cyclic `after`; empty `sequence`; `link`s to scenes that do not exist.

### Warnings

`npm run scene -- check` also reports what is valid but usually looks wrong: a label cut with `…`, an edge label wider than its edge, an edge drawn across a node it does not connect, edges on top of each other, a node inside a zone it is not a member of, overlapping zones, an element no step shows, a flow over a hidden edge, a camera focus on hidden elements only, an unknown `variant`. `npm run scene -- rules` explains each one and its fix; the editor lists the same under Problems.

## Editor

`npm run dev`, then **Edit** in a scene's panel, **+ New scene** on the index, or `#/edit/<scene-id>`. The editor shows a few things at a time, named in plain words (a node is a *block*, an edge an *arrow*, a flow *movement*), and keeps the rest one click away under **More options**. Everything a scene file can hold can still be set here; nothing is reachable only from code.

- **Picture** (middle): the real drawing at the current step. Drag blocks (snaps to 0.1 cell; Shift 0.5, Alt free), drag the corner handle to resize and the round arrow button onto another block to connect them. Double-click anything to rename it. Click an arrow to select it, double-click it to add a bend point, drag bend points. Drag a zone by its border to move its blocks. Shift+click adds to the selection, Shift+drag on empty paper selects a region. What is hidden in the current step is faded, not gone.
- **Add a block** (left): the most used blocks, then every category folded, and a search over all of them (`/`). Click a block to add it in view, or drag it to its place.
- **Panel** (right): one thing at a time.
  - Nothing selected: the current **step**. Its title and text, *Show or hide things* (then every click on the picture shows or hides that thing in this step), and its movement: *Add movement*, then click the blocks the dot visits.
  - Something selected: its name, its look, and what it does in this step (visible or hidden, status, tags). *Done* goes back to the step.
  - **More options** in each of these holds every other field, the most used on top: size, links to other scenes, position, id (renaming updates every reference), the sequence, metrics, camera focus and so on.
- **Steps** (bottom): click to stand on one, drag to reorder, *+ Add step*; copy, move and delete for the current one.
- **Top bar**: back to the viewer, the scene's name (opens its settings), undo and redo, the save state, what the checks found (only when there is something; a click on an entry goes there), play or stop the movement. **More** has fit to screen, the grid, mouse and keys, and new, copy and delete for scene files.

| Key | Action |
| --- | --- |
| Ctrl+Z / Ctrl+Shift+Z | Undo / redo |
| Delete | Delete the selection (with everything that refers to it) |
| Arrows | Nudge the selected blocks by 0.1 cell (Shift: 0.5). With nothing selected, Left / Right change the step |
| PageUp / PageDown | Previous / next step |
| Ctrl+D, Ctrl+A | Copy the selected blocks, select all blocks |
| Esc | Leave a text field, stop picking a route or showing and hiding, clear the selection |
| `G`, `0`, `/` | Grid, fit, search the blocks |
| Ctrl+S | Save now (saving is automatic half a second after a change) |

Saving patches the scene file: only the values that changed are rewritten, so comments, shared catalogs and the layout of the file survive, and a person and an agent can take turns on the same file. After each write the file is evaluated and compared with what the editor holds; if they differ the old content is put back. When a change touches a value the file computes (a variable, a call, a spread), the editor asks before replacing it with plain data. A file changed outside the editor reloads the page. Deleted scenes are moved to `.trash/scenes/` (git-ignored), never removed.

The editor is part of the dev server only, and works only on the machine the dev server runs on: open the app as `localhost` (or `127.0.0.1`). The endpoints that write files (`/__editor/…`) answer a request only when it comes over a loopback connection, from the app's own page (a per-start token, same-origin check), and only for regular files under `src/scenes/` (links that lead out of that folder are not followed). Opening a scene in the editor evaluates its file in the dev server's Node process, as `npm run scene` does, so edit only scenes you would also run. A build contains neither the endpoints nor the editor code (a test checks this). The viewer itself can be served to a network with `--host`; the Edit button is then shown only to the local page.

## Components

109 component types, listed by category (the source of truth is `CATALOG` in `src/components/catalog.ts`, with a one-line meaning for each; `docs/components.md` is generated from it and `#/gallery` shows them all, with variants).

- **generic** (6): `box`, `note`, `text`, `actor`, `decision`, `timer`
- **clients** (6): `user`, `users`, `browser`, `mobile`, `laptop`, `iot`
- **network** (12): `internet`, `dns`, `cdn`, `load-balancer`, `api-gateway`, `firewall`, `waf`, `router`, `vpn`, `proxy`, `ingress-controller`, `mesh-vpn`
- **compute** (15): `server`, `vm`, `container`, `pod`, `k8s-node`, `k8s-control-plane`, `k8s-operator`, `function`, `worker`, `cron`, `job`, `web-app`, `api`, `hypervisor`, `gpu`
- **data** (18): `database`, `replica`, `cache`, `queue`, `topic`, `bucket`, `search-index`, `warehouse`, `file`, `baas-platform`, `semantic-layer`, `etl-connector`, `data-transform`, `workflow-engine`, `disk`, `backup`, `config-file`, `vector-store`
- **ai** (4): `llm`, `llm-gateway`, `ai-agent`, `mcp-server`
- **cicd** (18): `git-repo`, `pull-request`, `ci-pipeline`, `runner`, `build-artifact`, `container-registry`, `gitops-controller`, `image-builder`, `test-suite`, `cli`, `terminal`, `sast`, `dast`, `sca`, `sbom`, `signer`, `developer`, `ansible`
- **security** (14): `secrets-vault`, `policy-engine`, `identity-provider`, `certificate`, `key`, `attacker`, `approval-gate`, `budget-meter`, `rate-limiter`, `lock`, `mfa`, `audit-log`, `runtime-sensor`, `ssh-gate`
- **observability** (10): `monitoring`, `logs`, `siem`, `alert`, `health-probe`, `log-collector`, `metrics-dashboard`, `web-analytics`, `error-tracker`, `uptime-monitor`
- **messaging** (6): `mail-server`, `email`, `team-chat`, `webhook`, `external-api`, `payment-provider`

### Adding a component

`docs/extending.md` has the recipe (catalog entry, drawing, style rules, the tests that check them), and the same for variants, flow kinds, node states, fields, warnings and editor controls.

## Private scenes

Scenes under `src/scenes/work/` are private, and so are their shared definitions in `src/catalogs/work/` and notes in `docs/work/`. All three folders are git-ignored: they hold company infrastructure data and never go into the repository. Exclusion from the build is by folder: the scene field `private: true` is only the index label and excludes nothing, so a private scene must live in that folder. They are loaded only when the build has `SHOW_PRIVATE` on: always in `npm run dev` (so do not expose the dev server with `--host` on an untrusted network), in any `vite build --mode development`, and in a normal build only with `VITE_PRIVATE_SCENES=1 npm run build`. A plain `npm run build` never contains them (a test checks this).

## Keyboard

| Key | Action |
| --- | --- |
| Right / Left | Next / previous step |
| Home / End | First / last step |
| Space | Toggle autoplay (on a focused button or link, Space presses that instead) |
| `0` | Fit the diagram to the view |

Plus the step list, drag to pan and wheel to zoom (on touch screens two fingers pan and pinch to zoom; below 900 px a one-finger vertical swipe scrolls the page and the step buttons stay pinned to the bottom), click on a node or group with a `link` to open that scene (browser Back returns), the theme toggle, and SVG export of the current step (its final picture, framed on the drawing whatever the zoom, colors resolved and the Inter glyphs it uses embedded, so the file looks the same anywhere).

## Layout of the code

`src/model/` (types, steps, validation, warnings; no DOM), `src/components/` (catalog and drawings), `src/render/` (stage, sketching, camera, packets), `src/ui/` (viewer, panel, index, gallery), `src/editor/` (the editor), `server/` (reading and writing scene files for the editor and the CLI), `scripts/` (CLI, screenshots). See [AGENTS.md](AGENTS.md).
