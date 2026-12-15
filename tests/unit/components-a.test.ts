// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest'
import '../../src/components'
import { getComponent, REQUIRED_TYPES, type Category, type ShapeBox } from '../../src/components/registry'
import { Sketch } from '../../src/render/sketch'

const SVGNS = 'http://www.w3.org/2000/svg'
const CATEGORIES: Category[] = ['clients', 'network', 'compute']
/** Default node (84×60), wide 2×1 node, tall 1×2 node, and a roomier square-ish box. */
const BOXES: ShapeBox[] = [{ w: 84, h: 60 }, { w: 224, h: 60 }, { w: 84, h: 200 }, { w: 120, h: 100 }]
const SEEDS = ['a', 'node-1', 'srv01/api']
const TOL = 2

function drawInto(type: string, box: ShapeBox, seedKey: string): SVGGElement {
  const def = getComponent(type)!
  const g = document.createElementNS(SVGNS, 'g')
  document.createElementNS(SVGNS, 'svg').appendChild(g)
  def.draw(new Sketch(g, seedKey, { fill: 'solid' }), box, { type, at: [0, 0], label: 'Label' })
  return g
}

/** Every [x, y] pair in the group's path data (rough emits only M / C / L with absolute pairs). */
function points(g: SVGGElement): [number, number][] {
  const out: [number, number][] = []
  for (const p of g.querySelectorAll('path')) {
    const nums = (p.getAttribute('d') ?? '').match(/-?\d*\.?\d+(?:e[-+]?\d+)?/gi)?.map(Number) ?? []
    expect(nums.length % 2).toBe(0)
    for (let i = 0; i < nums.length; i += 2) out.push([nums[i], nums[i + 1]])
  }
  return out
}

for (const cat of CATEGORIES) {
  describe(`${cat} components`, () => {
    it.each(REQUIRED_TYPES[cat])('%s is registered in the right category', (type) => {
      const def = getComponent(type)
      expect(def, `${type} registered`).toBeDefined()
      expect(def!.category).toBe(cat)
    })

    it.each(REQUIRED_TYPES[cat])('%s draws paths inside its box (±2 px)', (type) => {
      for (const box of BOXES) {
        for (const seed of SEEDS) {
          const g = drawInto(type, box, seed)
          expect(g.querySelectorAll('path').length).toBeGreaterThanOrEqual(1)
          const pts = points(g)
          expect(pts.length).toBeGreaterThan(0)
          for (const [x, y] of pts) {
            const where = `${type} ${box.w}×${box.h} seed=${seed} point=(${x}, ${y})`
            expect(Number.isFinite(x) && Number.isFinite(y), where).toBe(true)
            expect(x >= -TOL && x <= box.w + TOL && y >= -TOL && y <= box.h + TOL, where).toBe(true)
          }
        }
      }
    })

    it.each(REQUIRED_TYPES[cat])('%s keeps a neutral body: no hachure, solid fills neutral, ≤ 1 accent tone', (type) => {
      const g = drawInto(type, BOXES[0], 'a')
      const tones = new Set<string>()
      for (const p of g.querySelectorAll('path')) {
        const cls = p.getAttribute('class') ?? ''
        expect(cls, `${type}: hachure is only for 3D side faces`).not.toContain('sk-hachure')
        const tone = /tone-(\w+)/.exec(cls)?.[1] ?? 'neutral'
        if (cls.includes('sk-solid')) expect(tone, `${type}: solid body fill must stay neutral`).toBe('neutral')
        if (tone !== 'neutral') tones.add(tone)
      }
      expect(tones.size, `${type} accent tones: ${[...tones].join(', ')}`).toBeLessThanOrEqual(1)
    })

    it.each(REQUIRED_TYPES[cat])('%s leaves dashes to the planned state and avoids status tones as accents', (type) => {
      for (const box of BOXES) {
        const g = drawInto(type, box, 'a')
        for (const p of g.querySelectorAll('path')) {
          const cls = p.getAttribute('class') ?? ''
          expect(cls, `${type} ${box.w}×${box.h}: dashed is reserved for 'planned'`).not.toContain('sk-dashed')
          expect(cls, `${type}: green/red read as ok/error, not as a type accent`).not.toMatch(/tone-(green|red)\b/)
        }
      }
    })

    it.each(REQUIRED_TYPES[cat])('%s is deterministic for a seed key', (type) => {
      const box = BOXES[0]
      expect(drawInto(type, box, 'same').innerHTML).toBe(drawInto(type, box, 'same').innerHTML)
      expect(drawInto(type, box, 'same').innerHTML).not.toBe(drawInto(type, box, 'other').innerHTML)
    })
  })
}
