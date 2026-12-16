import type { Rect } from '../render/geometry'
import type { Paint, Sketch } from '../render/sketch'
import { area, brace, fanOut, INK, magnifier, NONE, rack, scaledPad } from './motifs'
import { registerComponent } from './registry'

// ---- cylinder helpers (same lid geometry as shapes.cylinder) --------------------------------

const lidRy = (r: Rect): number => Math.min(r.h / 6, r.w / 4)

/** Front-edge y of an ellipse (center ex,ey, radii rx,ry) at x. */
const frontY = (x: number, ex: number, ey: number, rx: number, ry: number): number =>
  ey + ry * Math.sqrt(Math.max(0, 1 - ((x - ex) / rx) ** 2))

/** `n` horizontal band arcs evenly spaced down the cylinder body. */
function bands(s: Sketch, r: Rect, n: number): void {
  const ry = lidRy(r)
  for (let i = 1; i <= n; i++) {
    const yb = r.y + ry + ((r.h - 2 * ry) * i) / (n + 1)
    s.path(`M${r.x} ${yb} A${r.w / 2} ${ry} 0 0 0 ${r.x + r.w} ${yb}`, NONE)
  }
}

/** Vertical lines down the cylinder body at `fs` (fractions of the half-width, -1..1). */
function stripes(s: Sketch, r: Rect, fs: number[]): void {
  const ry = lidRy(r)
  const rx = r.w / 2
  const cx = r.x + rx
  for (const f of fs) {
    const x = cx + f * rx
    s.line(x, frontY(x, cx, r.y + ry, rx, ry) + 3, x, frontY(x, cx, r.y + r.h - ry, rx, ry) - 3, NONE)
  }
}

/** Center and size of the visible cylinder body (below the lid). */
function body(r: Rect): { cx: number; cy: number; w: number; h: number } {
  const ry = lidRy(r)
  const top = r.y + 2 * ry
  const bottom = r.y + r.h - ry
  return { cx: r.x + r.w / 2, cy: (top + bottom) / 2, w: r.w, h: bottom - top }
}

/**
 * Hard-disk drive seen from above: a rounded case, a platter ring with an ink spindle, and an
 * actuator arm swinging in from an ink pivot at the bottom-right.
 */
function hdd(s: Sketch, x: number, y: number, w: number, h: number): void {
  s.roundRect(x, y, w, h, Math.min(w, h) * 0.1)
  const cx = x + w / 2
  const cy = y + h * 0.42
  const d = Math.min(w * 0.8, h * 0.66)
  s.circle(cx, cy, d, NONE)
  s.circle(cx, cy, d * 0.18, INK)
  const px = x + w * 0.8
  const py = y + h * 0.87
  s.line(px, py, cx + d * 0.16, cy + d * 0.24, { fill: 'none', weight: 1.6 })
  s.circle(px, py, Math.min(w, h) * 0.13, INK)
}

/**
 * One layer of a stack seen in isometric: a rhombus top face (`rh` tall) on a slab `t` thick.
 * The right side face is hatched (the set's 3D-side convention); the left one stays solid.
 */
function slab(s: Sketch, x: number, y: number, w: number, rh: number, t: number): void {
  const L = { x, y: y + rh / 2 }
  const T = { x: x + w / 2, y }
  const R = { x: x + w, y: y + rh / 2 }
  const B = { x: x + w / 2, y: y + rh }
  const dn = (p: { x: number; y: number }) => ({ x: p.x, y: p.y + t })
  s.polygon([L, T, R, dn(R), dn(B), dn(L)])
  s.line(L.x, L.y, B.x, B.y, NONE)
  s.polygon([B, R, dn(R), dn(B)], { fill: 'hachure' })
}

/** Horizontal tube (sideways cylinder) with its front cap on the right; returns the cap half-width. */
export function tube(s: Sketch, x: number, y: number, w: number, h: number, o?: Paint): number {
  const rx = Math.min(w / 8, h / 4)
  const ry = h / 2
  s.path(
    `M${x + rx} ${y} H${x + w - rx} A${rx} ${ry} 0 0 1 ${x + w - rx} ${y + h} H${x + rx} A${rx} ${ry} 0 0 1 ${x + rx} ${y} Z`,
    o,
  )
  s.ellipse(x + w - rx, y + ry, 2 * rx, h, { ...o, fill: 'none' })
  return rx
}

/** `n` message slots inside a tube drawn by `tube` (cap half-width `rx`). */
function slots(s: Sketch, x: number, y: number, w: number, h: number, rx: number, n: number): void {
  const a = x + rx * 0.9
  const b = x + w - 2 * rx - 2
  const gap = (b - a) * 0.12
  const sw = (b - a - gap * (n - 1)) / n
  const sh = h * 0.46
  for (let i = 0; i < n; i++) {
    s.roundRect(a + i * (sw + gap), y + (h - sh) / 2, sw, sh, Math.min(3, sw / 4))
  }
}

registerComponent('database', {
  category: 'data',
  draw(s, box, node) {
    const r = area(box, 0.8, scaledPad(box))
    s.cylinder(r.x, r.y, r.w, r.h)
    if (node.variant === 'columnar') {
      stripes(s.sub('columnar'), r, [-0.5, 0, 0.5])
    } else if (node.variant === 'kv') {
      const b = body(r)
      const kw = b.w * 0.62
      const kh = Math.min(kw * 0.46, b.h * 0.6)
      s.sub('kv').key(b.cx - kw / 2, b.cy - kh / 2, kw, kh, { tone: 'amber' })
    } else {
      bands(s.sub('bands'), r, 2)
    }
  },
})

registerComponent('replica', {
  category: 'data',
  draw(s, box) {
    const r = area(box, 1.15, scaledPad(box))
    const cw = r.w * 0.64
    const ch = r.h * 0.8
    s.cylinder(r.x + r.w - cw, r.y, cw, ch)
    s.cylinder(r.x, r.y + r.h - ch, cw, ch)
    bands(s, { x: r.x, y: r.y + r.h - ch, w: cw, h: ch }, 1)
  },
})

registerComponent('cache', {
  category: 'data',
  draw(s, box) {
    const r = area(box, 0.8, scaledPad(box))
    s.cylinder(r.x, r.y, r.w, r.h)
    const b = body(r)
    const bh = Math.min(b.h * 0.88, b.w * 1.0)
    const bw = bh * 0.6
    const P = (fx: number, fy: number) => ({ x: b.cx + fx * bw, y: b.cy + fy * bh })
    s.polygon(
      [P(0.18, -0.5), P(-0.42, 0.08), P(-0.02, 0.08), P(-0.18, 0.5), P(0.42, -0.08), P(0.02, -0.08)],
      { tone: 'amber', fill: 'ink', weight: 0.8 },
    )
  },
})

registerComponent('queue', {
  category: 'data',
  draw(s, box) {
    const r = area(box, 2.1, scaledPad(box))
    const rx = tube(s, r.x, r.y, r.w, r.h)
    slots(s, r.x, r.y, r.w, r.h, rx, 3)
  },
})

registerComponent('topic', {
  category: 'data',
  draw(s, box) {
    const r = area(box, 2.1, scaledPad(box))
    const tw = r.w * 0.6
    const th = r.h * 0.66
    const ty = r.y + (r.h - th) / 2
    const rx = tube(s, r.x, ty, tw, th)
    slots(s, r.x, ty, tw, th, rx, 2)
    const x0 = r.x + tw + 2
    const cy = r.y + r.h / 2
    fanOut(s, x0, cy, [r.y + r.h * 0.06, cy, r.y + r.h * 0.94].map((ty2) => ({ x: r.x + r.w, y: ty2 })))
  },
})

registerComponent('bucket', {
  category: 'data',
  draw(s, box) {
    const r = area(box, 0.95, scaledPad(box))
    const { x, y, w, h } = r
    const yr = y + h * 0.26
    const ry = h * 0.11
    const ins = w * 0.14
    const ry2 = ry * 0.7
    s.path(
      `M${x} ${yr} L${x + ins} ${y + h - ry2} A${w / 2 - ins} ${ry2} 0 0 0 ${x + w - ins} ${y + h - ry2} ` +
        `L${x + w} ${yr} A${w / 2} ${ry} 0 0 0 ${x} ${yr} Z`,
    )
    s.ellipse(x + w / 2, yr, w, 2 * ry, NONE)
    const t = 0.5
    const yh = yr + (y + h - ry2 - yr) * t
    s.path(`M${x + ins * t} ${yh} A${w / 2 - ins * t} ${ry + (ry2 - ry) * t} 0 0 0 ${x + w - ins * t} ${yh}`, NONE)
    s.path(`M${x + w * 0.06} ${yr} C${x + w * 0.06} ${y} ${x + w * 0.94} ${y} ${x + w * 0.94} ${yr}`, NONE)
  },
})

registerComponent('search-index', {
  category: 'data',
  draw(s, box) {
    // A data store being searched: the cylinder base with the scanners' magnifier at the bottom-right.
    const { X, Y, h } = area(box, 1.2, scaledPad(box))
    const r = { x: X(0), y: Y(0), w: X(0.64) - X(0), h: h * 0.92 }
    s.cylinder(r.x, r.y, r.w, r.h)
    bands(s, r, 2)
    magnifier(s, X(0.68), Y(0.62), h * 0.23)
  },
})

registerComponent('warehouse', {
  category: 'data',
  draw(s, box) {
    const r = area(box, 1.25, scaledPad(box))
    s.cylinder(r.x, r.y, r.w, r.h)
    bands(s, r, 2)
    stripes(s, r, [-0.45, 0, 0.45])
  },
})

registerComponent('file', {
  category: 'data',
  draw(s, box) {
    const { x, y, w, h } = area(box, 0.78, scaledPad(box))
    s.doc(x, y, w, h)
    s.line(x + w * 0.18, y + h * 0.42, x + w * 0.82, y + h * 0.42, NONE)
    s.line(x + w * 0.18, y + h * 0.58, x + w * 0.82, y + h * 0.58, NONE)
    s.line(x + w * 0.18, y + h * 0.74, x + w * 0.6, y + h * 0.74, NONE)
  },
})

registerComponent('baas-platform', {
  category: 'data',
  draw(s, box) {
    // Backend as a service: the shared rack (as server / mail-server) with a cloud badge overlaid.
    const { x, y, w, h } = area(box, 1.15, scaledPad(box))
    rack(s, x, y, w * 0.7, h, 3)
    const cw = w * 0.58
    const ch = cw * 0.62
    s.cloud(x + w - cw, y + h - ch, cw, ch)
  },
})

registerComponent('semantic-layer', {
  category: 'data',
  draw(s, box) {
    // Three stacked layers (bottom first, so upper ones cover) with a small tag on the top face.
    const { x, y, w, h } = area(box, 1.05, scaledPad(box))
    const rh = h * 0.5
    const t = h * 0.1
    const step = (h - rh - t) / 2
    for (let i = 2; i >= 0; i--) slab(s, x, y + i * step, w, rh, t)
    const tw = w * 0.34
    const th = rh * 0.34
    const tx = x + (w - tw) / 2
    const ty = y + rh / 2
    s.polygon(
      [
        { x: tx, y: ty }, { x: tx + tw * 0.3, y: ty - th / 2 }, { x: tx + tw, y: ty - th / 2 },
        { x: tx + tw, y: ty + th / 2 }, { x: tx + tw * 0.3, y: ty + th / 2 },
      ],
      { tone: 'teal', fill: 'ink', weight: 0.8 },
    )
    s.circle(tx + tw * 0.3, ty, th * 0.36, { weight: 0.6 })
  },
})

registerComponent('etl-connector', {
  category: 'data',
  draw(s, box) {
    // Source store → connector plug → target store.
    const { X, Y, h } = area(box, 2, scaledPad(box))
    const cy = Y(0.5)
    const cw = X(0.25) - X(0)
    s.cylinder(X(0), Y(0.04), cw, h * 0.92)
    s.cylinder(X(0.75), Y(0.04), cw, h * 0.92)
    s.line(X(0.25), cy, X(0.33), cy, NONE)
    s.roundRect(X(0.33), cy - h * 0.2, X(0.47) - X(0.33), h * 0.4, h * 0.08)
    for (const dy of [-0.1, 0.1]) s.line(X(0.47), cy + h * dy, X(0.53), cy + h * dy, { fill: 'none', weight: 1.6 })
    s.arrow(X(0.56), cy, X(0.74), cy, { weight: 0.9 })
  },
})

registerComponent('data-transform', {
  category: 'data',
  draw(s, box) {
    const { x, y, w, h } = area(box, 1.4, scaledPad(box))
    const fw = w * 0.62
    const sx = x + fw / 2
    const neck = fw * 0.1
    s.polygon([
      { x, y }, { x: x + fw, y }, { x: sx + neck, y: y + h * 0.5 }, { x: sx + neck, y: y + h * 0.74 },
      { x: sx - neck, y: y + h * 0.74 }, { x: sx - neck, y: y + h * 0.5 },
    ])
    s.line(x + fw * 0.12, y + h * 0.12, x + fw * 0.88, y + h * 0.12, NONE)
    const ay = y + h * 0.9
    s.line(sx, y + h * 0.74, sx, ay, NONE)
    s.arrow(sx, ay, x + w, ay, { weight: 1.2 })
  },
})

registerComponent('workflow-engine', {
  category: 'data',
  draw(s, box) {
    // A small DAG: the trigger step (accent) branches into two steps through elbow arrows.
    const { X, Y } = area(box, 1.5, scaledPad(box))
    const bw = X(0.3) - X(0)
    const bh = Y(0.36) - Y(0)
    const rr = Math.min(bw, bh) * 0.22
    const m = X(0.5)
    const [ya, yb, yc] = [Y(0.5), Y(0.18), Y(0.82)]
    s.line(X(0.3), ya, m, ya, NONE)
    s.line(m, yb, m, yc, NONE)
    s.arrow(m, yb, X(0.7), yb, { weight: 0.9 })
    s.arrow(m, yc, X(0.7), yc, { weight: 0.9 })
    s.roundRect(X(0), ya - bh / 2, bw, bh, rr, { tone: 'blue' })
    s.roundRect(X(0.7), Y(0), bw, bh, rr)
    s.roundRect(X(0.7), Y(0.64), bw, bh, rr)
  },
})

registerComponent('disk', {
  category: 'data',
  draw(s, box, node) {
    if (node.variant === 'raid') {
      // A second drive case peeks out behind the front one (drawn first so the front covers it).
      const { x, y, w, h } = area(box, 0.95, scaledPad(box))
      const dw = w * 0.78
      const dh = h * 0.86
      s.sub('raid').roundRect(x + w - dw, y, dw, dh, Math.min(dw, dh) * 0.1)
      hdd(s, x, y + h - dh, dw, dh)
    } else {
      const { x, y, w, h } = area(box, 0.8, scaledPad(box))
      hdd(s, x, y, w, h)
    }
  },
})

registerComponent('backup', {
  category: 'data',
  draw(s, box) {
    const r = area(box, 0.9, scaledPad(box))
    s.cylinder(r.x, r.y, r.w, r.h)
    const b = body(r)
    const R = Math.min(b.w * 0.27, b.h * 0.36)
    const a0 = (-40 * Math.PI) / 180
    const a1 = a0 - (290 * Math.PI) / 180
    const P = (a: number) => ({ x: b.cx + R * Math.cos(a), y: b.cy + R * Math.sin(a) })
    const p0 = P(a0)
    const p1 = P(a1)
    s.path(`M${p0.x} ${p0.y} A${R} ${R} 0 1 0 ${p1.x} ${p1.y}`, { fill: 'none', weight: 1.2, tone: 'green' })
    const t = { x: Math.sin(a1), y: -Math.cos(a1) }
    s.arrow(p1.x - t.x * 3, p1.y - t.y * 3, p1.x, p1.y, { weight: 1.2, tone: 'green' })
  },
})

registerComponent('config-file', {
  category: 'data',
  draw(s, box) {
    const { x, y, w, h } = area(box, 0.78, scaledPad(box))
    s.doc(x, y, w, h)
    const by = y + h * 0.36
    const bh = h * 0.48
    brace(s, x + w * 0.26, by, bh, -1)
    brace(s, x + w * 0.74, by, bh, 1)
    s.line(x + w * 0.4, by + bh * 0.3, x + w * 0.6, by + bh * 0.3, NONE)
    s.line(x + w * 0.4, by + bh * 0.7, x + w * 0.54, by + bh * 0.7, NONE)
  },
})

registerComponent('vector-store', {
  category: 'data',
  draw(s, box) {
    const r = area(box, 0.8, scaledPad(box))
    s.cylinder(r.x, r.y, r.w, r.h)
    const b = body(r)
    const hw = b.w * 0.32
    const hh = b.h * 0.36
    const d = Math.max(2.5, Math.min(b.w, b.h) * 0.09)
    const dots = [[-0.8, -0.5], [0.1, -0.8], [0.85, -0.3], [-0.25, 0.1], [0.45, 0.45], [-0.9, 0.75], [0.05, 0.9]]
    for (const [fx, fy] of dots) s.circle(b.cx + fx * hw, b.cy + fy * hh, d, { tone: 'violet', fill: 'ink', weight: 0.6 })
  },
})

/** The copy frozen in a viewfinder frame (the accent). */
registerComponent('snapshot', {
  category: 'data',
  draw(s, box) {
    const { x, y, w, h } = area(box, 1.15, scaledPad(box))
    const cw = w * 0.5
    const ch = h * 0.74
    s.cylinder(x + (w - cw) / 2, y + (h - ch) / 2, cw, ch)
    const k = Math.min(w, h) * 0.24
    s.path(
      `M${x} ${y + k} V${y} H${x + k} M${x + w - k} ${y} H${x + w} V${y + k} ` +
        `M${x + w} ${y + h - k} V${y + h} H${x + w - k} M${x + k} ${y + h} H${x} V${y + h - k}`,
      { tone: 'blue', fill: 'none', weight: 1.5 },
    )
  },
})

/** The same table before and after: the new column is the accent. */
registerComponent('schema-migration', {
  category: 'data',
  draw(s, box) {
    const { x, y, w, h } = area(box, 1.6, scaledPad(box))
    const tw = w * 0.36
    const head = h * 0.26
    const grid = (tx: number, cols: number) => {
      let d = `M${tx} ${y + head} H${tx + tw} `
      for (let i = 1; i < cols; i++) d += `M${tx + (tw * i) / cols} ${y} V${y + h} `
      s.path(d.trim(), { fill: 'none', weight: 0.8 })
    }
    s.rect(x, y, tw, h)
    grid(x, 2)
    s.arrow(x + tw + w * 0.05, y + h / 2, x + w - tw - w * 0.05, y + h / 2, NONE)
    const rx = x + w - tw
    s.rect(rx, y, tw, h)
    s.rect(rx + (tw * 2) / 3, y, tw / 3, h, { tone: 'amber' })
    grid(rx, 3)
  },
})
