# Private scenes

Diagrams of real infrastructure should not end up in a public repository or on a public site. The folder decides:

- Scenes under `src/scenes/work/` are private, and so are notes in `docs/work/`. Both folders are git-ignored.
- A plain `npm run build` never contains them (a test checks this).
- The scene field `private: true` is only the label on the index card. It excludes nothing, so a private scene must live in that folder.

When they are loaded:

| Command | Private scenes |
| --- | --- |
| `npm run dev` | Shown. Do not expose the dev server with `--host` on a network you do not trust |
| `npm run build` | Left out |
| `VITE_PRIVATE_SCENES=1 npm run build` | Included, for a build you host privately |
| `vite build --mode development` | Included |
