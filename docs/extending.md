# Adding what is missing

The parts of the engine are kept in step by types and tests: when one is added in one place and forgotten in another, `npm run typecheck` or `npm test` says where. Each recipe below ends with the commands that prove it is complete.

## A component

A component is what a node looks like (`type: 'load-balancer'`).

1. Add it to the catalog, `src/components/catalog.ts`, under its category, with a one-line `summary` that says when to use it:
   ```ts
   'circuit-breaker': { summary: 'Circuit breaker: stops calls to a failing service.' },
   ```
2. Draw it in the category's file, `src/components/<category>.ts`:
   ```ts
   registerComponent('circuit-breaker', {
     category: 'network',
     draw(s, box) {
       const a = area(box, 1.2)                         // a 1.2:1 rect fitted into the node
       s.roundRect(a.X(0), a.Y(0.2), a.w, a.h * 0.6, 6) // the body, neutral
       s.line(a.X(0.2), a.Y(0.5), a.X(0.8), a.Y(0.5), { tone: 'amber' }) // one accent
     },
   })
   ```
   Draw in local coordinates `0..box.w`, `0..box.h` and only through the `Sketch` methods (`rect`, `roundRect`, `circle`, `ellipse`, `line`, `arrow`, `polyline`, `polygon`, `path`, and the shapes `cylinder`, `cloud`, `person`, `doc`, `hexagon`, `shield`, `gear`, `lock`, `key`, `cards`, `terminal`). Reuse `src/components/motifs.ts` (`area`, `windowChrome`, `rack`, `fanOut`, …) before drawing something again.
3. Style: a neutral body and one small accent in a tone; hachure only for side faces; no colors, only `tone`; no size of its own (the scene sets `size`).
4. `npm run scene -- components` to regenerate `docs/components.md`.
5. Look at it in `#/gallery` (every state side by side), then `npm test`.

Tests that hold it together: the catalog and the registered components must match exactly; `docs/components.md` must match the catalog.

## A variant of a component

A variant is another look of the same type (`variant: 'columnar'` on a `database`).

1. In the catalog, list it with what it means: `variants: { columnar: 'column store' }`.
2. In `draw(s, box, node)`, draw the difference behind `s.sub('name')`, so the base strokes keep their seeds and do not shift:
   ```ts
   if (node.variant === 'columnar') {
     const v = s.sub('columnar')
     v.line(...)
   }
   ```
3. `npm run scene -- components`; the gallery shows the variant in a second row. The lint rule `unknown-variant` and the editor's Variant dropdown read the catalog.

## A flow kind

A flow kind is what a packet looks like (`kind: 'query'`).

1. `src/model/types.ts`: add the name to `FlowKind`.
2. `src/model/validate.ts`: add it to `KIND_RECORD`, the list scenes are checked against.
3. `src/render/flowKinds.ts`: add an entry to `FLOW_KINDS` with its shape (`dot`, `square`, `diamond`, `ring`, `envelope`, `cross`) and a label for the legend.
4. `src/styles/theme.css`: add `--flow-<kind>` next to the others (it points at a tone's ink).
5. `src/styles/app.css`: add the `.packet.kind-<kind>, .seq-marker.kind-<kind>` line next to the others.

`npm run typecheck` fails until steps 2 and 3 are done; the editor's Kind dropdown follows `FLOW_KINDS`.

## A node state

1. `src/model/types.ts`: add the name to `NodeState`.
2. `src/model/validate.ts`: add it to `STATE_RECORD` (a type error until you do).
3. `src/styles/app.css`: the look, as `.node.state-<name> …` next to the other states.
4. Add it to the list in `docs/scenes.md`. The gallery and the editor's State dropdowns follow the list in `validate.ts`.

## A tone

1. `src/model/types.ts`: `Tone`. 2. `src/model/validate.ts`: `TONE_RECORD`. 3. `src/styles/theme.css`: `--<tone>-fill` and `--<tone>-ink` for light and dark, and the `.tone-<tone>` class.

## A field of a scene, node, edge, zone, step or flow

1. `src/model/types.ts`: add the field to the interface.
2. `npm run typecheck` now fails in two places, on purpose:
   - `src/model/order.ts`: put the key where it belongs in the order files are written in;
   - `src/editor/fields.ts`: give it a control, so the editor can set it. `text`, `number`, `select` and `bool` controls need no other code:
     ```ts
     opacity: { label: 'Opacity', help: 'From 0 to 1.', control: { kind: 'number', min: 0, max: 1, step: 0.1 } },
     ```
3. Use the field where it takes effect (`src/render/stage.ts`, `src/model/resolve.ts`, …).
4. If wrong values are possible, check them in `src/model/validate.ts` (errors) or `src/model/lint.ts` (warnings). A field that takes a fixed list of values gets that list next to the others in `validate.ts` (`values<...>()` keeps it in step with the type) and an `oneOf` check. The warning about unknown keys reads the key lists in `order.ts`, so it knows the new field already.
5. Add it to the table in `docs/scenes.md`, to `src/model/describe.ts` if it belongs in the text description, and write tests.

## An editor control that is more than one input

For a field whose value is a list or a map, or that depends on the scene:

1. `src/editor/fields.ts`: add a name to `CustomEditor` and use it: `control: { kind: 'custom', editor: 'myEditor' }`.
2. `src/editor/inspector.ts`: `WIDGETS` is typed over all names, so `npm run typecheck` asks for yours. A widget gets the field's value and a `set` function and returns an element:
   ```ts
   myEditor(c) {
     const list = (c.value as string[] | undefined) ?? []
     return textInput(c.key, list.join(' '), (v) => c.set(v.split(' ').filter(Boolean), true))
   },
   ```
   Give every input a `data-key` (the helpers in `forms.ts` take it as their first argument): the pane is rebuilt after each change and finds the focused input again by that key. Pass `true` as the second argument of `set` when the change comes from typing, so the text is kept as typed and the edit merges into one undo step.
3. A change to the scene goes through a function in `src/editor/ops.ts` (pure: scene in, scene out), which is where its test goes.
4. A new field waits under "More options" unless its entry in `fields.ts` says `basic: true`. Keep it there unless people will change it nearly every time: the panel is easy to read because each form starts with at most three fields (a test counts them). The order of a table in `fields.ts` is the order on screen, so place the field by how often it is used: the top of "More options" is for what people reach for most.

## A lint rule

A lint rule warns about a scene that is valid but looks wrong.

1. `src/model/lint.ts`: add the name to `LintRule` and a text to `LINT_RULES` that says what is wrong and how to fix it (this is what `npm run scene -- rules` prints).
2. In `lintScene`, call `warn(path, rule, message)` where the problem is. `path` is written like validation paths (`nodes.db.label`, `steps[2].flows[0]`); the editor uses it to jump to the element or step.
3. Test both ways in `tests/unit/lint.test.ts`: a scene that triggers it and a similar one that must not.

Run `npm run scene -- check --fixtures` afterwards: a new rule should not flood well-made scenes with warnings.

## A validation rule

An error stops a scene from opening, so it is for things that cannot be drawn or are certainly a mistake. Add it to `validateScene` in `src/model/validate.ts` with a precise path, and a test in `tests/unit/validate.test.ts`. Check the editor still opens such a scene: `src/editor/drawable.ts` is what makes a broken scene drawable while its problems are listed.

## A page or route

Routes are parsed in `src/router.ts`. A first path segment that becomes a route must be added to `RESERVED_PREFIXES` in `src/model/sceneId.ts`, or a scene could take that address.

## What saves scenes

`server/patch.ts` changes a scene file by replacing only the values that differ, `server/print.ts` prints values in the house style, and `server/editorApi.ts` checks after every write that the file evaluates to exactly the scene that was sent, restoring the old content otherwise. A change to how scenes are printed needs `tests/unit/print.test.ts` and `tests/unit/patch.test.ts`; the patch tests round-trip every example scene.
