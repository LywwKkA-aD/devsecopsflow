// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest'
import '../../src/components'
import {
  getComponent, hasComponent, listComponents, registerComponent, REQUIRED_TYPES, type ComponentDef,
} from '../../src/components/registry'
import { Sketch } from '../../src/render/sketch'

const SVGNS = 'http://www.w3.org/2000/svg'
// Fixture types use a `__test-` prefix so they can't collide with real component types
// (the registry is global and the generic components are registered on import).
const noop: ComponentDef = { category: 'generic', draw: () => {} }

describe('registry', () => {
  it('registers and looks up', () => {
    registerComponent('__test-lookup', noop)
    expect(hasComponent('__test-lookup')).toBe(true)
    expect(getComponent('__test-lookup')).toBe(noop)
    expect(listComponents().some((c) => c.type === '__test-lookup' && c.def === noop)).toBe(true)
    expect(hasComponent('nope')).toBe(false)
    expect(getComponent('nope')).toBeUndefined()
  })
  it('throws on duplicate registration', () => {
    registerComponent('__test-dup', noop)
    expect(() => registerComponent('__test-dup', noop)).toThrow(/__test-dup/)
  })
  it('REQUIRED_TYPES lists 109 unique types', () => {
    const all = Object.values(REQUIRED_TYPES).flat()
    expect(all.length).toBe(109)
    expect(new Set(all).size).toBe(109)
    expect(Object.keys(REQUIRED_TYPES)).toEqual([
      'generic', 'clients', 'network', 'compute', 'data', 'ai', 'cicd', 'security', 'observability', 'messaging',
    ])
  })
})

describe('generic components', () => {
  it.each(REQUIRED_TYPES.generic)('%s is registered and draws paths', (type) => {
    const def = getComponent(type)
    expect(def).toBeDefined()
    expect(def!.category).toBe('generic')
    const g = document.createElementNS(SVGNS, 'g')
    document.createElementNS(SVGNS, 'svg').appendChild(g)
    def!.draw(new Sketch(g, type, { fill: 'solid' }), { w: 100, h: 76 }, { type, at: [0, 0], label: 'Label' })
    expect(g.querySelectorAll('path').length).toBeGreaterThanOrEqual(1)
  })
})
