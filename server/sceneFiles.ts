/** Scene files on disk, for the CLI and the editor's dev-server plugin (Node only). */
import { existsSync, lstatSync, readdirSync, realpathSync } from 'node:fs'
import { dirname, join, relative, resolve, sep } from 'node:path'
import { pathToFileURL } from 'node:url'
import { sceneIdProblem } from '../src/model/sceneId.ts'
import type { Scene } from '../src/model/types.ts'
import { printString } from './print.ts'

export interface SceneRoots {
  /** `src/scenes`: a scene id is the path under it. */
  scenes: string
  /** `tests/fixtures/scenes`: a fixture's id is its file name. */
  fixtures: string
  /** `src`, for the import path of `defineScene` in new files. */
  src: string
}

export const rootsOf = (root: string = process.cwd()): SceneRoots => ({
  scenes: resolve(root, 'src/scenes'),
  fixtures: resolve(root, 'tests/fixtures/scenes'),
  src: resolve(root, 'src'),
})

export interface SceneFile { id: string; file: string; fixture: boolean }

function walk(dir: string): string[] {
  if (!existsSync(dir)) return []
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = join(dir, e.name)
    if (e.isDirectory()) return walk(p)
    return e.isFile() && e.name.endsWith('.ts') ? [p] : []
  })
}

/** Every scene file: `src/scenes/**` (except the loader), then the fixtures when asked for. */
export function listSceneFiles(roots: SceneRoots, opts: { fixtures?: boolean } = {}): SceneFile[] {
  const id = (dir: string, file: string) => relative(dir, file).slice(0, -3).split(sep).join('/')
  const out = walk(roots.scenes)
    .filter((f) => f !== join(roots.scenes, 'index.ts'))
    .map((file) => ({ id: id(roots.scenes, file), file, fixture: false }))
  if (opts.fixtures) for (const file of walk(roots.fixtures)) out.push({ id: id(roots.fixtures, file), file, fixture: true })
  return out.sort((a, b) => a.id.localeCompare(b.id))
}

/**
 * The file a scene id maps to under `dir`, or null when the id is not a valid scene id. The id
 * is checked first, so the result can never leave `dir`; the final prefix test is a second lock.
 */
export function fileForId(dir: string, id: string): string | null {
  if (sceneIdProblem(id) !== null) return null
  const file = resolve(dir, `${id}.ts`)
  return file.startsWith(dir + sep) ? file : null
}

/**
 * Whether `file` really is inside `dir`: no folder on the way to it is a symbolic link that leads
 * out. The file itself need not exist (its nearest existing folder is what is checked).
 */
export function staysInside(dir: string, file: string): boolean {
  if (!file.startsWith(dir + sep) || !existsSync(dir)) return false
  let at = dirname(file)
  while (!existsSync(at)) at = dirname(at)
  const real = realpathSync(at)
  const root = realpathSync(dir)
  return real === root || real.startsWith(root + sep)
}

/**
 * Whether the way from `dir` down to `file` holds no symbolic link: what exists of it so far is
 * where its name says. Stricter than `staysInside`, which lets a link point elsewhere inside `dir`.
 */
export function isPlainPath(dir: string, file: string): boolean {
  if (!file.startsWith(dir + sep)) return false
  let at = dirname(file)
  // lstat, so a link that leads nowhere counts as there.
  while (at !== dir && !lstatSync(at, { throwIfNoEntry: false })) at = dirname(at)
  try {
    return realpathSync(at) === join(realpathSync(dir), relative(dir, at))
  } catch {
    return false
  }
}

/** Whether `file` is a scene file that exists in `dir`: a regular file, not a folder and not a link. */
const isSceneFile = (dir: string, file: string): boolean =>
  (lstatSync(file, { throwIfNoEntry: false })?.isFile() ?? false) && staysInside(dir, file)

/** The existing file of scene `id`, looking in `src/scenes` and then (when enabled) the fixtures. */
export function findSceneFile(roots: SceneRoots, id: string, opts: { fixtures?: boolean } = {}): SceneFile | null {
  const file = fileForId(roots.scenes, id)
  if (file && isSceneFile(roots.scenes, file)) return { id, file, fixture: false }
  const fx = opts.fixtures ? fileForId(roots.fixtures, id) : null
  if (fx && isSceneFile(roots.fixtures, fx)) return { id, file: fx, fixture: true }
  return null
}

/** Import path of `src/model/defineScene` as seen from a scene file. */
export function defineSceneImport(roots: SceneRoots, file: string): string {
  const rel = relative(dirname(file), join(roots.src, 'model/defineScene')).split(sep).join('/')
  return rel.startsWith('.') ? rel : `./${rel}`
}

/** A small working scene to start from. Scenes under `work/` are private (see docs/private-scenes.md). */
export function sceneTemplate(roots: SceneRoots, file: string, id: string, title: string): string {
  const priv = id.startsWith('work/') ? '  private: true,\n' : ''
  return `import { defineScene } from ${printString(defineSceneImport(roots, file))}

export default defineScene({
  id: ${printString(id)},
  title: ${printString(title)},
  summary: '',
${priv}  nodes: {
    user: { type: 'user', at: [0, 0], label: 'User' },
    app: { type: 'web-app', at: [2, 0], label: 'App' },
  },
  edges: {
    visit: { from: 'user', to: 'app', label: 'HTTPS' },
  },
  steps: [
    {
      title: 'First step',
      body: 'Describe what happens here.',
      show: '*',
      flows: [{ path: ['user', 'app'], kind: 'req' }],
    },
  ],
})
`
}

/** Evaluate a scene file in this Node process (the CLI runs under tsx, which compiles TypeScript). */
export async function importScene(file: string): Promise<Scene> {
  const mod = (await import(`${pathToFileURL(file).href}?t=${Date.now()}`)) as { default?: Scene }
  if (!mod.default || typeof mod.default !== 'object') throw new Error(`${file} has no default export of defineScene({...})`)
  return mod.default
}
