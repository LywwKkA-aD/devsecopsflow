import rough from 'roughjs'
import type { Drawable, Options } from 'roughjs/bin/core'
import type { Tone } from '../model/types'
import type { Point } from './geometry'
import { hashSeed } from './seed'
import * as shapes from './shapes'

/** How a primitive is painted. Colors are never given here: `tone` selects CSS variables. */
export interface Paint {
  tone?: Tone
  /**
   * `solid`: tone fill color; `hachure`: sketchy tone-ink lines; `ink`: solid tone ink
   * (LEDs, needles, dots, cursors); `none`: outline only.
   */
  fill?: 'none' | 'solid' | 'hachure' | 'ink'
  dashed?: boolean
  /** Stroke width multiplier (1 = theme stroke width). */
  weight?: number
}

export interface TextOpts {
  tone?: Tone
  /** Font size in px (default 18). */
  size?: number
  anchor?: 'start' | 'middle' | 'end'
  baseline?: 'auto' | 'middle' | 'hanging'
}

export const ROUGHNESS = 0.6
export const BOWING = 0.5
export const STROKE_WIDTH = 1.6

const SVGNS = 'http://www.w3.org/2000/svg'
const DECIMALS = 2
const HEAD_ANGLE = Math.PI / 6.5
const gen = rough.generator({ options: { roughness: ROUGHNESS, bowing: BOWING, strokeWidth: STROKE_WIDTH } })

/**
 * Seeded rough.js pen drawing into one `<g>`. Call n (0-based) is drawn with seed
 * `hashSeed(seedKey + ':' + n)`, so the same sequence of calls always yields the same strokes;
 * use `sub(key)` for optional parts so they never shift the seeds of later calls.
 * Paths are built from rough's op sets directly and tagged with classes — outline:
 * `sk-stroke` (+ `sk-dashed`), fill: `sk-fill` + `sk-solid` | `sk-ink` | `sk-hachure`, plus
 * `tone-<tone>` — so all colors come from theme.css.
 *
 * `defaults` is the paint every call starts from (components get `{ fill: 'solid' }`); a call's
 * own paint overrides it field by field. Without defaults, shapes are unfilled neutral outlines.
 */
export class Sketch {
  private calls = 0

  constructor(
    private readonly g: SVGGElement,
    private readonly seedKey: string,
    private readonly defaults: Paint = {},
  ) {}

  /** A Sketch on the same `<g>` and default paint, seeded by `${seedKey}/${key}` with its own call counter. */
  sub(key: string): Sketch {
    return new Sketch(this.g, `${this.seedKey}/${key}`, this.defaults)
  }

  /** Rectangle; x,y = top-left corner. */
  rect(x: number, y: number, w: number, h: number, o?: Paint): void {
    this.draw((r) => gen.rectangle(x, y, w, h, r), o)
  }

  /** Rounded rectangle; x,y = top-left corner, r = corner radius (clamped to half a side). */
  roundRect(x: number, y: number, w: number, h: number, r: number, o?: Paint): void {
    const k = Math.max(0, Math.min(r, w / 2, h / 2))
    this.path(
      `M${x + k} ${y} H${x + w - k} A${k} ${k} 0 0 1 ${x + w} ${y + k} V${y + h - k} ` +
        `A${k} ${k} 0 0 1 ${x + w - k} ${y + h} H${x + k} A${k} ${k} 0 0 1 ${x} ${y + h - k} ` +
        `V${y + k} A${k} ${k} 0 0 1 ${x + k} ${y} Z`,
      o,
    )
  }

  /** Circle centered at cx,cy; `d` is the **diameter**. */
  circle(cx: number, cy: number, d: number, o?: Paint): void {
    this.draw((r) => gen.circle(cx, cy, d, r), o)
  }

  /** Ellipse **centered** at cx,cy with full width `w` and height `h`. */
  ellipse(cx: number, cy: number, w: number, h: number, o?: Paint): void {
    this.draw((r) => gen.ellipse(cx, cy, w, h, r), o)
  }

  line(x1: number, y1: number, x2: number, y2: number, o?: Paint): void {
    this.draw((r) => gen.line(x1, y1, x2, y2, r), o)
  }

  /** Line from x1,y1 to x2,y2 with an open arrowhead at the end (or at both ends); never filled. */
  arrow(x1: number, y1: number, x2: number, y2: number, o: Paint & { head?: 'end' | 'both' } = {}): void {
    const { head = 'end', ...paint } = o
    const p: Paint = { ...paint, fill: 'none' }
    this.line(x1, y1, x2, y2, p)
    const size = 5 * STROKE_WIDTH * (paint.weight ?? this.defaults.weight ?? 1)
    const tip = (tx: number, ty: number, fx: number, fy: number) => {
      const a = Math.atan2(ty - fy, tx - fx)
      const wing = (s: number) => ({ x: tx - size * Math.cos(a + s * HEAD_ANGLE), y: ty - size * Math.sin(a + s * HEAD_ANGLE) })
      this.polyline([wing(1), { x: tx, y: ty }, wing(-1)], p)
    }
    tip(x2, y2, x1, y1)
    if (head === 'both') tip(x1, y1, x2, y2)
  }

  polyline(pts: Point[], o?: Paint): void {
    this.draw((r) => gen.linearPath(pts.map((p) => [p.x, p.y]), r), o)
  }

  polygon(pts: Point[], o?: Paint): void {
    this.draw((r) => gen.polygon(pts.map((p) => [p.x, p.y]), r), o)
  }

  /** Arbitrary SVG path data (absolute or relative commands, arcs allowed). */
  path(d: string, o?: Paint): void {
    this.draw((r) => gen.path(d, r), o)
  }

  /** Database cylinder; x,y = top-left of its bounding box. */
  cylinder(x: number, y: number, w: number, h: number, o?: Paint): void { shapes.cylinder(this, x, y, w, h, o) }
  /** Cloud; x,y = top-left of its bounding box. */
  cloud(x: number, y: number, w: number, h: number, o?: Paint): void { shapes.cloud(this, x, y, w, h, o) }
  /** Head-and-shoulders figure; x,y = top-left of its bounding box. */
  person(x: number, y: number, w: number, h: number, o?: Paint): void { shapes.person(this, x, y, w, h, o) }
  /** Page with a folded top-right corner; x,y = top-left of its bounding box. */
  doc(x: number, y: number, w: number, h: number, o?: Paint): void { shapes.doc(this, x, y, w, h, o) }
  /** Flat-top hexagon; x,y = top-left of its bounding box. */
  hexagon(x: number, y: number, w: number, h: number, o?: Paint): void { shapes.hexagon(this, x, y, w, h, o) }
  /** Shield; x,y = top-left of its bounding box. */
  shield(x: number, y: number, w: number, h: number, o?: Paint): void { shapes.shield(this, x, y, w, h, o) }
  /** 8-tooth gear centered at cx,cy; `r` is the outer **radius** (tooth tips). */
  gear(cx: number, cy: number, r: number, o?: Paint): void { shapes.gear(this, cx, cy, r, o) }
  /** Padlock (shackle + body); x,y = top-left of its bounding box. */
  lock(x: number, y: number, w: number, h: number, o?: Paint): void { shapes.lock(this, x, y, w, h, o) }
  /** Horizontal key, bow on the left; x,y = top-left of its bounding box. */
  key(x: number, y: number, w: number, h: number, o?: Paint): void { shapes.key(this, x, y, w, h, o) }
  /** Stack of `n` (1..5) cards, front card bottom-left; x,y = top-left of the whole stack's box. */
  cards(x: number, y: number, w: number, h: number, n: number, o?: Paint): void {
    shapes.cards(this, x, y, w, h, n, o)
  }
  /** Terminal window with title bar and `>_` prompt; x,y = top-left of its bounding box. */
  terminal(x: number, y: number, w: number, h: number, o?: Paint): void { shapes.terminal(this, x, y, w, h, o) }

  /** Label-font text (class `sk-label`) anchored at x,y; content is set as text, never parsed as markup. */
  text(x: number, y: number, s: string, o: TextOpts = {}): SVGTextElement {
    const t = this.g.ownerDocument.createElementNS(SVGNS, 'text')
    t.setAttribute('class', `sk-label tone-${o.tone ?? this.defaults.tone ?? 'neutral'}`)
    t.setAttribute('x', String(x))
    t.setAttribute('y', String(y))
    t.setAttribute('font-size', String(o.size ?? 18))
    t.setAttribute('text-anchor', o.anchor ?? 'middle')
    t.setAttribute('dominant-baseline', o.baseline ?? 'middle')
    t.textContent = s
    this.g.appendChild(t)
    return t
  }

  private draw(make: (opts: Options) => Drawable, own?: Paint): void {
    const o = { ...this.defaults, ...own }
    const fill = o.fill ?? 'none'
    const strokeWidth = STROKE_WIDTH * (o.weight ?? 1)
    const opts: Options = { seed: hashSeed(`${this.seedKey}:${this.calls++}`), strokeWidth }
    // rough only needs a non-empty fill to emit fill ops; the color itself comes from CSS.
    if (fill !== 'none') Object.assign(opts, { fill: 'currentColor', fillStyle: fill === 'hachure' ? 'hachure' : 'solid' })
    const tone = `tone-${o.tone ?? 'neutral'}`
    const doc = this.g.ownerDocument
    for (const set of make(opts).sets) {
      const p = doc.createElementNS(SVGNS, 'path')
      p.setAttribute('d', gen.opsToPath(set, DECIMALS))
      if (set.type === 'path') {
        p.setAttribute('class', `sk-stroke ${tone}${o.dashed ? ' sk-dashed' : ''}`)
        p.setAttribute('stroke-width', String(strokeWidth))
      } else if (set.type === 'fillPath') {
        p.setAttribute('class', `sk-fill ${fill === 'ink' ? 'sk-ink' : 'sk-solid'} ${tone}`)
      } else {
        p.setAttribute('class', `sk-fill sk-hachure ${tone}`)
        p.setAttribute('stroke-width', String(strokeWidth / 2))
      }
      this.g.appendChild(p)
    }
  }
}
