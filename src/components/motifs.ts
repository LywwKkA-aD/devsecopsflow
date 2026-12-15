import { fitAspect, type Point, type Rect } from '../render/geometry'
import type { Paint, Sketch } from '../render/sketch'
import type { ShapeBox } from './registry'

/**
 * Shared drawing motifs for the component icon set. Every helper draws only through Sketch
 * primitives, in a fixed call order (so seeds stay stable), and takes an optional `Paint` that is
 * applied to its silhouette; detail strokes are drawn unfilled (or `ink` for dots) on top.
 */

/** Outline-only paint for detail strokes. */
export const NONE: Paint = { fill: 'none' }
/** Solid ink paint for small dots (LEDs, notches, pips). */
export const INK: Paint = { fill: 'ink' }

const outline = (o?: Paint): Paint => ({ ...o, fill: 'none' })
const ink = (o?: Paint): Paint => ({ ...o, fill: 'ink' })

// ---- layout ---------------------------------------------------------------------------------

/** Default inset (px) that keeps rough's jitter (≈ ±2.4 px at stroke ends) inside the shape box. */
export const PAD = 3

/**
 * A larger inset for shapes with big curved solid fills, whose rough fill wanders by a few % of the
 * shape's size (the data / ai / messaging icons use it).
 */
export const scaledPad = (box: ShapeBox): number => 2.5 + 0.04 * Math.min(box.w, box.h)

/** A fitted drawing area plus mappers from fractions of it (0..1) to box coordinates. */
export interface Area extends Rect {
  X(f: number): number
  Y(f: number): number
  P(fx: number, fy: number): Point
}

/**
 * The largest `aspect` (w / h) rect centered in the box minus `pad` on every side, capped at `max`
 * of each side, in box coordinates. `X`/`Y`/`P` map fractions of that rect to box coordinates.
 */
export function area(box: ShapeBox, aspect = 1, pad = PAD, max = 1): Area {
  const r = fitAspect({ w: box.w - 2 * pad, h: box.h - 2 * pad }, aspect, max)
  const x = r.x + pad
  const y = r.y + pad
  const X = (f: number) => x + f * r.w
  const Y = (f: number) => y + f * r.h
  return { x, y, w: r.w, h: r.h, X, Y, P: (fx, fy) => ({ x: X(fx), y: Y(fy) }) }
}

// ---- windows --------------------------------------------------------------------------------

/**
 * Window frame with a title bar holding three dots; returns the content rect below the bar.
 * Calls: roundRect, line, 3 circles.
 */
export function windowChrome(s: Sketch, x: number, y: number, w: number, h: number, o?: Paint): Rect {
  const bar = Math.min(14, h * 0.22)
  s.roundRect(x, y, w, h, Math.min(w, h) * 0.08, o)
  s.line(x, y + bar, x + w, y + bar, outline(o))
  const dot = bar * 0.36
  for (let i = 0; i < 3; i++) s.circle(x + bar * 0.6 + i * dot * 1.7, y + bar / 2, dot, outline(o))
  return { x, y: y + bar, w, h: h - bar }
}

/** `>_` shell prompt: chevron `g` px wide with its top-left at x,y, then the cursor underscore. */
export function promptGlyph(s: Sketch, x: number, y: number, g: number, o?: Paint): void {
  const p = outline(o)
  s.polyline([{ x, y }, { x: x + g, y: y + g * 0.7 }, { x, y: y + g * 1.4 }], p)
  s.line(x + g * 1.4, y + g * 1.4, x + g * 2.6, y + g * 1.4, p)
}

/** Terminal: `windowChrome` with a `>_` prompt in the content area; returns the content rect. */
export function terminalWindow(s: Sketch, x: number, y: number, w: number, h: number, o?: Paint): Rect {
  const c = windowChrome(s, x, y, w, h, o)
  promptGlyph(s, c.x + c.w * 0.12, c.y + c.h * 0.3, Math.min(c.w, c.h) * 0.18, o)
  return c
}

// ---- hardware -------------------------------------------------------------------------------

/** One server rack slot (no frame): a drive slit on the left, an LED dot on the right. */
export function rackUnit(s: Sketch, x: number, y: number, w: number, h: number, o?: Paint): void {
  const cy = y + h / 2
  s.line(x + w * 0.14, cy, x + w * 0.5, cy, outline(o))
  s.circle(x + w * 0.8, cy, Math.min(h * 0.26, w * 0.07), ink(o))
}

/** Rack server: rounded frame split into `units` slots, each drawn by `rackUnit`. */
export function rack(s: Sketch, x: number, y: number, w: number, h: number, units: number, o?: Paint): void {
  s.roundRect(x, y, w, h, Math.min(w, h) * 0.08, o)
  const uh = h / units
  if (units > 1) {
    let d = ''
    for (let i = 1; i < units; i++) d += `M${x} ${y + i * uh} H${x + w} `
    s.path(d.trim(), outline(o))
  }
  for (let i = 0; i < units; i++) rackUnit(s, x, y + i * uh, w, uh, o)
}

/** Phone outline (aspect ≈ 0.52) with a notch and a home bar; returns the screen rect between them. */
export function phoneBody(s: Sketch, x: number, y: number, w: number, h: number, o?: Paint): Rect {
  s.roundRect(x, y, w, h, w * 0.18, o)
  const nw = w * 0.36
  s.roundRect(x + (w - nw) / 2, y + h * 0.04, nw, h * 0.05, h * 0.025, ink(o))
  s.line(x + w * 0.36, y + h * 0.92, x + w * 0.64, y + h * 0.92, outline(o))
  return { x: x + w * 0.1, y: y + h * 0.12, w: w * 0.8, h: h * 0.74 }
}

/**
 * Laptop (aspect ≈ 1.45): screen with an inner display rect on top of a wider trapezoid deck;
 * returns the inner display rect.
 */
export function laptopShape(s: Sketch, x: number, y: number, w: number, h: number, o?: Paint): Rect {
  const sh = h * 0.78
  const sx = x + w * 0.12
  const sw = w * 0.76
  s.roundRect(sx, y, sw, sh, Math.min(w, h) * 0.06, o)
  const inset = Math.min(sw, sh) * 0.1
  const screen = { x: sx + inset, y: y + inset, w: sw - 2 * inset, h: sh - 2 * inset }
  s.rect(screen.x, screen.y, screen.w, screen.h, outline(o))
  s.polygon(
    [{ x: sx - w * 0.02, y: y + sh }, { x: sx + sw + w * 0.02, y: y + sh }, { x: x + w, y: y + h }, { x, y: y + h }],
    o,
  )
  return screen
}

// ---- glyphs ---------------------------------------------------------------------------------

/**
 * Magnifier: lens of radius `r` centered at cx,cy, a thick 45° handle toward the bottom-right
 * (reaching ≈ 1.39 r from the center on each axis) and a small glint arc. `o` paints the lens.
 */
export function magnifier(s: Sketch, cx: number, cy: number, r: number, o?: Paint): void {
  const d = 2 * r
  const k = Math.SQRT1_2
  s.line(cx + d * 0.45 * k, cy + d * 0.45 * k, cx + d * 0.98 * k, cy + d * 0.98 * k, { ...outline(o), weight: 2.4 })
  s.circle(cx, cy, d, { ...o, weight: 1.3 })
  s.path(
    `M${cx - d * 0.3} ${cy - d * 0.05} A${d * 0.3} ${d * 0.3} 0 0 1 ${cx - d * 0.05} ${cy - d * 0.3}`,
    { ...outline(o), weight: 0.8 },
  )
}

/** Fan-out: one open arrow from x1,y1 to each target (the topic / llm-gateway / load-balancer fan). */
export function fanOut(s: Sketch, x1: number, y1: number, targets: Point[], o?: Paint): void {
  for (const t of targets) s.arrow(x1, y1, t.x, t.y, o)
}

/** A curly brace of height `h` whose spine is at `x`; `dir` -1 = `{` (tip left), 1 = `}`. */
export function brace(s: Sketch, x: number, y: number, h: number, dir: -1 | 1, o: Paint = NONE): void {
  const k = h * 0.16 * dir
  s.path(
    `M${x - k} ${y} Q${x} ${y} ${x} ${y + h * 0.15} L${x} ${y + h * 0.36} Q${x} ${y + h / 2} ${x + k} ${y + h / 2} ` +
      `Q${x} ${y + h / 2} ${x} ${y + h * 0.64} L${x} ${y + h * 0.85} Q${x} ${y + h} ${x - k} ${y + h}`,
    outline(o),
  )
}
