import type { Paint, Sketch } from '../render/sketch'
import { area, brace, NONE, phoneBody, rack, scaledPad } from './motifs'
import { registerComponent } from './registry'

/** Envelope: body, top flap and (if `folds`) the two bottom fold lines. */
function envelope(s: Sketch, x: number, y: number, w: number, h: number, o?: Paint, folds = true): void {
  const line: Paint = { ...o, fill: 'none' }
  s.rect(x, y, w, h, o)
  s.polyline([{ x, y }, { x: x + w / 2, y: y + h * 0.56 }, { x: x + w, y }], line)
  if (folds) {
    s.line(x, y + h, x + w * 0.38, y + h * 0.42, line)
    s.line(x + w, y + h, x + w * 0.62, y + h * 0.42, line)
  }
}

/** Speech bubble whose tail points down from the left (`tail` -1) or right (1) part of the bottom edge. */
function bubble(s: Sketch, x: number, y: number, w: number, h: number, tail: -1 | 1, o?: Paint): void {
  const bh = h * 0.78
  const k = Math.min(w, bh) * 0.22
  const X = (f: number) => x + (tail < 0 ? f : 1 - f) * w
  // The bottom edge runs right to left, so the tail's base points come in that order.
  const [b1, b2] = tail < 0 ? [0.42, 0.22] : [0.22, 0.42]
  const t = `H${X(b1)} L${X(0.16)} ${y + h} L${X(b2)} ${y + bh}`
  s.path(
    `M${x + k} ${y} H${x + w - k} A${k} ${k} 0 0 1 ${x + w} ${y + k} V${y + bh - k} A${k} ${k} 0 0 1 ${x + w - k} ${y + bh} ` +
      `${t} H${x + k} A${k} ${k} 0 0 1 ${x} ${y + bh - k} V${y + k} A${k} ${k} 0 0 1 ${x + k} ${y} Z`,
    o,
  )
}

registerComponent('mail-server', {
  category: 'messaging',
  draw(s, box) {
    const { x, y, w, h } = area(box, 1.15, scaledPad(box))
    // The shared rack (as server / baas-platform) with an envelope overlaid at the bottom-right.
    rack(s, x, y, w * 0.7, h, 3)
    const ew = w * 0.6
    const eh = ew / 1.45
    envelope(s, x + w - ew, y + h - eh, ew, eh, undefined, false)
  },
})

registerComponent('email', {
  category: 'messaging',
  draw(s, box) {
    const { x, y, w, h } = area(box, 1.5, scaledPad(box))
    envelope(s, x, y, w, h)
  },
})

registerComponent('team-chat', {
  category: 'messaging',
  draw(s, box) {
    const { x, y, w, h } = area(box, 1.3, scaledPad(box))
    bubble(s, x + w * 0.36, y, w * 0.64, h * 0.62, 1)
    const fy = y + h * 0.3
    const fh = h * 0.7
    const fw = w * 0.66
    bubble(s, x, fy, fw, fh, -1)
    const cy = fy + fh * 0.39
    const d = Math.max(3, fh * 0.1)
    for (const f of [0.3, 0.5, 0.7]) s.circle(x + fw * f, cy, d, { fill: 'ink', weight: 0.6 })
  },
})

registerComponent('webhook', {
  category: 'messaging',
  draw(s, box) {
    // A hook whose filled eye (the accent) anchors the line-only shape.
    const { x, y, w, h } = area(box, 0.9, scaledPad(box))
    const R = w * 0.34
    const hx = x + w * 0.46
    const sx = hx + R
    const yb = y + h - R
    const eye = w * 0.28
    const line: Paint = { fill: 'none', weight: 1.7 }
    s.path(`M${sx} ${y + eye} V${yb} A${R} ${R} 0 0 1 ${hx - R} ${yb}`, line)
    s.arrow(hx - R, yb, hx - R, yb - R * 0.95, line)
    s.circle(sx, y + eye / 2, eye, NONE)
    s.circle(sx, y + eye / 2, eye * 0.5, { tone: 'orange', fill: 'ink', weight: 0.6 })
  },
})

registerComponent('external-api', {
  category: 'messaging',
  draw(s, box) {
    const { x, y, w, h } = area(box, 1.5, scaledPad(box))
    s.cloud(x, y, w, h)
    const by = y + h * 0.46
    const bh = h * 0.38
    brace(s, x + w * 0.38, by, bh, -1, { weight: 1.2 })
    brace(s, x + w * 0.64, by, bh, 1, { weight: 1.2 })
  },
})

registerComponent('payment-provider', {
  category: 'messaging',
  draw(s, box) {
    const { x, y, w, h } = area(box, 1.58, scaledPad(box))
    s.roundRect(x, y, w, h, h * 0.12)
    // Hatched, not ink: an ink band would turn light in the dark theme.
    s.rect(x, y + h * 0.18, w, h * 0.2, { fill: 'hachure', weight: 1.3 })
    s.roundRect(x + w * 0.1, y + h * 0.52, w * 0.2, h * 0.24, 2, { tone: 'amber' })
    s.line(x + w * 0.42, y + h * 0.7, x + w * 0.86, y + h * 0.7, NONE)
  },
})

/** A ticket stub: notched sides, a tear line and what it is about; the dot is its priority. */
registerComponent('ticket', {
  category: 'messaging',
  draw(s, box) {
    const { x, y, w, h } = area(box, 1.6, scaledPad(box))
    const r = h * 0.15
    const m = y + h / 2
    // Each notch is two quarter arcs: one half-circle arc overshoots when rough turns it into a cubic.
    s.path(
      `M${x} ${y} H${x + w} V${m - r} A${r} ${r} 0 0 0 ${x + w - r} ${m} A${r} ${r} 0 0 0 ${x + w} ${m + r} ` +
        `V${y + h} H${x} V${m + r} A${r} ${r} 0 0 0 ${x + r} ${m} A${r} ${r} 0 0 0 ${x} ${m - r} Z`,
    )
    s.line(x + w * 0.34, y + h * 0.1, x + w * 0.34, y + h * 0.9, { fill: 'none', weight: 0.8 })
    s.circle(x + w * 0.2, m, h * 0.22, { tone: 'orange', fill: 'ink', weight: 0.6 })
    s.line(x + w * 0.44, y + h * 0.36, x + w * 0.84, y + h * 0.36, { fill: 'none', weight: 1.3 })
    s.line(x + w * 0.44, y + h * 0.64, x + w * 0.7, y + h * 0.64, NONE)
  },
})

/** A phone with a banner sliding in over its screen. */
registerComponent('push-notification', {
  category: 'messaging',
  draw(s, box) {
    const { x, y, w, h } = area(box, 0.68, scaledPad(box))
    const pw = Math.min(h * 0.52, w * 0.8)
    phoneBody(s, x + (w - pw) / 2, y, pw, h)
    const by = y + h * 0.22
    const bh = h * 0.26
    s.roundRect(x, by, w, bh, bh * 0.28)
    s.circle(x + w * 0.18, by + bh / 2, bh * 0.5, { tone: 'orange', fill: 'ink', weight: 0.6 })
    s.line(x + w * 0.36, by + bh / 2, x + w * 0.86, by + bh / 2, { fill: 'none', weight: 1.2 })
  },
})
