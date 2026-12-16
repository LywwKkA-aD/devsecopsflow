import { describe, expect, it } from 'vitest'
import { variantsOf } from '../../src/components/catalog'
import { LINT_RULES, lintScene, segmentHitsRect, sharedRun } from '../../src/model/lint'
import type { Scene } from '../../src/model/types'

const base = (over: Partial<Scene> = {}): Scene => ({
  id: 't', title: 'T',
  nodes: {
    a: { type: 'box', at: [0, 0], label: 'A' },
    b: { type: 'box', at: [2, 0], label: 'B' },
    c: { type: 'box', at: [4, 0], label: 'C' },
  },
  edges: { ab: { from: 'a', to: 'b' }, bc: { from: 'b', to: 'c' } },
  steps: [{ title: 's', show: '*' }],
  ...over,
})
const rules = (s: Scene) => lintScene(s, { variantsOf }).map((w) => `${w.rule} ${w.path}`)

describe('lintScene', () => {
  it('finds nothing in a clean scene', () => {
    expect(lintScene(base(), { variantsOf })).toEqual([])
  })
  it('reports labels cut with an ellipsis, on nodes, sublabels, zones and step overrides', () => {
    const s = base({
      nodes: {
        a: { type: 'box', at: [0, 0], label: 'A very long label that cannot fit in two lines at all' },
        b: { type: 'box', at: [2, 0], label: 'ok', sublabel: 'a sublabel far too long for one cell' },
        c: { type: 'box', at: [4, 0], label: 'C' },
      },
      groups: { g: { label: 'A zone label longer than the zone', nodes: ['c'] } },
      steps: [{ title: 's', show: '*', labels: { c: 'An override that is also much too long for the node' } }],
    })
    expect(rules(s)).toEqual([
      'label-cut nodes.a.label', 'label-cut nodes.b.sublabel', 'label-cut groups.g.label', 'label-cut steps[0].labels.c',
    ])
  })
  it('does not report a label that already ends with an ellipsis', () => {
    expect(rules(base({ nodes: { ...base().nodes, a: { type: 'box', at: [0, 0], label: 'A' }, d: { type: 'box', at: [0, 2], label: 'wait…' } } })))
      .toEqual([])
  })
  it('reports a label that is cut even when its own text ends with an ellipsis', () => {
    const s = base({ nodes: { ...base().nodes, a: { type: 'box', at: [0, 0], label: 'Loading every image from the remote registry again and again…' } } })
    expect(rules(s)).toEqual(['label-cut nodes.a.label'])
  })
  it('reports a key the model does not have, wherever it is', () => {
    const s = base({
      nodes: { ...base().nodes, a: { type: 'box', at: [0, 0], label: 'A', lable: 'typo', tone: 'blue' } as Scene['nodes'][string] },
      edges: { ab: { from: 'a', to: 'b', color: 'red' } as NonNullable<Scene['edges']>[string], bc: { from: 'b', to: 'c' } },
      groups: { g: { label: 'G', nodes: ['a'], members: ['b'] } as NonNullable<Scene['groups']>[string] },
      grid: { cell: 140, gap: 2 } as Scene['grid'],
      steps: [{
        title: 's', show: '*', text: 'a body under the wrong name',
        callout: { kind: 'tip', text: 'x', title: 'no' },
        tags: { a: [{ text: 't', color: 'blue' }] },
        flows: [{ path: ['a', 'b'], speed: 2, on: { leave: {}, arrive: { state: { b: 'ok' }, show: ['c'] } } }],
        sequence: [{ path: ['b', 'c'], type: 'req' }],
      } as unknown as Scene['steps'][number]],
      author: 'me',
    } as Partial<Scene>)
    expect(rules(s)).toEqual([
      'unknown-field author', 'unknown-field grid.gap',
      'unknown-field nodes.a.lable', 'unknown-field nodes.a.tone', 'unknown-field edges.ab.color', 'unknown-field groups.g.members',
      'unknown-field steps[0].text', 'unknown-field steps[0].callout.title', 'unknown-field steps[0].tags.a[0].color',
      'unknown-field steps[0].flows[0].speed', 'unknown-field steps[0].flows[0].on.leave', 'unknown-field steps[0].flows[0].on.arrive.show',
      'unknown-field steps[0].sequence[0].type',
    ])
    expect(lintScene(s, { variantsOf }).find((w) => w.path === 'nodes.a.lable')?.message).toBe('a node has no field "lable"')
  })
  it('skips parts of the wrong shape when it looks for unknown keys', () => {
    const odd = (step: unknown) => lintScene(base({ steps: [step as Scene['steps'][number]] }), { variantsOf }).filter((w) => w.rule === 'unknown-field').map((w) => w.path)
    expect(odd({ title: 's', show: '*', tags: { a: { text: 'prod', color: 'x' } } })).toEqual([])
    expect(odd({ title: 's', show: '*', tags: { a: [null, 'x', { text: 't', color: 'x' }] } })).toEqual(['steps[0].tags.a[2].color'])
    expect(odd({ title: 's', show: '*', tags: 'x', callout: 'x', flows: { path: [] }, sequence: 'x' })).toEqual([])
    expect(odd({ title: 's', show: '*', flows: [{ path: ['a', 'b'], on: 'x' }, { path: ['a', 'b'], on: { arrive: [1] } }] })).toEqual([])
  })
  it('reports an edge label wider than its edge', () => {
    const s = base({ edges: { ab: { from: 'a', to: 'b', label: 'a label that is much longer than the edge' }, bc: { from: 'b', to: 'c' } } })
    expect(rules(s)).toEqual(['edge-label-wide edges.ab.label'])
  })
  it('reports an edge drawn across a third node, and edges on the same line', () => {
    const s = base({ edges: { ab: { from: 'a', to: 'b' }, ac: { from: 'a', to: 'c' } } })
    expect(rules(s)).toEqual(['edge-over-node edges.ac', 'edges-overlap edges.ac'])
  })
  it('accepts a routed edge that avoids the node', () => {
    const s = base({ edges: { ab: { from: 'a', to: 'b' }, ac: { from: 'a', to: 'c', via: [[2, 1]], fromSide: 'bottom', toSide: 'bottom' } } })
    expect(rules(s)).toEqual([])
  })
  it('reports a zone around a non-member and zones that overlap without nesting', () => {
    const s = base({ groups: { g: { label: 'G', nodes: ['a', 'c'] } } })
    expect(rules(s)).toEqual(['zone-covers-node groups.g'])
    const two = base({
      nodes: { a: { type: 'box', at: [0, 0] }, b: { type: 'box', at: [1, 0] }, c: { type: 'box', at: [2, 0] }, d: { type: 'box', at: [1, 1] } },
      edges: {},
      groups: { g1: { label: 'One', nodes: ['a', 'b'] }, g2: { label: 'Two', nodes: ['b', 'd'] } },
    })
    expect(rules(two)).toContain('zones-overlap groups.g2')
  })
  it('accepts nested zones', () => {
    const s = base({ groups: { inner: { label: 'In', nodes: ['a'] }, outer: { label: 'Out', nodes: ['b'], groups: ['inner'] } } })
    expect(rules(s)).toEqual([])
  })
  it('reports elements no step shows; an edge needs both ends', () => {
    const s = base({ steps: [{ title: 's', show: ['a', 'b', 'ab', 'bc'] }] })
    expect(rules(s)).toEqual(['never-shown nodes.c', 'never-shown edges.bc'])
  })
  it('reports a flow over a hidden edge and a focus with nothing visible', () => {
    const s = base({
      steps: [
        { title: '1', show: ['a', 'b'], flows: [{ path: ['a', 'b'] }], focus: ['c'] },
        { title: '2', show: '*', focus: ['a', 'c'] },
      ],
    })
    expect(rules(s)).toEqual(['focus-hidden steps[0].focus', 'flow-hidden steps[0].flows[0].path'])
  })
  it('reports unknown variants with the ones that exist', () => {
    const s = base({ nodes: { ...base().nodes, a: { type: 'database', at: [0, 0], variant: 'graph' }, b: { type: 'box', at: [2, 0], variant: 'x' } } })
    const w = lintScene(s, { variantsOf }).filter((x) => x.rule === 'unknown-variant')
    expect(w.map((x) => x.path)).toEqual(['nodes.a.variant', 'nodes.b.variant'])
    expect(w[0].message).toContain('columnar, kv')
    expect(w[1].message).toContain('no variants')
    expect(rules(base({ nodes: { ...base().nodes, a: { type: 'database', at: [0, 0], variant: 'kv' } } }))).toEqual([])
  })
  it('reports state on an edge or zone and tags on an edge', () => {
    const s = base({
      groups: { g: { label: 'G', nodes: ['a'] } },
      steps: [{ title: 's', show: '*', state: { ab: 'error', g: 'ok', a: 'ok' }, tags: { ab: [{ text: 'x' }], g: [{ text: 'y' }] } }],
    })
    expect(rules(s)).toEqual(['no-effect steps[0].state.ab', 'no-effect steps[0].state.g', 'no-effect steps[0].tags.ab'])
  })
  it('has a description for every rule it emits', () => {
    for (const text of Object.values(LINT_RULES)) expect(text.length).toBeGreaterThan(20)
  })
})

describe('geometry helpers', () => {
  const r = { x: 10, y: 10, w: 20, h: 20 }
  it('segmentHitsRect', () => {
    expect(segmentHitsRect({ x: 0, y: 20 }, { x: 40, y: 20 }, r)).toBe(true)
    expect(segmentHitsRect({ x: 0, y: 0 }, { x: 40, y: 5 }, r)).toBe(false)
    expect(segmentHitsRect({ x: 0, y: 20 }, { x: 10, y: 20 }, r)).toBe(false) // only touches the border
    expect(segmentHitsRect({ x: 15, y: 15 }, { x: 20, y: 20 }, r)).toBe(true) // inside
  })
  it('sharedRun', () => {
    expect(sharedRun({ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 50, y: 0 }, { x: 200, y: 0 })).toBe(50)
    expect(sharedRun({ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 150, y: 0 }, { x: 50, y: 0 })).toBe(50)
    expect(sharedRun({ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 0, y: 30 }, { x: 100, y: 30 })).toBe(0)
    expect(sharedRun({ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 50, y: 0 }, { x: 50, y: 80 })).toBe(0)
  })
})
