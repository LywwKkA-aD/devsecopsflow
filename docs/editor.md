# The editor

`npm run dev`, then **Edit** in a scene's panel, **+ New scene** on the index, or `#/edit/<scene-id>`. The editor shows a few things at a time, named in plain words (a node is a *block*, an edge an *arrow*, a flow *movement*), and keeps the rest one click away under **More options**. Everything a scene file can hold can still be set here; nothing is reachable only from code.

## The screen

- **Picture** (middle): the real drawing at the current step. Drag blocks (snaps to 0.1 cell; Shift 0.5, Alt free), drag the corner handle to resize and the round arrow button onto another block to connect them. Double-click anything to rename it. Click an arrow to select it, double-click it to add a bend point, drag bend points. Drag a zone by its border to move its blocks. Shift+click adds to the selection, Shift+drag on empty paper selects a region. What is hidden in the current step is faded, not gone.
- **Add a block** (left): the most used blocks, then every category folded, and a search over all of them (`/`). Click a block to add it in view, or drag it to its place.
- **Panel** (right): one thing at a time.
  - Nothing selected: the current **step**. Its title and text, *Show or hide things* (then every click on the picture shows or hides that thing in this step), and its movement: *Add movement*, then click the blocks the dot visits.
  - Something selected: its name, its look, and what it does in this step (visible or hidden, status, tags). *Done* goes back to the step.
  - **More options** in each of these holds every other field, the most used on top: size, links to other scenes, position, id (renaming updates every reference), the sequence, metrics, camera focus and so on.
- **Steps** (bottom): click to stand on one, drag to reorder, *+ Add step*; copy, move and delete for the current one.
- **Top bar**: back to the viewer, the scene's name (opens its settings), undo and redo, the save state, what the checks found (only when there is something; a click on an entry goes there), play or stop the movement. **More** has fit to screen, the grid, mouse and keys, and new, copy and delete for scene files.

## Keys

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

## How saving works

Saving is automatic, half a second after a change.

- Only the values that changed are rewritten. Comments and the layout of the file stay, so a person and an agent can take turns on the same file.
- After each write the file is evaluated and compared with what the editor holds. If they differ, the old content is put back.
- Scene files are meant to be plain data. If a file computes a value (a variable, a call, a spread) and a change touches it, the editor asks before replacing it with plain data.
- A file changed outside the editor reloads the page.
- Deleted scenes are moved to `.trash/scenes/` (git-ignored), never removed.

## Safety

The editor writes files on your machine, so it is fenced in:

- It is part of the dev server only. A build contains neither its endpoints nor its code (a test checks this).
- It works only on the machine the dev server runs on: open the app as `localhost` or `127.0.0.1`.
- The endpoints that write files (`/__editor/…`) answer a request only when it comes over a loopback connection and from the app's own page (a token made at each start, a same-origin check). That keeps other web pages out. It does not keep out a program on the same machine: it can read the token from the page as a browser does. Do not run the dev server on a machine you share with people you do not trust.
- They touch only regular files under `src/scenes/` (and `tests/fixtures/scenes/` when the server runs with `VITE_TEST_SCENES=1`), and move deleted scenes to `.trash/scenes/`. Links that lead out of the scene folders are not followed, and a trash folder that is a link is refused.
- Opening a scene in the editor evaluates its file in the dev server's Node process, as `npm run scene` does. Edit only scenes you would also run.
- The viewer can be served to a network with `--host`. The Edit button is then shown only to the local page.
