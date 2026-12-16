import type { Point } from '../render/geometry'
import type { Sketch } from '../render/sketch'
import { area, INK, NONE, PAD, phoneBody, terminalWindow } from './motifs'
import { registerComponent } from './registry'

registerComponent('secrets-vault', {
  category: 'security',
  draw(s, box) {
    const { X, Y, w, h } = area(box, 1.05)
    const m = Math.min(w, h)
    s.rect(X(0.1), Y(0.86), X(0.24) - X(0.1), Y(1) - Y(0.86))
    s.rect(X(0.76), Y(0.86), X(0.9) - X(0.76), Y(1) - Y(0.86))
    s.roundRect(X(0), Y(0), w, Y(0.9) - Y(0), m * 0.08)
    s.roundRect(X(0.09), Y(0.09), X(0.91) - X(0.09), Y(0.81) - Y(0.09), m * 0.05, NONE)
    for (const fy of [0.24, 0.66]) s.line(X(0.04), Y(fy), X(0.04), Y(fy + 0.1), { ...NONE, weight: 2 })
    // Combination dial with handle spokes; the hub is the one violet accent.
    const cx = X(0.55)
    const cy = Y(0.45)
    const d = m * 0.46
    s.circle(cx, cy, d)
    for (let i = 0; i < 4; i++) {
      const a = Math.PI / 4 + (i * Math.PI) / 2
      s.line(cx + Math.cos(a) * d * 0.14, cy + Math.sin(a) * d * 0.14, cx + Math.cos(a) * d * 0.42, cy + Math.sin(a) * d * 0.42, NONE)
    }
    s.circle(cx, cy, d * 0.26, { tone: 'violet', fill: 'ink', weight: 0.5 })
  },
})

registerComponent('policy-engine', {
  category: 'security',
  draw(s, box) {
    const { X, Y, P } = area(box, 1.3)
    s.line(X(0.5), Y(0.12), X(0.5), Y(0.9), { ...NONE, weight: 1.3 })
    s.polygon([P(0.32, 1), P(0.68, 1), P(0.6, 0.88), P(0.4, 0.88)])
    s.line(X(0.12), Y(0.18), X(0.88), Y(0.18), { ...NONE, weight: 1.3 })
    for (const c of [0.12, 0.88]) {
      s.polyline([P(c - 0.11, 0.62), P(c, 0.18), P(c + 0.11, 0.62)], { ...NONE, weight: 0.8 })
      s.path(`M${X(c - 0.12)} ${Y(0.62)} Q${X(c)} ${Y(0.84)} ${X(c + 0.12)} ${Y(0.62)} Z`)
    }
    s.circle(X(0.5), Y(0.12), Y(0.14) - Y(0), { tone: 'violet', fill: 'ink', weight: 0.5 })
  },
})

registerComponent('identity-provider', {
  category: 'security',
  draw(s, box) {
    const { X, Y, w, h } = area(box, 1.45)
    const m = Math.min(w, h)
    s.roundRect(X(0), Y(0.12), w, Y(1) - Y(0.12), m * 0.1)
    s.roundRect(X(0.4), Y(0), X(0.6) - X(0.4), Y(0.22) - Y(0), m * 0.05)
    s.line(X(0.45), Y(0.11), X(0.55), Y(0.11), NONE)
    s.rect(X(0.08), Y(0.34), X(0.4) - X(0.08), Y(0.88) - Y(0.34), NONE)
    s.person(X(0.13), Y(0.4), X(0.35) - X(0.13), Y(0.88) - Y(0.4), { tone: 'blue', fill: 'ink' })
    for (const [fy, end] of [[0.46, 0.9], [0.62, 0.84], [0.78, 0.72]]) {
      s.line(X(0.5), Y(fy), X(end), Y(fy), { ...NONE, weight: fy === 0.46 ? 1.3 : 0.9 })
    }
  },
})

registerComponent('certificate', {
  category: 'security',
  draw(s, box) {
    const { X, Y, P, w, h } = area(box, 1.35)
    s.doc(X(0), Y(0), w, Y(0.86) - Y(0))
    s.line(X(0.12), Y(0.22), X(0.6), Y(0.22), { ...NONE, weight: 1.3 })
    s.line(X(0.12), Y(0.4), X(0.82), Y(0.4), { ...NONE, weight: 0.9 })
    s.line(X(0.12), Y(0.56), X(0.5), Y(0.56), { ...NONE, weight: 0.9 })
    // Rosette with two ribbon tails over the bottom-right corner; its core is the amber accent.
    const cx = X(0.75)
    const cy = Y(0.64)
    const d = Math.min(w, h) * 0.42
    s.polygon([P(0.66, 0.66), P(0.74, 0.7), P(0.7, 1), P(0.65, 0.93), P(0.6, 0.98)])
    s.polygon([P(0.84, 0.66), P(0.76, 0.7), P(0.8, 1), P(0.85, 0.93), P(0.9, 0.98)])
    s.circle(cx, cy, d)
    s.circle(cx, cy, d * 0.5, { tone: 'amber', fill: 'ink', weight: 0.5 })
  },
})

registerComponent('key', {
  category: 'security',
  draw(s, box) {
    const { x, y, w, h } = area(box, 2.4)
    const cy = y + h / 2
    const d = h
    const P = (fx: number, dy: number): Point => ({ x: x + fx * w, y: cy + dy * h })
    // Blade with two teeth as one solid body, then the bow over its root.
    s.polygon([
      P(0.3, -0.12), P(1, -0.12), P(1, 0.44), P(0.9, 0.44), P(0.9, 0.12), P(0.84, 0.12), P(0.84, 0.34),
      P(0.74, 0.34), P(0.74, 0.12), P(0.3, 0.12),
    ])
    s.circle(x + d / 2, cy, d)
    s.circle(x + d * 0.42, cy, d * 0.36, { tone: 'amber', fill: 'ink', weight: 0.5 })
  },
})

registerComponent('attacker', {
  category: 'security',
  draw(s, box) {
    const { X, Y, P } = area(box, 0.8)
    // Broad rounded shoulders, proportioned like s.person.
    s.path(
      `M${X(0)} ${Y(1)} V${Y(0.88)} Q${X(0)} ${Y(0.6)} ${X(0.5)} ${Y(0.6)} ` +
        `Q${X(1)} ${Y(0.6)} ${X(1)} ${Y(0.88)} V${Y(1)} Z`,
    )
    // Hood: broad flanks rising to a peak at the crown, draping over the shoulders.
    s.path(
      `M${X(0.5)} ${Y(0.02)} C${X(0.68)} ${Y(0.08)} ${X(0.9)} ${Y(0.24)} ${X(0.9)} ${Y(0.48)} ` +
        `C${X(0.9)} ${Y(0.62)} ${X(0.84)} ${Y(0.72)} ${X(0.8)} ${Y(0.76)} L${X(0.2)} ${Y(0.76)} ` +
        `C${X(0.16)} ${Y(0.72)} ${X(0.1)} ${Y(0.62)} ${X(0.1)} ${Y(0.48)} ` +
        `C${X(0.1)} ${Y(0.24)} ${X(0.32)} ${Y(0.08)} ${X(0.5)} ${Y(0.02)} Z`,
    )
    // Faceless opening: shaded with hachure (solid ink would turn light in the dark theme).
    s.path(
      `M${X(0.5)} ${Y(0.22)} C${X(0.66)} ${Y(0.26)} ${X(0.72)} ${Y(0.4)} ${X(0.72)} ${Y(0.5)} ` +
        `C${X(0.72)} ${Y(0.64)} ${X(0.62)} ${Y(0.74)} ${X(0.5)} ${Y(0.74)} ` +
        `C${X(0.38)} ${Y(0.74)} ${X(0.28)} ${Y(0.64)} ${X(0.28)} ${Y(0.5)} ` +
        `C${X(0.28)} ${Y(0.4)} ${X(0.34)} ${Y(0.26)} ${X(0.5)} ${Y(0.22)} Z`,
      { fill: 'hachure', weight: 0.9 },
    )
    // Two narrow eye slits, slanted inward: the one red accent.
    const eye = { tone: 'red', fill: 'ink', weight: 0.35 } as const
    s.polygon([P(0.33, 0.44), P(0.47, 0.49), P(0.46, 0.55), P(0.34, 0.5)], eye)
    s.polygon([P(0.67, 0.44), P(0.53, 0.49), P(0.54, 0.55), P(0.66, 0.5)], eye)
  },
})

registerComponent('approval-gate', {
  category: 'security',
  draw(s, box, node) {
    const { X, Y, h } = area(box, 1.6)
    s.line(X(0), Y(1), X(0.24), Y(1), { ...NONE, weight: 1.3 })
    s.rect(X(0.06), Y(0.3), X(0.18) - X(0.06), Y(1) - Y(0.3))
    s.rect(X(0.12), Y(0.42), X(1) - X(0.12), Y(0.56) - Y(0.42))
    for (const fx of [0.3, 0.5, 0.7, 0.9]) s.line(X(fx), Y(0.56), X(fx + 0.06), Y(0.42), { ...NONE, weight: 1.6 })
    s.circle(X(0.12), Y(0.49), h * 0.08, INK)
    // The approval mark is its own sub-sketch so the variant never reseeds the gate.
    const rejected = node.variant === 'rejected'
    const tone = rejected ? 'red' : 'green'
    const m = s.sub('mark')
    const cx = X(0.66)
    const cy = Y(0.18)
    const d = h * 0.36
    m.circle(cx, cy, d, { tone })
    const k = d * 0.22
    if (rejected) {
      m.line(cx - k, cy - k, cx + k, cy + k, { tone, fill: 'none', weight: 1.4 })
      m.line(cx + k, cy - k, cx - k, cy + k, { tone, fill: 'none', weight: 1.4 })
    } else {
      m.polyline(
        [{ x: cx - 1.1 * k, y: cy }, { x: cx - 0.25 * k, y: cy + 0.85 * k }, { x: cx + 1.2 * k, y: cy - 0.9 * k }],
        { tone, fill: 'none', weight: 1.4 },
      )
    }
  },
})

registerComponent('budget-meter', {
  category: 'security',
  draw(s, box) {
    const { X, Y, w } = area(box, 1.75)
    const cx = X(0.5)
    const cy = Y(0.94)
    const r = w * 0.48
    // Two quarter arcs: a single half-circle arc becomes one cubic whose control points overshoot.
    s.path(`M${cx - r} ${cy} A${r} ${r} 0 0 1 ${cx} ${cy - r} A${r} ${r} 0 0 1 ${cx + r} ${cy} Z`)
    const at = (deg: number, rr: number): Point => {
      const a = (deg * Math.PI) / 180
      return { x: cx + rr * Math.cos(a), y: cy + rr * Math.sin(a) }
    }
    const z0 = at(-34, r * 0.8)
    const z1 = at(-6, r * 0.8)
    s.path(`M${z0.x} ${z0.y} A${r * 0.8} ${r * 0.8} 0 0 1 ${z1.x} ${z1.y}`, { tone: 'red', fill: 'none', weight: 2.4 })
    for (const deg of [-160, -125, -90, -55]) {
      const a = at(deg, r * 0.88)
      const b = at(deg, r * 0.72)
      s.line(a.x, a.y, b.x, b.y, { ...NONE, weight: 0.9 })
    }
    const tip = at(-48, r * 0.7)
    s.line(cx, cy, tip.x, tip.y, { ...NONE, weight: 1.8 })
    s.circle(cx, cy, r * 0.16, INK)
  },
})

/** Hourglass throttle: requests (blue grains) trickle one at a time through the neck. */
registerComponent('rate-limiter', {
  category: 'security',
  draw(s, box) {
    const { X, Y, w, h } = area(box, 0.74)
    s.path(
      `M${X(0.12)} ${Y(0.1)} C${X(0.12)} ${Y(0.34)} ${X(0.42)} ${Y(0.4)} ${X(0.44)} ${Y(0.5)} ` +
        `C${X(0.42)} ${Y(0.6)} ${X(0.12)} ${Y(0.66)} ${X(0.12)} ${Y(0.9)} H${X(0.88)} ` +
        `C${X(0.88)} ${Y(0.66)} ${X(0.58)} ${Y(0.6)} ${X(0.56)} ${Y(0.5)} ` +
        `C${X(0.58)} ${Y(0.4)} ${X(0.88)} ${Y(0.34)} ${X(0.88)} ${Y(0.1)} Z`,
    )
    const cap = Math.min(w, h) * 0.06
    s.roundRect(X(0), Y(0), w, Y(0.1) - Y(0), cap)
    s.roundRect(X(0), Y(0.9), w, Y(1) - Y(0.9), cap)
    const sand = { tone: 'blue', fill: 'ink', weight: 0.5 } as const
    s.polygon([{ x: X(0.3), y: Y(0.34) }, { x: X(0.7), y: Y(0.34) }, { x: X(0.5), y: Y(0.46) }], sand)
    s.circle(X(0.5), Y(0.6), h * 0.04, sand)
    s.circle(X(0.5), Y(0.7), h * 0.04, sand)
    s.polygon([{ x: X(0.2), y: Y(0.88) }, { x: X(0.8), y: Y(0.88) }, { x: X(0.5), y: Y(0.78) }], sand)
  },
})

registerComponent('lock', {
  category: 'security',
  draw(s, box) {
    // 95%: the rough shackle arc overshoots its box by a few px.
    const { x, y, w, h } = area(box, 0.8, PAD, 0.95)
    s.lock(x, y, w, h)
  },
})

registerComponent('mfa', {
  category: 'security',
  draw(s, box) {
    const { X, Y, w, h } = area(box, 0.8)
    // A's phone with a one-time code on screen, plus a verified badge.
    const sc = phoneBody(s, X(0), Y(0), w * 0.64, h)
    const dy = sc.y + sc.h * 0.36
    for (const f of [0.2, 0.5, 0.8]) s.circle(sc.x + sc.w * f, dy, sc.w * 0.17, INK)
    const cx = X(0.76)
    const cy = Y(0.76)
    const d = h * 0.38
    s.circle(cx, cy, d, { tone: 'green' })
    const k = d * 0.22
    s.polyline(
      [{ x: cx - 1.1 * k, y: cy }, { x: cx - 0.25 * k, y: cy + 0.85 * k }, { x: cx + 1.2 * k, y: cy - 0.9 * k }],
      { tone: 'green', fill: 'none', weight: 1.4 },
    )
  },
})

registerComponent('audit-log', {
  category: 'security',
  draw(s, box) {
    const { X, Y, w } = area(box, 0.95)
    s.rect(X(0.1), Y(0.1), X(0.8) - X(0.1), Y(0.88) - Y(0.1))
    s.roundRect(X(0.03), Y(0.02), X(0.87) - X(0.03), Y(0.15) - Y(0.02), w)
    s.roundRect(X(0.03), Y(0.84), X(0.87) - X(0.03), Y(0.97) - Y(0.84), w)
    for (const [fy, end] of [[0.3, 0.7], [0.44, 0.66], [0.58, 0.48]]) {
      s.line(X(0.2), Y(fy), X(end), Y(fy), { ...NONE, weight: 0.9 })
    }
    // Stamp: status-tinted disc with a red ink core (the one accent).
    const d = w * 0.38
    s.circle(X(0.76), Y(0.7), d)
    s.circle(X(0.76), Y(0.7), d * 0.48, { tone: 'red', fill: 'ink', weight: 0.5 })
  },
})

registerComponent('runtime-sensor', {
  category: 'security',
  draw(s, box) {
    const { X, Y, P, h } = area(box, 1.5)
    s.path(
      `M${X(0.04)} ${Y(0.4)} Q${X(0.5)} ${Y(-0.12)} ${X(0.96)} ${Y(0.4)} ` +
        `Q${X(0.5)} ${Y(0.92)} ${X(0.04)} ${Y(0.4)} Z`,
    )
    s.circle(X(0.5), Y(0.4), h * 0.42)
    s.circle(X(0.5), Y(0.4), h * 0.18, { tone: 'violet', fill: 'ink', weight: 0.5 })
    s.polyline(
      [P(0, 0.88), P(0.32, 0.88), P(0.4, 0.74), P(0.5, 1), P(0.58, 0.8), P(0.64, 0.88), P(1, 0.88)],
      { ...NONE, weight: 1.3 },
    )
  },
})

registerComponent('ssh-gate', {
  category: 'security',
  draw(s, box) {
    const { X, Y, w, h } = area(box, 1.4)
    terminalWindow(s, X(0), Y(0), w * 0.86, h * 0.86)
    s.lock(X(0.64), Y(0.4), X(1) - X(0.64), Y(1) - Y(0.4))
  },
})

/** A key drawn like the `key` component: neutral body, amber eye; x,y = top-left of its box. */
function keyMark(s: Sketch, x: number, y: number, w: number, h: number): void {
  s.key(x, y, w, h)
  const d = Math.min(h, w * 0.4)
  s.circle(x + d * 0.4, y + h / 2, d * 0.36, { tone: 'amber', fill: 'ink', weight: 0.5 })
}

/** A pass with a key on it and a clock on its corner: it opens something, for a while. */
registerComponent('token', {
  category: 'security',
  draw(s, box) {
    const { X, Y, w, h } = area(box, 1.5)
    // The pass: a pill with a key on it.
    s.roundRect(X(0), Y(0.08), w * 0.88, h * 0.66, h * 0.33)
    s.key(X(0.13), Y(0.24), w * 0.5, h * 0.34, NONE)
    // The clock on its corner says it runs out; the hands are the one amber accent.
    const cx = X(0.79)
    const cy = Y(0.7)
    const d = Math.min(w, h) * 0.56
    s.circle(cx, cy, d)
    s.polyline([{ x: cx, y: cy - d * 0.3 }, { x: cx, y: cy }, { x: cx + d * 0.24, y: cy + d * 0.1 }], { ...NONE, tone: 'amber', weight: 1.4 })
  },
})

/** A shield with a crack through it. */
registerComponent('vulnerability', {
  category: 'security',
  draw(s, box) {
    const { x, y, w, h, P } = area(box, 0.86)
    s.shield(x, y, w, h)
    s.polyline(
      [P(0.54, 0.1), P(0.4, 0.32), P(0.6, 0.46), P(0.42, 0.68), P(0.5, 0.9)],
      { tone: 'red', fill: 'none', weight: 1.7 },
    )
  },
})

/** A person and the key that comes with the role. */
registerComponent('role', {
  category: 'security',
  draw(s, box) {
    const { X, Y, w, h } = area(box, 1.1)
    s.person(X(0), Y(0), w * 0.62, h)
    keyMark(s, X(0.4), Y(0.6), X(1) - X(0.4), h * 0.3)
  },
})

/** A sealed chip with pins: the key stays inside the case. */
registerComponent('hsm', {
  category: 'security',
  draw(s, box) {
    const { X, Y, w, h } = area(box, 1.3)
    let pins = ''
    for (const fy of [0.25, 0.5, 0.75]) pins += `M${X(0)} ${Y(fy)} H${X(0.12)} M${X(0.88)} ${Y(fy)} H${X(1)} `
    s.path(pins.trim(), { ...NONE, weight: 1.3 })
    const m = Math.min(w, h)
    s.roundRect(X(0.12), Y(0), X(0.88) - X(0.12), h, m * 0.1)
    s.roundRect(X(0.19), Y(0.1), X(0.81) - X(0.19), h * 0.8, m * 0.06, NONE)
    keyMark(s, X(0.28), Y(0.36), X(0.72) - X(0.28), h * 0.28)
  },
})

/** A bell jar over a bug: it runs, but it cannot get out. */
registerComponent('sandbox', {
  category: 'security',
  draw(s, box) {
    const { X, Y, w, h } = area(box, 1.05)
    s.circle(X(0.5), Y(0.07), h * 0.12)
    s.path(
      `M${X(0.1)} ${Y(0.88)} V${Y(0.48)} C${X(0.1)} ${Y(0.24)} ${X(0.3)} ${Y(0.12)} ${X(0.5)} ${Y(0.12)} ` +
        `C${X(0.7)} ${Y(0.12)} ${X(0.9)} ${Y(0.24)} ${X(0.9)} ${Y(0.48)} V${Y(0.88)} Z`,
    )
    s.roundRect(X(0), Y(0.88), w, Y(1) - Y(0.88), h * 0.04)
    const red = { tone: 'red', fill: 'none', weight: 1.2 } as const
    const cx = X(0.5)
    s.ellipse(cx, Y(0.62), w * 0.2, h * 0.3, red)
    s.circle(cx, Y(0.41), h * 0.13, red)
    for (const [fy, dy] of [[0.54, -0.06], [0.63, 0], [0.72, 0.06]]) {
      s.line(cx - w * 0.1, Y(fy), cx - w * 0.2, Y(fy + dy), red)
      s.line(cx + w * 0.1, Y(fy), cx + w * 0.2, Y(fy + dy), red)
    }
  },
})
