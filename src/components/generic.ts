import { fitAspect } from '../render/geometry'
import { registerComponent } from './registry'

registerComponent('box', {
  category: 'generic',
  draw(s, { w, h }) {
    s.roundRect(0, 0, w, h, Math.min(10, w / 6, h / 6))
  },
})

registerComponent('note', {
  category: 'generic',
  draw(s, box) {
    const { x, y, w, h } = fitAspect(box, 1.2)
    const f = Math.min(w, h) * 0.22
    s.polygon(
      [{ x, y }, { x: x + w, y }, { x: x + w, y: y + h - f }, { x: x + w - f, y: y + h }, { x, y: y + h }],
      { tone: 'amber' },
    )
    s.polyline(
      [{ x: x + w - f, y: y + h }, { x: x + w - f, y: y + h - f }, { x: x + w, y: y + h - f }],
      { tone: 'amber', fill: 'none' },
    )
  },
})

/** Free annotation: the label carries the text; the shape is only a light hand-drawn rule. */
registerComponent('text', {
  category: 'generic',
  draw(s, { w, h }) {
    const y = h - 4
    s.path(`M${w * 0.2} ${y} Q${w * 0.35} ${y - 4} ${w * 0.5} ${y} Q${w * 0.65} ${y + 4} ${w * 0.8} ${y}`, { fill: 'none', weight: 0.75 })
  },
})

registerComponent('actor', {
  category: 'generic',
  draw(s, box) {
    const { x, y, w, h } = fitAspect(box, 0.75)
    s.person(x, y, w, h)
  },
})

registerComponent('decision', {
  category: 'generic',
  draw(s, { w, h }) {
    s.polygon([{ x: w / 2, y: 0 }, { x: w, y: h / 2 }, { x: w / 2, y: h }, { x: 0, y: h / 2 }])
  },
})

registerComponent('timer', {
  category: 'generic',
  draw(s, box) {
    const { x, y, w } = fitAspect(box, 1, 0.92)
    const knob = w * 0.1
    const d = w - knob
    const cx = x + w / 2
    const cy = y + knob + d / 2
    s.rect(cx - knob * 0.6, y, knob * 1.2, knob)
    s.circle(cx, cy, d)
    s.line(cx, cy, cx, cy - d * 0.34)
    s.line(cx, cy, cx + d * 0.24, cy + d * 0.08)
  },
})

/** A sheet of tick boxes: two done, one still open. */
registerComponent('checklist', {
  category: 'generic',
  draw(s, box) {
    const { x, y, w, h } = fitAspect(box, 0.85, 0.94)
    s.rect(x, y, w, h)
    const b = Math.min(w * 0.22, h * 0.17)
    const bx = x + w * 0.14
    ;[0.24, 0.5, 0.76].forEach((fy, i) => {
      const cy = y + h * fy
      s.rect(bx, cy - b / 2, b, b, { fill: 'none', weight: 0.9 })
      if (i < 2) {
        s.polyline(
          [{ x: bx + b * 0.2, y: cy }, { x: bx + b * 0.45, y: cy + b * 0.3 }, { x: bx + b * 1.05, y: cy - b * 0.5 }],
          { fill: 'none', weight: 1.4 },
        )
      }
      s.line(bx + b * 1.7, cy, x + w * (i === 1 ? 0.68 : 0.86), cy, { fill: 'none', weight: 0.9 })
    })
  },
})
