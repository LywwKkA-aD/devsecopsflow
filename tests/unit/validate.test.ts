import { describe, expect, it } from 'vitest'
import { FLOW_KIND_VALUES, MAX_COUNT, MAX_RATE, NODE_STATE_VALUES, TONE_VALUES, validateLinks, validateScene } from '../../src/model/validate'
import type { Flow, Scene, Tone } from '../../src/model/types'

const opts = { hasComponent: (t: string) => ['client', 'server', 'db'].includes(t) }

const base = (): Scene => ({
  id: 'request-lifecycle',
  title: 'T',
  nodes: {
    user: { type: 'client', at: [0, 0] },
    web: { type: 'server', at: [1, 0] },
    db: { type: 'db', at: [2, 0] },
    cache: { type: 'db', at: [2, 1] },
  },
  edges: { h: { from: 'user', to: 'web' }, wq: { from: 'web', to: 'db' } },
  groups: {
    dc: { label: 'DC', nodes: ['web', 'db'] },
    outer: { label: 'O', groups: ['dc'] },
  },
  steps: [
    { title: 'a', show: ['user'], body: ['x', 'see [[web|web]]'], callout: { kind: 'tip', text: '[[db|db]]' } },
    {
      title: 'b',
      show: ['web', 'h'],
      focus: ['web'],
      state: { db: 'ok' },
      flows: [
        { id: 'f1', path: ['user', 'web'] },
        { id: 'f2', path: ['web', 'db'], after: 'f1' },
      ],
      sequence: [{ path: ['user', 'web'] }, { path: ['web', 'db'], after: 'f1' }],
    },
  ],
})

const errs = (mut: (s: Scene) => void) => {
  const s = base()
  mut(s)
  return validateScene(s, opts)
}
const paths = (e: { path: string }[]) => e.map((x) => x.path)

describe('validateScene', () => {
  it('valid scene has no errors', () => {
    expect(validateScene(base(), opts)).toEqual([])
  })
  it('exports node state values', () => {
    expect(NODE_STATE_VALUES).toContain('ok')
    expect(NODE_STATE_VALUES).toContain('legacy')
  })
  it('empty steps', () => {
    expect(paths(errs((s) => (s.steps = [])))).toEqual(['steps'])
  })
  it('unknown type', () => {
    expect(paths(errs((s) => (s.nodes.x = { type: 'nope', at: [5, 5] })))).toEqual(['nodes.x.type'])
  })
  it('id reused across node/edge', () => {
    const e = errs((s) => (s.edges!.web = { from: 'user', to: 'db' }))
    expect(paths(e)).toEqual(['edges.web'])
    expect(e[0].message).toBe('id already used by a node')
  })
  it('id reused by group', () => {
    const e = errs((s) => (s.groups!.h = { label: 'x' }))
    expect(paths(e)).toEqual(['groups.h'])
    expect(e[0].message).toBe('id already used by an edge')
  })
  it('edge unknown endpoint', () => {
    expect(paths(errs((s) => (s.edges!.q = { from: 'user', to: 'ghost' })))).toEqual(['edges.q.to'])
  })
  it('edge endpoints at same position', () => {
    const e = errs((s) => {
      s.nodes.web2 = { type: 'server', at: [1, 0], size: [0.1, 0.1] }
      s.edges!.q = { from: 'web', to: 'web2' }
    })
    expect(paths(e)).toContain('edges.q')
  })
  it('overlapping nodes', () => {
    expect(paths(errs((s) => (s.nodes.b = { type: 'db', at: [0, 0] })))).toEqual(['nodes.b.at'])
    expect(paths(errs((s) => (s.nodes.b = { type: 'db', at: [0.5, 0.5] })))).toEqual(['nodes.b.at'])
    expect(paths(errs((s) => (s.nodes.user.size = [2, 1])))).toEqual(['nodes.web.at'])
  })
  it('group unknown member', () => {
    expect(paths(errs((s) => (s.groups!.dc.nodes = ['web', 'ghost'])))).toEqual(['groups.dc.nodes[1]'])
    expect(paths(errs((s) => (s.groups!.dc.groups = ['ghost'])))).toEqual(['groups.dc.groups[0]'])
  })
  it('group cycle', () => {
    const e = errs((s) => {
      s.groups = { a: { label: 'A', groups: ['b'] }, b: { label: 'B', groups: ['a'] } }
    })
    expect(e).toEqual([{ path: 'groups.a.groups[0]', message: 'cycle a→b→a' }])
  })
  it('unknown ids in show/hide/focus/state/tags/labels', () => {
    const s = (k: string, v: unknown) => errs((sc) => Object.assign(sc.steps[1], { [k]: v }))
    expect(paths(s('show', ['web', 'zz']))).toEqual(['steps[1].show[1]'])
    expect(paths(s('hide', ['zz']))).toEqual(['steps[1].hide[0]'])
    expect(paths(s('focus', ['zz']))).toEqual(['steps[1].focus[0]'])
    expect(paths(s('state', { zz: 'ok' }))).toEqual(['steps[1].state.zz'])
    expect(paths(s('tags', { zz: [] }))).toEqual(['steps[1].tags.zz'])
    expect(paths(s('labels', { zz: 'x' }))).toEqual(['steps[1].labels.zz'])
    expect(paths(s('show', '*'))).toEqual([])
  })
  it('invalid state value', () => {
    const e = errs((s) => (s.steps[1].state = { db: 'bogus' as never }))
    expect(paths(e)).toEqual(['steps[1].state.db'])
  })
  it('flow path with missing edge', () => {
    const e = errs((s) => (s.steps[1].flows![0].path = ['web', 'cache']))
    expect(e).toEqual([{ path: 'steps[1].flows[0].path[1]', message: 'no edge web→cache' }])
  })
  it('flow path too short', () => {
    expect(paths(errs((s) => (s.steps[1].flows![0].path = ['web'])))).toEqual(['steps[1].flows[0].path'])
    expect(paths(errs((s) => (s.steps[1].flows![0].path = [])))).toEqual(['steps[1].flows[0].path'])
  })
  it(`flow rate must be a finite number in (0, ${MAX_RATE}]`, () => {
    expect(MAX_RATE).toBe(20)
    const msg = 'rate must be a finite number in (0, 20]'
    const e = errs((s) => (s.steps[1].flows![0].rate = 0))
    expect(e).toEqual([{ path: 'steps[1].flows[0].rate', message: msg }])
    expect(paths(errs((s) => (s.steps[1].sequence![0].rate = -1)))).toEqual(['steps[1].sequence[0].rate'])
    for (const bad of [Infinity, NaN, 1e9, 20.5]) {
      expect(errs((s) => (s.steps[1].flows![0].rate = bad)), String(bad)).toEqual([{ path: 'steps[1].flows[0].rate', message: msg }])
    }
    expect(errs((s) => (s.steps[1].flows![0].rate = 20))).toEqual([])
  })
  it(`flow count must be an integer from 1 to ${MAX_COUNT}`, () => {
    expect(MAX_COUNT).toBe(500)
    const msg = 'count must be an integer from 1 to 500'
    const e = errs((s) => (s.steps[1].flows![0].count = 1.5))
    expect(e).toEqual([{ path: 'steps[1].flows[0].count', message: msg }])
    expect(paths(errs((s) => (s.steps[1].flows![0].count = 0)))).toEqual(['steps[1].flows[0].count'])
    expect(paths(errs((s) => (s.steps[1].flows![0].count = 1e5)))).toEqual(['steps[1].flows[0].count'])
    expect(paths(errs((s) => (s.steps[1].flows![0].count = Infinity)))).toEqual(['steps[1].flows[0].count'])
    expect(errs((s) => (s.steps[1].flows![0].count = 500))).toEqual([])
  })
  it('flow color must be a tone', () => {
    const e = errs((s) => (s.steps[1].flows![0].color = 'crimson' as Tone))
    expect(e).toEqual([{ path: 'steps[1].flows[0].color', message: 'unknown tone "crimson"' }])
    expect(paths(errs((s) => (s.steps[1].sequence![1].color = '#e33' as Tone)))).toEqual(['steps[1].sequence[1].color'])
    expect(errs((s) => (s.steps[1].flows![0].color = 'teal'))).toEqual([])
    expect(TONE_VALUES).toEqual(['neutral', 'blue', 'green', 'amber', 'red', 'violet', 'teal', 'orange'])
    // @ts-expect-error: a flow color is a Tone, not any CSS color
    const f: Flow = { path: ['a', 'b'], color: '#e33' }
    expect(f.color).toBe('#e33')
  })
  it('a field with a fixed list of values takes only those', () => {
    const e = errs((s) => {
      s.steps[1].flows![0].kind = 'request' as Flow['kind']
      s.steps[1].sequence![0].kind = 'ping'
    })
    expect(paths(e)).toEqual(['steps[1].flows[0].kind'])
    expect(e[0].message).toMatch(/^"request" is not one of: req, res, data, /)
    expect(FLOW_KIND_VALUES).toHaveLength(19)
    const bad = errs((s) => {
      Object.assign(s.edges!.h, { style: 'dashd', weight: 9, dir: 'backward', bend: 'x', fromSide: 'up', toSide: 'left' })
      Object.assign(s.groups!.dc, { tone: 'purple', style: 'dotted' })
      s.steps[0].callout = { kind: 'note' as 'tip', text: 'x' }
      s.steps[0].tags = { web: [{ text: 'ok' }, { text: 'v2', tone: 'pink' as Tone }] }
      s.steps[1].flows![0].on = { arrive: { tags: { db: [{ text: 't', tone: 'gold' as Tone }], web: null } } }
    })
    expect(bad).toEqual([
      { path: 'edges.h.style', message: '"dashd" is not one of: solid, dashed, dotted' },
      { path: 'edges.h.weight', message: '9 is not one of: 1, 2, 3' },
      { path: 'edges.h.dir', message: '"backward" is not one of: forward, back, both, none' },
      { path: 'edges.h.bend', message: '"x" is not one of: h, v' },
      { path: 'edges.h.fromSide', message: '"up" is not one of: top, right, bottom, left' },
      { path: 'groups.dc.tone', message: '"purple" is not one of: neutral, blue, green, amber, red, violet, teal, orange' },
      { path: 'groups.dc.style', message: '"dotted" is not one of: solid, dashed' },
      { path: 'steps[0].tags.web[1].tone', message: '"pink" is not one of: neutral, blue, green, amber, red, violet, teal, orange' },
      { path: 'steps[0].callout.kind', message: '"note" is not one of: tip, insight, warn, danger' },
      { path: 'steps[1].flows[0].on.arrive.tags.db[0].tone', message: '"gold" is not one of: neutral, blue, green, amber, red, violet, teal, orange' },
    ])
    // The number 2 is a weight, the text "2" is not.
    expect(paths(errs((s) => Object.assign(s.edges!.h, { weight: '2' })))).toEqual(['edges.h.weight'])
    expect(errs((s) => Object.assign(s.edges!.h, { style: 'dotted', weight: 3, dir: 'none', bend: 'v', fromSide: 'top', toSide: 'bottom' }))).toEqual([])
  })
  it('reports tags of the wrong shape instead of breaking on them', () => {
    const e = errs((s) => {
      s.steps[0].tags = { web: { text: 'prod' }, db: 'x', user: [null, { text: 'ok' }], cache: null } as unknown as Scene['steps'][number]['tags']
      s.steps[1].flows![0].on = { arrive: { tags: { db: 7 } } } as unknown as Flow['on']
    })
    expect(paths(e)).toEqual(['steps[0].tags.web', 'steps[0].tags.db', 'steps[0].tags.user[0]', 'steps[1].flows[0].on.arrive.tags.db'])
    expect(e[0].message).toMatch(/^tags are a list/)
    expect(() => errs((s) => (s.steps[0].tags = [{ text: 'x' }] as unknown as Scene['steps'][number]['tags']))).not.toThrow()
  })
  it('flow delay must be a finite number >= 0', () => {
    const e = errs((s) => (s.steps[1].flows![0].delay = -1))
    expect(e).toEqual([{ path: 'steps[1].flows[0].delay', message: 'delay must be a finite number ≥ 0' }])
    expect(paths(errs((s) => (s.steps[1].flows![0].delay = Infinity)))).toEqual(['steps[1].flows[0].delay'])
    expect(paths(errs((s) => (s.steps[1].flows![0].delay = NaN)))).toEqual(['steps[1].flows[0].delay'])
  })
  it('sequence flows follow same rules; empty sequence flagged', () => {
    expect(paths(errs((s) => (s.steps[1].sequence![1].path = ['web', 'cache'])))).toEqual([
      'steps[1].sequence[1].path[1]',
    ])
    const e = errs((s) => (s.steps[1].sequence = []))
    expect(e).toEqual([{ path: 'steps[1].sequence', message: 'empty sequence' }])
  })
  it('after unknown flow id', () => {
    expect(paths(errs((s) => (s.steps[1].flows![1].after = 'nope')))).toEqual(['steps[1].flows[1].after'])
    expect(paths(errs((s) => (s.steps[1].sequence![1].after = 'nope')))).toEqual([
      'steps[1].sequence[1].after',
    ])
  })
  it('after cycle', () => {
    const e = errs((s) => (s.steps[1].flows![0].after = 'f2'))
    expect(e).toEqual([{ path: 'steps[1].flows[0].after', message: 'cycle f1→f2→f1' }])
  })
  it('duplicate flow id', () => {
    const e = errs((s) => s.steps[1].flows!.push({ id: 'f1', path: ['user', 'web'] }))
    expect(paths(e)).toEqual(['steps[1].flows[2].id'])
  })
  it('on.arrive effects are checked', () => {
    const e = errs((s) => (s.steps[1].flows![0].on = { arrive: { state: { zz: 'ok' } } }))
    expect(paths(e)).toEqual(['steps[1].flows[0].on.arrive.state.zz'])
  })
  it('markup refs with unknown id', () => {
    expect(paths(errs((s) => (s.steps[0].body = ['x', 'see [[t|ghost]]'])))).toEqual(['steps[0].body[1]'])
    expect(paths(errs((s) => (s.steps[0].body = '[[t|ghost]]')))).toEqual(['steps[0].body'])
    expect(paths(errs((s) => (s.steps[0].callout!.text = '[[t|ghost]]')))).toEqual(['steps[0].callout.text'])
  })
})

describe('validateLinks', () => {
  it('flags links to unknown scenes, prefixed with scene id', () => {
    const a = base()
    a.nodes.web.link = 'other'
    a.groups!.dc.link = 'missing'
    const b = { ...base(), id: 'other' }
    expect(validateLinks([a, b])).toEqual([
      { path: 'request-lifecycle: groups.dc.link', message: 'unknown scene "missing"' },
    ])
    a.groups!.dc.link = 'other'
    expect(validateLinks([a, b])).toEqual([])
  })
})
