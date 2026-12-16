# The viewer

`npm run dev`, then open `http://localhost:5173`.

## Pages

| Address | What it shows |
| --- | --- |
| `#/` | The index: one card per folder, then the scenes without one |
| `#/folder/<name>` | The scenes of one folder |
| `#/<scene-id>/<step>` | A scene at a step, counted from 1. Any step can be linked to; scene ids may contain `/` |
| `#/gallery` | Every block, in every status |
| `#/edit/<scene-id>/<step>` | The editor (dev server only), see [editor.md](editor.md) |

## Keys

| Key | Action |
| --- | --- |
| Right / Left | Next / previous step |
| Home / End | First / last step |
| Space | Start or stop autoplay (on a focused button or link, Space presses that instead) |
| `0` | Fit the diagram to the view |

## Mouse and touch

- Wheel zooms around the pointer, drag moves the picture, double click fits it again.
- On a touch screen two fingers move and pinch to zoom. Below 900 px a one-finger vertical swipe scrolls the page, and the step buttons stay pinned to the bottom.
- A click on a block or zone with a `link` opens that scene. The browser's Back returns.
- Hovering a highlighted term in the text highlights its element in the picture.

## The side panel

The step's title and text, a callout if it has one, numbers (`metrics`), the list of steps, a legend of the packet kinds and zones in view, and **Export SVG**. The theme switch is in the top bar. The export is the final picture of the current step, framed on the drawing whatever the zoom, with colors resolved and the Inter glyphs it uses embedded, so the file looks the same anywhere.

## Hosting it

`npm run build` writes a static site into `dist/`. It has the viewer and the public scenes, and neither the editor nor private scenes (see [private-scenes.md](private-scenes.md)).
