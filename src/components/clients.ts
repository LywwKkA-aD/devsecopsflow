import { area, INK as ink, laptopShape, NONE as none, phoneBody, windowChrome } from './motifs'
import { registerComponent } from './registry'

registerComponent('user', {
  category: 'clients',
  draw(s, box) {
    const { x, y, w, h } = area(box, 0.75)
    s.person(x, y, w, h)
  },
})

registerComponent('users', {
  category: 'clients',
  draw(s, box) {
    const { x, y, w, h } = area(box, 1.35)
    // Two people behind, one in front; the front one's solid fill hides the overlap.
    const bw = w * 0.4
    const bh = h * 0.78
    s.person(x, y, bw, bh)
    s.person(x + w - bw, y, bw, bh)
    const fw = w * 0.5
    s.person(x + (w - fw) / 2, y + h * 0.16, fw, h * 0.84)
  },
})

registerComponent('browser', {
  category: 'clients',
  draw(s, box) {
    const { x, y, w, h } = area(box, 1.4)
    // Shared window chrome (three-dot title bar), then the address field and two page lines.
    const c = windowChrome(s, x, y, w, h)
    const fh = Math.min(9, c.h * 0.24)
    s.roundRect(c.x + c.w * 0.08, c.y + c.h * 0.14, c.w * 0.84, fh, fh / 2, none)
    const l1 = c.y + c.h * 0.62
    const l2 = c.y + c.h * 0.8
    s.path(`M${c.x + c.w * 0.08} ${l1} H${c.x + c.w * 0.72} M${c.x + c.w * 0.08} ${l2} H${c.x + c.w * 0.5}`, none)
  },
})

registerComponent('mobile', {
  category: 'clients',
  draw(s, box) {
    const { x, y, w, h } = area(box, 0.52)
    phoneBody(s, x, y, w, h)
  },
})

registerComponent('laptop', {
  category: 'clients',
  draw(s, box) {
    const { x, y, w, h } = area(box, 1.45)
    laptopShape(s, x, y, w, h)
  },
})

registerComponent('iot', {
  category: 'clients',
  draw(s, box) {
    const { x, y, w, h } = area(box, 1.2)
    // Sensor puck: a wide pill-shaped body with a beacon on its lid broadcasting signal arcs.
    const by = y + h * 0.46
    const bh = y + h - by
    s.roundRect(x, by, w, bh, bh * 0.5)
    const cx = x + w / 2
    // Signal arcs carry the one accent (blue: neutral meaning, never an ok/error colour).
    for (const r of [h * 0.2, h * 0.36]) {
      const k = r * Math.SQRT1_2
      s.path(`M${cx - k} ${by - h * 0.06 - k} A${r} ${r} 0 0 1 ${cx + k} ${by - h * 0.06 - k}`, { tone: 'blue', fill: 'none' })
    }
    s.circle(cx, by - h * 0.06, Math.min(w, h) * 0.12, ink)
    // Face: an ink LED (status colour comes from the node tint) and a vent slit.
    const fy = by + bh * 0.5
    s.circle(x + w * 0.2, fy, Math.min(w, h) * 0.11, ink)
    s.line(x + w * 0.36, fy, x + w * 0.8, fy, none)
  },
})
