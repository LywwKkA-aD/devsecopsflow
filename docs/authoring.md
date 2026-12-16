# Writing a scene

A scene explains one thing in steps: each step shows a bit more of the picture and says what it means. This page is the method. The field reference is in [scenes.md](scenes.md); the component list is in `components.md`.

## 1. Facts first

Write down what the scene must be true to before drawing anything: the parts, what talks to what, in which order, and what can go wrong. If a fact is a guess, find out or leave it out. A wrong arrow in a diagram is believed more easily than a wrong sentence.

Then decide the one question the scene answers ("what happens when a request comes in", "how does a release reach production"). Parts that do not help answer it stay out, however real they are.

## 2. Storyboard

List the steps as titles before placing a single node:

- One idea per step. If a title needs "and", it is two steps.
- The first step shows the smallest picture that makes sense on its own.
- 5 to 9 steps is the usual size. More is a second scene, linked with `link`.
- Each step should change something visible: show an element, change a state, send a flow. A step that only changes the text is a paragraph, not a step.

## 3. Layout

Positions are grid cells, `at: [col, row]`, top-left cell of the node. One cell is 140 px.

- Leave an empty cell between connected nodes (`[0, 1]`, `[2, 1]`, `[4, 1]`). Edge labels need the room.
- The main path runs left to right in one row. Side systems (monitoring, secrets, DNS) go above or below.
- Whole and half cells only. `[2.5, 1]` is fine, `[2.37, 1]` is noise.
- A zone (`groups`) is drawn around its member nodes; you do not position it. Keep non-members out of the rectangle its members span.
- An edge goes straight when the nodes share a row or column. Otherwise give it `bend: 'h'` or `'v'`, or waypoints in `via`. An edge must not cross a node it does not connect.
- Labels: two short lines at most (about 16 characters a line for a 1×1 node; wide letters and capitals take more room). A node with a `sublabel` has one label line, and the sublabel one line of about 20 characters. For longer names widen the node: `size: [1.5, 1]`. `check` tells you when a label is cut.
- Do not reuse a spot: two nodes may not overlap even if they are never visible together.

## 4. Steps

Steps are cumulative. `show`, `hide`, `state`, `tags`, `labels` and `metrics` stay in effect until a later step changes them; `flows`, `sequence` and `focus` belong to their step only.

- `show` lists what appears in this step. An edge appears when it and both its ends are shown, so list the edge together with the node that completes it.
- `state` colors a node: `ok`, `warn`, `error`, `busy`, `off`, … Use it for what changed, not as decoration. `null` clears it.
- `tags` put small pills on a node: a version, an address, a count. Short text.
- `flows` run together and repeat. `sequence` runs one flow after another, which reads as a numbered story. A flow follows edges: `path: ['user', 'gateway', 'service']` needs an edge for each pair, in either direction.
- `on: { arrive: { state: {...} } }` on a flow changes the picture when the packet lands. That is how "the pod becomes ready after the probe" is told.
- `focus` zooms the camera to some elements. Use it in big scenes; a small scene should stay whole.
- `body` is short: two or three sentences. `[[text|id]]` links a word to an element, which highlights when the reader hovers the word. Put the one thing to remember in a `callout`.

## 5. Check

```
npm run scene -- check my-scene
npm run typecheck
npm run scene -- describe my-scene
```

`check` prints errors (the scene will not open: an unknown id, a flow with no edge under it, overlapping nodes) and warnings (it opens but looks wrong: a cut label, an edge across a node, an element no step shows). `npm run scene -- rules` explains each warning. Fix them; a warning left in place should be one you looked at and decided to keep.

`typecheck` finds what `check` does not look for: a value of the wrong type, such as a number where a text belongs.

`describe` prints a map of the grid and, per step, what appears, changes and flows. Read it top to bottom as the story it tells.

## 6. Look

```
npm run shots -- my-scene     # one image per step into shots/
npm run dev                   # http://localhost:5173/#/my-scene
```

Things only eyes catch: labels that touch, an arrow that enters a node from an odd side, a zone label over an edge, a step where nothing seems to happen, a picture that is lopsided.

## 7. Adjust by hand

`npm run dev`, open the scene and press Edit (or go to `#/edit/my-scene`).

- Drag blocks (they snap to tenths of a cell, Shift: halves, Alt: free). Drag the corner to resize, the round arrow button onto another block to connect them.
- Click selects; Shift+click adds; Shift+drag on empty paper selects a region. Double-click anything to rename it, an arrow to add a bend point.
- The left side adds blocks: the most used ones are in view, the rest is folded by category and found by the search. Click one, or drag it to its place.
- The right side shows one thing. With nothing selected it is the current step: title, text, "Show or hide things" (then click on the picture) and its movement. With something selected it is that thing: name, look, and whether it is visible and what status it has in this step. Every other field is under "More options".
- The strip at the bottom is the steps: add, copy, reorder (drag), delete.
- What is hidden in the current step is drawn faded, so it can still be selected and shown.
- When the checks find something, a button in the top bar says how many; a click on an entry takes you there. They are what `check` would say.
- Undo is Ctrl+Z. Saving is automatic.

Changes go straight into the scene file. Only the changed values are rewritten; comments and the rest of the file stay as they were. Keep the file plain data: one `defineScene({...})` literal, no variables, helpers or spreads. If a value you change is computed by code in the file, the editor asks before replacing it with plain data.

## Review list

- Does every step title say what changes?
- Is every element shown by some step, and explained when it appears?
- Does every flow run over visible edges, in the direction the text says?
- Are states used for meaning (red is a problem, not a brand color)?
- Would the first step make sense to someone who sees nothing else?
- No real host names, addresses or people in a scene that is not under `src/scenes/work/`.
