import type { Paint, Sketch } from '../render/sketch'
import { area, fanOut, NONE, scaledPad } from './motifs'
import { registerComponent } from './registry'

const AI: Paint = { tone: 'violet' }

/** Lumpy brain-like blob centered at cx,cy whose bumps reach about w×h. */
function blob(s: Sketch, cx: number, cy: number, w: number, h: number, o?: Paint): void {
  const n = 9
  const rx = w / 2 / 1.12
  const ry = h / 2 / 1.12
  const at = (k: number, a: number) => `${cx + k * rx * Math.cos(a)} ${cy + k * ry * Math.sin(a)}`
  const step = (2 * Math.PI) / n
  const a0 = -Math.PI / 2
  let d = `M${at(1, a0)}`
  for (let i = 0; i < n; i++) d += ` Q${at(1.27, a0 + (i + 0.5) * step)} ${at(1, a0 + (i + 1) * step)}`
  s.path(`${d} Z`, o)
}

/** Four-point sparkle centered at cx,cy with arm length `r`. */
function sparkle(s: Sketch, cx: number, cy: number, r: number, o?: Paint): void {
  const k = r * 0.24
  s.polygon(
    [
      { x: cx, y: cy - r }, { x: cx + k, y: cy - k }, { x: cx + r, y: cy }, { x: cx + k, y: cy + k },
      { x: cx, y: cy + r }, { x: cx - k, y: cy + k }, { x: cx - r, y: cy }, { x: cx - k, y: cy - k },
    ],
    { ...o, fill: 'ink', weight: 0.7 },
  )
}

/** Neutral blob with a big and a small violet sparkle (the accent): the shared "model" mark. */
function model(s: Sketch, cx: number, cy: number, w: number, h: number): void {
  blob(s, cx, cy, w, h)
  const m = Math.min(w, h)
  sparkle(s, cx - w * 0.06, cy + h * 0.05, m * 0.27, AI)
  sparkle(s, cx + w * 0.2, cy - h * 0.2, m * 0.11, AI)
}

registerComponent('llm', {
  category: 'ai',
  draw(s, box) {
    const { x, y, w, h } = area(box, 1.25, scaledPad(box))
    model(s, x + w / 2, y + h / 2, w, h)
  },
})

registerComponent('llm-gateway', {
  category: 'ai',
  draw(s, box) {
    // The model cloud leads (~55% of the width, near full height); a short fan of three arrows follows.
    const { x, y, w, h } = area(box, 1.4, scaledPad(box))
    const bw = w * 0.55
    const cy = y + h / 2
    model(s, x + bw / 2, cy, bw, h * 0.88)
    const x0 = x + bw + w * 0.02
    fanOut(s, x0, cy, [y + h * 0.22, cy, y + h * 0.78].map((ty) => ({ x: x + w, y: ty })))
  },
})

registerComponent('ai-agent', {
  category: 'ai',
  draw(s, box) {
    const { x, y, w, h } = area(box, 1.05, scaledPad(box))
    const ah = h * 0.2
    const hy = y + ah
    const hh = h - ah
    const cx = x + w / 2
    s.rect(x, hy + hh * 0.32, w * 0.12, hh * 0.34)
    s.rect(x + w * 0.88, hy + hh * 0.32, w * 0.12, hh * 0.34)
    s.line(cx, hy, cx, y + ah * 0.45, NONE)
    s.circle(cx, y + ah * 0.3, ah * 0.6, { ...AI, fill: 'ink' })
    s.roundRect(x + w * 0.1, hy, w * 0.8, hh, w * 0.14)
    const ey = hy + hh * 0.4
    const ed = w * 0.14
    s.circle(cx - w * 0.17, ey, ed, { ...AI, fill: 'ink' })
    s.circle(cx + w * 0.17, ey, ed, { ...AI, fill: 'ink' })
    s.line(cx - w * 0.15, hy + hh * 0.74, cx + w * 0.15, hy + hh * 0.74, NONE)
  },
})

/** A plug for models: one big plug (cable, body, two prongs) with the model sparkle on its body. */
registerComponent('mcp-server', {
  category: 'ai',
  draw(s, box) {
    const { X, Y, h } = area(box, 1.8, scaledPad(box))
    const cy = Y(0.5)
    const bh = h * 0.84
    s.path(`M${X(0)} ${Y(0.96)} C${X(0.1)} ${Y(0.96)} ${X(0.05)} ${cy} ${X(0.16)} ${cy}`, NONE)
    for (const dy of [-0.2, 0.2]) s.line(X(0.68), cy + h * dy, X(0.95), cy + h * dy, { fill: 'none', weight: 2.2 })
    s.roundRect(X(0.16), cy - bh / 2, X(0.7) - X(0.16), bh, bh * 0.22)
    s.line(X(0.6), cy - bh * 0.34, X(0.6), cy + bh * 0.34, NONE)
    sparkle(s, X(0.38), cy, Math.min(X(0.6) - X(0.16), bh) * 0.36, AI)
  },
})

/** Text in, a vector out: a page, an arrow and a bracketed column of numbers (the violet dots). */
registerComponent('embedding-model', {
  category: 'ai',
  draw(s, box) {
    const { x, y, w, h } = area(box, 1.5, scaledPad(box))
    const pw = w * 0.36
    s.doc(x, y, pw, h)
    for (const f of [0.44, 0.6, 0.76]) s.line(x + pw * 0.2, y + h * f, x + pw * (f === 0.76 ? 0.56 : 0.8), y + h * f, NONE)
    s.arrow(x + pw + w * 0.05, y + h / 2, x + w * 0.64, y + h / 2, NONE)
    const bx = x + w * 0.72
    const bw = w * 0.28
    const k = bw * 0.3
    const bracket = { fill: 'none', weight: 1.3 } as const
    s.polyline([{ x: bx + k, y }, { x: bx, y }, { x: bx, y: y + h }, { x: bx + k, y: y + h }], bracket)
    s.polyline([{ x: bx + bw - k, y }, { x: bx + bw, y }, { x: bx + bw, y: y + h }, { x: bx + bw - k, y: y + h }], bracket)
    for (const f of [0.2, 0.5, 0.8]) s.circle(bx + bw / 2, y + h * f, Math.max(3, h * 0.14), { ...AI, fill: 'ink', weight: 0.6 })
  },
})

/** A roadside barrier, three posts and two rails; the sparkle is what it keeps on the road. */
registerComponent('guardrail', {
  category: 'ai',
  draw(s, box) {
    const { x, y, w, h } = area(box, 1.45, scaledPad(box))
    const top = y + h * 0.4
    for (const f of [0.07, 0.46, 0.85]) s.rect(x + w * f, top, w * 0.08, y + h - top)
    s.roundRect(x, top + h * 0.06, w, h * 0.15, h * 0.05)
    s.roundRect(x, top + h * 0.32, w, h * 0.15, h * 0.05)
    sparkle(s, x + w / 2, y + h * 0.18, h * 0.17, AI)
  },
})

/** Written instructions ending in a cursor; the sparkle says who reads them. */
registerComponent('prompt', {
  category: 'ai',
  draw(s, box) {
    const { x, y, w, h } = area(box, 1.4, scaledPad(box))
    s.roundRect(x, y, w, h, Math.min(w, h) * 0.14)
    s.line(x + w * 0.12, y + h * 0.3, x + w * 0.6, y + h * 0.3, NONE)
    s.line(x + w * 0.12, y + h * 0.52, x + w * 0.84, y + h * 0.52, NONE)
    s.line(x + w * 0.12, y + h * 0.74, x + w * 0.4, y + h * 0.74, NONE)
    s.line(x + w * 0.47, y + h * 0.65, x + w * 0.47, y + h * 0.83, { fill: 'none', weight: 1.9 })
    sparkle(s, x + w * 0.8, y + h * 0.26, Math.min(w, h) * 0.16, AI)
  },
})

/** Books on a shelf, one leaning; the violet band marks the one the model is reading. */
registerComponent('knowledge-base', {
  category: 'ai',
  draw(s, box) {
    const { x, y, w, h } = area(box, 1.25, scaledPad(box))
    const base = y + h * 0.95
    s.line(x, base, x + w, base, { fill: 'none', weight: 1.3 })
    s.rect(x + w * 0.05, y + h * 0.12, w * 0.2, base - y - h * 0.12)
    s.rect(x + w * 0.25, y, w * 0.22, base - y)
    s.rect(x + w * 0.47, y + h * 0.22, w * 0.16, base - y - h * 0.22)
    s.polygon([
      { x: x + w * 0.67, y: base }, { x: x + w * 0.79, y: y + h * 0.1 },
      { x: x + w * 0.97, y: y + h * 0.1 }, { x: x + w * 0.85, y: base },
    ])
    s.rect(x + w * 0.25, y + h * 0.16, w * 0.22, h * 0.14, { ...AI, fill: 'ink', weight: 0.5 })
    s.line(x + w * 0.05, y + h * 0.3, x + w * 0.25, y + h * 0.3, NONE)
    s.line(x + w * 0.47, y + h * 0.4, x + w * 0.63, y + h * 0.4, NONE)
  },
})
