import type { EdgeDef, GroupDef, NodeDef, Scene, Side } from '../model/types'

export interface Point { x: number; y: number }
export interface Rect { x: number; y: number; w: number; h: number }

export const NODE_PAD = 0.2
export const GROUP_PAD = 16
export const GROUP_LABEL = 22
export const SCENE_MARGIN = 40

export const cellOf = (scene: Scene): number => scene.grid?.cell ?? 140

export function nodeRect(n: NodeDef, cell: number): Rect {
  const pad = NODE_PAD * cell
  const [sw, sh] = n.size ?? [1, 1]
  return { x: n.at[0] * cell + pad, y: n.at[1] * cell + pad, w: sw * cell - 2 * pad, h: sh * cell - 2 * pad }
}

export const center = (r: Rect): Point => ({ x: r.x + r.w / 2, y: r.y + r.h / 2 })

/** Side of `from` facing `to` (dominant axis of the delta; ties go horizontal). */
export function anchorSide(from: Rect, to: Point): Side {
  const c = center(from)
  const dx = to.x - c.x
  const dy = to.y - c.y
  if (Math.abs(dx) >= Math.abs(dy)) return dx >= 0 ? 'right' : 'left'
  return dy >= 0 ? 'bottom' : 'top'
}

export function anchorPoint(r: Rect, s: Side): Point {
  const c = center(r)
  switch (s) {
    case 'top': return { x: c.x, y: r.y }
    case 'bottom': return { x: c.x, y: r.y + r.h }
    case 'left': return { x: r.x, y: c.y }
    case 'right': return { x: r.x + r.w, y: c.y }
  }
}

export function edgePoints(e: EdgeDef, rects: Record<string, Rect>, cell: number): Point[] {
  const fr = rects[e.from]
  const tr = rects[e.to]
  const fc = center(fr)
  const tc = center(tr)
  const via: Point[] = (e.via ?? []).map(([c, r]) => ({ x: (c + 0.5) * cell, y: (r + 0.5) * cell }))

  if (e.bend && via.length === 0) {
    const horizontalFirst = e.bend === 'h'
    const fromSide = e.fromSide ?? (horizontalFirst
      ? (tc.x >= fc.x ? 'right' : 'left')
      : (tc.y >= fc.y ? 'bottom' : 'top'))
    const toSide = e.toSide ?? (horizontalFirst
      ? (fc.y >= tc.y ? 'bottom' : 'top')
      : (fc.x >= tc.x ? 'right' : 'left'))
    const start = anchorPoint(fr, fromSide)
    const end = anchorPoint(tr, toSide)
    const elbow = horizontalFirst ? { x: end.x, y: start.y } : { x: start.x, y: end.y }
    return [start, elbow, end]
  }

  const firstTarget = via[0] ?? tc
  const lastSource = via[via.length - 1] ?? fc
  const start = anchorPoint(fr, e.fromSide ?? anchorSide(fr, firstTarget))
  const end = anchorPoint(tr, e.toSide ?? anchorSide(tr, lastSource))
  return [start, ...via, end]
}

const union = (a: Rect, b: Rect): Rect => {
  const x = Math.min(a.x, b.x)
  const y = Math.min(a.y, b.y)
  return { x, y, w: Math.max(a.x + a.w, b.x + b.w) - x, h: Math.max(a.y + a.h, b.y + b.h) - y }
}

export function groupBounds(
  groups: Record<string, GroupDef>,
  rects: Record<string, Rect>,
): Record<string, Rect> {
  const out: Record<string, Rect> = {}
  const visiting = new Set<string>()
  const walk = (id: string): Rect | undefined => {
    if (Object.hasOwn(out, id)) return out[id]
    const g = Object.hasOwn(groups, id) ? groups[id] : undefined
    if (!g || visiting.has(id)) return undefined
    visiting.add(id)
    const parts: Rect[] = []
    for (const n of g.nodes ?? []) if (Object.hasOwn(rects, n)) parts.push(rects[n])
    for (const c of g.groups ?? []) {
      const r = walk(c)
      if (r) parts.push(r)
    }
    visiting.delete(id)
    if (parts.length === 0) return undefined
    const u = parts.reduce(union)
    const r = {
      x: u.x - GROUP_PAD, y: u.y - GROUP_PAD - GROUP_LABEL,
      w: u.w + 2 * GROUP_PAD, h: u.h + 2 * GROUP_PAD + GROUP_LABEL,
    }
    out[id] = r
    return r
  }
  for (const id of Object.keys(groups)) walk(id)
  return out
}

export function sceneBounds(scene: Scene): Rect {
  const cell = cellOf(scene)
  const rects: Record<string, Rect> = {}
  for (const [id, n] of Object.entries(scene.nodes)) rects[id] = nodeRect(n, cell)
  const all = [...Object.values(rects), ...Object.values(groupBounds(scene.groups ?? {}, rects))]
  const u = all.length ? all.reduce(union) : { x: 0, y: 0, w: 0, h: 0 }
  return { x: u.x - SCENE_MARGIN, y: u.y - SCENE_MARGIN, w: u.w + 2 * SCENE_MARGIN, h: u.h + 2 * SCENE_MARGIN }
}

export function polylineLength(p: Point[]): number {
  let len = 0
  for (let i = 1; i < p.length; i++) len += Math.hypot(p[i].x - p[i - 1].x, p[i].y - p[i - 1].y)
  return len
}

export function pointAt(p: Point[], t: number): Point {
  const total = polylineLength(p)
  if (p.length < 2 || total === 0) return { ...p[0] }
  const target = Math.min(1, Math.max(0, t)) * total
  let acc = 0
  for (let i = 1; i < p.length; i++) {
    const seg = Math.hypot(p[i].x - p[i - 1].x, p[i].y - p[i - 1].y)
    if (acc + seg >= target && seg > 0) {
      const f = (target - acc) / seg
      return { x: p[i - 1].x + (p[i].x - p[i - 1].x) * f, y: p[i - 1].y + (p[i].y - p[i - 1].y) * f }
    }
    acc += seg
  }
  return { ...p[p.length - 1] }
}

/** The largest `aspect` (w / h) rect centered in a `w × h` box at the origin, capped at `max` of each side. */
export function fitAspect(box: { w: number; h: number }, aspect: number, max = 1): Rect {
  let w = box.w * max
  let h = w / aspect
  if (h > box.h * max) { h = box.h * max; w = h * aspect }
  return { x: (box.w - w) / 2, y: (box.h - h) / 2, w, h }
}

/** How far above (or left of) a focus rect a zone's label may start and still be kept in view. */
const LABEL_REACH = 2 * (GROUP_PAD + GROUP_LABEL)
/** Where a zone label starts, from the zone's left edge (stage.ts draws it there). */
const LABEL_X = 8

/**
 * A focus rect grown upward to keep the label of each zone whose top border runs just above it
 * (labels sit on that border, so a tight focus on the zone's contents cuts them in half).
 */
export function withZoneLabels(r: Rect, zones: Rect[]): Rect {
  let top = r.y
  for (const z of zones) {
    const lx = z.x + LABEL_X
    const near = z.y < r.y && z.y >= r.y - LABEL_REACH && lx >= r.x - LABEL_REACH && lx <= r.x + r.w
    if (near) top = Math.min(top, z.y - GROUP_LABEL / 2)
  }
  return { ...r, y: top, h: r.h + (r.y - top) }
}
