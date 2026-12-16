# Scene reference

Every field a scene file can hold. How to plan a good scene is in [authoring.md](authoring.md); the blocks to pick from are in [components.md](components.md).

## The file

A scene is one file `src/scenes/<id>.ts` with a default export of `defineScene({...})`; the id is the path, so `src/scenes/shop/checkout.ts` is the scene `shop/checkout`. It is picked up automatically (no registry to edit). Positions are grid cells (`[col, row]`, fractions allowed, default cell 140 px); there are no pixel coordinates. The file is plain data: one import and one literal object, no variables or helper code.

Two complete examples are in `src/scenes/examples/`: `hello.ts` is the smallest useful scene, `blue-green-release.ts` uses most of the fields below.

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

## Scene

| Field | Meaning |
| --- | --- |
| `id` | The file's path under `src/scenes/` without `.ts`; becomes the URL (`#/<id>/<step>`). Letters, digits, `.`, `_`, `-`, with `/` between folders. It may not start with `folder/`, `edit/` or `gallery/`, and its last part may not be a number |
| `title`, `summary` | Card title and one-line description on the index |
| `tags` | Free-form tags for the index |
| `folder`, `order` | Folder the scene belongs to and its place inside it (lower first, then id). The index shows one card per folder (by name), then the scenes without one; a folder opens at `#/folder/<name>` and the scene panel links back to it |
| `private` | Shows a 'private' tag on the index card. It is only a label: it must be `true` exactly for scenes under `src/scenes/work/` (a test checks this), and only that folder is kept out of public builds (see [private-scenes.md](private-scenes.md)) |
| `grid.cell` | Cell size in px (default 140) |
| `nodes`, `edges`, `groups` | Records keyed by id. Ids are unique across all three. |
| `steps` | Non-empty list of steps |

## NodeDef

| Field | Meaning |
| --- | --- |
| `type` | Component type, one of [components.md](components.md) |
| `at` | `[col, row]` of the top-left cell, fractions allowed |
| `size` | `[w, h]` in cells; defaults to `[1, 1]` (grid cells). Nodes must not overlap. |
| `label`, `sublabel` | Text under the shape (sublabel is smaller) |
| `variant` | Component-specific variant (drawn via `s.sub`) |
| `badge` | Small badge text on the node |
| `stack` | Draw as a stack of N copies |
| `link` | Scene id to open on click |

## EdgeDef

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

## GroupDef (zones)

| Field | Meaning |
| --- | --- |
| `label` | Zone caption |
| `nodes`, `groups` | Member node ids and nested group ids (no cycles) |
| `tone` | Color tone (see Tones) |
| `style` | `solid` or `dashed` border |
| `hatch` | Hachure-filled background |
| `link` | Scene id to open on click |

## Step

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
| `labels` | `{ id: text }` overrides the label of a node, an arrow or a zone |
| `metrics` | `{ name: string \| number \| null }` shown in the side panel; `null` removes |
| `flows` | Packets that run in parallel (not cumulative: each step lists its own) |
| `sequence` | Flows that run one after another, each starting when the previous arrives (not cumulative) |
| `repeat` | Replay the timeline when it ends (default `true`) |
| `duration` | Seconds a step is shown during autoplay (default 4, or the timeline length plus a pause) |
| `focus` | Ids the camera zooms to. A step without it shows the whole scene (unless you zoomed or panned during the step before) |

`show`, `hide`, `state`, `tags`, `labels` and `metrics` accumulate across steps. `flows`, `sequence` and `focus` apply to the current step only.

## Flow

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

## Body markup

Text is escaped, then a tiny subset is applied:

- `**bold**` and `` `code` `` (code is literal)
- `[[term]]` renders a highlighted term
- `[[text|id]]` is a term linked to node/edge/group `id`: hovering it highlights that element in the diagram (the id is validated)
- lines starting with `- ` form a bullet list; a blank line starts a new paragraph

## Validation

A scene with an error is not drawn wrong in silence: the viewer shows an error overlay listing every problem with its path (and, on the dev server, a link that opens the scene in the editor, which draws what it can and points at each problem), for example `steps[2].flows[0].path[1]`, `nodes.db.type`: `unknown component type "dbase"`. Checked: no steps; unknown component types; overlapping nodes; ids reused across nodes/edges/groups; unknown edge ends or group members; group cycles; unknown ids in `show`/`hide`/`focus`/`state`/`tags`/`labels`/markup refs; invalid states; paths that are too short or not connected by edges; bad `rate`/`count`/`delay`; a flow `color` that is not a tone; a value outside the list its field takes (a flow's `kind`, an arrow's `style`, `weight`, `dir`, `bend`, `fromSide` and `toSide`, a zone's `tone` and `style`, a tag's `tone`, a callout's `kind`); duplicate flow ids, unknown or cyclic `after`; empty `sequence`; `link`s to scenes that do not exist. `npm run scene -- check` adds the file itself: an id that differs from the path, or a path no scene can have (under `edit/`, `folder/` or `gallery/`, or a number for a name).

Validation does not look at the type of a value (a number where a text belongs). `npm run typecheck` does, so run both.

## Warnings

`npm run scene -- check` also reports what is valid but usually looks wrong: a label cut with `…`, an edge label wider than its edge, an edge drawn across a node it does not connect, edges on top of each other, a node inside a zone it is not a member of, overlapping zones, an element no step shows, a flow over a hidden edge, a camera focus on hidden elements only, an unknown `variant`, a `state` or tags on something that does not draw them, a key the model does not have (a typo such as `lable`). `npm run scene -- rules` explains each one and its fix; the editor lists the same under Problems.
