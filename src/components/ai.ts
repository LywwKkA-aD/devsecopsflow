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
