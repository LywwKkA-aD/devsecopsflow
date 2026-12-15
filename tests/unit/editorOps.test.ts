import { describe, expect, it } from 'vitest'
import '../../src/components'
import { hasComponent } from '../../src/components/registry'
import * as ops from '../../src/editor/ops'
import type { Scene } from '../../src/model/types'
import { validateScene } from '../../src/model/validate'

const base = (): Scene => ({
  id: 't', title: 'T',
  nodes: {
    a: { type: 'box', at: [0, 0], label: 'A' },
    b: { type: 'box', at: [2, 0], label: 'B' },
    c: { type: 'box', at: [4, 0], label: 'C' },
  },
  edges: { ab: { from: 'a', to: 'b' }, bc: { from: 'b', to: 'c', via: [[3, 1]] } },
  groups: { g: { label: 'G', nodes: ['a', 'b'] }, outer: { label: 'O', nodes: ['c'], groups: ['g'] } },
  steps: [
    { title: 'One', body: 'See [[the box|a]] and [[plain]].', show: ['a', 'b', 'ab', 'g'], state: { a: 'ok' },
      flows: [{ id: 'f1', path: ['a', 'b'] }, { path: ['b', 'a'], after: 'f1', on: { arrive: { state: { a: 'done' } } } }] },
    { title: 'Two', show: ['c', 'bc', 'outer'], hide: ['a'], tags: { c: [{ text: 'new' }] }, labels: { a: 'Alpha' }, focus: ['a', 'c'],
      sequence: [{ path: ['a', 'b', 'c'] }, { path: ['bc'] }], callout: { kind: 'tip', text: 'About [[it|bc]].' } },
  ],
})
const valid = (s: Scene) => expect(validateScene(s, { hasComponent })).toEqual([])

describe('ids and labels', () => {
  it('makes unique, readable ids', () => {
    expect(ops.uniqueId(base(), 'x')).toBe('x')
    expect(ops.uniqueId(base(), 'a')).toBe('a2')
    expect(ops.uniqueId(base(), 'g')).toBe('g2')
    expect(ops.uniqueId(base(), '9 lives!')).toBe('n9lives')
    expect(ops.uniqueId(base(), '')).toBe('item')
    expect(ops.idFromType('load-balancer')).toBe('loadBalancer')
    expect(ops.labelFromType('k8s-control-plane')).toBe('K8s control plane')
  })
  it('tells what an id is', () => {
    expect([ops.kindOf(base(), 'a'), ops.kindOf(base(), 'ab'), ops.kindOf(base(), 'g'), ops.kindOf(base(), 'zz'), ops.kindOf(base(), 'toString')])
      .toEqual(['node', 'edge', 'group', null, null])
  })
})

describe('visibility', () => {
  it('replays show and hide', () => {
    expect([...ops.shownAfter(base(), 0)].sort()).toEqual(['a', 'ab', 'b', 'g'])
    expect([...ops.shownAfter(base(), 1)].sort()).toEqual(['ab', 'b', 'bc', 'c', 'g', 'outer'])
  })
  it('shows an element from a step on, with its edges to shown nodes', () => {
    const s = ops.setShown(base(), 0, ['c'], true)
    expect(s.steps[0].show).toEqual(['a', 'b', 'ab', 'g', 'c', 'bc'])
    valid(s)
  })
  it('un-hides instead of showing twice', () => {
    const s = ops.setShown(base(), 1, ['a'], true)
    expect(s.steps[1].hide).toBeUndefined()
    expect(s.steps[1].show).toEqual(['c', 'bc', 'outer'])
  })
  it('hides by removing from show when the step itself showed it, else by adding to hide', () => {
    expect(ops.setShown(base(), 1, ['c'], false).steps[1].show).toEqual(['bc', 'outer'])
    expect(ops.setShown(base(), 1, ['b'], false).steps[1].hide).toEqual(['a', 'b'])
    expect(ops.setShown(base(), 0, ['a'], false).steps[0].show).toEqual(['b', 'ab', 'g'])
  })
  it('handles show: "*"', () => {
    const star = { ...base(), steps: [{ title: 's', show: '*' as const }] }
    const hidden = ops.setShown(star, 0, ['a'], false)
    expect(hidden.steps[0]).toEqual({ title: 's', show: '*', hide: ['a'] })
    expect(ops.setShown(hidden, 0, ['a'], true).steps[0]).toEqual({ title: 's', show: '*' })
  })
})

describe('nodes', () => {
  it('adds a node on a free spot, shown from the current step', () => {
    const { scene, id } = ops.addNode(base(), 'load-balancer', [0, 0], 1)
    expect(id).toBe('loadBalancer')
    expect(scene.nodes[id]).toEqual({ type: 'load-balancer', at: [1, 0], label: 'Load balancer' })
    expect(Object.keys(scene.nodes).pop()).toBe(id)
    expect(scene.steps[1].show).toContain(id)
    expect(scene.steps[0].show).not.toContain(id)
    valid(scene)
    expect(ops.addNode(scene, 'load-balancer', [9, 9], 0).id).toBe('loadBalancer2')
  })
  it('updates fields in canonical key order and removes cleared ones', () => {
    const s = ops.updateNode(base(), 'a', { sublabel: 'sub', size: [2, 1], label: undefined })
    expect(Object.keys(s.nodes.a)).toEqual(['type', 'at', 'size', 'sublabel'])
    expect(ops.updateNode(base(), 'zz', { label: 'x' })).toEqual(base())
  })
  it('moves nodes, and the waypoints of edges that move as a whole', () => {
    const s = ops.moveNodes(base(), ['b', 'c'], 0.3, 1)
    expect(s.nodes.b.at).toEqual([2.3, 1])
    expect(s.nodes.c.at).toEqual([4.3, 1])
    expect(s.edges!.bc.via).toEqual([[3.3, 2]])
    expect(ops.moveNodes(base(), ['b'], 1, 0).edges!.bc.via).toEqual([[3, 1]])
    expect(ops.moveNodes(base(), ['b'], 0, 0)).toEqual(base())
  })
  it('lists the nodes of a zone through nested zones', () => {
    expect(ops.groupMembers(base(), 'outer').sort()).toEqual(['a', 'b', 'c'])
    expect(ops.groupMembers(base(), 'nope')).toEqual([])
  })
  it('duplicates nodes with the edges between them', () => {
    const { scene, ids } = ops.duplicateNodes(base(), ['a', 'b'], 0)
    expect(ids).toEqual(['a2', 'b2'])
    expect(scene.edges!.ab2).toEqual({ from: 'a2', to: 'b2' })
    expect(scene.steps[0].show).toEqual(expect.arrayContaining(['a2', 'b2', 'ab2']))
    valid(scene)
  })
})

describe('edges and zones', () => {
  it('adds an edge once per direction', () => {
    const r = ops.addEdge(base(), 'a', 'c', 0)!
    expect(r.id).toBe('aC')
    expect(r.scene.edges!.aC).toEqual({ from: 'a', to: 'c' })
    expect(r.scene.steps[0].show).toContain('aC')
    expect(ops.addEdge(base(), 'a', 'b', 0)!.id).toBe('ab')
    expect(ops.addEdge(base(), 'b', 'a', 0)!.id).toBe('bA')
    expect(ops.addEdge(base(), 'a', 'a', 0)).toBeNull()
    expect(ops.addEdge(base(), 'a', 'zz', 0)).toBeNull()
    const noEdges = { ...base(), edges: undefined, steps: [{ title: 's' }] }
    expect(ops.addEdge(noEdges, 'a', 'b', 0)!.scene.edges).toEqual({ aB: { from: 'a', to: 'b' } })
  })
  it('updates and reverses an edge', () => {
    expect(ops.updateEdge(base(), 'bc', { via: [], style: 'dashed' }).edges!.bc).toEqual({ from: 'b', to: 'c', style: 'dashed' })
    const r = ops.reverseEdge(ops.updateEdge(base(), 'bc', { fromSide: 'top', via: [[3, 1], [3, 2]] }), 'bc')
    expect(r.edges!.bc).toEqual({ from: 'c', to: 'b', via: [[3, 2], [3, 1]], toSide: 'top' })
  })
  it('adds and updates a zone', () => {
    const r = ops.addGroup(base(), ['a', 'c', 'zz'], 1, 'DMZ')!
    expect(r.scene.groups![r.id]).toEqual({ label: 'DMZ', nodes: ['a', 'c'] })
    expect(r.scene.steps[1].show).toContain(r.id)
    expect(ops.addGroup(base(), ['zz'], 0)).toBeNull()
    expect(ops.updateGroup(base(), 'outer', { groups: [], tone: 'red' }).groups!.outer).toEqual({ label: 'O', nodes: ['c'], tone: 'red' })
  })
})

describe('removeIds', () => {
  it('removes a node with everything that pointed at it', () => {
    const s = ops.removeIds(base(), ['a'])
    expect(Object.keys(s.nodes)).toEqual(['b', 'c'])
    expect(Object.keys(s.edges!)).toEqual(['bc'])
    expect(s.groups!.g.nodes).toEqual(['b'])
    expect(s.steps[0]).toEqual({ title: 'One', body: 'See [[the box]] and [[plain]].', show: ['b', 'g'] })
    expect(s.steps[1]).toEqual({
      title: 'Two', callout: { kind: 'tip', text: 'About [[it|bc]].' }, show: ['c', 'bc', 'outer'], tags: { c: [{ text: 'new' }] },
      sequence: [{ path: ['bc'] }], focus: ['c'],
    })
    valid(s)
  })
  it('removes zones that become empty, up the nesting', () => {
    const s = ops.removeIds(base(), ['a', 'b'])
    expect(Object.keys(s.groups!)).toEqual(['outer'])
    expect(s.groups!.outer).toEqual({ label: 'O', nodes: ['c'] })
    const all = ops.removeIds(base(), ['a', 'b', 'c'])
    expect(all.groups).toBeUndefined()
    expect(all.edges).toBeUndefined()
    expect(all.steps).toEqual([{ title: 'One', body: 'See [[the box]] and [[plain]].' }, { title: 'Two', callout: { kind: 'tip', text: 'About [[it]].' } }])
    valid(all)
  })
  it('removes an edge and the flows that needed it, and dangling "after"', () => {
    const s = ops.removeIds(base(), ['ab'])
    expect(s.steps[0].flows).toBeUndefined()
    expect(s.steps[1].sequence).toEqual([{ path: ['bc'] }])
    valid(s)
    const one = ops.removeFlow(base(), 0, 'flows', 0)
    expect(one.steps[0].flows).toEqual([{ path: ['b', 'a'], on: { arrive: { state: { a: 'done' } } } }])
  })
  it('removes a zone but not its nodes', () => {
    const s = ops.removeIds(base(), ['g'])
    expect(Object.keys(s.nodes)).toHaveLength(3)
    expect(s.groups).toEqual({ outer: { label: 'O', nodes: ['c'] } })
    expect(s.steps[0].show).toEqual(['a', 'b', 'ab'])
    valid(s)
  })
  it('ignores unknown ids', () => {
    expect(ops.removeIds(base(), ['zz', 'toString'])).toEqual(base())
  })
})

describe('renameId', () => {
  it('renames a node everywhere and keeps its place', () => {
    const s = ops.renameId(base(), 'a', 'alpha')
    expect(Object.keys(s.nodes)).toEqual(['alpha', 'b', 'c'])
    expect(s.edges!.ab.from).toBe('alpha')
    expect(s.groups!.g.nodes).toEqual(['alpha', 'b'])
    expect(s.steps[0].body).toBe('See [[the box|alpha]] and [[plain]].')
    expect(s.steps[0].show).toEqual(['alpha', 'b', 'ab', 'g'])
    expect(s.steps[0].state).toEqual({ alpha: 'ok' })
    expect(s.steps[0].flows![1]).toEqual({ path: ['b', 'alpha'], after: 'f1', on: { arrive: { state: { alpha: 'done' } } } })
    expect(s.steps[1].hide).toEqual(['alpha'])
    expect(s.steps[1].labels).toEqual({ alpha: 'Alpha' })
    expect(s.steps[1].focus).toEqual(['alpha', 'c'])
    expect(s.steps[1].sequence![0].path).toEqual(['alpha', 'b', 'c'])
    expect(JSON.stringify(s)).not.toMatch(/"a"/)
    valid(s)
  })
  it('renames an edge and a zone', () => {
    const s = ops.renameId(ops.renameId(base(), 'bc', 'link'), 'g', 'inner')
    expect(s.steps[1].sequence![1].path).toEqual(['link'])
    expect(s.steps[1].callout!.text).toBe('About [[it|link]].')
    expect(s.groups!.outer.groups).toEqual(['inner'])
    expect(s.steps[0].show).toEqual(['a', 'b', 'ab', 'inner'])
    valid(s)
  })
  it('refuses bad or taken ids', () => {
    expect(ops.renameProblem(base(), 'a', 'a')).toBeNull()
    expect(ops.renameProblem(base(), 'a', 'ok_id-2')).toBeNull()
    for (const to of ['', ' ', 'b', 'g', 'ab', '1x', 'a b', 'a.b', 'a|b', 'a]]']) expect(ops.renameProblem(base(), 'a', to), to).not.toBeNull()
    expect(ops.renameId(base(), 'a', 'b')).toEqual(base())
    expect(ops.renameId(base(), 'zz', 'y')).toEqual(base())
  })
})

describe('steps', () => {
  it('updates a step in canonical order and drops what is emptied', () => {
    const s = ops.updateStep(base(), 0, { short: '1', body: undefined, show: [], repeat: false })
    expect(Object.keys(s.steps[0])).toEqual(['title', 'short', 'state', 'flows', 'repeat'])
  })
  it('inserts, duplicates, moves and removes', () => {
    const ins = ops.insertStep(base(), 0)
    expect(ins.index).toBe(1)
    expect(ins.scene.steps.map((s) => s.title)).toEqual(['One', 'New step', 'Two'])
    const dup = ops.duplicateStep(base(), 0)
    expect(dup.scene.steps[1]).toEqual({ title: 'One (copy)', body: base().steps[0].body, flows: base().steps[0].flows })
    valid(dup.scene)
    expect(ops.moveStep(base(), 0, 1).steps.map((s) => s.title)).toEqual(['Two', 'One'])
    expect(ops.moveStep(base(), 0, 5)).toEqual(base())
    const rm = ops.removeStep(base(), 1)
    expect(rm.scene.steps).toHaveLength(1)
    expect(rm.index).toBe(0)
    expect(ops.removeStep(rm.scene, 0).scene.steps).toHaveLength(1)
  })
  it('sets, clears and unsets a step effect', () => {
    expect(ops.setStepEffect(base(), 1, 'state', 'c', 'error').steps[1].state).toEqual({ c: 'error' })
    expect(ops.setStepEffect(base(), 0, 'state', 'a', null).steps[0].state).toEqual({ a: null })
    expect(ops.setStepEffect(base(), 0, 'state', 'a', undefined).steps[0].state).toBeUndefined()
    expect(ops.setStepEffect(base(), 1, 'tags', 'c', undefined).steps[1].tags).toBeUndefined()
    expect(ops.setStepEffect(base(), 0, 'labels', 'b', 'Beta').steps[0].labels).toEqual({ b: 'Beta' })
  })
  it('sets metrics', () => {
    const s = ops.setStepMetric(ops.setStepMetric(base(), 0, 'rps', 120), 0, 'p99', '40 ms')
    expect(s.steps[0].metrics).toEqual({ rps: 120, p99: '40 ms' })
    expect(ops.setStepMetric(s, 0, 'rps', null).steps[0].metrics).toEqual({ rps: null, p99: '40 ms' })
    expect(ops.setStepMetric(ops.setStepMetric(s, 0, 'rps', undefined), 0, 'p99', undefined).steps[0].metrics).toBeUndefined()
  })
})

describe('flows', () => {
  it('adds, updates and cleans a flow', () => {
    const s = ops.addFlow(base(), 1, 'flows', { path: ['b', 'c'], kind: 'data' })
    expect(s.steps[1].flows).toEqual([{ path: ['b', 'c'], kind: 'data' }])
    const u = ops.updateFlow(s, 1, 'flows', 0, { label: 'x', kind: undefined, count: 3, on: { arrive: { state: {} } } })
    expect(u.steps[1].flows).toEqual([{ path: ['b', 'c'], label: 'x', count: 3 }])
    valid(u)
  })
  it('keeps "after" pointing at a renamed flow, and drops it when the id is removed', () => {
    expect(ops.updateFlow(base(), 0, 'flows', 0, { id: 'first' }).steps[0].flows![1].after).toBe('first')
    expect(ops.updateFlow(base(), 0, 'flows', 0, { id: undefined }).steps[0].flows![1].after).toBeUndefined()
  })
  it('moves a flow within a list and to the other list', () => {
    expect(ops.moveFlow(base(), 0, 'flows', 0, 'flows', 1).steps[0].flows!.map((f) => f.path.join('>'))).toEqual(['b>a', 'a>b'])
    const m = ops.moveFlow(base(), 1, 'sequence', 0, 'flows', 0)
    expect(m.steps[1].flows).toEqual([{ path: ['a', 'b', 'c'] }])
    expect(m.steps[1].sequence).toEqual([{ path: ['bc'] }])
    const all = ops.moveFlow(m, 1, 'sequence', 0, 'flows', 9)
    expect(all.steps[1].sequence).toBeUndefined()
    expect(all.steps[1].flows).toHaveLength(2)
  })
  it('lists where a path can continue', () => {
    expect(ops.neighbours(base(), 'b').sort()).toEqual(['a', 'c'])
    expect(ops.neighbours(base(), 'zz')).toEqual([])
  })
})

describe('scene', () => {
  it('updates scene fields in order; the private label follows the id', () => {
    const s = ops.updateScene(base(), { summary: 'Sum', folder: 'F', title: 'New' })
    expect(Object.keys(s).slice(0, 4)).toEqual(['id', 'title', 'summary', 'folder'])
    expect(ops.updateScene(base(), { id: 'work/x' }).private).toBe(true)
    expect(ops.updateScene({ ...base(), id: 'work/x', private: true }, { id: 'pub' }).private).toBeUndefined()
    expect(ops.updateScene(base(), { summary: undefined, tags: undefined })).toEqual(base())
  })
  it('never mutates its input', () => {
    const before = base()
    const frozen = structuredClone(before)
    ops.removeIds(before, ['a']); ops.renameId(before, 'a', 'z'); ops.moveNodes(before, ['a'], 1, 1); ops.setShown(before, 0, ['c'], true)
    ops.updateFlow(before, 0, 'flows', 0, { label: 'x' }); ops.moveStep(before, 0, 1); ops.addNode(before, 'box', [0, 0], 0)
    expect(before).toEqual(frozen)
  })
})
