// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest'
import '../../src/components'
import { PAD } from '../../src/components/motifs'
import { getComponent, REQUIRED_TYPES, type Category, type ShapeBox } from '../../src/components/registry'
import type { NodeDef } from '../../src/model/types'
import { Sketch } from '../../src/render/sketch'

const SVGNS = 'http://www.w3.org/2000/svg'
const CATEGORIES: Category[] = ['cicd', 'security', 'observability']
const TOLERANCE = 2

/**
 * Shape boxes a 1×1 node gets at the default cell (84×60, and 84×46 with a sublabel), a 2×1 node
 * (wider than tall) and a 1×2 node (taller than wide).
 */
const BOXES: ShapeBox[] = [
  { w: 84, h: 60 },
  { w: 84, h: 46 },
  { w: 224, h: 60 },
  { w: 84, h: 200 },
]

function drawInto(type: string, box: ShapeBox, node: Partial<NodeDef> = {}, seedKey = type): SVGGElement {
  const svg = document.createElementNS(SVGNS, 'svg')
  const g = svg.appendChild(document.createElementNS(SVGNS, 'g'))
  g.setAttribute('class', 'shape')
  getComponent(type)!.draw(new Sketch(g, seedKey, { fill: 'solid' }), box, { type, at: [0, 0], label: 'L', ...node })
  return g
}

/** Every x,y pair of every path's `d` (rough emits absolute M/L/C commands only). */
function points(g: SVGGElement): { x: number; y: number }[] {
  const out: { x: number; y: number }[] = []
  for (const p of g.querySelectorAll('path')) {
    const d = p.getAttribute('d') ?? ''
    expect(d).toMatch(/^[MLC0-9.\s,e-]*$/)
    const nums = (d.match(/-?\d*\.?\d+(?:e[-+]?\d+)?/g) ?? []).map(Number)
    expect(nums.length % 2).toBe(0)
    for (let i = 0; i < nums.length; i += 2) out.push({ x: nums[i], y: nums[i + 1] })
  }
  return out
}

const cases = CATEGORIES.flatMap((cat) => REQUIRED_TYPES[cat].map((type) => [cat, type] as const))

describe('cicd, security, observability components', () => {
  it('cover 56 types', () => {
    expect(cases.length).toBe(56)
  })

  it.each(cases)('%s/%s is registered in its category', (cat, type) => {
    const def = getComponent(type)
    expect(def, `${type} registered`).toBeDefined()
    expect(def!.category).toBe(cat)
  })

  it.each(cases)('%s/%s draws paths inside its box', (_cat, type) => {
    for (const box of BOXES) {
      const g = drawInto(type, box)
      expect(g.querySelectorAll('path').length).toBeGreaterThanOrEqual(1)
      const pts = points(g)
      expect(pts.length).toBeGreaterThan(0)
      for (const { x, y } of pts) {
        expect(x, `${type} ${box.w}×${box.h} x`).toBeGreaterThanOrEqual(-TOLERANCE)
        expect(x, `${type} ${box.w}×${box.h} x`).toBeLessThanOrEqual(box.w + TOLERANCE)
        expect(y, `${type} ${box.w}×${box.h} y`).toBeGreaterThanOrEqual(-TOLERANCE)
        expect(y, `${type} ${box.w}×${box.h} y`).toBeLessThanOrEqual(box.h + TOLERANCE)
      }
    }
  })

  it.each(cases)('%s/%s is deterministic per seed key', (_cat, type) => {
    const a = drawInto(type, BOXES[0], {}, 'n1').innerHTML
    const b = drawInto(type, BOXES[0], {}, 'n1').innerHTML
    expect(a).toBe(b)
    expect(drawInto(type, BOXES[0], {}, 'n2').innerHTML).not.toBe(a)
  })
})

/** Bounding box of every x,y pair in the given paths' `d`. */
function bbox(paths: Element[]): { w: number; h: number } {
  const xs: number[] = []
  const ys: number[] = []
  for (const p of paths) {
    const nums = ((p.getAttribute('d') ?? '').match(/-?\d*\.?\d+(?:e[-+]?\d+)?/g) ?? []).map(Number)
    for (let i = 0; i < nums.length; i += 2) {
      xs.push(nums[i])
      ys.push(nums[i + 1])
    }
  }
  return xs.length ? { w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys) } : { w: 0, h: 0 }
}

const toneOf = (p: Element) => [...p.classList].find((c) => c.startsWith('tone-'))!.slice(5)

describe('style rules (R18)', () => {
  /** Types whose hachure is a 3D side face (the package) or the attacker's shaded face. */
  const HACHURE = new Set(['build-artifact', 'sca', 'sbom', 'attacker'])

  it.each(cases)('%s/%s uses at most one accent tone', (_cat, type) => {
    const g = drawInto(type, BOXES[0])
    const tones = new Set([...g.querySelectorAll('path')].map(toneOf).filter((t) => t !== 'neutral'))
    expect([...tones].length, `${type}: ${[...tones].join(', ')}`).toBeLessThanOrEqual(1)
  })

  it.each(cases)('%s/%s keeps toned solid fills to a small accent', (_cat, type) => {
    const g = drawInto(type, BOXES[0])
    const all = bbox([...g.querySelectorAll('path')])
    const toned = [...g.querySelectorAll('path.sk-solid')].filter((p) => toneOf(p) !== 'neutral')
    const accent = toned.reduce((sum, p) => {
      const b = bbox([p])
      return sum + b.w * b.h
    }, 0)
    expect(accent / (all.w * all.h), type).toBeLessThanOrEqual(0.2)
  })

  it.each(cases)('%s/%s uses hachure only for a 3D side face', (_cat, type) => {
    const g = drawInto(type, BOXES[0])
    if (!HACHURE.has(type)) expect(g.querySelectorAll('path.sk-hachure').length, type).toBe(0)
  })

  it.each(cases)('%s/%s fills at least 85% of the limiting dimension', (_cat, type) => {
    for (const box of BOXES.slice(0, 2)) {
      const b = bbox([...drawInto(type, box).querySelectorAll('path')])
      const fill = Math.max(b.w / (box.w - 2 * PAD), b.h / (box.h - 2 * PAD))
      expect(fill, `${type} ${box.w}×${box.h}`).toBeGreaterThanOrEqual(0.85)
    }
  })
})

describe('approval-gate variant', () => {
  it('rejected swaps the mark without moving the base strokes', () => {
    const base = drawInto('approval-gate', BOXES[0])
    const rejected = drawInto('approval-gate', BOXES[0], { variant: 'rejected' })
    const strokes = (g: SVGGElement) => [...g.querySelectorAll('path')].map((p) => p.getAttribute('d'))
    expect(strokes(rejected)).not.toEqual(strokes(base))
    // The gate and the mark's disc keep their seeds; only the glyph on the disc (last stroke) changes.
    const a = strokes(base)
    const b = strokes(rejected)
    let common = 0
    while (common < a.length && a[common] === b[common]) common++
    expect(common).toBe(a.length - 1)
  })
})

describe('round 2 fixes', () => {
  const toned = (g: SVGGElement) => [...g.querySelectorAll('path')].filter((p) => toneOf(p) !== 'neutral')

  it('git-repo: ink-anchored commits, orange only on the branch-tip commit', () => {
    const g = drawInto('git-repo', BOXES[0])
    // Two trunk commits are neutral ink anchors.
    const anchors = [...g.querySelectorAll('path.sk-ink')].filter((p) => toneOf(p) === 'neutral')
    expect(anchors.length).toBe(2)
    // The tip is the only orange: one ink fill (plus its outline stroke).
    const accent = toned(g)
    expect(new Set(accent.map(toneOf))).toEqual(new Set(['orange']))
    expect(accent.filter((p) => p.classList.contains('sk-ink')).length).toBe(1)
    // The book cover is a neutral solid body that takes the status tint.
    const solids = [...g.querySelectorAll('path.sk-solid')]
    expect(solids.length).toBeGreaterThanOrEqual(1)
    expect(solids.every((p) => toneOf(p) === 'neutral')).toBe(true)
  })

  it('metrics-dashboard: teal only on the line chart (one stroke)', () => {
    const accent = toned(drawInto('metrics-dashboard', BOXES[0]))
    expect(accent.length).toBe(1)
    expect(toneOf(accent[0])).toBe('teal')
    expect(accent[0].classList.contains('sk-stroke')).toBe(true)
  })
})
