import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { equal, moveImports, patchScene, sceneHeader, Unpatchable } from '../../server/patch'
import type { Scene } from '../../src/model/types'
import { evalScene } from './helpers/evalScene'

const SRC = `import { at, PARTS } from '../catalogs/x'
import { defineScene } from '../model/defineScene'

/**
 * Notes about the scene.
 */
export default defineScene({
  id: 'demo',
  title: 'Demo', // the card title
  nodes: {
    user: { type: 'user', at: [0, 0], label: 'Anna' },
    // the web tier
    web: at(PARTS.web, [2, 0]),
    db: at(PARTS.db, [4, 0], { label: 'Orders' }), // main database
    cache: {
      type: 'cache',
      at: [4, 1.5], // under the database
      label: 'Cache',
    },
  },
  edges: {
    visit: { from: 'user', to: 'web', label: 'HTTPS' },
    query: { from: 'web', to: 'db' },
  },
  steps: [
    {
      title: 'One',
      // why this step exists
      show: ['user', 'web', 'visit'],
    },
    { title: 'Two', show: '*', state: { db: 'error' } },
    {
      title: 'Three',
      body: 'Text.',
    },
  ],
})
`

/** Patch SRC with `change` applied to its scene; checks the result evaluates to exactly that scene. */
async function patch(change: (s: Scene) => void, source = SRC) {
  const before = await evalScene(source)
  const next = structuredClone(before)
  change(next)
  const res = patchScene(source, before, next)
  expect(await evalScene(res.source)).toEqual(next)
  return res
}
/** Lines that differ between SRC and the patched source (removed as `-`, added as `+`). */
const diff = (after: string, before = SRC) => {
  const a = before.split('\n')
  const b = after.split('\n')
  return [...a.filter((l) => !b.includes(l)).map((l) => `-${l}`), ...b.filter((l) => !a.includes(l)).map((l) => `+${l}`)]
}

describe('equal', () => {
  it('ignores key order and undefined keys, not array order', () => {
    expect(equal({ a: 1, b: [1, { c: null }] }, { b: [1, { c: null }], a: 1, d: undefined })).toBe(true)
    expect(equal([1, 2], [2, 1])).toBe(false)
    expect(equal({ a: 1 }, { a: 1, b: 2 })).toBe(false)
    expect(equal(null, {})).toBe(false)
    expect(equal([], {})).toBe(false)
  })
})

describe('patchScene: values', () => {
  it('returns the source untouched when nothing changed', async () => {
    expect((await patch(() => {})).source).toBe(SRC)
  })
  it('changes one scalar and keeps the comment on its line', async () => {
    const res = await patch((s) => { s.title = 'New title' })
    expect(diff(res.source)).toEqual(["-  title: 'Demo', // the card title", "+  title: 'New title', // the card title"])
    expect(res.flattened).toEqual([])
  })
  it('moves an inline node by reprinting only that node', async () => {
    const res = await patch((s) => { s.nodes.user.at = [0.5, 1] })
    expect(diff(res.source)).toEqual(["-    user: { type: 'user', at: [0, 0], label: 'Anna' },", "+    user: { type: 'user', at: [0.5, 1], label: 'Anna' },"])
  })
  it('patches a multi-line node property by property, keeping its inner comment', async () => {
    const res = await patch((s) => { s.nodes.cache.at = [5, 2]; s.nodes.cache.sublabel = 'redis' })
    expect(diff(res.source)).toEqual(['-      at: [4, 1.5], // under the database', '+      at: [5, 2], // under the database', "+      sublabel: 'redis',"])
  })
  it('handles non-ASCII text before and inside the change', async () => {
    const res = await patch((s) => { s.title = 'Žluťoučký кот 🙂'; s.nodes.user.label = 'Анна 🙂' })
    expect(res.source).toContain("title: 'Žluťoučký кот 🙂', // the card title")
    await patch((s) => { s.nodes.user.label = 'Aňa' }, res.source)
  })
})

describe('patchScene: nodes placed from a catalog', () => {
  it('keeps at(PROTO, pos) and replaces the position', async () => {
    const res = await patch((s) => { s.nodes.web.at = [2.5, 1] })
    expect(diff(res.source)).toEqual(['-    web: at(PARTS.web, [2, 0]),', '+    web: at(PARTS.web, [2.5, 1]),'])
    expect(res.flattened).toEqual([])
  })
  it('puts changed fields into the overrides', async () => {
    const res = await patch((s) => { s.nodes.web.label = 'Edge'; s.nodes.web.badge = 'x2' })
    expect(diff(res.source)).toEqual(['-    web: at(PARTS.web, [2, 0]),', "+    web: at(PARTS.web, [2, 0], { label: 'Edge', badge: 'x2' }),"])
  })
  it('updates existing overrides', async () => {
    const a = await patch((s) => { s.nodes.db.label = 'Billing' })
    expect(a.source).toContain("db: at(PARTS.db, [4, 0], { label: 'Billing' }), // main database")
    const b = await patch((s) => { s.nodes.db.label = 'DB' }) // the prototype's own value is not known, so it stays an override
    expect(b.source).toContain("db: at(PARTS.db, [4, 0], { label: 'DB' }), // main database")
  })
  it('falls back to plain data when a prototype field is removed, and reports it', async () => {
    const res = await patch((s) => { delete s.nodes.web.sublabel })
    expect(res.source).toContain("web: { type: 'server', label: 'Web', at: [2, 0] },")
    expect(res.flattened).toEqual(['nodes.web'])
  })
})

describe('patchScene: entries added, removed, renamed, reordered', () => {
  it('adds a node on its own line at the end', async () => {
    const res = await patch((s) => { s.nodes.lb = { type: 'load-balancer', at: [1, 2] } })
    expect(diff(res.source)).toEqual(["+    lb: { type: 'load-balancer', at: [1, 2] },"])
    expect(res.source).toContain("      label: 'Cache',\n    },\n    lb: { type: 'load-balancer', at: [1, 2] },\n  },\n  edges:")
  })
  it('removes a node together with its leading comment, keeping the neighbours and their comments', async () => {
    const res = await patch((s) => { delete s.nodes.web; delete s.edges!.visit; delete s.edges!.query; s.steps[0].show = ['user'] })
    expect(res.source).not.toContain('the web tier')
    expect(res.source).toContain("    user: { type: 'user', at: [0, 0], label: 'Anna' },\n    db: at(PARTS.db, [4, 0], { label: 'Orders' }), // main database")
    expect(res.source).toContain('  edges: {},')
  })
  it('removes the last entry', async () => {
    const res = await patch((s) => { delete s.nodes.cache })
    expect(res.source).toContain("    db: at(PARTS.db, [4, 0], { label: 'Orders' }), // main database\n  },\n  edges:")
  })
  it('renames a key in place', async () => {
    const res = await patch((s) => {
      s.nodes = Object.fromEntries(Object.entries(s.nodes).map(([k, v]) => [k === 'web' ? 'front' : k, v]))
      s.edges!.visit.to = 'front'
      s.edges!.query.from = 'front'
      s.steps[0].show = ['user', 'front', 'visit']
    })
    const lines = res.source.split('\n')
    expect(lines.findIndex((l) => l.includes('front: {'))).toBe(lines.findIndex((l) => l.includes('user: {')) + 1)
    expect(res.source).toContain('db: at(PARTS.db, [4, 0], { label: \'Orders\' }), // main database')
  })
  it('adds a scene key that was missing', async () => {
    const res = await patch((s) => { s.groups = { g: { label: 'Zone', nodes: ['web', 'db'] } } })
    expect(res.source).toContain("  groups: {\n    g: { label: 'Zone', nodes: ['web', 'db'] },\n  },\n})")
  })
  it('removes a scene key', async () => {
    const res = await patch((s) => { delete s.edges; s.steps[0].show = ['user', 'web'] })
    expect(res.source).not.toContain('edges')
  })
})

describe('patchScene: steps', () => {
  it('edits a step in place and keeps its comment', async () => {
    const res = await patch((s) => { s.steps[0].title = 'First'; s.steps[0].body = 'Hello.' })
    expect(diff(res.source)).toEqual(["-      title: 'One',", "+      title: 'First',", "+      body: 'Hello.',"])
    expect(res.source).toContain('// why this step exists')
  })
  it('reprints a single-line step', async () => {
    const res = await patch((s) => { s.steps[1].state = { db: 'ok' } })
    expect(diff(res.source)).toEqual(["-    { title: 'Two', show: '*', state: { db: 'error' } },", "+    { title: 'Two', show: '*', state: { db: 'ok' } },"])
  })
  it('inserts a step and leaves the others as written', async () => {
    const res = await patch((s) => { s.steps.splice(1, 0, { title: 'Between' }) })
    expect(diff(res.source)).toEqual(["+    { title: 'Between' },"])
    expect(res.source.indexOf('Between')).toBeGreaterThan(res.source.indexOf("show: ['user', 'web', 'visit']"))
    expect(res.source.indexOf('Between')).toBeLessThan(res.source.indexOf("title: 'Two'"))
  })
  it('deletes a step', async () => {
    const res = await patch((s) => { s.steps.splice(1, 1) })
    expect(diff(res.source)).toEqual(["-    { title: 'Two', show: '*', state: { db: 'error' } },"])
  })
  it('moves a step with its comment', async () => {
    const res = await patch((s) => { s.steps.push(s.steps.shift()!) })
    expect(diff(res.source)).toEqual([])
    expect(res.source.indexOf('// why this step exists')).toBeGreaterThan(res.source.indexOf("title: 'Three'"))
  })
  it('deletes one step and edits another in the same change', async () => {
    const res = await patch((s) => { s.steps.splice(0, 1); s.steps[1].body = 'Changed.' })
    expect(res.source).toContain("      title: 'Three',\n      body: 'Changed.',")
    expect(res.source).not.toContain('why this step exists')
  })
  it('duplicates a step', async () => {
    const res = await patch((s) => { s.steps.splice(1, 0, structuredClone(s.steps[0])) })
    expect(res.source.match(/title: 'One'/g)).toHaveLength(2)
  })
  it('removes every step but one', async () => {
    await patch((s) => { s.steps = [s.steps[2]] })
  })
})

describe('patchScene: comments that close a line', () => {
  const src = (steps: string) => `import { defineScene } from '../model/defineScene'
export default defineScene({
  id: 'demo',
  title: 'Demo',
  nodes: { a: { type: 'box', at: [0, 0] } },
  steps: ${steps},
})
`
  it('keeps the closing bracket out of a comment that moved to the end', async () => {
    const res = await patch((s) => void s.steps.reverse(), src("[{ title: 'One' }, // lead\n    { title: 'Two' }]"))
    expect(res.source).toContain('// lead\n')
    expect(res.flattened).toEqual([])
  })
  it('keeps the next entry out of a comment that moved in front of it', async () => {
    const res = await patch(
      (s) => void s.steps.splice(0, 2, s.steps[1], s.steps[0]),
      src("[{ title: 'One' }, // lead\n    { title: 'Two' }, { title: 'Three' }]"),
    )
    expect(res.source).toMatch(/\/\/ lead\n\s*\{ title: 'Three' \}/)
  })
})

describe('patchScene: an override that goes away', () => {
  it('does not fall back to the prototype value', async () => {
    const res = await patch((s) => { delete s.nodes.db.label })
    expect(res.flattened).toContain('nodes.db')
  })
})

describe('patchScene: values produced by code', () => {
  const CODE = `import { defineScene } from '../model/defineScene'

const IDS = ['a', 'b']
const nodes = Object.fromEntries(IDS.map((id, i) => [id, { type: 'box', at: [i * 2, 0] }]))
const reset = { a: null, b: null }

export default defineScene({
  id: 'gen',
  title: \`Generated\`,
  nodes,
  steps: [
    {
      title: 'One',
      show: IDS,
      state: Object.fromEntries(IDS.map((id) => [id, 'ok'])),
    },
    {
      title: 'Two',
      state: { ...reset, b: 'error' },
    },
  ] as const,
})
`
  it('leaves code alone while its value does not change', async () => {
    const res = await patch((s) => { s.steps[0].title = 'First' }, CODE)
    expect(res.flattened).toEqual([])
    expect(res.source).toContain('show: IDS,')
    expect(res.source).toContain('state: Object.fromEntries(IDS.map((id) => [id, \'ok\'])),')
    expect(res.source).toContain('] as const,')
  })
  it('replaces a changed computed value with data and reports the path', async () => {
    const res = await patch((s) => { s.steps[0].state = { a: 'ok', b: 'warn' } }, CODE)
    expect(res.flattened).toEqual(['steps[0].state'])
    expect(res.source).toContain("state: { a: 'ok', b: 'warn' },")
    expect(res.source).toContain('show: IDS,')
  })
  it('replaces a shorthand property', async () => {
    const res = await patch((s) => { s.nodes.a.at = [1, 1] }, CODE)
    expect(res.flattened).toEqual(['nodes'])
    expect(res.source).toContain("  nodes: {\n    a: { type: 'box', at: [1, 1] },\n    b: { type: 'box', at: [2, 0] },\n  },")
  })
  it('replaces an object with a spread as a whole', async () => {
    const res = await patch((s) => { s.steps[1].state = { a: null, b: 'ok' } }, CODE)
    expect(res.flattened).toEqual(['steps[1].state'])
    expect(res.source).toContain("state: { a: null, b: 'ok' },")
  })
  it('rewrites the whole argument when it is not an object literal', async () => {
    const src = "import { defineScene } from '../model/defineScene'\nconst s = { id: 'v', title: 'V', nodes: {}, steps: [{ title: 'x' }] }\nexport default defineScene({ ...s })\n"
    const res = await patch((s) => { s.title = 'W' }, src)
    expect(res.flattened).toEqual(['(the whole scene)'])
    expect(res.source).toContain("export default defineScene({\n  id: 'v',\n  title: 'W',")
  })
  it('follows a default export through a variable', async () => {
    const src = "import { defineScene } from '../model/defineScene'\nconst scene = defineScene({\n  id: 'v',\n  title: 'V',\n  nodes: {},\n  steps: [{ title: 'x' }],\n})\nexport default scene\n"
    const res = await patch((s) => { s.title = 'W' }, src)
    expect(res.source).toContain("  title: 'W',")
    expect(res.flattened).toEqual([])
  })
  it('refuses a file that is not a scene module', () => {
    const scene = { id: 'x', title: 'x', nodes: {}, steps: [] }
    expect(() => patchScene('export const x = 1\n', scene, scene)).toThrow(Unpatchable)
    expect(() => patchScene('export default 42\n', scene, scene)).toThrow(Unpatchable)
    expect(() => patchScene('export default {{{\n', scene, scene)).toThrow(Unpatchable)
  })
})

describe('patchScene on the fixture scenes', () => {
  const files = ['request-lifecycle', 'cicd-security-gates', 'secrets-leak-response', 'rollout-gate']
  const changes: Record<string, (s: Scene) => void> = {
    'move every node': (s) => { for (const n of Object.values(s.nodes)) n.at = [n.at[0] + 0.3, n.at[1] + 0.7] },
    'relabel everything': (s) => {
      for (const [id, n] of Object.entries(s.nodes)) n.label = `${id} "quoted" it's`
      for (const e of Object.values(s.edges ?? {})) e.label = 'x'.repeat(130)
    },
    'reverse the steps': (s) => { s.steps.reverse() },
    'drop every second step and edit the rest': (s) => { s.steps = s.steps.filter((_, i) => i % 2 === 0).map((st) => ({ ...st, title: `${st.title}!`, body: ['a', 'b'] })) },
    'add to every step': (s) => { s.steps.forEach((st, i) => { st.metrics = { step: i }; st.duration = 2 }) },
    'drop optional parts': (s) => { delete s.groups; delete s.tags; delete s.summary; for (const st of s.steps) { delete st.flows; delete st.sequence; delete st.focus } },
    'rename a node': (s) => {
      const [first] = Object.keys(s.nodes)
      s.nodes = Object.fromEntries(Object.entries(s.nodes).map(([k, v]) => [k === first ? 'renamed_node' : k, v]))
    },
  }
  for (const name of files) {
    const source = readFileSync(`tests/fixtures/scenes/${name}.ts`, 'utf8')
    it.each(Object.keys(changes))(`${name}: %s`, async (what) => {
      const before = await evalScene(source)
      const next = structuredClone(before)
      changes[what](next)
      const res = patchScene(source, before, next)
      expect(await evalScene(res.source)).toEqual(next)
      expect(res.flattened).toEqual([])
      // Patching back restores a scene equal to the original.
      const back = patchScene(res.source, next, before)
      expect(await evalScene(back.source)).toEqual(before)
    })
  }
})

describe('sceneHeader and moveImports', () => {
  it('returns the comment block above the export', () => {
    expect(sceneHeader(SRC)).toBe('/**\n * Notes about the scene.\n */')
    expect(sceneHeader("import a from 'a'\nexport default 1\n")).toBe('')
    expect(sceneHeader("// one\n// two\n\nexport default 1\n")).toBe('// one\n// two')
  })
  it('rewrites relative imports for a move into a subfolder and back', () => {
    const moved = moveImports(SRC, '/p/src/scenes/demo.ts', '/p/src/scenes/work/demo.ts')
    expect(moved).toContain("from '../../catalogs/x'")
    expect(moved).toContain("from '../../model/defineScene'")
    expect(moveImports(moved, '/p/src/scenes/work/demo.ts', '/p/src/scenes/demo.ts')).toBe(SRC)
  })
  it('leaves package imports alone', () => {
    const src = "import x from 'pkg'\nimport y from './y'\nexport default 1\n"
    expect(moveImports(src, '/p/a/f.ts', '/p/a/b/f.ts')).toBe("import x from 'pkg'\nimport y from '../y'\nexport default 1\n")
  })
})
