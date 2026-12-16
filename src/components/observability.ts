import type { Point } from '../render/geometry'
import { area, INK, NONE, windowChrome } from './motifs'
import { registerComponent } from './registry'

/** Card corner radius, matching the generic `box`. */
const cardRadius = (w: number, h: number) => Math.min(10, w / 6, h / 6)

registerComponent('monitoring', {
  category: 'observability',
  draw(s, box) {
    const { x, y, w, h, P } = area(box, 1.35)
    s.roundRect(x, y, w, h, cardRadius(w, h))
    s.polyline([P(0.12, 0.14), P(0.12, 0.84), P(0.9, 0.84)], { ...NONE, weight: 0.9 })
    const series = [P(0.18, 0.68), P(0.32, 0.48), P(0.46, 0.58), P(0.62, 0.3), P(0.76, 0.42), P(0.88, 0.2)]
    s.polyline(series, { tone: 'teal', fill: 'none', weight: 1.4 })
    const last = series[series.length - 1]
    s.circle(last.x, last.y, h * 0.09, { tone: 'teal', fill: 'ink', weight: 0.5 })
  },
})

registerComponent('logs', {
  category: 'observability',
  draw(s, box) {
    const { x, y, w, h, X, Y } = area(box, 1.3)
    s.roundRect(x, y, w, h, cardRadius(w, h))
    const rows: [number, number, 'neutral' | 'red'][] = [[0.2, 0.86, 'neutral'], [0.4, 0.68, 'neutral'], [0.6, 0.8, 'red'], [0.8, 0.6, 'neutral']]
    for (const [fy, end, tone] of rows) {
      s.circle(X(0.14), Y(fy), h * 0.08, { tone, fill: 'ink', weight: tone === 'red' ? 0.5 : 1 })
      s.line(X(0.25), Y(fy), X(end), Y(fy), { ...NONE, weight: 0.9 })
    }
  },
})

/** Radar scope: the sweep is an outlined wedge; the one red blip is the alert accent. */
registerComponent('siem', {
  category: 'observability',
  draw(s, box) {
    const { X, Y, w } = area(box, 1)
    const cx = X(0.5)
    const cy = Y(0.5)
    const r = w / 2
    const at = (deg: number, rr: number): Point => {
      const a = (deg * Math.PI) / 180
      return { x: cx + rr * Math.cos(a), y: cy + rr * Math.sin(a) }
    }
    s.circle(cx, cy, w)
    s.circle(cx, cy, w * 0.52, { ...NONE, weight: 0.8 })
    const a0 = at(-80, r * 0.9)
    const a1 = at(-30, r * 0.9)
    s.path(`M${cx} ${cy} L${a0.x} ${a0.y} A${r * 0.9} ${r * 0.9} 0 0 1 ${a1.x} ${a1.y} Z`, { ...NONE, weight: 0.8 })
    s.line(cx, cy, a1.x, a1.y, { ...NONE, weight: 1.6 })
    s.circle(X(0.28), Y(0.68), w * 0.09, INK)
    s.circle(X(0.7), Y(0.72), w * 0.13, { tone: 'red', fill: 'ink', weight: 0.5 })
    s.circle(cx, cy, w * 0.08, INK)
  },
})

registerComponent('alert', {
  category: 'observability',
  draw(s, box) {
    const { X, Y, w, h } = area(box, 1)
    s.circle(X(0.5), Y(0.9), h * 0.14, { tone: 'amber', fill: 'ink', weight: 0.5 })
    s.path(
      `M${X(0.2)} ${Y(0.78)} C${X(0.27)} ${Y(0.7)} ${X(0.27)} ${Y(0.6)} ${X(0.27)} ${Y(0.46)} ` +
        `C${X(0.27)} ${Y(0.24)} ${X(0.37)} ${Y(0.12)} ${X(0.5)} ${Y(0.12)} ` +
        `C${X(0.63)} ${Y(0.12)} ${X(0.73)} ${Y(0.24)} ${X(0.73)} ${Y(0.46)} ` +
        `C${X(0.73)} ${Y(0.6)} ${X(0.73)} ${Y(0.7)} ${X(0.8)} ${Y(0.78)} Z`,
    )
    s.roundRect(X(0.14), Y(0.76), X(0.86) - X(0.14), Y(0.84) - Y(0.76), w)
    s.circle(X(0.5), Y(0.08), h * 0.09)
    for (const side of [-1, 1]) {
      const x0 = X(0.5 + side * 0.36)
      const x1 = X(0.5 + side * 0.46)
      s.path(`M${x0} ${Y(0.24)} Q${x1} ${Y(0.36)} ${x0} ${Y(0.5)}`, { ...NONE, weight: 0.9 })
    }
  },
})

registerComponent('health-probe', {
  category: 'observability',
  draw(s, box) {
    const { X, Y, P } = area(box, 1.25)
    s.path(
      `M${X(0.5)} ${Y(0.96)} C${X(0.26)} ${Y(0.76)} ${X(0.14)} ${Y(0.56)} ${X(0.14)} ${Y(0.34)} ` +
        `C${X(0.14)} ${Y(0.14)} ${X(0.27)} ${Y(0.04)} ${X(0.38)} ${Y(0.04)} ` +
        `C${X(0.45)} ${Y(0.04)} ${X(0.5)} ${Y(0.12)} ${X(0.5)} ${Y(0.18)} ` +
        `C${X(0.5)} ${Y(0.12)} ${X(0.55)} ${Y(0.04)} ${X(0.62)} ${Y(0.04)} ` +
        `C${X(0.73)} ${Y(0.04)} ${X(0.86)} ${Y(0.14)} ${X(0.86)} ${Y(0.34)} ` +
        `C${X(0.86)} ${Y(0.56)} ${X(0.74)} ${Y(0.76)} ${X(0.5)} ${Y(0.96)} Z`,
    )
    s.polyline(
      [P(0, 0.5), P(0.3, 0.5), P(0.38, 0.3), P(0.48, 0.74), P(0.56, 0.4), P(0.62, 0.5), P(1, 0.5)],
      { tone: 'red', fill: 'none', weight: 1.5 },
    )
  },
})

registerComponent('log-collector', {
  category: 'observability',
  draw(s, box) {
    const { X, Y, P, w, h } = area(box, 1.4)
    s.roundRect(X(0), Y(0.56), w, Y(1) - Y(0.56), Math.min(w, h) * 0.08)
    for (const [fy, end] of [[0.72, 0.86], [0.86, 0.66]]) s.line(X(0.14), Y(fy), X(end), Y(fy), { ...NONE, weight: 0.9 })
    s.polygon([P(0.2, 0.04), P(0.8, 0.04), P(0.55, 0.34), P(0.55, 0.46), P(0.45, 0.46), P(0.45, 0.34)])
    s.ellipse(X(0.5), Y(0.04), X(0.8) - X(0.2), h * 0.08, NONE)
    // Gathered entries: three small teal drops inside the funnel (the one accent).
    for (const [fx, fy] of [[0.4, 0.14], [0.56, 0.14], [0.48, 0.24]]) {
      s.circle(X(fx), Y(fy), h * 0.07, { tone: 'teal', fill: 'ink', weight: 0.5 })
    }
  },
})

/** Dashboard card: line, gauge and bar panels; only the line chart carries the teal accent. */
registerComponent('metrics-dashboard', {
  category: 'observability',
  draw(s, box) {
    const { x, y, w, h, X, Y, P } = area(box, 1.4)
    s.roundRect(x, y, w, h, cardRadius(w, h))
    const widget = (x0: number, y0: number, x1: number, y1: number) =>
      s.rect(X(x0), Y(y0), X(x1) - X(x0), Y(y1) - Y(y0), { ...NONE, weight: 0.8 })
    widget(0.07, 0.1, 0.47, 0.46)
    s.polyline([P(0.12, 0.38), P(0.22, 0.26), P(0.3, 0.32), P(0.42, 0.17)], { tone: 'teal', fill: 'none', weight: 1.2 })
    widget(0.53, 0.1, 0.93, 0.46)
    const cx = X(0.73)
    const cy = Y(0.28)
    const r = h * 0.12
    s.circle(cx, cy, 2 * r, { ...NONE, weight: 0.9 })
    s.path(`M${cx} ${cy - r} A${r} ${r} 0 0 1 ${cx + r} ${cy}`, { ...NONE, weight: 2.2 })
    widget(0.07, 0.54, 0.93, 0.9)
    for (const [fx, top] of [[0.16, 0.72], [0.34, 0.62], [0.52, 0.68], [0.7, 0.6]]) {
      s.rect(X(fx), Y(top), X(fx + 0.1) - X(fx), Y(0.84) - Y(top), INK)
    }
  },
})

registerComponent('web-analytics', {
  category: 'observability',
  draw(s, box) {
    const { X, Y, h } = area(box, 1.3)
    s.line(X(0), Y(0.97), X(1), Y(0.97), { ...NONE, weight: 1.2 })
    for (const [fx, top] of [[0.06, 0.56], [0.28, 0.32], [0.5, 0.42], [0.72, 0.03]]) {
      s.rect(X(fx), Y(top), X(fx + 0.17) - X(fx), Y(0.97) - Y(top))
    }
    // Arrow cursor over the bars: the one blue accent.
    const tx = X(0.56)
    const ty = Y(0.4)
    const c = h * 0.48
    const cur = [[0, 0], [0, 1], [0.25, 0.78], [0.42, 1.1], [0.55, 1.04], [0.38, 0.72], [0.7, 0.72]]
    s.polygon(cur.map(([fx, fy]) => ({ x: tx + fx * c, y: ty + fy * c })), { tone: 'blue', fill: 'ink', weight: 0.8 })
  },
})

/** Stack trace card with an outlined bug: the bug is the one red accent. */
registerComponent('error-tracker', {
  category: 'observability',
  draw(s, box) {
    const { x, y, w, h, X, Y } = area(box, 1.35)
    s.roundRect(x, y, w, h, cardRadius(w, h))
    for (const [fy, x0, x1] of [[0.22, 0.1, 0.56], [0.4, 0.18, 0.5], [0.58, 0.18, 0.46], [0.76, 0.1, 0.52]]) {
      s.line(X(x0), Y(fy), X(x1), Y(fy), { ...NONE, weight: 0.9 })
    }
    const red = { tone: 'red', fill: 'none', weight: 1.2 } as const
    const cx = X(0.76)
    s.ellipse(cx, Y(0.56), w * 0.2, h * 0.44, red)
    s.circle(cx, Y(0.27), h * 0.16, red)
    for (const [fy, dy] of [[0.44, -0.08], [0.56, 0], [0.68, 0.08]]) {
      s.line(cx - w * 0.1, Y(fy), cx - w * 0.17, Y(fy + dy), red)
      s.line(cx + w * 0.1, Y(fy), cx + w * 0.17, Y(fy + dy), red)
    }
  },
})

/** Stopwatch: external checks on a schedule; the green tick is the accent. */
registerComponent('uptime-monitor', {
  category: 'observability',
  draw(s, box) {
    const { X, Y, w, h } = area(box, 0.9)
    const cx = X(0.5)
    const cy = Y(0.58)
    s.roundRect(X(0.42), Y(0), X(0.58) - X(0.42), Y(0.1) - Y(0), 2)
    s.line(cx, Y(0.1), cx, Y(0.16), { ...NONE, weight: 1.2 })
    s.circle(cx, cy, w * 0.98)
    for (const deg of [0, 90, 180, 270]) {
      const a = (deg * Math.PI) / 180
      const r0 = w * 0.4
      const r1 = w * 0.46
      s.line(cx + r0 * Math.cos(a), cy + r0 * Math.sin(a), cx + r1 * Math.cos(a), cy + r1 * Math.sin(a), { ...NONE, weight: 0.9 })
    }
    s.polyline(
      [{ x: X(0.3), y: Y(0.6) }, { x: X(0.44), y: Y(0.74) }, { x: X(0.72), y: Y(0.44) }],
      { tone: 'green', fill: 'none', weight: 2 },
    )
    s.circle(cx, cy, h * 0.05, INK)
  },
})

/** A trace: the spans of one request, each starting inside its parent; one of them is the slow one. */
registerComponent('tracing', {
  category: 'observability',
  draw(s, box) {
    const { x, y, w, h, X, Y } = area(box, 1.4)
    s.roundRect(x, y, w, h, cardRadius(w, h))
    // Thick strokes, not filled bars: ink fills turn light in the dark theme and get noisy when dashed.
    const spans: [number, number, number, boolean][] = [
      [0.2, 0.12, 0.88, false], [0.4, 0.22, 0.5, false], [0.6, 0.38, 0.82, true], [0.8, 0.62, 0.78, false],
    ]
    for (const [fy, x0, x1, slow] of spans) {
      s.line(X(x0), Y(fy), X(x1), Y(fy), slow ? { tone: 'teal', fill: 'none', weight: 3 } : { ...NONE, weight: 3 })
    }
  },
})

/** A target with the arrow in its middle: the objective, and where the service is against it. */
registerComponent('slo', {
  category: 'observability',
  draw(s, box) {
    const { X, Y, w, h } = area(box, 1.12)
    const d = Math.min(w * 0.84, h * 0.92)
    const cx = X(0) + d / 2
    const cy = Y(1) - d / 2
    s.circle(cx, cy, d)
    s.circle(cx, cy, d * 0.62, { ...NONE, weight: 0.9 })
    s.circle(cx, cy, d * 0.26, { tone: 'teal', fill: 'ink', weight: 0.5 })
    const tx = X(0.97)
    const ty = Y(0.05)
    s.line(tx, ty, cx, cy, { ...NONE, weight: 1.5 })
    const k = d * 0.13
    s.line(tx, ty, tx - k, ty - k * 0.15, { ...NONE, weight: 1.1 })
    s.line(tx, ty, tx + k * 0.15, ty + k, { ...NONE, weight: 1.1 })
  },
})

/** The person who gets paged: a figure with a ringing bell. */
registerComponent('on-call', {
  category: 'observability',
  draw(s, box) {
    const { X, Y, w, h } = area(box, 1.1)
    s.person(X(0), Y(0), w * 0.62, h)
    const bx = X(0.52)
    const by = Y(0.42)
    const bw = X(1) - bx
    const bh = Y(1) - by
    const BX = (f: number) => bx + f * bw
    const BY = (f: number) => by + f * bh
    s.circle(BX(0.5), BY(0.9), bh * 0.2, { tone: 'amber', fill: 'ink', weight: 0.5 })
    s.path(
      `M${BX(0.08)} ${BY(0.8)} C${BX(0.2)} ${BY(0.7)} ${BX(0.2)} ${BY(0.56)} ${BX(0.2)} ${BY(0.42)} ` +
        `C${BX(0.2)} ${BY(0.16)} ${BX(0.36)} ${BY(0.04)} ${BX(0.5)} ${BY(0.04)} ` +
        `C${BX(0.64)} ${BY(0.04)} ${BX(0.8)} ${BY(0.16)} ${BX(0.8)} ${BY(0.42)} ` +
        `C${BX(0.8)} ${BY(0.56)} ${BX(0.8)} ${BY(0.7)} ${BX(0.92)} ${BY(0.8)} Z`,
    )
  },
})

/** A public page of services, each with its green light. */
registerComponent('status-page', {
  category: 'observability',
  draw(s, box) {
    const { x, y, w, h } = area(box, 1.35)
    const c = windowChrome(s, x, y, w, h)
    for (const f of [0.24, 0.5, 0.76]) {
      const cy = c.y + c.h * f
      s.line(c.x + c.w * 0.1, cy, c.x + c.w * (f === 0.5 ? 0.48 : 0.62), cy, { ...NONE, weight: 0.9 })
      s.circle(c.x + c.w * 0.84, cy, c.h * 0.17, { tone: 'green', fill: 'ink', weight: 0.5 })
    }
  },
})
