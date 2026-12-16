<p align="center">
  <img src="public/logo.svg" width="112" height="112" alt="">
</p>

<h1 align="center">devsecopsflow</h1>

<p align="center">Hand-drawn system diagrams that you step through like slides.</p>

<p align="center">
  <a href="https://github.com/LywwKkA-aD/devsecopsflow/actions/workflows/ci.yml"><img src="https://github.com/LywwKkA-aD/devsecopsflow/actions/workflows/ci.yml/badge.svg" alt="CI"></a>
  <a href="https://github.com/LywwKkA-aD/devsecopsflow/releases"><img src="https://img.shields.io/github/v/release/LywwKkA-aD/devsecopsflow" alt="Latest release"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue" alt="MIT license"></a>
</p>

<p align="center">
  <img src="docs/assets/viewer.png" width="900" alt="A release explained in seven steps: the picture on the left, the text of the current step on the right">
</p>

Explain how a system works one step at a time. Blocks appear, requests run along the arrows, things change status, and a short text says what each step means. It is made for what DevSecOps people explain again and again: how a request gets in, how a release goes out, what happens when a secret leaks.

A scene is one small file of plain data. Write it by hand, let an AI agent write it, or build it in the editor: all three work on the same file.

## What you get

- **137 drawn blocks** in one sketchy style: servers, networks, pipelines, data, security, AI. Light and dark.
- **Steps that build up.** Each step adds to the picture. Packets move, statuses and tags change, the camera zooms in on the part that matters.
- **An editor for people.** Drag blocks, connect them, choose what each step shows. The rare settings wait under "More options".
- **Checks before you look.** `npm run scene -- check` finds broken references and what would look wrong: a cut label, an arrow across a block.
- **Made for AI agents too.** [AGENTS.md](AGENTS.md) and the docs tell an agent how to write a scene, check it and read it back as text.
- **Private by folder.** Scenes in `src/scenes/work/` are git-ignored and left out of `npm run build`.

## Quick start

```sh
git clone https://github.com/LywwKkA-aD/devsecopsflow.git
cd devsecopsflow
npm install
npm run dev
```

Open `http://localhost:5173`. Two example scenes are there: step through one, then press **Edit**.

<p align="center">
  <img src="docs/assets/editor.png" width="900" alt="The editor: blocks to add on the left, the picture in the middle, the current step on the right">
</p>

## A scene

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

Save it as `src/scenes/mini.ts` and it is on the index. `npm run scene -- new my-scene "My scene"` starts one from a template, `npm run scene -- check` says what is wrong with it: a broken reference, a value a field does not take, a misspelled key.

## Docs

| Page | What is in it |
| --- | --- |
| [Writing a scene](docs/authoring.md) | How to plan a scene that explains something |
| [Scene reference](docs/scenes.md) | Every field: blocks, arrows, zones, steps, movement |
| [Blocks](docs/components.md) | The drawn blocks and what each one stands for |
| [The editor](docs/editor.md) | The screen, the keys, how saving works, safety |
| [The viewer](docs/viewer.md) | Pages, keys, export to SVG, hosting |
| [Private scenes](docs/private-scenes.md) | Keeping real infrastructure out of git and out of builds |
| [Extending](docs/extending.md) | Adding a block, a packet kind, a status, a field |
| [Working on the code](docs/development.md) | Scripts, tests, layout |

## Good to know

- The editor writes files, so it exists only in the dev server and answers only to the page on your own machine. The details are in [the editor's safety notes](docs/editor.md#safety).
- At run time it needs only [rough.js](https://roughjs.com) and the Inter font.
- Developed and tested on Node 26.

## License

[MIT](LICENSE)
