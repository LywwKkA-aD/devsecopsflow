import type { Point, Rect } from '../render/geometry'
import { area, fanOut, INK as ink, NONE as none } from './motifs'
import { registerComponent, type ShapeBox } from './registry'

/**
 * Arc commands from angle a0 to a1 (radians, SVG orientation: +y is down) on an ellipse around
 * cx,cy, split into pieces of at most 90° so rough's cubic control points stay near the curve.
 */
function arcTo(cx: number, cy: number, rx: number, ry: number, a0: number, a1: number): string {
  const n = Math.max(1, Math.ceil(Math.abs(a1 - a0) / (Math.PI / 2) - 1e-9))
  const sweep = a1 > a0 ? 1 : 0
  let d = ''
  for (let i = 1; i <= n; i++) {
    const a = a0 + ((a1 - a0) * i) / n
    d += `A${rx} ${ry} 0 0 ${sweep} ${cx + rx * Math.cos(a)} ${cy + ry * Math.sin(a)} `
  }
  return d
}

/** Cloud inset a little more: its lobes bulge ~3% past their box. */
function cloudArea(box: ShapeBox): Rect {
  const r = area(box, 1.5)
  return { x: r.x + r.w * 0.04, y: r.y, w: r.w * 0.92, h: r.h }
}

registerComponent('internet', {
  category: 'network',
  draw(s, box) {
    const { x, y, w, h } = cloudArea(box)
    s.cloud(x, y, w, h)
  },
})

registerComponent('dns', {
  category: 'network',
  draw(s, box) {
    const { x, y, w, h } = area(box, 1.5)
    s.roundRect(x, y, w, h, Math.min(w, h) * 0.1)
    // A globe on the left: rim, one meridian, the equator.
    const gd = Math.min(h * 0.68, w * 0.38)
    const gx = x + w * 0.07 + gd / 2
    const gy = y + h / 2
    s.circle(gx, gy, gd, none)
    s.path(
      `M${gx} ${gy - gd / 2} Q${gx - gd * 0.42} ${gy} ${gx} ${gy + gd / 2} Q${gx + gd * 0.42} ${gy} ${gx} ${gy - gd / 2} ` +
        `M${gx - gd / 2} ${gy} H${gx + gd / 2}`,
      none,
    )
    // Three "name > ip" records on the right.
    const x0 = gx + gd / 2 + w * 0.07
    const x1 = x + w * 0.92
    const k = Math.min(h * 0.06, (x1 - x0) * 0.08)
    const mid = x0 + (x1 - x0) * 0.42
    let d = ''
    for (const f of [0.28, 0.5, 0.72]) {
      const ry = y + h * f
      d += `M${x0} ${ry} H${mid - k * 1.6} M${mid - k * 0.5} ${ry - k} L${mid + k * 0.5} ${ry} L${mid - k * 0.5} ${ry + k} ` +
        `M${mid + k * 1.6} ${ry} H${f === 0.5 ? x1 - (x1 - x0) * 0.14 : x1} `
    }
    s.path(d.trim(), none)
  },
})

registerComponent('cdn', {
  category: 'network',
  draw(s, box) {
    const { x, y, w, h } = cloudArea(box)
    s.cloud(x, y, w, h)
    const d = Math.min(w, h) * 0.12
    // Edge locations: three dots, the one blue accent.
    for (const f of [0.34, 0.52, 0.7]) s.circle(x + w * f, y + h * 0.68, d, { tone: 'blue', fill: 'ink' })
  },
})

registerComponent('load-balancer', {
  category: 'network',
  draw(s, box) {
    const { x, y, w } = area(box, 1)
    const r = w / 2
    const cx = x + r
    const cy = y + r
    s.circle(cx, cy, w)
    // One stream in from the left, fanned out to three on the right (the shared fan-out).
    const hub = { x: cx - r * 0.3, y: cy }
    s.line(cx - r * 0.8, cy, hub.x, hub.y, none)
    fanOut(s, hub.x, hub.y, [-0.58, 0, 0.58].map((dy) => ({ x: cx + r * 0.6, y: cy + r * dy })), none)
  },
})

registerComponent('api-gateway', {
  category: 'network',
  draw(s, box) {
    const { x, y, w, h } = area(box, 1.5)
    // A tall gate; many calls arrive on the left and leave as one stream on the right.
    const gw = w * 0.26
    const gx = x + w * 0.4
    s.roundRect(gx, y, gw, h, Math.min(gw, h) * 0.18)
    const gap = w * 0.03
    for (const f of [0.12, 0.5, 0.88]) s.arrow(x, y + h * f, gx - gap, y + h * (0.5 + (f - 0.5) * 0.5), none)
    s.arrow(gx + gw + gap, y + h / 2, x + w, y + h / 2, { fill: 'none', weight: 1.3 })
  },
})


/** Staggered brick joints for `rows` courses between y0 and y1, x0..x1. */
function bricks(x0: number, x1: number, y0: number, y1: number, rows: number, per: number): string {
  const rh = (y1 - y0) / rows
  const bw = (x1 - x0) / per
  let d = ''
  for (let i = 1; i < rows; i++) d += `M${x0} ${y0 + i * rh} H${x1} `
  for (let i = 0; i < rows; i++) {
    const off = i % 2 === 0 ? bw : bw / 2
    for (let jx = x0 + off; jx < x1 - bw * 0.2; jx += bw) d += `M${jx} ${y0 + i * rh} V${y0 + (i + 1) * rh} `
  }
  return d.trim()
}

registerComponent('firewall', {
  category: 'network',
  draw(s, box) {
    const { x, y, w, h } = area(box, 1.4)
    s.rect(x, y, w, h)
    s.path(bricks(x, x + w, y, y + h, 3, 3), none)
  },
})

registerComponent('waf', {
  category: 'network',
  draw(s, box) {
    const { x, y, w, h } = area(box, 0.86)
    s.shield(x, y, w, h)
    // A "W" over a course of bricks.
    const wy0 = y + h * 0.22
    const wy1 = y + h * 0.48
    s.polyline(
      [{ x: x + w * 0.24, y: wy0 }, { x: x + w * 0.37, y: wy1 }, { x: x + w * 0.5, y: wy0 + (wy1 - wy0) * 0.3 },
        { x: x + w * 0.63, y: wy1 }, { x: x + w * 0.76, y: wy0 }],
      { fill: 'none', weight: 1.2 },
    )
    const by0 = y + h * 0.58
    const by1 = y + h * 0.74
    s.path(`M${x + w * 0.14} ${by0} H${x + w * 0.86} M${x + w * 0.24} ${by1} H${x + w * 0.76} ` +
      `M${x + w * 0.38} ${by0} V${by1} M${x + w * 0.62} ${by0} V${by1} M${x + w * 0.5} ${by1} V${y + h * 0.86}`, none)
  },
})

registerComponent('router', {
  category: 'network',
  draw(s, box) {
    const { x, y, w } = area(box, 1)
    const r = w / 2
    const cx = x + r
    const cy = y + r
    s.circle(cx, cy, w)
    // Four diagonal arrows: two pointing in, two pointing out.
    const a = r * 0.66 * Math.SQRT1_2
    const b = r * 0.14 * Math.SQRT1_2
    s.arrow(cx + b, cy - b, cx + a, cy - a, none)
    s.arrow(cx - b, cy + b, cx - a, cy + a, none)
    s.arrow(cx - a, cy - a, cx - b, cy - b, none)
    s.arrow(cx + a, cy + a, cx + b, cy + b, none)
  },
})

registerComponent('vpn', {
  category: 'network',
  draw(s, box) {
    const { x, y, w, h } = area(box, 1.6)
    // Tunnel: a thick half-ellipse band standing on the ground line.
    const rx = w / 2
    const cx = x + rx
    const t = Math.min(w, h) * 0.2
    s.path(
      `M${x} ${y + h} ${arcTo(cx, y + h, rx, h, Math.PI, 2 * Math.PI)} H${x + w - t} ` +
        `${arcTo(cx, y + h, rx - t, h - t, 2 * Math.PI, Math.PI)} Z`,
    )
    const lh = (h - t) * 0.62
    const lw = lh * 0.8
    s.lock(cx - lw / 2, y + h - lh - h * 0.06, lw, lh)
  },
})

registerComponent('proxy', {
  category: 'network',
  draw(s, box) {
    const { x, y, w, h } = area(box, 1.5)
    // A relay: the request enters high on the left and a new one leaves low on the right.
    const bw = w * 0.42
    const bx = x + (w - bw) / 2
    s.roundRect(bx, y, bw, h, Math.min(bw, h) * 0.14)
    const yi = y + h * 0.3
    const yo = y + h * 0.7
    const gap = w * 0.02
    s.arrow(x, yi, bx - gap, yi, none)
    const mx = bx + bw / 2
    s.polyline([{ x: bx, y: yi }, { x: mx, y: yi }, { x: mx, y: yo }, { x: bx + bw, y: yo }], none)
    s.arrow(bx + bw + gap, yo, x + w, yo, none)
  },
})

registerComponent('ingress-controller', {
  category: 'network',
  draw(s, box) {
    const { x, y, w, h } = area(box, 1.55)
    // A k8s hexagon (as pod / k8s-node) whose entry fans out to three backends on its right.
    const hw = Math.min(h * 1.15, w * 0.74)
    s.hexagon(x, y, hw, h)
    const cy = y + h / 2
    const hub = { x: x + hw, y: cy }
    s.line(x + hw * 0.18, cy, hub.x, hub.y, none)
    s.circle(x + hw * 0.18, cy, Math.min(w, h) * 0.12, ink)
    fanOut(s, hub.x, hub.y, [0.06, 0.5, 0.94].map((f) => ({ x: x + w, y: y + h * f })), none)
  },
})

registerComponent('mesh-vpn', {
  category: 'network',
  draw(s, box) {
    const { x, y, w, h } = area(box, 1.25)
    const d = Math.min(w, h) * 0.24
    const k = d / 2
    const pts: Point[] = [
      { x: x + k, y: y + k }, { x: x + w - k, y: y + k * 1.4 },
      { x: x + w - k, y: y + h - k }, { x: x + k * 1.3, y: y + h - k },
    ]
    // Every peer talks to every other peer (6 links), the tunnel lock at the crossing, then the peers.
    let m = ''
    for (let i = 0; i < pts.length; i++) {
      for (let j = i + 1; j < pts.length; j++) m += `M${pts[i].x} ${pts[i].y} L${pts[j].x} ${pts[j].y} `
    }
    s.path(m.trim(), none)
    const lh = h * 0.38
    const lw = lh * 0.8
    s.lock(x + (w - lw) / 2, y + (h - lh) / 2, lw, lh)
    for (const p of pts) s.circle(p.x, p.y, d)
  },
})

/** Address translation: out on top, back in below; the dot is the one public address they share. */
registerComponent('nat-gateway', {
  category: 'network',
  draw(s, box) {
    const { x, y, w, h } = area(box, 1.4)
    s.roundRect(x, y, w, h, Math.min(w, h) * 0.14)
    const yo = y + h * 0.34
    const yi = y + h * 0.68
    s.arrow(x + w * 0.3, yo, x + w * 0.84, yo, { ...none, weight: 1.2 })
    s.arrow(x + w * 0.84, yi, x + w * 0.16, yi, { ...none, weight: 1.2 })
    s.circle(x + w * 0.2, yo, Math.min(w, h) * 0.17, { tone: 'blue', fill: 'ink', weight: 0.5 })
  },
})

/** Four services, each with its sidecar (the dots); the traffic runs between the sidecars only. */
registerComponent('service-mesh', {
  category: 'network',
  draw(s, box) {
    const { x, y, w, h } = area(box, 1.3)
    const q = Math.min(w, h) * 0.36
    const corners = [[0, 0], [1, 0], [1, 1], [0, 1]]
    const svc = corners.map(([fx, fy]) => ({ x: x + fx * (w - q), y: y + fy * (h - q) }))
    const side: Point[] = corners.map(([fx, fy], i) => ({ x: svc[i].x + (fx ? 0 : q), y: svc[i].y + (fy ? 0 : q) }))
    let m = ''
    for (let i = 0; i < 4; i++) {
      for (let j = i + 1; j < 4; j++) m += `M${side[i].x} ${side[i].y} L${side[j].x} ${side[j].y} `
    }
    s.path(m.trim(), none)
    for (const p of svc) s.roundRect(p.x, p.y, q, q, q * 0.18)
    for (const p of side) s.circle(p.x, p.y, q * 0.42, { tone: 'blue', fill: 'ink', weight: 0.5 })
  },
})

/** A switch in the line, open: calls stop here until the lever (the accent) closes again. */
registerComponent('circuit-breaker', {
  category: 'network',
  draw(s, box) {
    const { x, y, w, h } = area(box, 1.6)
    s.roundRect(x + w * 0.14, y, w * 0.72, h, Math.min(w, h) * 0.12)
    const cy = y + h * 0.64
    const d = h * 0.15
    s.line(x, cy, x + w * 0.34, cy, none)
    s.line(x + w * 0.66, cy, x + w, cy, none)
    s.line(x + w * 0.34, cy, x + w * 0.6, y + h * 0.2, { tone: 'amber', fill: 'none', weight: 1.9 })
    s.circle(x + w * 0.34, cy, d, ink)
    s.circle(x + w * 0.66, cy, d, ink)
  },
})
