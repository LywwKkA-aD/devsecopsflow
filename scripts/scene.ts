/**
 * Scene tools that need no browser:
 *
 *   npm run scene -- list                    scene ids and step counts
 *   npm run scene -- check [id...]           validation errors and lint warnings (all scenes when no id)
 *   npm run scene -- describe <id>           storyboard and a text map of the layout
 *   npm run scene -- new <id> [title]        create src/scenes/<id>.ts from a template
 *   npm run scene -- components [--check]    write (or verify) docs/components.md
 *   npm run scene -- rules                   what each lint rule means
 *
 * Flags: `--fixtures` also sees tests/fixtures/scenes, `--strict` makes warnings fail `check`.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join, relative } from 'node:path'
import { componentInfo, variantsOf } from '../src/components/catalog'
import { componentsMarkdown } from '../src/components/catalogDoc'
import { describeScene } from '../src/model/describe'
import { LINT_RULES, lintScene } from '../src/model/lint'
import { sceneIdProblem } from '../src/model/sceneId'
import type { Scene } from '../src/model/types'
import { validateLinks, validateScene } from '../src/model/validate'
import { fileForId, findSceneFile, importScene, listSceneFiles, rootsOf, sceneTemplate, type SceneFile } from '../server/sceneFiles'

const argv = process.argv.slice(2)
const flags = new Set(argv.filter((a) => a.startsWith('--')))
const [command, ...args] = argv.filter((a) => !a.startsWith('--'))
const roots = rootsOf()
const fixtures = flags.has('--fixtures')
const rel = (file: string) => relative(process.cwd(), file)

class UsageError extends Error {}

function pick(ids: string[]): SceneFile[] {
  if (ids.length === 0) return listSceneFiles(roots, { fixtures })
  // A file whose path cannot be a scene id is not found by id; it is still listed, so `check <id>` can say what is wrong with it.
  const listed = ids.some((id) => sceneIdProblem(id) !== null) ? listSceneFiles(roots, { fixtures: true }) : []
  return ids.map((id) => {
    const found = findSceneFile(roots, id, { fixtures: true }) ?? listed.find((f) => f.id === id)
    if (!found) throw new UsageError(`no scene "${id}" (looked for src/scenes/${id}.ts). Run: npm run scene -- list`)
    return found
  })
}

async function load(files: SceneFile[]): Promise<{ file: SceneFile; scene?: Scene; error?: string }[]> {
  return Promise.all(files.map(async (file) => {
    try {
      return { file, scene: await importScene(file.file) }
    } catch (e) {
      return { file, error: e instanceof Error ? e.message : String(e) }
    }
  }))
}

const hasComponent = (type: string) => componentInfo(type) !== undefined

async function list(): Promise<number> {
  for (const { file, scene, error } of await load(pick([]))) {
    console.log(error ? `${file.id}  (cannot load: ${error})` : `${file.id}  ${scene!.steps.length} steps  ${scene!.title}`)
  }
  return 0
}

async function check(ids: string[]): Promise<number> {
  const loaded = await load(pick(ids))
  // Links are checked against every scene, not only the ones named.
  const everything = ids.length ? await load(listSceneFiles(roots, { fixtures: true })) : loaded
  const links = validateLinks(everything.flatMap((l) => (l.scene ? [l.scene] : [])))
  let errors = 0
  let warnings = 0
  for (const { file, scene, error } of loaded) {
    const lines: string[] = []
    // A file can sit where no scene can be opened: under a page of the app, or with a step number for a name.
    const badId = sceneIdProblem(file.id)
    if (badId) {
      lines.push(`  error  ${rel(file.file)}  the path makes the id "${file.id}": ${badId}`)
      errors++
    }
    if (error || !scene) {
      lines.push(`  error  ${rel(file.file)}  cannot load: ${error}`)
      errors++
    } else {
      const errs = [
        ...(scene.id === file.id ? [] : [{ path: 'id', message: `id is "${scene.id}" but the file path makes it "${file.id}"` }]),
        ...validateScene(scene, { hasComponent }),
        ...links.filter((e) => e.path.startsWith(`${scene.id}: `)).map((e) => ({ ...e, path: e.path.slice(scene.id.length + 2) })),
      ]
      for (const e of errs) lines.push(`  error  ${e.path}  ${e.message}`)
      errors += errs.length
      // Lint assumes a valid scene: on errors it would mostly repeat them.
      const warns = errs.length ? [] : lintScene(scene, { variantsOf })
      for (const w of warns) lines.push(`  warn   ${w.path}  [${w.rule}] ${w.message}`)
      warnings += warns.length
    }
    console.log(`${file.id}: ${lines.length ? '' : 'ok'}`)
    for (const l of lines) console.log(l)
  }
  console.log(`\n${loaded.length} scene${loaded.length === 1 ? '' : 's'}, ${errors} error${errors === 1 ? '' : 's'}, ${warnings} warning${warnings === 1 ? '' : 's'}`)
  if (warnings) console.log('What a rule means and how to fix it: npm run scene -- rules')
  return errors > 0 || (flags.has('--strict') && warnings > 0) ? 1 : 0
}

async function describe(ids: string[]): Promise<number> {
  if (ids.length === 0) throw new UsageError('describe needs a scene id')
  for (const { file, scene, error } of await load(pick(ids))) {
    if (error || !scene) throw new Error(`${rel(file.file)}: cannot load: ${error}`)
    console.log(describeScene(scene))
  }
  return 0
}

function create(id: string | undefined, title: string | undefined): number {
  if (!id) throw new UsageError('new needs a scene id, e.g. npm run scene -- new deploy-flow "Deploy flow"')
  const problem = sceneIdProblem(id)
  const file = fileForId(roots.scenes, id)
  if (problem || !file) throw new UsageError(`"${id}" cannot be a scene id: ${problem}`)
  if (existsSync(file)) throw new UsageError(`${rel(file)} already exists`)
  mkdirSync(dirname(file), { recursive: true })
  writeFileSync(file, sceneTemplate(roots, file, id, title ?? id), { flag: 'wx' })
  console.log(`created ${rel(file)}\nnext: edit it, then npm run scene -- check ${id}`)
  return 0
}

function components(): number {
  const file = join(process.cwd(), 'docs/components.md')
  const text = componentsMarkdown()
  if (flags.has('--check')) {
    const current = existsSync(file) ? readFileSync(file, 'utf8') : ''
    if (current === text) return 0
    console.error('docs/components.md is out of date. Run: npm run scene -- components')
    return 1
  }
  writeFileSync(file, text)
  console.log(`wrote ${rel(file)}`)
  return 0
}

function rules(): number {
  for (const [rule, text] of Object.entries(LINT_RULES)) console.log(`${rule}\n  ${text}\n`)
  return 0
}

async function main(): Promise<number> {
  switch (command) {
    case 'list': return list()
    case 'check': return check(args)
    case 'describe': return describe(args)
    case 'new': return create(args[0], args.slice(1).join(' ') || undefined)
    case 'components': return components()
    case 'rules': return rules()
    default:
      throw new UsageError(`${command ? `unknown command "${command}"` : 'no command'}. Commands: list, check [id...], describe <id>, new <id> [title], components, rules`)
  }
}

main().then((code) => process.exit(code), (e: unknown) => {
  console.error(e instanceof Error ? e.message : e)
  process.exit(e instanceof UsageError ? 2 : 1)
})
