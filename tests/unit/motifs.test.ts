// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest'
import {
  area, brace, fanOut, laptopShape, magnifier, phoneBody, PAD, promptGlyph, rack, rackUnit, scaledPad,
  terminalWindow, windowChrome,
} from '../../src/components/motifs'
import type { Rect } from '../../src/render/geometry'
import { Sketch } from '../../src/render/sketch'

const SVGNS = 'http://www.w3.org/2000/svg'
const TOL = 2
const SEEDS = ['a', 'node-1', 'srv01/api']
/** Small icon-sized, wide and tall rects, all well inside the origin so negative overshoot shows. */
const RECTS: Rect[] = [{ x: 10, y: 10, w: 72, h: 52 }, { x: 20, y: 15, w: 160, h: 60 }, { x: 5, y: 30, w: 50, h: 140 }]

type Draw = (s: Sketch, r: Rect) => unknown

/** Each motif and the rect it must stay within when asked to draw into `r`. */
const MOTIFS: Record<string, { draw: Draw }> = {
  windowChrome: { draw: (s, r) => windowChrome(s, r.x, r.y, r.w, r.h) },
  terminalWindow: { draw: (s, r) => terminalWindow(s, r.x, r.y, r.w, r.h) },
  promptGlyph: {
    draw: (s, r) => promptGlyph(s, r.x, r.y, Math.min(r.w / 2.6, r.h / 1.4)),
  },
  rackUnit: { draw: (s, r) => rackUnit(s, r.x, r.y, r.w, r.h) },
  rack: { draw: (s, r) => rack(s, r.x, r.y, r.w, r.h, 3) },
  phoneBody: { draw: (s, r) => phoneBody(s, r.x, r.y, r.w, r.h) },
  laptopShape: { draw: (s, r) => laptopShape(s, r.x, r.y, r.w, r.h) },
  magnifier: {
    // Lens of radius r centered at (x + r, y + r); the handle reaches ≈ 1.39 r past the center.
    draw: (s, r) => { const k = Math.min(r.w, r.h) / 2.39; magnifier(s, r.x + k, r.y + k, k) },
  },
  fanOut: {
    draw: (s, r) => fanOut(s, r.x, r.y + r.h / 2, [0, 0.5, 1].map((f) => ({ x: r.x + r.w, y: r.y + r.h * f }))),
  },
  brace: { draw: (s, r) => brace(s, r.x + r.w / 2, r.y, r.h, -1) },
}

function drawInto(draw: Draw, r: Rect, seed: string): { g: SVGGElement; ret: unknown } {
  const g = document.createElementNS(SVGNS, 'g')
  document.createElementNS(SVGNS, 'svg').appendChild(g)
  const ret = draw(new Sketch(g, seed, { fill: 'solid' }), r)
  return { g, ret }
}

function points(g: SVGGElement): [number, number][] {
  const out: [number, number][] = []
  for (const p of g.querySelectorAll('path')) {
    const nums = (p.getAttribute('d') ?? '').match(/-?\d*\.?\d+(?:e[-+]?\d+)?/gi)?.map(Number) ?? []
    expect(nums.length % 2).toBe(0)
    for (let i = 0; i < nums.length; i += 2) out.push([nums[i], nums[i + 1]])
  }
  return out
}

const inside = (inner: Rect, outer: Rect, tol = 0): boolean =>
  inner.x >= outer.x - tol && inner.y >= outer.y - tol &&
  inner.x + inner.w <= outer.x + outer.w + tol && inner.y + inner.h <= outer.y + outer.h + tol

describe('motifs', () => {
  // Components draw motifs into `area()` rects, PAD inside the shape box; rough's jitter then stays
  // within the box ±2 px. Same contract here: drawn PAD inside `r`, every point stays within r ±2 px.
  it.each(Object.keys(MOTIFS))('%s, drawn PAD inside its rect, stays within the rect (±2 px)', (name) => {
    for (const r of RECTS) {
      const inner = { x: r.x + PAD, y: r.y + PAD, w: r.w - 2 * PAD, h: r.h - 2 * PAD }
      for (const seed of SEEDS) {
        const { g } = drawInto(MOTIFS[name].draw, inner, seed)
        expect(g.querySelectorAll('path').length).toBeGreaterThanOrEqual(1)
        const pts = points(g)
        expect(pts.length).toBeGreaterThan(0)
        for (const [x, y] of pts) {
          const where = `${name} ${JSON.stringify(r)} seed=${seed} point=(${x}, ${y})`
          expect(Number.isFinite(x) && Number.isFinite(y), where).toBe(true)
          expect(x >= r.x - TOL && x <= r.x + r.w + TOL && y >= r.y - TOL && y <= r.y + r.h + TOL, where).toBe(true)
        }
      }
    }
  })

  it.each(Object.keys(MOTIFS))('%s is deterministic for a seed key', (name) => {
    const { draw } = MOTIFS[name]
    const r = RECTS[0]
    expect(drawInto(draw, r, 'same').g.innerHTML).toBe(drawInto(draw, r, 'same').g.innerHTML)
    expect(drawInto(draw, r, 'same').g.innerHTML).not.toBe(drawInto(draw, r, 'other').g.innerHTML)
  })

  it.each(['windowChrome', 'terminalWindow', 'phoneBody', 'laptopShape'])(
    '%s returns a content rect inside the outline',
    (name) => {
      for (const r of RECTS) {
        const c = drawInto(MOTIFS[name].draw, r, 'a').ret as Rect
        expect(c.w).toBeGreaterThan(0)
        expect(c.h).toBeGreaterThan(0)
        expect(inside(c, r), `${name} ${JSON.stringify(c)} in ${JSON.stringify(r)}`).toBe(true)
      }
    },
  )

  it('windowChrome content starts below a title bar of at most 14 px', () => {
    const r = RECTS[1]
    const c = drawInto(MOTIFS.windowChrome.draw, r, 'a').ret as Rect
    expect(c.x).toBe(r.x)
    expect(c.w).toBe(r.w)
    expect(c.y - r.y).toBeGreaterThan(0)
    expect(c.y - r.y).toBeLessThanOrEqual(14)
    expect(c.y + c.h).toBeCloseTo(r.y + r.h)
  })

  it('rack draws one ink LED per unit', () => {
    const { g } = drawInto((s, r) => rack(s, r.x, r.y, r.w, r.h, 3), RECTS[0], 'a')
    expect(g.querySelectorAll('path.sk-ink').length).toBe(3)
    const one = drawInto((s, r) => rackUnit(s, r.x, r.y, r.w, r.h), RECTS[0], 'a').g
    expect(one.querySelectorAll('path.sk-ink').length).toBe(1)
  })

  it('fanOut draws one arrow (shaft + head) per target', () => {
    const r = RECTS[1]
    const targets = [0, 0.25, 0.5, 0.75].map((f) => ({ x: r.x + r.w, y: r.y + r.h * f }))
    const { g } = drawInto((s) => fanOut(s, r.x, r.y, targets), r, 'a')
    // An arrow is a line plus a polyline head, each one outline stroke (rough emits 1 path per set).
    const strokes = g.querySelectorAll('path.sk-stroke').length
    expect(strokes).toBe(drawInto((s) => fanOut(s, r.x, r.y, targets.slice(0, 1)), r, 'a').g
      .querySelectorAll('path.sk-stroke').length * 4)
    expect(g.querySelectorAll('path.sk-fill').length).toBe(0)
  })

  describe('area', () => {
    it('fits the aspect inside the box minus the default PAD, centered', () => {
      const a = area({ w: 84, h: 60 }, 1)
      expect(a.w).toBeCloseTo(60 - 2 * PAD)
      expect(a.h).toBeCloseTo(60 - 2 * PAD)
      expect(a.y).toBeCloseTo(PAD)
      expect(a.x + a.w / 2).toBeCloseTo(42)
    })

    it('honors pad and max', () => {
      const box = { w: 120, h: 100 }
      const p = scaledPad(box)
      const a = area(box, 2, p, 0.5)
      expect(a.w).toBeCloseTo((120 - 2 * p) * 0.5)
      expect(a.h).toBeCloseTo(a.w / 2)
      expect(a.x + a.w / 2).toBeCloseTo(60)
      expect(a.y + a.h / 2).toBeCloseTo(50)
    })

    it('maps fractions with X / Y / P', () => {
      const a = area({ w: 200, h: 100 }, 2)
      expect(a.X(0)).toBe(a.x)
      expect(a.X(1)).toBeCloseTo(a.x + a.w)
      expect(a.Y(0.5)).toBeCloseTo(a.y + a.h / 2)
      expect(a.P(1, 1)).toEqual({ x: a.X(1), y: a.Y(1) })
    })
  })
})
