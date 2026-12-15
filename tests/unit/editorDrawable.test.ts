import { describe, expect, it } from 'vitest'
import '../../src/components'
import { hasComponent } from '../../src/components/registry'
import { drawable } from '../../src/editor/drawable'
import { collectProblems } from '../../src/editor/problems'
import { resolveSteps } from '../../src/model/resolve'
import type { Scene } from '../../src/model/types'
import { validateScene } from '../../src/model/validate'

const broken = (): Scene => ({
  id: 't', title: 'T',
  nodes: {
    a: { type: 'no-such-type', at: [0, 0] },
    b: { type: 'box', at: [2, 0], size: [0, 1] },
    c: { type: 'box', at: [2, 0] },
    d: { type: 'box', at: [Number.NaN, 1] as [number, number] },
  },
  edges: {
    ok: { from: 'a', to: 'b' },
    dangling: { from: 'a', to: 'gone' },
    self: { from: 'a', to: 'a' },
    stacked: { from: 'b', to: 'c' },
  },
  groups: { g: { label: 'G', nodes: ['a', 'gone'], groups: ['g', 'nope'] } },
  steps: [],
})

describe('drawable', () => {
  it('turns a broken scene into one the stage can draw, keeping every node', () => {
    const out = drawable(broken(), hasComponent)
    expect(Object.keys(out.nodes)).toEqual(['a', 'b', 'c', 'd'])
    expect(out.nodes.a.type).toBe('box')
    expect(out.nodes.b.size).toBeUndefined()
    expect(out.nodes.d.at).toEqual([0, 0])
    expect(Object.keys(out.edges!)).toEqual(['ok'])
    expect(out.groups!.g).toMatchObject({ nodes: ['a'], groups: [] })
    expect(out.steps).toHaveLength(1)
    expect(() => resolveSteps(out)).not.toThrow()
  })

  it('leaves a valid scene as it is', () => {
    const scene: Scene = { id: 't', title: 'T', nodes: { a: { type: 'box', at: [0, 0] }, b: { type: 'box', at: [1, 0], size: [2, 1] } },
      edges: { ab: { from: 'a', to: 'b' } }, groups: { g: { label: 'G', nodes: ['a'] } }, steps: [{ title: 'One', show: '*' }] }
    expect(validateScene(scene, { hasComponent })).toEqual([])
    expect(drawable(scene, hasComponent)).toEqual({ ...scene, nodes: { a: { ...scene.nodes.a, size: undefined }, b: scene.nodes.b }, groups: { g: { label: 'G', nodes: ['a'], groups: [] } } })
  })
})

describe('collectProblems', () => {
  it('reports errors with the element or the step they are about', () => {
    const scene: Scene = {
      id: 't', title: 'T',
      nodes: { a: { type: 'nope', at: [0, 0] }, b: { type: 'box', at: [2, 0] } },
      edges: { ab: { from: 'a', to: 'gone' } },
      steps: [{ title: 'One', show: '*' }, { title: 'Two', hide: ['nothing'], flows: [{ path: ['a'] }] }],
    }
    const problems = collectProblems(scene)
    const find = (path: string) => problems.find((p) => p.path === path)
    expect(find('nodes.a.type')).toMatchObject({ level: 'error', id: 'a' })
    expect(find('edges.ab.to')).toMatchObject({ level: 'error', id: 'ab' })
    expect(find('steps[1].hide[0]')).toMatchObject({ level: 'error', step: 1 })
    expect(find('steps[1].flows[0].path')).toMatchObject({ level: 'error', step: 1 })
  })

  it('adds lint warnings and survives a scene with no steps', () => {
    const scene: Scene = { id: 't', title: 'T', nodes: { a: { type: 'box', at: [0, 0], label: 'A label far too long to fit into one small box at all' } }, steps: [{ title: 'One' }] }
    const problems = collectProblems(scene)
    expect(problems.some((p) => p.level === 'warning' && p.id === 'a')).toBe(true)
    expect(() => collectProblems({ ...scene, steps: [] })).not.toThrow()
    expect(collectProblems({ ...scene, steps: [] }).some((p) => p.level === 'error' && p.path === 'steps')).toBe(true)
  })
})
