import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createEditorApi, hashOf, MAX_DEPTH, type EditorDeps } from '../../server/editorApi'
import { isLoopback, refusal, TOKEN_HEADER } from '../../server/editorPlugin'
import { rootsOf } from '../../server/sceneFiles'
import { componentInfo } from '../../src/components/catalog'
import type { Scene } from '../../src/model/types'
import { validateScene } from '../../src/model/validate'
import { evalScene } from './helpers/evalScene'

const DEMO = `import { defineScene } from '../model/defineScene'

/** Demo notes. */
export default defineScene({
  id: 'demo',
  title: 'Demo',
  nodes: {
    a: { type: 'box', at: [0, 0], label: 'A' }, // first
    b: { type: 'box', at: [2, 0], label: 'B' },
  },
  edges: {
    ab: { from: 'a', to: 'b' },
  },
  steps: [
    { title: 'One', show: '*' },
  ],
})
`
const GENERATED = `import { defineScene } from '../model/defineScene'
const nodes = { a: { type: 'box', at: [0, 0] } }
export default defineScene({
  id: 'gen',
  title: 'Gen',
  nodes,
  steps: [
    { title: 'One', show: '*' },
  ],
})
`

let root: string
let touched: [string, string | null][]
let deps: EditorDeps
let api: ReturnType<typeof createEditorApi>
const file = (rel: string) => join(root, rel)
const read = (rel: string) => readFileSync(file(rel), 'utf8')

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'dsf-editor-'))
  mkdirSync(file('src/scenes/work'), { recursive: true })
  mkdirSync(file('tests/fixtures/scenes'), { recursive: true })
  writeFileSync(file('src/scenes/demo.ts'), DEMO)
  writeFileSync(file('src/scenes/gen.ts'), GENERATED)
  writeFileSync(file('src/scenes/index.ts'), 'export const loader = 1\n')
  writeFileSync(file('tests/fixtures/scenes/fix.ts'), DEMO.replace("id: 'demo'", "id: 'fix'").replace('../model/', '../../../src/model/'))
  touched = []
  deps = {
    roots: rootsOf(root),
    fixtures: false,
    trash: file('.trash/scenes'),
    load: async (f) => evalScene(readFileSync(f, 'utf8')),
    touched: (f, c) => touched.push([f.slice(root.length + 1), c]),
  }
  api = createEditorApi(deps)
})
afterEach(() => rmSync(root, { recursive: true, force: true }))

const get = async (id: string) => (await api.handle('scene', { id })).body as { scene: Scene; hash: string }

describe('scene', () => {
  it('returns the evaluated scene and the hash of its file', async () => {
    const r = await api.handle('scene', { id: 'demo' })
    expect(r.status).toBe(200)
    expect((r.body.scene as Scene).nodes.a.label).toBe('A')
    expect(r.body.hash).toBe(hashOf(DEMO))
    expect(r.body.file).toBe('src/scenes/demo.ts')
  })
  it.each(['nope', '../demo', 'index', 'work/../demo', '/etc/passwd', 'demo.ts', 'fix', '', 'src/scenes/demo'])('does not find %j', async (id) => {
    expect((await api.handle('scene', { id })).status).toBe(404)
  })
  it('does not find anything for a non-string id', async () => {
    expect((await api.handle('scene', { id: ['demo'] })).status).toBe(404)
    expect((await api.handle('scene', null)).status).toBe(404)
  })
  it('serves fixtures only when they are enabled', async () => {
    api = createEditorApi({ ...deps, fixtures: true })
    expect((await api.handle('scene', { id: 'fix' })).status).toBe(200)
  })
  it('answers 422 for a file that cannot be evaluated', async () => {
    writeFileSync(file('src/scenes/demo.ts'), 'export default defineScene({ oops\n')
    const r = await api.handle('scene', { id: 'demo' })
    expect(r.status).toBe(422)
    expect(typeof r.body.detail).toBe('string')
  })
})

describe('save', () => {
  it('patches the file and returns the new hash', async () => {
    const { scene, hash } = await get('demo')
    scene.nodes.a.at = [1, 1]
    const r = await api.handle('save', { id: 'demo', scene, baseHash: hash })
    expect(r.status).toBe(200)
    const src = read('src/scenes/demo.ts')
    expect(src).toContain("a: { type: 'box', at: [1, 1], label: 'A' }, // first")
    expect(src).toContain('/** Demo notes. */')
    expect(r.body.hash).toBe(hashOf(src))
    expect(touched).toEqual([['src/scenes/demo.ts', src]])
  })
  it('refuses when the file changed since it was loaded, and leaves it alone', async () => {
    const { scene, hash } = await get('demo')
    const edited = DEMO.replace("title: 'Demo'", "title: 'Edited outside'")
    writeFileSync(file('src/scenes/demo.ts'), edited)
    scene.title = 'Mine'
    const r = await api.handle('save', { id: 'demo', scene, baseHash: hash })
    expect(r.status).toBe(409)
    expect(r.body.conflict).toBe(true)
    expect(r.body.hash).toBe(hashOf(edited))
    expect(read('src/scenes/demo.ts')).toBe(edited)
  })
  it('asks before replacing code with data, then does it', async () => {
    const { scene, hash } = await get('gen')
    scene.nodes.a.at = [3, 3]
    const first = await api.handle('save', { id: 'gen', scene, baseHash: hash })
    expect(first.status).toBe(409)
    expect(first.body.needsConfirm).toEqual({ flattened: ['nodes'] })
    expect(read('src/scenes/gen.ts')).toBe(GENERATED)
    const second = await api.handle('save', { id: 'gen', scene, baseHash: hash, confirm: true })
    expect(second.status).toBe(200)
    expect(second.body.flattened).toEqual(['nodes'])
    expect(await evalScene(read('src/scenes/gen.ts'))).toEqual(scene)
  })
  it('rolls back and offers a rewrite when the written file does not evaluate to the scene', async () => {
    const { scene, hash } = await get('demo')
    scene.title = 'Changed'
    let calls = 0
    api = createEditorApi({ ...deps, load: async (f) => (++calls === 2 ? { ...(await evalScene(readFileSync(f, 'utf8'))), title: 'Something else' } : evalScene(readFileSync(f, 'utf8'))) })
    const r = await api.handle('save', { id: 'demo', scene, baseHash: hash })
    expect(r.status).toBe(409)
    expect((r.body.needsConfirm as { rewrite: boolean }).rewrite).toBe(true)
    expect(read('src/scenes/demo.ts')).toBe(DEMO)
  })
  it('rewrites the whole file on request, keeping the header comment', async () => {
    const { scene, hash } = await get('gen')
    scene.title = 'Plain now'
    const r = await api.handle('save', { id: 'gen', scene, baseHash: hash, rewrite: true })
    expect(r.status).toBe(200)
    const src = read('src/scenes/gen.ts')
    expect(src.startsWith("import { defineScene } from '../model/defineScene'\n\nexport default defineScene({\n  id: 'gen',\n  title: 'Plain now',")).toBe(true)
    expect(src).not.toContain('const nodes')
  })
  it('rewrites a file that cannot be evaluated', async () => {
    writeFileSync(file('src/scenes/demo.ts'), 'export default defineScene({ oops\n')
    const scene = await evalScene(DEMO)
    const hash = hashOf(read('src/scenes/demo.ts'))
    expect((await api.handle('save', { id: 'demo', scene, baseHash: hash })).body.needsConfirm).toMatchObject({ rewrite: true })
    expect((await api.handle('save', { id: 'demo', scene, baseHash: hash, rewrite: true })).status).toBe(200)
    expect(await evalScene(read('src/scenes/demo.ts'))).toEqual(scene)
  })
  it('moves the file when the id changes and fixes its imports', async () => {
    const { scene, hash } = await get('demo')
    const r = await api.handle('save', { id: 'demo', scene: { ...scene, id: 'work/deep/demo2', private: true }, baseHash: hash })
    expect(r.status).toBe(200)
    expect(r.body).toMatchObject({ id: 'work/deep/demo2', moved: true })
    expect(existsSync(file('src/scenes/demo.ts'))).toBe(false)
    const src = read('src/scenes/work/deep/demo2.ts')
    expect(src).toContain("from '../../../model/defineScene'")
    expect(src).toContain("id: 'work/deep/demo2',")
    expect(touched.map(([f, c]) => [f, c === null])).toEqual([['src/scenes/work/deep/demo2.ts', false], ['src/scenes/demo.ts', true]])
  })
  it.each([['../evil', 400], ['index', 400], ['folder/x', 400], ['gen', 409], ['a b', 400]])('refuses to rename to %j', async (id, status) => {
    const { scene, hash } = await get('demo')
    const r = await api.handle('save', { id: 'demo', scene: { ...scene, id }, baseHash: hash })
    expect(r.status).toBe(status)
    expect(read('src/scenes/demo.ts')).toBe(DEMO)
    expect(readdirSync(file('src')).sort()).toEqual(['scenes'])
  })
  it.each([[null], ['x'], [{ id: 'demo' }], [{ id: 'demo', title: 't', nodes: [], steps: [] }], [{ id: 'demo', title: 't', nodes: {}, steps: {} }]])(
    'refuses a payload that is not a scene: %j', async (scene) => {
      const r = await api.handle('save', { id: 'demo', scene, baseHash: hashOf(DEMO) })
      expect(r.status).toBe(400)
      expect(read('src/scenes/demo.ts')).toBe(DEMO)
    })
})

describe('create, duplicate, delete', () => {
  it('creates a scene that validates', async () => {
    const r = await api.handle('create', { id: 'work/new-one', title: "It's new" })
    expect(r.status).toBe(200)
    const scene = await evalScene(read('src/scenes/work/new-one.ts'))
    expect(scene).toMatchObject({ id: 'work/new-one', title: "It's new", private: true })
    expect(read('src/scenes/work/new-one.ts')).toContain("from '../../model/defineScene'")
    expect(validateScene(scene, { hasComponent: (t) => componentInfo(t) !== undefined })).toEqual([])
  })
  it.each([['demo', 409], ['../x', 400], ['index', 400], ['edit/x', 400], [42, 400]])('refuses to create %j', async (id, status) => {
    expect((await api.handle('create', { id })).status).toBe(status)
  })
  it('duplicates a scene under a new id', async () => {
    const r = await api.handle('duplicate', { id: 'demo', newId: 'work/copy' })
    expect(r.status).toBe(200)
    const copy = await evalScene(read('src/scenes/work/copy.ts'))
    expect(copy).toMatchObject({ id: 'work/copy', title: 'Demo (copy)', private: true })
    expect(read('src/scenes/work/copy.ts')).toContain('// first')
    expect(read('src/scenes/demo.ts')).toBe(DEMO)
    expect((await api.handle('duplicate', { id: 'demo', newId: 'gen' })).status).toBe(409)
    expect((await api.handle('duplicate', { id: 'demo', newId: '../x' })).status).toBe(400)
  })
  it('moves a deleted scene to the trash folder instead of removing it', async () => {
    const r = await api.handle('delete', { id: 'demo' })
    expect(r.status).toBe(200)
    expect(existsSync(file('src/scenes/demo.ts'))).toBe(false)
    const kept = readdirSync(file('.trash/scenes'))
    expect(kept).toHaveLength(1)
    expect(kept[0]).toMatch(/^demo\.\d{4}-.*\.ts$/)
    expect(read(`.trash/scenes/${kept[0]}`)).toBe(DEMO)
    expect((await api.handle('delete', { id: 'demo' })).status).toBe(404)
    expect((await api.handle('delete', { id: 'index' })).status).toBe(404)
  })
  it('lists scenes and rejects unknown actions', async () => {
    expect(((await api.handle('list', {})).body.scenes as { id: string }[]).map((s) => s.id)).toEqual(['demo', 'gen'])
    expect((await api.handle('nope', {})).status).toBe(400)
  })
})

describe('what a request may reach', () => {
  it('writes a title with quotes and line breaks as a string', async () => {
    const title = 'Line "one"\nit\'s two \\ three'
    expect((await api.handle('create', { id: 'odd', title })).status).toBe(200)
    expect((await evalScene(read('src/scenes/odd.ts'))).title).toBe(title)
  })
  it('removes a new scene that does not evaluate', async () => {
    api = createEditorApi({ ...deps, load: async () => { throw new Error('broken') } })
    expect((await api.handle('create', { id: 'work/deep/odd' })).status).toBe(500)
    expect(existsSync(file('src/scenes/work/deep'))).toBe(false)
  })
  it('refuses a "__proto__" key and data nested without end', async () => {
    const { scene, hash } = await get('demo')
    const proto = JSON.parse(JSON.stringify(scene).replace('"label":"A"', '"label":"A","__proto__":{"x":1}')) as Scene
    expect(Object.keys(proto.nodes.a)).toContain('__proto__')
    expect((await api.handle('save', { id: 'demo', scene: proto, baseHash: hash })).status).toBe(400)
    let deep: unknown = 1
    for (let i = 0; i < MAX_DEPTH + 1; i++) deep = [deep]
    expect((await api.handle('save', { id: 'demo', scene: { ...scene, summary: deep }, baseHash: hash })).status).toBe(400)
    expect(read('src/scenes/demo.ts')).toBe(DEMO)
  })
  it('does not follow links out of the scene folders', async () => {
    const outside = file('outside')
    mkdirSync(outside)
    writeFileSync(join(outside, 'x.ts'), DEMO.replace("id: 'demo'", "id: 'link/x'"))
    symlinkSync(outside, file('src/scenes/link'))
    symlinkSync(join(outside, 'x.ts'), file('src/scenes/ln.ts'))
    expect((await api.handle('scene', { id: 'link/x' })).status).toBe(404)
    expect((await api.handle('scene', { id: 'ln' })).status).toBe(404)
    expect((await api.handle('delete', { id: 'link/x' })).status).toBe(404)
    expect((await api.handle('create', { id: 'link/new' })).status).toBe(400)
    expect((await api.handle('duplicate', { id: 'demo', newId: 'link/copy' })).status).toBe(400)
    const { scene, hash } = await get('demo')
    expect((await api.handle('save', { id: 'demo', scene: { ...scene, id: 'link/moved' }, baseHash: hash })).status).toBe(400)
    expect(readdirSync(outside)).toEqual(['x.ts'])
    expect(read('src/scenes/demo.ts')).toBe(DEMO)
  })
  it('does not move a deleted scene through a trash folder that is a link out of the project', async () => {
    const outside = mkdtempSync(join(tmpdir(), 'dsf-outside-'))
    try {
      symlinkSync(outside, file('.trash'))
      expect((await api.handle('delete', { id: 'demo' })).status).toBe(400)
      expect(read('src/scenes/demo.ts')).toBe(DEMO)
      expect(readdirSync(outside)).toEqual([])
      // Nor through one that leads back among the scenes, or nowhere.
      rmSync(file('.trash'))
      mkdirSync(file('src/scenes/inner'))
      symlinkSync(file('src/scenes/inner'), file('.trash'))
      expect((await api.handle('delete', { id: 'demo' })).status).toBe(400)
      expect(readdirSync(file('src/scenes/inner'))).toEqual([])
      rmSync(file('.trash'))
      symlinkSync(file('nowhere'), file('.trash'))
      expect((await api.handle('delete', { id: 'demo' })).status).toBe(400)
      expect(read('src/scenes/demo.ts')).toBe(DEMO)
      // A plain trash folder that is already there works.
      rmSync(file('.trash'))
      mkdirSync(file('.trash/scenes'), { recursive: true })
      expect((await api.handle('delete', { id: 'demo' })).status).toBe(200)
    } finally {
      rmSync(outside, { recursive: true, force: true })
    }
  })
  it('does not write through a link that leads nowhere yet', async () => {
    mkdirSync(file('outside'))
    for (const name of ['dang', 'dang2', 'dang3']) symlinkSync(file(`outside/${name}.ts`), file(`src/scenes/${name}.ts`))
    const { scene, hash } = await get('demo')
    expect((await api.handle('create', { id: 'dang' })).status).toBe(409)
    expect((await api.handle('duplicate', { id: 'demo', newId: 'dang2' })).status).toBe(409)
    expect((await api.handle('save', { id: 'demo', scene: { ...scene, id: 'dang3' }, baseHash: hash })).status).toBe(409)
    expect(readdirSync(file('outside'))).toEqual([])
  })
  it('does not write over an edit made while the file was being evaluated', async () => {
    const { scene, hash } = await get('demo')
    const outside = DEMO.replace("label: 'B'", "label: 'Outside'")
    api = createEditorApi({ ...deps, load: async (f) => {
      const loaded = await evalScene(readFileSync(f, 'utf8'))
      writeFileSync(f, outside)
      return loaded
    } })
    const r = await api.handle('save', { id: 'demo', scene: { ...scene, title: 'Mine' }, baseHash: hash })
    expect(r.status).toBe(409)
    expect(r.body.conflict).toBe(true)
    expect(read('src/scenes/demo.ts')).toBe(outside)
  })
  it('keeps working after an action failed with something that is not an error', async () => {
    api = createEditorApi({ ...deps, load: async () => { throw Object.create(null) } })
    expect((await api.handle('duplicate', { id: 'demo', newId: 'copy' })).status).toBe(500)
    expect((await api.handle('list', {})).status).toBe(200)
  })
  it('deletes a scene with a long nested id', async () => {
    const id = `${'a/'.repeat(99)}b`
    expect((await api.handle('create', { id })).status).toBe(200)
    expect((await api.handle('delete', { id })).status).toBe(200)
    expect(existsSync(file('src/scenes/a'))).toBe(false)
  })
  it('does not give a fixture an id that a scene already has', async () => {
    api = createEditorApi({ ...deps, fixtures: true })
    const { scene, hash } = await get('fix')
    expect((await api.handle('duplicate', { id: 'fix', newId: 'demo' })).status).toBe(409)
    expect((await api.handle('save', { id: 'fix', scene: { ...scene, id: 'demo' }, baseHash: hash })).status).toBe(409)
  })
  it('does not take a folder named like a scene file for a scene', async () => {
    mkdirSync(file('src/scenes/dir.ts'))
    expect((await api.handle('scene', { id: 'dir' })).status).toBe(404)
    expect((await api.handle('delete', { id: 'dir' })).status).toBe(404)
  })
  it('refuses an id too long for a file name without leaving folders behind', async () => {
    expect((await api.handle('create', { id: `work/a/b/${'x'.repeat(300)}` })).status).toBe(400)
    expect(existsSync(file('src/scenes/work/a'))).toBe(false)
  })
  it('runs two saves of one scene one after the other', async () => {
    const { scene, hash } = await get('demo')
    const edit = (label: string) => api.handle('save', { id: 'demo', scene: { ...scene, nodes: { ...scene.nodes, a: { ...scene.nodes.a, label } } }, baseHash: hash })
    const [first, second] = await Promise.all([edit('First'), edit('Second')])
    expect([first.status, second.status]).toEqual([200, 409])
    expect(read('src/scenes/demo.ts')).toContain("label: 'First'")
  })
  it('does not say where the project is on this machine', async () => {
    api = createEditorApi({ ...deps, load: async (f) => { throw new Error(`cannot read ${f} in ${root}`) } })
    const r = await api.handle('scene', { id: 'demo' })
    expect(r.body.detail).toBe('cannot read src/scenes/demo.ts in .')
  })
})

describe('refusal', () => {
  const token = 'a'.repeat(48)
  const good = { [TOKEN_HEADER]: token, origin: 'http://localhost:5173', host: 'localhost:5173', 'content-type': 'application/json', 'sec-fetch-site': 'same-origin' }
  const at = (host: string, scheme = 'http') => ({ ...good, host, origin: `${scheme}://${host}` })
  it('lets the page itself through', () => {
    expect(refusal('POST', good, token, '127.0.0.1')).toBeNull()
    expect(refusal('POST', { ...good, 'sec-fetch-site': undefined, 'content-type': 'application/json; charset=utf-8' }, token, '::1')).toBeNull()
    expect(refusal('POST', at('127.0.0.1:5173'), token, '::ffff:127.0.0.1')).toBeNull()
    expect(refusal('POST', at('[::1]:5173'), token, '::1')).toBeNull()
    expect(refusal('POST', at('localhost:5173', 'https'), token, '127.0.0.1')).toBeNull()
    expect(refusal('POST', { ...good, host: undefined, ':authority': 'localhost:5173', origin: 'https://localhost:5173' }, token, '127.0.0.1')).toBeNull()
  })
  it.each([
    ['GET', good, 405],
    ['POST', { ...good, [TOKEN_HEADER]: undefined }, 403],
    ['POST', { ...good, [TOKEN_HEADER]: 'b'.repeat(48) }, 403],
    ['POST', { ...good, [TOKEN_HEADER]: token.slice(1) }, 403],
    ['POST', { ...good, origin: 'http://evil.example' }, 403],
    ['POST', { ...good, origin: 'http://localhost:9999' }, 403],
    ['POST', { ...good, origin: undefined }, 403],
    ['POST', { ...good, origin: 'null' }, 403],
    ['POST', { ...good, origin: 'ftp://localhost:5173' }, 403],
    ['POST', { ...good, origin: 'http://evil@localhost:5173' }, 403],
    ['POST', { ...good, origin: 'http://localhost:5173/' }, 403],
    ['POST', { ...good, origin: 'HTTP://LOCALHOST:5173' }, 403],
    ['POST', { ...good, host: undefined }, 403],
    ['POST', { ...good, 'sec-fetch-site': 'cross-site' }, 403],
    ['POST', { ...good, 'sec-fetch-site': 'same-site' }, 403],
    ['POST', { ...good, 'content-type': 'text/plain' }, 415],
    ['POST', { ...good, 'content-type': undefined }, 415],
    // A name that resolves here but is not ours (DNS rebinding), and the machine's address on a network.
    ['POST', at('rebound.example:5173'), 403],
    ['POST', at('192.168.1.20:5173'), 403],
    ['POST', at('localhost.example:5173'), 403],
  ] as const)('refuses %s %#', (method, headers, status) => {
    expect(refusal(method, headers, token, '127.0.0.1')?.status).toBe(status)
  })
  it.each(['192.168.1.20', '10.0.0.5', '::ffff:192.168.1.20', 'fe80::1', '', undefined])('refuses a connection from %j', (remote) => {
    expect(refusal('POST', good, token, remote)?.status).toBe(403)
  })
  it('knows a loopback address', () => {
    expect(['127.0.0.1', '127.1.2.3', '::1', '::ffff:127.0.0.1'].every(isLoopback)).toBe(true)
    expect(['128.0.0.1', '1127.0.0.1', '127.0.0.1.example', '::', '0.0.0.0'].some(isLoopback)).toBe(false)
  })
})
