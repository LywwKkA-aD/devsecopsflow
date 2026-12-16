import type { Sketch } from '../render/sketch'
import { area, brace, NONE as none, INK as ink, rack, windowChrome } from './motifs'
import { registerComponent } from './registry'

/** Ship's wheel: rim, hub and eight spokes poking out past the rim. */
function wheel(s: Sketch, cx: number, cy: number, r: number): void {
  s.circle(cx, cy, r * 1.5, none)
  let d = ''
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4
    d += `M${cx + r * 0.22 * Math.cos(a)} ${cy + r * 0.22 * Math.sin(a)} L${cx + r * Math.cos(a)} ${cy + r * Math.sin(a)} `
  }
  s.path(d.trim(), none)
  s.circle(cx, cy, r * 0.44, none)
}

registerComponent('server', {
  category: 'compute',
  draw(s, box) {
    const { x, y, w, h } = area(box, 1.05)
    rack(s, x, y, w, h, 3)
  },
})

registerComponent('vm', {
  category: 'compute',
  draw(s, box) {
    const { x, y, w, h } = area(box, 1.3)
    // 'Virtual': a ghost frame stacked behind the solid host frame (dashes are reserved for 'planned').
    const off = Math.max(4, Math.min(7, Math.min(w, h) * 0.11))
    const fw = w - off
    const fh = h - off
    const r = Math.min(fw, fh) * 0.12
    s.roundRect(x + off, y, fw, fh, r, none)
    s.roundRect(x, y + off, fw, fh, r)
    const iw = fw * 0.56
    const ih = fh * 0.68
    rack(s, x + (fw - iw) / 2, y + off + (fh - ih) / 2, iw, ih, 2)
  },
})

registerComponent('container', {
  category: 'compute',
  draw(s, box) {
    const { x, y, w, h } = area(box, 1.7)
    s.rect(x, y, w, h)
    // Corrugated walls between top and bottom rails.
    const rail = h * 0.14
    let d = `M${x} ${y + rail} H${x + w} M${x} ${y + h - rail} H${x + w} `
    const ribs = 6
    for (let i = 1; i < ribs; i++) d += `M${x + (w * i) / ribs} ${y + rail} V${y + h - rail} `
    s.path(d.trim(), none)
  },
})

registerComponent('pod', {
  category: 'compute',
  draw(s, box) {
    const { x, y, w, h } = area(box, 1.15)
    s.hexagon(x, y, w, h)
    // Two slatted mini containers side by side inside.
    const cw = w * 0.24
    const ch = h * 0.42
    const cy = y + (h - ch) / 2
    const xs = [x + w * 0.5 - cw - w * 0.03, x + w * 0.5 + w * 0.03]
    let slats = ''
    for (const cx of xs) {
      s.rect(cx, cy, cw, ch, none)
      for (const f of [1 / 3, 2 / 3]) slats += `M${cx + cw * f} ${cy + ch * 0.16} V${cy + ch * 0.84} `
    }
    s.path(slats.trim(), { fill: 'none', weight: 0.8 })
  },
})

registerComponent('k8s-node', {
  category: 'compute',
  draw(s, box) {
    const { x, y, w, h } = area(box, 1.5)
    s.roundRect(x, y, w, h, Math.min(w, h) * 0.14)
    // Three pods in a row.
    const hw = w * 0.25
    const hh = Math.min(hw * 0.88, h * 0.5)
    const gap = (w - 3 * hw) / 4
    for (let i = 0; i < 3; i++) s.hexagon(x + gap + i * (hw + gap), y + (h - hh) / 2, hw, hh, none)
  },
})

registerComponent('k8s-control-plane', {
  category: 'compute',
  draw(s, box) {
    const { x, y, w, h } = area(box, 1.15)
    s.hexagon(x, y, w, h)
    wheel(s, x + w / 2, y + h / 2, h * 0.36)
  },
})

registerComponent('k8s-operator', {
  category: 'compute',
  draw(s, box) {
    const { x, y, w, h } = area(box, 1.15)
    s.hexagon(x, y, w, h)
    s.gear(x + w / 2, y + h / 2, h * 0.3, none)
  },
})

registerComponent('function', {
  category: 'compute',
  draw(s, box) {
    const { x, y, w, h } = area(box, 1.2)
    s.roundRect(x, y, w, h, Math.min(w, h) * 0.18)
    // λ: a long stroke from top-left to bottom-right, a short leg to bottom-left.
    const lx = x + w * 0.5
    const top = y + h * 0.2
    const bot = y + h * 0.8
    const lw = h * 0.42
    const p = { weight: 1.3, fill: 'none' } as const
    s.path(`M${lx - lw * 0.55} ${top} Q${lx - lw * 0.2} ${top - h * 0.02} ${lx} ${y + h * 0.42} L${lx + lw * 0.55} ${bot}`, p)
    s.line(lx - lw * 0.08, y + h * 0.5, lx - lw * 0.55, bot, p)
  },
})

registerComponent('worker', {
  category: 'compute',
  draw(s, box) {
    const { x, y, w, h } = area(box, 1.15)
    const by = y + h * 0.46
    s.roundRect(x, by, w, y + h - by, Math.min(w, h) * 0.1)
    // Gear sitting on the box, overlapping its lid.
    const r = h * 0.3
    s.gear(x + w * 0.62, y + r, r)
    s.line(x + w * 0.12, y + h * 0.78, x + w * 0.36, y + h * 0.78, none)
  },
})

registerComponent('cron', {
  category: 'compute',
  draw(s, box) {
    const { x, y, w } = area(box, 1)
    const r = w / 2
    const cx = x + r
    const cy = y + r
    s.circle(cx, cy, w)
    let d = ''
    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI) / 2
      d += `M${cx + r * 0.72 * Math.cos(a)} ${cy + r * 0.72 * Math.sin(a)} L${cx + r * 0.86 * Math.cos(a)} ${cy + r * 0.86 * Math.sin(a)} `
    }
    s.path(d.trim(), none)
    s.polyline([{ x: cx, y: cy - r * 0.55 }, { x: cx, y: cy }, { x: cx + r * 0.4, y: cy + r * 0.2 }], none)
    s.circle(cx, cy, r * 0.12, ink)
  },
})

registerComponent('job', {
  category: 'compute',
  draw(s, box) {
    const { x, y, w, h } = area(box, 1.35)
    s.roundRect(x, y, w, h, Math.min(w, h) * 0.14)
    // Run once (play) → done (check).
    const py = y + h / 2
    const ph = h * 0.44
    const px = x + w * 0.16
    s.polygon([{ x: px, y: py - ph / 2 }, { x: px + ph * 0.8, y: py }, { x: px, y: py + ph / 2 }], none)
    const cx = x + w * 0.56
    s.polyline(
      [{ x: cx, y: py }, { x: cx + w * 0.1, y: py + h * 0.16 }, { x: cx + w * 0.3, y: py - h * 0.2 }],
      { fill: 'none', weight: 1.3 },
    )
  },
})

registerComponent('web-app', {
  category: 'compute',
  draw(s, box) {
    const { x, y, w, h } = area(box, 1.4)
    const c = windowChrome(s, x, y, w, h)
    // Page layout: a 2×2 grid of tiles.
    const m = Math.min(c.w, c.h) * 0.14
    const tw = (c.w - 3 * m) / 2
    const th = (c.h - 3 * m) / 2
    for (let i = 0; i < 2; i++) {
      for (let j = 0; j < 2; j++) s.rect(c.x + m + j * (tw + m), c.y + m + i * (th + m), tw, th, none)
    }
  },
})

registerComponent('api', {
  category: 'compute',
  draw(s, box) {
    const { x, y, w, h } = area(box, 1.4)
    s.roundRect(x, y, w, h, Math.min(w, h) * 0.16)
    // { } braces (the shared brace motif), mirrored around the middle.
    const bh = h * 0.64
    const by = y + (h - bh) / 2
    const p = { weight: 1.3, fill: 'none' } as const
    brace(s, x + w * 0.32, by, bh, -1, p)
    brace(s, x + w * 0.68, by, bh, 1, p)
  },
})

registerComponent('hypervisor', {
  category: 'compute',
  draw(s, box) {
    const { x, y, w, h } = area(box, 1.35)
    // Three guest VMs side by side, resting on a one-unit host server.
    const bh = h * 0.3
    const gap = w * 0.06
    const vw = (w - 4 * gap) / 3
    const vh = h - bh - h * 0.1
    for (let i = 0; i < 3; i++) {
      const vx = x + gap + i * (vw + gap)
      s.roundRect(vx, y, vw, vh, Math.min(vw, vh) * 0.14)
      s.line(vx + vw * 0.22, y + vh * 0.3, vx + vw * 0.78, y + vh * 0.3, none)
      s.line(vx + vw * 0.22, y + vh * 0.55, vx + vw * 0.6, y + vh * 0.55, none)
    }
    rack(s, x, y + h - bh, w, bh, 1)
  },
})

registerComponent('gpu', {
  category: 'compute',
  draw(s, box) {
    const { x, y, w, h } = area(box, 1)
    // Chip with pins on all four sides and heat-sink fins on its face.
    const p = w * 0.12
    const cx = x + p
    const cy = y + p
    const cs = w - 2 * p
    s.rect(cx, cy, cs, cs)
    let pins = ''
    for (let i = 1; i <= 4; i++) {
      const o = (cs * i) / 5
      pins += `M${cx + o} ${y} V${cy} M${cx + o} ${cy + cs} V${y + h} M${x} ${cy + o} H${cx} M${cx + cs} ${cy + o} H${x + w} `
    }
    s.path(pins.trim(), none)
    let fins = ''
    for (let i = 1; i <= 4; i++) fins += `M${cx + (cs * i) / 5} ${cy + cs * 0.2} V${cy + cs * 0.8} `
    s.path(fins.trim(), none)
  },
})

/** Scale out and in: a two-headed arrow over a row of instances; the plus marks the one being added. */
registerComponent('autoscaler', {
  category: 'compute',
  draw(s, box) {
    const { x, y, w, h } = area(box, 1.5)
    const ay = y + h * 0.15
    s.arrow(x + w * 0.05, ay, x + w * 0.95, ay, { fill: 'none', head: 'both', weight: 1.1 })
    const q = Math.min(h * 0.58, w * 0.29)
    const gap = (w - 3 * q) / 2
    const qy = y + h - q
    for (let i = 0; i < 3; i++) s.roundRect(x + i * (q + gap), qy, q, q, q * 0.16)
    const cx = x + w - q / 2
    const cy = qy + q / 2
    const k = q * 0.26
    s.line(cx - k, cy, cx + k, cy, { tone: 'blue', fill: 'none', weight: 1.7 })
    s.line(cx, cy - k, cx, cy + k, { tone: 'blue', fill: 'none', weight: 1.7 })
  },
})

/** A unit that runs forever: the loop never ends, the dot is its "active" light. */
registerComponent('daemon', {
  category: 'compute',
  draw(s, box) {
    const { x, y, w, h } = area(box, 1.35)
    s.roundRect(x, y, w, h, Math.min(w, h) * 0.14)
    const cx = x + w / 2
    const cy = y + h * 0.58
    const a = w * 0.32
    const b = h * 0.2
    s.path(
      `M${cx} ${cy} C${cx + a * 0.45} ${cy - b * 1.5} ${cx + a} ${cy - b} ${cx + a} ${cy} ` +
        `C${cx + a} ${cy + b} ${cx + a * 0.45} ${cy + b * 1.5} ${cx} ${cy} ` +
        `C${cx - a * 0.45} ${cy - b * 1.5} ${cx - a} ${cy - b} ${cx - a} ${cy} ` +
        `C${cx - a} ${cy + b} ${cx - a * 0.45} ${cy + b * 1.5} ${cx} ${cy}`,
      { fill: 'none', weight: 1.4 },
    )
    s.circle(x + w * 0.86, y + h * 0.18, h * 0.13, { tone: 'blue', fill: 'ink', weight: 0.5 })
  },
})
