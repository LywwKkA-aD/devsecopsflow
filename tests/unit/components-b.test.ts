// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest'
import '../../src/components'
import { getComponent, REQUIRED_TYPES, type Category, type ShapeBox } from '../../src/components/registry'
import type { NodeDef } from '../../src/model/types'
import { Sketch } from '../../src/render/sketch'

const SVGNS = 'http://www.w3.org/2000/svg'
const TOL = 2
const CATEGORIES: Category[] = ['data', 'ai', 'messaging']
/** Default 1×1 shape box, with a sublabel, 2 cells wide, 2 cells tall, small square. */
const BOXES: ShapeBox[] = [{ w: 84, h: 60 }, { w: 84, h: 46 }, { w: 224, h: 60 }, { w: 84, h: 200 }, { w: 60, h: 60 }]
/** Variants the brief names; each is drawn in addition to the default. */
const VARIANTS: Record<string, string[]> = { database: ['columnar', 'kv'], disk: ['raid'] }
/** rough's jitter depends on the seed (= node id), so bounds are checked for several. */
const SEED_KEYS = Array.from({ length: 8 }, (_, i) => `node-${i}`)

const cases = CATEGORIES.flatMap((category) => REQUIRED_TYPES[category].map((type) => ({ category, type })))

function draw(type: string, box: ShapeBox, variant?: string, seedKey = type): SVGGElement {
  const svg = document.createElementNS(SVGNS, 'svg')
  const g = svg.appendChild(document.createElementNS(SVGNS, 'g'))
  const node: NodeDef = { type, at: [0, 0], label: 'Label', ...(variant ? { variant } : {}) }
  getComponent(type)!.draw(new Sketch(g, seedKey, { fill: 'solid' }), box, node)
  return g
}

/** Every [x, y] pair in the path data (rough emits only absolute M/C/L commands). */
function points(g: SVGGElement): [number, number][] {
  const out: [number, number][] = []
  for (const p of Array.from(g.querySelectorAll('path'))) {
    const d = p.getAttribute('d') ?? ''
    expect(d).toMatch(/^[MCL0-9.\-\s,e]*$/)
    const nums = (d.match(/-?\d*\.?\d+(?:e-?\d+)?/g) ?? []).map(Number)
    expect(nums.length % 2).toBe(0)
    for (let i = 0; i < nums.length; i += 2) out.push([nums[i], nums[i + 1]])
  }
  return out
}

describe.each(cases)('$category / $type', ({ category, type }) => {
  it('is registered in its category', () => {
    const def = getComponent(type)
    expect(def, `${type} registered`).toBeDefined()
    expect(def!.category).toBe(category)
  })

  const variants = [undefined, ...(VARIANTS[type] ?? [])]
  for (const variant of variants) {
    const tag = variant ? ` (variant ${variant})` : ''
    it(`draws ≥ 1 path inside the box ±${TOL}px${tag}`, () => {
      expect(getComponent(type)).toBeDefined()
      for (const [box, seedKey] of BOXES.flatMap((b) => SEED_KEYS.map((k) => [b, k] as const))) {
        const g = draw(type, box, variant, seedKey)
        expect(g.querySelectorAll('path').length).toBeGreaterThanOrEqual(1)
        const pts = points(g)
        expect(pts.length).toBeGreaterThan(0)
        for (const [x, y] of pts) {
          expect(x, `${type}${tag} ${box.w}×${box.h}: x`).toBeGreaterThanOrEqual(-TOL)
          expect(x, `${type}${tag} ${box.w}×${box.h}: x`).toBeLessThanOrEqual(box.w + TOL)
          expect(y, `${type}${tag} ${box.w}×${box.h}: y`).toBeGreaterThanOrEqual(-TOL)
          expect(y, `${type}${tag} ${box.w}×${box.h}: y`).toBeLessThanOrEqual(box.h + TOL)
        }
      }
    })
    it(`is deterministic for the same seedKey${tag}`, () => {
      expect(getComponent(type)).toBeDefined()
      const a = draw(type, { w: 84, h: 60 }, variant, 'node-a')
      const b = draw(type, { w: 84, h: 60 }, variant, 'node-a')
      expect(a.innerHTML).toBe(b.innerHTML)
      expect(a.innerHTML).not.toBe(draw(type, { w: 84, h: 60 }, variant, 'node-b').innerHTML)
    })
  }
})

describe('variants', () => {
  it.each(Object.entries(VARIANTS).flatMap(([type, vs]) => vs.map((v) => [type, v])))(
    '%s variant %s draws differently from the default',
    (type, variant) => {
      expect(getComponent(type)).toBeDefined()
      expect(draw(type, { w: 84, h: 60 }, variant).innerHTML).not.toBe(draw(type, { w: 84, h: 60 }).innerHTML)
    },
  )
  it('database variants keep the base cylinder strokes unchanged', () => {
    expect(getComponent('database')).toBeDefined()
    const head = (v?: string) =>
      Array.from(draw('database', { w: 84, h: 60 }, v).querySelectorAll('path')).slice(0, 3).map((p) => p.outerHTML)
    for (const v of VARIANTS.database) expect(head(v)).toEqual(head())
  })
})

/** Types allowed to hatch: 3D side faces (semantic-layer) and the card stripe (ink would turn light in dark). */
const HACHURE_TYPES = new Set(['semantic-layer', 'payment-provider'])

describe('style rules (neutral body, ≤ 1 accent tone)', () => {
  const all = cases.flatMap(({ type }) => [undefined, ...(VARIANTS[type] ?? [])].map((variant) => ({ type, variant })))
  const tag = (type: string, variant?: string) => `${type}${variant ? `/${variant}` : ''}`

  it.each(all)('$type $variant uses at most one accent tone, on at most one solid fill', ({ type, variant }) => {
    const paths = Array.from(draw(type, { w: 84, h: 60 }, variant).querySelectorAll('path'))
    const tones = new Set(
      paths.flatMap((p) => Array.from(p.classList).filter((c) => c.startsWith('tone-') && c !== 'tone-neutral')),
    )
    expect(tones.size, tag(type, variant)).toBeLessThanOrEqual(1)
    const tonedSolids = paths.filter((p) => p.classList.contains('sk-solid') && !p.classList.contains('tone-neutral'))
    expect(tonedSolids.length, tag(type, variant)).toBeLessThanOrEqual(1)
  })

  it.each(all)('$type $variant hatches only where allowed', ({ type, variant }) => {
    const hatched = draw(type, { w: 84, h: 60 }, variant).querySelectorAll('path.sk-hachure').length
    if (!HACHURE_TYPES.has(type)) expect(hatched, tag(type, variant)).toBe(0)
  })
})
