import type { Paint, Sketch } from './sketch'

/**
 * Compound shapes built only from Sketch's basic primitives. Each draws its silhouette with the
 * caller's paint, then detail strokes (lids, folds, holes, glyphs) unfilled on top.
 */

const outline = (o?: Paint): Paint => ({ ...o, fill: 'none' })

export function cylinder(s: Sketch, x: number, y: number, w: number, h: number, o?: Paint): void {
  const rx = w / 2
  const ry = Math.min(h / 6, w / 4)
  s.path(
    `M${x} ${y + ry} A${rx} ${ry} 0 0 1 ${x + w} ${y + ry} V${y + h - ry} ` +
      `A${rx} ${ry} 0 0 1 ${x} ${y + h - ry} Z`,
    o,
  )
  s.ellipse(x + rx, y + ry, w, 2 * ry, outline(o))
}

export function cloud(s: Sketch, x: number, y: number, w: number, h: number, o?: Paint): void {
  const X = (f: number) => x + f * w
  const Y = (f: number) => y + f * h
  s.path(
    `M${X(0.22)} ${Y(0.95)} C${X(0)} ${Y(0.95)} ${X(-0.02)} ${Y(0.55)} ${X(0.2)} ${Y(0.52)} ` +
      `C${X(0.18)} ${Y(0.15)} ${X(0.52)} ${Y(0.02)} ${X(0.58)} ${Y(0.3)} ` +
      `C${X(0.68)} ${Y(0.08)} ${X(0.95)} ${Y(0.18)} ${X(0.86)} ${Y(0.5)} ` +
      `C${X(1.03)} ${Y(0.55)} ${X(1.02)} ${Y(0.95)} ${X(0.8)} ${Y(0.95)} Z`,
    o,
  )
}

export function person(s: Sketch, x: number, y: number, w: number, h: number, o?: Paint): void {
  const cx = x + w / 2
  const d = Math.min(w * 0.5, h * 0.4)
  const top = y + d + h * 0.06
  const sh = Math.min(w * 0.4, (y + h - top) * 0.6) // shoulder radius
  s.circle(cx, y + d / 2, d, o)
  s.path(
    `M${x + w * 0.08} ${y + h} V${top + sh} Q${x + w * 0.08} ${top} ${cx} ${top} ` +
      `Q${x + w * 0.92} ${top} ${x + w * 0.92} ${top + sh} V${y + h} Z`,
    o,
  )
}

export function doc(s: Sketch, x: number, y: number, w: number, h: number, o?: Paint): void {
  const f = Math.min(w, h) * 0.28
  s.polygon(
    [{ x, y }, { x: x + w - f, y }, { x: x + w, y: y + f }, { x: x + w, y: y + h }, { x, y: y + h }],
    o,
  )
  s.polyline([{ x: x + w - f, y }, { x: x + w - f, y: y + f }, { x: x + w, y: y + f }], outline(o))
}

export function hexagon(s: Sketch, x: number, y: number, w: number, h: number, o?: Paint): void {
  s.polygon(
    [
      { x: x + w * 0.25, y }, { x: x + w * 0.75, y }, { x: x + w, y: y + h / 2 },
      { x: x + w * 0.75, y: y + h }, { x: x + w * 0.25, y: y + h }, { x, y: y + h / 2 },
    ],
    o,
  )
}

export function shield(s: Sketch, x: number, y: number, w: number, h: number, o?: Paint): void {
  const cx = x + w / 2
  const t = y + h * 0.12
  s.path(
    `M${cx} ${y} Q${cx + w * 0.3} ${t} ${x + w} ${t} C${x + w} ${y + h * 0.6} ${x + w * 0.75} ${y + h * 0.85} ${cx} ${y + h} ` +
      `C${x + w * 0.25} ${y + h * 0.85} ${x} ${y + h * 0.6} ${x} ${t} Q${cx - w * 0.3} ${t} ${cx} ${y} Z`,
    o,
  )
}

export function gear(s: Sketch, cx: number, cy: number, r: number, o?: Paint): void {
  const teeth = 8
  const step = (2 * Math.PI) / teeth
  const inner = r * 0.76
  const at = (rad: number, a: number) => ({ x: cx + rad * Math.cos(a), y: cy + rad * Math.sin(a) })
  const pts = []
  for (let i = 0; i < teeth; i++) {
    const a = i * step
    pts.push(at(inner, a - step * 0.3), at(r, a - step * 0.17), at(r, a + step * 0.17), at(inner, a + step * 0.3))
  }
  s.polygon(pts, o)
  s.circle(cx, cy, r * 0.7, outline(o))
}

export function lock(s: Sketch, x: number, y: number, w: number, h: number, o?: Paint): void {
  const cx = x + w / 2
  const bodyTop = y + h * 0.42
  const rs = Math.min(w * 0.3, h * 0.3)
  s.path(`M${cx - rs} ${bodyTop} V${y + rs} A${rs} ${rs} 0 0 1 ${cx + rs} ${y + rs} V${bodyTop}`, outline(o))
  s.roundRect(x, bodyTop, w, y + h - bodyTop, Math.min(w, h) * 0.08, o)
  const ky = bodyTop + (y + h - bodyTop) * 0.42
  const kd = Math.min(w, h) * 0.16
  s.circle(cx, ky, kd, outline(o))
  s.line(cx, ky + kd / 2, cx, ky + kd * 1.6, outline(o))
}

export function key(s: Sketch, x: number, y: number, w: number, h: number, o?: Paint): void {
  const d = Math.min(h, w * 0.4)
  const cy = y + h / 2
  s.circle(x + d / 2, cy, d, o)
  s.circle(x + d * 0.4, cy, d * 0.3, outline(o))
  s.polyline([{ x: x + d, y: cy }, { x: x + w, y: cy }, { x: x + w, y: cy + h * 0.32 }], outline(o))
  s.line(x + w * 0.82, cy, x + w * 0.82, cy + h * 0.24, outline(o))
}

export function cards(s: Sketch, x: number, y: number, w: number, h: number, n: number, o?: Paint): void {
  const count = Math.max(1, Math.min(5, Math.round(n)))
  const off = Math.min(6, w * 0.08, h * 0.08)
  const cw = w - (count - 1) * off
  const ch = h - (count - 1) * off
  for (let i = count - 1; i >= 0; i--) {
    s.roundRect(x + i * off, y + (count - 1 - i) * off, cw, ch, Math.min(cw, ch) * 0.1, o)
  }
}

export function terminal(s: Sketch, x: number, y: number, w: number, h: number, o?: Paint): void {
  const bar = Math.min(16, h * 0.24)
  s.roundRect(x, y, w, h, Math.min(w, h) * 0.08, o)
  s.line(x, y + bar, x + w, y + bar, outline(o))
  const dot = bar * 0.4
  for (let i = 0; i < 3; i++) s.circle(x + bar * 0.6 + i * dot * 1.6, y + bar / 2, dot, outline(o))
  const px = x + w * 0.12
  const py = y + bar + (h - bar) * 0.3
  const g = Math.min(w, h - bar) * 0.18
  s.polyline([{ x: px, y: py }, { x: px + g, y: py + g * 0.7 }, { x: px, y: py + g * 1.4 }], outline(o))
  s.line(px + g * 1.4, py + g * 1.4, px + g * 2.6, py + g * 1.4, outline(o))
}
