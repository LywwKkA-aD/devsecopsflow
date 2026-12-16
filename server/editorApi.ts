/**
 * What the editor can do to scene files: read, save (patch, verify, roll back), create,
 * duplicate, delete. No HTTP here: `editorPlugin.ts` puts it behind the dev server.
 */
import { createHash } from 'node:crypto'
import { lstatSync, mkdirSync, readFileSync, renameSync, rmdirSync, rmSync, writeFileSync } from 'node:fs'
import { basename, dirname, join, relative, sep } from 'node:path'
import { applySceneId, sceneIdProblem } from '../src/model/sceneId.ts'
import type { Scene } from '../src/model/types.ts'
import { equal, moveImports, patchScene, sceneHeader, Unpatchable } from './patch.ts'
import { printSceneFile } from './print.ts'
import { defineSceneImport, fileForId, findSceneFile, isPlainPath, listSceneFiles, sceneTemplate, staysInside, type SceneFile, type SceneRoots } from './sceneFiles.ts'

export interface EditorDeps {
  roots: SceneRoots
  /** Whether the fixture scenes are served (and so may be edited). */
  fixtures: boolean
  /** Evaluate a scene file as it is on disk right now. */
  load(file: string): Promise<Scene>
  /** Called with every file the API writes or removes, before the change (the plugin uses it to tell its own writes from outside edits). */
  touched?(file: string, content: string | null): void
  /** Where deleted scene files are moved to; never removed from there. */
  trash: string
}

export interface ApiResult { status: number; body: Record<string, unknown> }

export const hashOf = (text: string): string => createHash('sha256').update(text).digest('hex').slice(0, 16)

const fail = (status: number, error: string, extra: Record<string, unknown> = {}): ApiResult => ({ status, body: { error, ...extra } })
const ok = (body: Record<string, unknown>): ApiResult => ({ status: 200, body })
const str = (v: unknown): v is string => typeof v === 'string'
const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)

/** Deepest nesting accepted in a scene; a real one needs about eight levels. */
export const MAX_DEPTH = 32

/** Why `value` cannot be written as scene data (it came in as JSON, so it holds only plain values). */
function dataProblem(value: unknown, depth = 0): string | null {
  if (typeof value !== 'object' || value === null) return null
  if (depth >= MAX_DEPTH) return `scene data is nested deeper than ${MAX_DEPTH} levels`
  if (Array.isArray(value)) {
    for (const item of value) {
      const problem = dataProblem(item, depth + 1)
      if (problem) return problem
    }
    return null
  }
  for (const key of Object.keys(value)) {
    // In an object literal `__proto__: x` sets the prototype instead of a field.
    if (key === '__proto__') return 'a key cannot be "__proto__"'
    const problem = dataProblem((value as Record<string, unknown>)[key], depth + 1)
    if (problem) return problem
  }
  return null
}

/** The least a payload must be to be written as a scene; the editor shows real validation itself. */
function sceneShapeProblem(scene: unknown): string | null {
  if (!isRecord(scene)) return 'scene must be an object'
  const data = dataProblem(scene)
  if (data) return data
  if (!str(scene.id) || !str(scene.title)) return 'scene.id and scene.title must be strings'
  if (!isRecord(scene.nodes)) return 'scene.nodes must be an object'
  if (!Array.isArray(scene.steps)) return 'scene.steps must be an array'
  for (const key of ['edges', 'groups'] as const) if (scene[key] !== undefined && !isRecord(scene[key])) return `scene.${key} must be an object`
  return null
}

/** A request that is turned down with 400 from deep inside an action. */
class Refused extends Error {}

export function createEditorApi(deps: EditorDeps) {
  const { roots } = deps
  const project = dirname(roots.src)
  /** An error as text for the page, without where the project is on this machine. */
  const said = (e: unknown): string => {
    let text = 'the action failed'
    try {
      text = e instanceof Error ? e.message : String(e)
    } catch {
      // a thrown value that cannot be turned into text
    }
    return text.split(project + sep).join('').split(project).join('.')
  }
  /** Whether anything is at `file`, a link that leads nowhere included (writing to one would create its target). */
  const taken = (file: string): boolean => lstatSync(file, { throwIfNoEntry: false }) !== undefined
  const inRoots = (file: string): boolean => staysInside(roots.scenes, file) || staysInside(roots.fixtures, file)
  const find = (id: unknown): SceneFile | null => (str(id) ? findSceneFile(roots, id, { fixtures: deps.fixtures }) : null)
  const write = (file: string, content: string) => {
    if (!inRoots(file) || lstatSync(file, { throwIfNoEntry: false })?.isSymbolicLink()) throw new Refused('this scene file, or a folder on the way to it, is a link that leads out of the scene folders')
    deps.touched?.(file, content)
    mkdirSync(dirname(file), { recursive: true })
    writeFileSync(file, content)
  }
  /** Remove the folders a moved or deleted scene left empty, up to (not including) the scene roots. */
  const tidy = (file: string) => {
    for (let dir = dirname(file); dir.startsWith(roots.scenes + sep) || dir.startsWith(roots.fixtures + sep); dir = dirname(dir)) {
      try {
        rmdirSync(dir) // fails on a folder that still has something in it, which ends the walk
      } catch {
        return
      }
    }
  }
  const remove = (file: string) => {
    deps.touched?.(file, null)
    rmSync(file, { force: true })
    tidy(file)
  }
  /** The file a (new) id maps to, in the same root as `like`. */
  const target = (id: string, like: SceneFile | null): string | null =>
    like?.fixture ? (id.includes('/') ? null : fileForId(roots.fixtures, id)) : fileForId(roots.scenes, id)

  async function scene(p: Record<string, unknown>): Promise<ApiResult> {
    const found = find(p.id)
    if (!found) return fail(404, `no scene "${String(p.id)}"`)
    const source = readFileSync(found.file, 'utf8')
    try {
      const loaded = JSON.parse(JSON.stringify(await deps.load(found.file))) as Scene
      return ok({ id: found.id, scene: loaded, hash: hashOf(source), file: relative(dirname(roots.src), found.file), fixture: found.fixture })
    } catch (e) {
      return fail(422, 'the scene file cannot be evaluated', { detail: said(e), hash: hashOf(source) })
    }
  }

  async function save(p: Record<string, unknown>): Promise<ApiResult> {
    const found = find(p.id)
    if (!found) return fail(404, `no scene "${String(p.id)}"`)
    const shape = sceneShapeProblem(p.scene)
    if (shape) return fail(400, shape)
    const next = JSON.parse(JSON.stringify(p.scene)) as Scene
    const source = readFileSync(found.file, 'utf8')
    if (p.baseHash !== hashOf(source)) return fail(409, 'the file changed on disk since the editor loaded it', { conflict: true, hash: hashOf(source) })

    let file = found.file
    if (next.id !== found.id) {
      const problem = sceneIdProblem(next.id)
      if (problem) return fail(400, `"${next.id}" cannot be a scene id: ${problem}`)
      const moved = target(next.id, found)
      if (!moved) return fail(400, 'a fixture scene keeps its id as a plain file name')
      if (taken(moved) || find(next.id)) return fail(409, `scene "${next.id}" already exists`)
      file = moved
    }
    const moved = file !== found.file
    const relocate = (text: string) => (moved ? moveImports(text, found.file, file) : text)

    let out: string
    let flattened: string[] = []
    if (p.rewrite === true) {
      out = printSceneFile(next, defineSceneImport(roots, file), sceneHeader(source, found.file))
    } else {
      let old: Scene
      try {
        old = JSON.parse(JSON.stringify(await deps.load(found.file))) as Scene
      } catch (e) {
        return fail(409, 'the scene file cannot be evaluated, so it cannot be patched', { needsConfirm: { rewrite: true, reason: said(e) } })
      }
      try {
        const res = patchScene(source, old, next, found.file)
        flattened = res.flattened
        out = relocate(res.source)
      } catch (e) {
        if (!(e instanceof Unpatchable)) throw e
        return fail(409, 'the file is not written as defineScene({...})', { needsConfirm: { rewrite: true, reason: e.message } })
      }
      if (flattened.length && p.confirm !== true) return fail(409, 'parts of the scene are produced by code', { needsConfirm: { flattened } })
    }

    // Evaluating the file took a moment: an edit made outside in that time must not be written over.
    const current = hashOf(readFileSync(found.file, 'utf8'))
    if (current !== hashOf(source)) return fail(409, 'the file changed on disk since the editor loaded it', { conflict: true, hash: current })
    write(file, out)
    if (moved) remove(found.file)
    let problem: string | null = null
    try {
      const loaded = JSON.parse(JSON.stringify(await deps.load(file))) as Scene
      if (!equal(loaded, next)) problem = 'the written file does not evaluate to the edited scene'
    } catch (e) {
      problem = `the written file cannot be evaluated: ${said(e)}`
    }
    if (problem) {
      // Roll back to exactly what was there.
      if (moved) remove(file)
      write(found.file, source)
      return p.rewrite === true
        ? fail(500, problem)
        : fail(409, problem, { needsConfirm: { rewrite: true, reason: problem } })
    }
    return ok({ id: next.id, hash: hashOf(out), flattened, moved })
  }

  async function create(p: Record<string, unknown>): Promise<ApiResult> {
    if (!str(p.id)) return fail(400, 'id must be a string')
    const problem = sceneIdProblem(p.id)
    const file = fileForId(roots.scenes, p.id)
    if (problem || !file) return fail(400, `"${p.id}" cannot be a scene id: ${problem}`)
    if (taken(file) || find(p.id)) return fail(409, `scene "${p.id}" already exists`)
    write(file, sceneTemplate(roots, file, p.id, str(p.title) && p.title.trim() ? p.title.trim() : p.id))
    try {
      if ((await deps.load(file)).id !== p.id) throw new Error('the new file does not evaluate to the scene')
    } catch (e) {
      remove(file)
      return fail(500, said(e))
    }
    return ok({ id: p.id })
  }

  async function duplicate(p: Record<string, unknown>): Promise<ApiResult> {
    const found = find(p.id)
    if (!found) return fail(404, `no scene "${String(p.id)}"`)
    if (!str(p.newId)) return fail(400, 'newId must be a string')
    const problem = sceneIdProblem(p.newId)
    const file = target(p.newId, found)
    if (problem || !file) return fail(400, `"${p.newId}" cannot be a scene id: ${problem ?? 'a fixture scene keeps its id as a plain file name'}`)
    if (taken(file) || find(p.newId)) return fail(409, `scene "${p.newId}" already exists`)
    const source = readFileSync(found.file, 'utf8')
    const old = JSON.parse(JSON.stringify(await deps.load(found.file))) as Scene
    const next = applySceneId({ ...old, title: str(p.title) && p.title.trim() ? p.title.trim() : `${old.title} (copy)` }, p.newId)
    let out: string
    try {
      out = moveImports(patchScene(source, old, next, found.file).source, found.file, file)
    } catch {
      out = printSceneFile(next, defineSceneImport(roots, file), sceneHeader(source, found.file))
    }
    write(file, out)
    try {
      if (!equal(JSON.parse(JSON.stringify(await deps.load(file))), next)) throw new Error('the copy does not evaluate to the scene')
    } catch (e) {
      remove(file)
      return fail(500, said(e))
    }
    return ok({ id: p.newId })
  }

  /** Scene files are moved to the trash folder, never removed: private scenes are not in git. */
  function del(p: Record<string, unknown>): ApiResult {
    const found = find(p.id)
    if (!found) return fail(404, `no scene "${String(p.id)}"`)
    const stamp = new Date().toISOString().replace(/[:.]/g, '-')
    // Folders of the id stay folders: one flat name could be longer than a file name may be.
    const kept = join(deps.trash, `${found.id}.${stamp}.ts`)
    // The trash is a plain folder of the project: a link on the way to it is not followed, wherever it leads.
    if (!isPlainPath(dirname(roots.src), kept)) return fail(400, 'the trash folder is not a plain folder of the project')
    mkdirSync(dirname(kept), { recursive: true })
    deps.touched?.(found.file, null)
    renameSync(found.file, kept)
    tidy(found.file)
    return ok({ id: found.id, trashed: relative(dirname(roots.src), kept) })
  }

  function list(): ApiResult {
    return ok({ scenes: listSceneFiles(roots, { fixtures: deps.fixtures }).map((f) => ({ id: f.id, fixture: f.fixture, file: basename(f.file) })) })
  }

  async function run(action: string, p: Record<string, unknown>): Promise<ApiResult> {
    try {
      switch (action) {
        case 'scene': return await scene(p)
        case 'save': return await save(p)
        case 'create': return await create(p)
        case 'duplicate': return await duplicate(p)
        case 'delete': return del(p)
        case 'list': return list()
        default: return fail(400, `unknown action "${action}"`)
      }
    } catch (e) {
      return fail(e instanceof Refused ? 400 : 500, said(e))
    }
  }

  /** Actions run one after another: two saves at once would read and write the same file in turns. */
  let queue: Promise<unknown> = Promise.resolve()

  return {
    /** Run one action. Unknown actions and non-object payloads are 400; unexpected failures are 500. */
    handle(action: string, payload: unknown): Promise<ApiResult> {
      const result = queue.then(() => run(action, isRecord(payload) ? payload : {}))
      queue = result.catch(() => undefined) // a failure must not stop what comes after it
      return result
    },
  }
}

export type EditorApi = ReturnType<typeof createEditorApi>
