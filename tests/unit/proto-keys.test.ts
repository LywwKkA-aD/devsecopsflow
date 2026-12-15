// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest'
import { resolvePath, resolveSteps } from '../../src/model/resolve'
import { buildTimeline } from '../../src/model/timeline'
import type { ResolvedFlow, Scene } from '../../src/model/types'
import { validateScene } from '../../src/model/validate'
import { groupBounds } from '../../src/render/geometry'
import { PacketPlayer } from '../../src/render/packets'
import '../../src/components'
import { Stage } from '../../src/render/stage'

/** Ids that name Object.prototype members: an `in` or plain index lookup finds them everywhere. */
const opts = { hasComponent: () => true }
const scene = (): Scene => ({
  id: 'p',
  title: 'P',
  nodes: { a: { type: 'box', at: [0, 0] }, ['constructor']: { type: 'box', at: [1, 0] as [number, number] } },
  edges: { e: { from: 'a', to: 'constructor' } },
  groups: { g: { label: 'G', nodes: ['a'] } },
  steps: [{ title: 's', show: '*', flows: [{ id: 'constructor', path: ['a', 'constructor'] }] }],
})
const paths = (s: Scene) => validateScene(s, opts).map((e) => `${e.path}: ${e.message}`)

describe('ids named like Object.prototype members', () => {
  it('are valid as real node and flow ids', () => {
    expect(paths(scene())).toEqual([])
    const [snap] = resolveSteps(scene())
    expect(snap.flows.map((f) => f.hops)).toEqual([[{ edgeId: 'e', reversed: false }]])
  })

  it('are reported, not crashed on, when they do not exist', () => {
    const s = scene()
    s.edges!.bad = { from: 'a', to: 'toString' }
    s.groups!.g.nodes = ['a', 'valueOf']
    s.groups!.g.groups = ['hasOwnProperty']
    s.steps[0].flows = [{ path: ['toString'] }, { path: ['a', '__proto__'] }]
    expect(paths(s)).toEqual([
      'edges.bad.to: unknown node "toString"',
      'groups.g.nodes[1]: unknown node "valueOf"',
      'groups.g.groups[0]: unknown group "hasOwnProperty"',
      'steps[0].flows[0].path: path needs at least 2 nodes',
      'steps[0].flows[1].path[1]: no edge a→__proto__',
    ])
    expect(resolvePath(s, ['toString'])).toEqual([]) // not taken for an edge-id path
  })

  it('timeline and groupBounds treat them as plain ids', () => {
    const f = (id: string, o: Partial<ResolvedFlow> = {}): ResolvedFlow =>
      ({ id, hops: [], kind: 'req', bounce: false, loop: false, rate: 1, count: 1, delay: 0, ...o })
    const tl = buildTimeline([f('constructor', { delay: 1 }), f('toString', { after: 'constructor' })], () => 2)
    expect(tl.start).toEqual({ constructor: 1, toString: 3 })
    expect(groupBounds({ g: { label: 'G', nodes: ['x'], groups: ['constructor'] } }, { x: { x: 0, y: 0, w: 10, h: 10 } }).g)
      .toBeDefined()
    expect(groupBounds({ g: { label: 'G', groups: ['constructor'] } }, {})).toEqual({})
  })

  it('an endless flow with id "constructor" emits packets and the tick returns', () => {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
    const layer = svg.appendChild(document.createElementNS('http://www.w3.org/2000/svg', 'g'))
    const p = new PacketPlayer(layer, () => [{ x: 0, y: 0 }, { x: 240, y: 0 }])
    p.play([{ id: 'constructor', hops: [], kind: 'req', bounce: false, loop: true, rate: 1, count: null, delay: 0 }])
    p.tick(0.1)
    expect(layer.querySelectorAll('.packet')).toHaveLength(1)
  })
})

describe('Stage with ids named like Object.prototype members', () => {
  const protoScene = (): Scene => ({
    id: 'sp',
    title: 'SP',
    nodes: {
      ['constructor']: { type: 'box', at: [0, 0] as [number, number], label: 'ctor' },
      ['toString']: { type: 'box', at: [2, 0] as [number, number], label: 'ts' },
    },
    edges: { e: { from: 'constructor', to: 'toString' } },
    groups: { ['valueOf']: { label: 'outer', groups: ['hasOwnProperty'] }, ['hasOwnProperty']: { label: 'inner', nodes: ['constructor'] } },
    steps: [
      { title: 'a', show: '*' },
      { title: 'b', state: { ['toString']: 'warn' as const }, labels: { constructor: 'renamed' } },
    ],
  })

  it('validates clean, mounts and applies every step without throwing', () => {
    const s = protoScene()
    expect(paths(s)).toEqual([])
    const host = document.createElement('div')
    document.body.appendChild(host)
    const stage = new Stage(host, s)
    const snaps = resolveSteps(s)
    expect(() => stage.apply(snaps[0])).not.toThrow()
    const ctor = stage.svg.querySelector('.node[data-id="constructor"]')!
    expect([...ctor.classList].some((c) => c.startsWith('state-'))).toBe(false)
    expect(ctor.textContent).toContain('ctor')
    expect(() => stage.apply(snaps[1])).not.toThrow()
    expect(stage.svg.querySelector('.node[data-id="toString"]')!.classList.contains('state-warn')).toBe(true)
    expect(ctor.textContent).toContain('renamed')
    const order = [...stage.svg.querySelectorAll('.group')].map((g) => g.getAttribute('data-id'))
    expect(order).toEqual(['valueOf', 'hasOwnProperty'])
    stage.destroy()
  })
})
