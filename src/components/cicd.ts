import type { Point } from '../render/geometry'
import type { Paint, Sketch } from '../render/sketch'
import {
  area, type Area, INK, laptopShape, magnifier, NONE, PAD, promptGlyph, terminalWindow, windowChrome,
} from './motifs'
import { registerComponent } from './registry'

/** `</>` glyph centered at cx,cy, `size` px tall. */
function codeGlyph(s: Sketch, cx: number, cy: number, size: number, o?: Paint): void {
  const p = { ...NONE, ...o }
  const hh = size / 2
  s.polyline([{ x: cx - hh * 0.4, y: cy - hh }, { x: cx - hh * 1.1, y: cy }, { x: cx - hh * 0.4, y: cy + hh }], p)
  s.line(cx + hh * 0.22, cy - hh, cx - hh * 0.22, cy + hh, p)
  s.polyline([{ x: cx + hh * 0.4, y: cy - hh }, { x: cx + hh * 1.1, y: cy }, { x: cx + hh * 0.4, y: cy + hh }], p)
}

/**
 * Cardboard package in oblique view: the front and top faces take the body paint, the side face is
 * hachure (3D side) and the parcel tape is the one amber accent; x,y = top-left of its box.
 */
function pkg(s: Sketch, x: number, y: number, w: number, h: number): void {
  const X = (f: number) => x + f * w
  const Y = (f: number) => y + f * h
  const P = (fx: number, fy: number): Point => ({ x: X(fx), y: Y(fy) })
  s.polygon([P(0, 0.32), P(0.66, 0.32), P(0.66, 1), P(0, 1)])
  s.polygon([P(0, 0.32), P(0.34, 0), P(1, 0), P(0.66, 0.32)])
  s.polygon([P(0.66, 0.32), P(1, 0), P(1, 0.68), P(0.66, 1)], { fill: 'hachure' })
  // Tape: a thin strip across the top face and down the front.
  s.polygon(
    [P(0.48, 0.16), P(0.6, 0.16), P(0.4, 0.32), P(0.4, 0.56), P(0.28, 0.56), P(0.28, 0.32)],
    { tone: 'amber', fill: 'ink', weight: 0.5 },
  )
}

/** Shipping container drawn like A's `container` (rails and ribs); x,y = top-left. */
function crate(s: Sketch, x: number, y: number, w: number, h: number, ribs: number): void {
  s.rect(x, y, w, h)
  const rail = h * 0.16
  let d = `M${x} ${y + rail} H${x + w} M${x} ${y + h - rail} H${x + w} `
  for (let i = 1; i < ribs; i++) d += `M${x + (w * i) / ribs} ${y + rail} V${y + h - rail} `
  s.path(d.trim(), { ...NONE, weight: 0.8 })
}

/** Orange ink for the head commit; a thin outline so the status stroke does not swallow the dot. */
const HEAD: Paint = { tone: 'orange', fill: 'ink', weight: 0.5 }

/**
 * A commit dot of the git family: `body` = status-tinted disc, `anchor` = neutral ink,
 * `head` = the single orange ink accent (tip / merge commit).
 */
function commit(s: Sketch, x: number, y: number, d: number, kind: 'body' | 'anchor' | 'head'): void {
  s.circle(x, y, d, kind === 'body' ? undefined : kind === 'anchor' ? INK : HEAD)
}

/** The scanner magnifier shared by sast / dast / sca: lens ≈ 46% of the height, bottom right. */
function scanLens(s: Sketch, a: Area): void {
  magnifier(s, a.X(0.68), a.Y(0.6), a.h * 0.23)
}

/**
 * Git branch glyph of the git family (also inside gitops-controller): a vertical trunk from
 * (tx, top) to (tx, bottom) and one branch curving off it up to the tip commit at (bx, by). The
 * trunk commits are `trunk` (status-tinted `body` or neutral `anchor` ink); the tip is the one
 * orange accent.
 */
function branchGlyph(
  s: Sketch, tx: number, top: number, bottom: number, bx: number, by: number, d: number,
  trunk: ['body' | 'anchor', 'body' | 'anchor'],
): void {
  const line = { ...NONE, weight: 1.3 }
  const join = bottom - (bottom - top) * 0.25
  s.line(tx, top, tx, bottom, line)
  s.path(`M${bx} ${by} C${bx} ${by + (join - by) * 0.75} ${tx + (bx - tx) * 0.1} ${join - (join - by) * 0.3} ${tx} ${join}`, line)
  commit(s, tx, top, d, trunk[0])
  commit(s, tx, bottom, d, trunk[1])
  commit(s, bx, by, d, 'head')
}

/** Repository: a neutral book (status-tinted cover, spine) carrying the branch glyph. */
registerComponent('git-repo', {
  category: 'cicd',
  draw(s, box) {
    const { x, y, w, h, X, Y } = area(box, 0.82)
    s.roundRect(x, y, w, h, Math.min(w, h) * 0.08)
    s.line(X(0.2), Y(0), X(0.2), Y(1), { ...NONE, weight: 1 })
    s.line(X(0.2), Y(0.88), X(1), Y(0.88), { ...NONE, weight: 0.8 })
    branchGlyph(s, X(0.42), Y(0.15), Y(0.74), X(0.78), Y(0.3), w * 0.16, ['anchor', 'anchor'])
  },
})

registerComponent('pull-request', {
  category: 'cicd',
  draw(s, box) {
    const { X, Y, w, h } = area(box, 1.5)
    const d = Math.min(w, h) * 0.26
    const line = { ...NONE, weight: 1.3 }
    s.line(X(0.1), Y(0.84), X(0.9), Y(0.84), line)
    s.path(
      `M${X(0.1)} ${Y(0.16)} H${X(0.34)} C${X(0.5)} ${Y(0.16)} ${X(0.48)} ${Y(0.84)} ${X(0.66)} ${Y(0.84)}`,
      line,
    )
    commit(s, X(0.1), Y(0.16), d, 'body')
    commit(s, X(0.1), Y(0.84), d, 'anchor')
    commit(s, X(0.9), Y(0.84), d, 'head')
    s.text(X(0.76), Y(0.34), 'PR', { size: Math.min(16, h * 0.34) })
  },
})

registerComponent('ci-pipeline', {
  category: 'cicd',
  draw(s, box) {
    const { x, y, w, h } = area(box, 2.5)
    const t = h * 0.38
    const gap = w * 0.035
    const cw = (w + 2 * t - 2 * gap) / 3
    for (let i = 0; i < 3; i++) {
      const x0 = x + i * (cw - t + gap)
      s.polygon([
        { x: x0, y }, { x: x0 + cw - t, y }, { x: x0 + cw, y: y + h / 2 },
        { x: x0 + cw - t, y: y + h }, { x: x0, y: y + h }, { x: x0 + (i === 0 ? 0 : t), y: y + h / 2 },
      ])
    }
  },
})

registerComponent('runner', {
  category: 'cicd',
  draw(s, box) {
    const { x, y, w, h } = area(box, 1.3)
    const c = windowChrome(s, x, y, w, h)
    s.gear(c.x + c.w / 2, c.y + c.h / 2, c.h * 0.38)
  },
})

registerComponent('build-artifact', {
  category: 'cicd',
  draw(s, box) {
    const { x, y, w, h } = area(box, 1.15)
    pkg(s, x, y, w, h)
  },
})

registerComponent('container-registry', {
  category: 'cicd',
  draw(s, box) {
    const { X, Y } = area(box, 1.5)
    // A stack of three of A's containers: two on the bottom row, one on top.
    for (const [left, top] of [[0, 0.53], [0.52, 0.53], [0.26, 0]]) {
      crate(s, X(left), Y(top), X(left + 0.48) - X(left), Y(top + 0.47) - Y(top), 3)
    }
  },
})

registerComponent('gitops-controller', {
  category: 'cicd',
  draw(s, box) {
    const { X, Y, w } = area(box, 1)
    const cx = X(0.5)
    const cy = Y(0.5)
    const r = w * 0.47
    const at = (deg: number): Point => {
      const a = (deg * Math.PI) / 180
      return { x: cx + r * Math.cos(a), y: cy + r * Math.sin(a) }
    }
    const sync = { ...NONE, weight: 2 }
    const head = (deg: number) => {
      // Clockwise tangent at `deg`, then two wings swept back from the tip.
      const a = (deg * Math.PI) / 180
      const tip = at(deg)
      const dir = Math.atan2(Math.cos(a), -Math.sin(a))
      const size = w * 0.15
      const wing = (k: number) => ({
        x: tip.x - size * Math.cos(dir + k * 0.55), y: tip.y - size * Math.sin(dir + k * 0.55),
      })
      s.polyline([wing(1), tip, wing(-1)], sync)
    }
    // Arcs on the left and right, heads at the bottom-right and top-left; the gaps top and bottom
    // leave room for the branch glyph.
    for (const [a0, a1] of [[-60, 62], [120, 242]]) {
      const p0 = at(a0)
      const p1 = at(a1)
      s.path(`M${p0.x} ${p0.y} A${r} ${r} 0 0 1 ${p1.x} ${p1.y}`, sync)
      head(a1)
    }
    // Git branch glyph in the middle, about half the box.
    branchGlyph(s, X(0.42), Y(0.24), Y(0.76), X(0.64), Y(0.34), w * 0.16, ['body', 'anchor'])
  },
})

registerComponent('image-builder', {
  category: 'cicd',
  draw(s, box) {
    const { X, Y, P, w, h } = area(box, 1.3)
    crate(s, X(0), Y(0.4), X(0.7) - X(0), Y(1) - Y(0.4), 4)
    // Hammer resting diagonally across the container's top-right corner.
    const a = P(0.44, 0.86)
    const b = P(0.8, 0.22)
    s.line(a.x, a.y, b.x, b.y, { ...NONE, weight: 2.6 })
    const len = Math.hypot(b.x - a.x, b.y - a.y)
    const ux = (b.x - a.x) / len
    const uy = (b.y - a.y) / len
    const hl = Math.min(w, h) * 0.25 // half head length (across the handle)
    const ht = Math.min(w, h) * 0.1 // half head thickness (along the handle)
    const c = (along: number, across: number): Point => ({
      x: b.x + ux * along - uy * across, y: b.y + uy * along + ux * across,
    })
    s.polygon([c(-ht, -hl), c(ht, -hl * 0.8), c(ht, hl), c(-ht, hl)])
  },
})

registerComponent('test-suite', {
  category: 'cicd',
  draw(s, box) {
    const { X, Y, w, h } = area(box, 0.85)
    s.roundRect(X(0), Y(0.08), w, Y(1) - Y(0.08), Math.min(w, h) * 0.08)
    s.roundRect(X(0.3), Y(0), X(0.7) - X(0.3), Y(0.17) - Y(0), Math.min(w, h) * 0.04)
    for (const fy of [0.38, 0.6, 0.82]) {
      s.polyline([{ x: X(0.12), y: Y(fy) }, { x: X(0.21), y: Y(fy + 0.06) }, { x: X(0.36), y: Y(fy - 0.07) }],
        { tone: 'green', fill: 'none', weight: 1.3 })
      s.line(X(0.46), Y(fy), X(fy === 0.6 ? 0.74 : 0.86), Y(fy), { ...NONE, weight: 0.9 })
    }
  },
})

registerComponent('cli', {
  category: 'cicd',
  draw(s, box) {
    const { x, y, w, h } = area(box, 1.6, PAD, 0.9)
    s.roundRect(x, y, w, h, Math.min(w, h) * 0.2)
    const g = h * 0.26
    promptGlyph(s, x + w * 0.2, y + h / 2 - g * 0.7, g, { weight: 1.5 })
  },
})

registerComponent('terminal', {
  category: 'cicd',
  draw(s, box) {
    const { x, y, w, h } = area(box, 1.4)
    terminalWindow(s, x, y, w, h)
  },
})

registerComponent('sast', {
  category: 'cicd',
  draw(s, box) {
    const a = area(box, 1.2)
    const { X, Y, h } = a
    s.doc(X(0), Y(0), X(0.66) - X(0), h)
    codeGlyph(s, X(0.3), Y(0.36), h * 0.26, { weight: 1.2 })
    scanLens(s, a)
  },
})

registerComponent('dast', {
  category: 'cicd',
  draw(s, box) {
    const a = area(box, 1.2)
    const { X, Y, h } = a
    const cx = X(0.36)
    const cy = Y(0.42)
    const d = h * 0.84
    s.circle(cx, cy, d)
    s.ellipse(cx, cy, d * 0.42, d, NONE)
    s.line(cx - d / 2, cy, cx + d / 2, cy, NONE)
    scanLens(s, a)
  },
})

registerComponent('sca', {
  category: 'cicd',
  draw(s, box) {
    const a = area(box, 1.2)
    const { X, Y, h } = a
    pkg(s, X(0), Y(0), X(0.66) - X(0), h * 0.78)
    scanLens(s, a)
  },
})

registerComponent('sbom', {
  category: 'cicd',
  draw(s, box) {
    const { X, Y, h } = area(box, 0.95)
    s.doc(X(0), Y(0), X(0.72) - X(0), h)
    for (const [fy, end] of [[0.22, 0.56], [0.4, 0.52], [0.58, 0.4]]) {
      s.circle(X(0.13), Y(fy), h * 0.07, INK)
      s.line(X(0.22), Y(fy), X(end), Y(fy), { ...NONE, weight: 0.9 })
    }
    pkg(s, X(0.48), Y(0.54), X(1) - X(0.48), h * 0.46)
  },
})

registerComponent('signer', {
  category: 'cicd',
  draw(s, box) {
    const { X, Y, P, w, h } = area(box, 1.2)
    // Seal: scalloped disc (status-tinted body), an inner ring and a check mark.
    const cx = X(0.3)
    const cy = Y(0.64)
    const r = h * 0.34
    const pts: Point[] = []
    for (let i = 0; i < 20; i++) {
      const a = (i * Math.PI) / 10
      const rr = i % 2 ? r * 0.86 : r
      pts.push({ x: cx + rr * Math.cos(a), y: cy + rr * Math.sin(a) })
    }
    s.polygon(pts)
    s.circle(cx, cy, r * 1.2, NONE)
    const k = r * 0.32
    s.polyline(
      [{ x: cx - k, y: cy }, { x: cx - k * 0.2, y: cy + k * 0.8 }, { x: cx + k * 1.1, y: cy - k * 0.8 }],
      { tone: 'green', fill: 'none', weight: 1.5 },
    )
    // Pen, nib down-left, laid diagonally above the seal.
    const tip = P(0.58, 0.68)
    const end = P(0.97, 0.03)
    const len = Math.hypot(end.x - tip.x, end.y - tip.y)
    const ux = (end.x - tip.x) / len
    const uy = (end.y - tip.y) / len
    const bw = Math.min(w, h) * 0.09
    const c = (along: number, across: number): Point => ({
      x: tip.x + ux * along - uy * across, y: tip.y + uy * along + ux * across,
    })
    const nib = len * 0.26
    s.polygon([tip, c(nib, -bw), c(len, -bw), c(len, bw), c(nib, bw)])
    s.line(c(nib, -bw).x, c(nib, -bw).y, c(nib, bw).x, c(nib, bw).y, NONE)
    s.line(tip.x, tip.y, c(nib * 0.6, 0).x, c(nib * 0.6, 0).y, { ...NONE, weight: 0.8 })
  },
})

registerComponent('developer', {
  category: 'cicd',
  draw(s, box) {
    const { X, Y, w, h } = area(box, 1.2)
    // A's person (≈60% of the height) sitting behind A's laptop.
    s.person(X(0.27), Y(0), w * 0.46, h * 0.62)
    const screen = laptopShape(s, X(0), Y(0.42), w, Y(1) - Y(0.42))
    codeGlyph(s, screen.x + screen.w / 2, screen.y + screen.h / 2, screen.h * 0.6)
  },
})

/** Playbook: a YAML page of indented tasks with a red play mark (config management run). */
registerComponent('ansible', {
  category: 'cicd',
  draw(s, box) {
    const { X, Y, w, h, P } = area(box, 0.85)
    s.doc(X(0), Y(0), w, h)
    for (const [fy, x0, x1] of [[0.2, 0.14, 0.56], [0.34, 0.26, 0.74], [0.48, 0.26, 0.66], [0.62, 0.14, 0.5]]) {
      s.line(X(x0), Y(fy), X(x1), Y(fy), { ...NONE, weight: 0.9 })
    }
    s.polygon([P(0.52, 0.7), P(0.84, 0.82), P(0.52, 0.94)], { tone: 'red', fill: 'ink', weight: 0.5 })
  },
})

/** Code on the left, the infrastructure it creates on the right. */
registerComponent('iac', {
  category: 'cicd',
  draw(s, box) {
    const { X, Y, h } = area(box, 1.45)
    s.doc(X(0), Y(0), X(0.42) - X(0), h)
    codeGlyph(s, X(0.2), Y(0.58), h * 0.26, { weight: 1.2 })
    s.arrow(X(0.46), Y(0.5), X(0.6), Y(0.5), NONE)
    const bw = X(0.18) - X(0)
    const bh = h * 0.36
    s.rect(X(0.72), Y(0.12), bw, bh)
    s.rect(X(0.62), Y(0.56), bw, bh)
    s.rect(X(0.82), Y(0.56), bw, bh)
  },
})

/** A packaged chart: a page of manifests with a ship's wheel on it. */
registerComponent('helm-chart', {
  category: 'cicd',
  draw(s, box) {
    const { X, Y, w, h } = area(box, 1.05)
    s.doc(X(0), Y(0), X(0.72) - X(0), h)
    s.line(X(0.12), Y(0.2), X(0.4), Y(0.2), { ...NONE, weight: 0.9 })
    s.line(X(0.12), Y(0.34), X(0.3), Y(0.34), { ...NONE, weight: 0.9 })
    const cx = X(0.63)
    const cy = Y(0.65)
    const r = Math.min(w, h) * 0.27
    s.circle(cx, cy, r * 1.7)
    let spokes = ''
    for (let i = 0; i < 8; i++) {
      const a = (i * Math.PI) / 4
      spokes += `M${cx + r * 0.3 * Math.cos(a)} ${cy + r * 0.3 * Math.sin(a)} L${cx + r * 1.2 * Math.cos(a)} ${cy + r * 1.2 * Math.sin(a)} `
    }
    s.path(spokes.trim(), NONE)
    s.circle(cx, cy, r * 0.56, { tone: 'blue', fill: 'ink', weight: 0.5 })
  },
})

/** A switch that is on, with the flag it raises. */
registerComponent('feature-flag', {
  category: 'cicd',
  draw(s, box) {
    const { X, Y, P, w, h } = area(box, 1.5)
    const ph = h * 0.48
    const py = Y(1) - ph
    s.line(X(0.22), py, X(0.22), Y(0), { ...NONE, weight: 1.3 })
    s.polygon([P(0.22, 0), P(0.62, 0.13), P(0.22, 0.3)])
    s.roundRect(X(0), py, w, ph, ph / 2)
    s.line(X(0.14), py + ph / 2, X(0.4), py + ph / 2, { ...NONE, weight: 0.9 })
    s.circle(X(1) - ph / 2, py + ph / 2, ph * 0.72, { tone: 'teal', fill: 'ink', weight: 0.5 })
  },
})

/** The scanner family (sast, dast, sca) looking at a key left in a file. */
registerComponent('secret-scanner', {
  category: 'cicd',
  draw(s, box) {
    const a = area(box, 1.2)
    const { X, Y, h } = a
    s.doc(X(0), Y(0), X(0.66) - X(0), h)
    const kh = h * 0.2
    s.key(X(0.08), Y(0.3), X(0.5) - X(0.08), kh)
    s.circle(X(0.08) + kh * 0.4, Y(0.3) + kh / 2, kh * 0.36, { tone: 'amber', fill: 'ink', weight: 0.5 })
    scanLens(s, a)
  },
})

/** A version tag; the orange eyelet is the commit it points at. */
registerComponent('release', {
  category: 'cicd',
  draw(s, box) {
    const { X, Y, P, h } = area(box, 1.5)
    s.polygon([P(0, 0.5), P(0.3, 0), P(1, 0), P(1, 1), P(0.3, 1)])
    s.circle(X(0.26), Y(0.5), h * 0.2, HEAD)
    s.line(X(0.48), Y(0.36), X(0.86), Y(0.36), { ...NONE, weight: 1.3 })
    s.line(X(0.48), Y(0.64), X(0.72), Y(0.64), { ...NONE, weight: 0.9 })
  },
})
