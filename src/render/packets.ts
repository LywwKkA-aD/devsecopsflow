import { buildTimeline, SEQUENCE_PAUSE, type Timeline } from '../model/timeline'
import type { Hop, ResolvedFlow } from '../model/types'
import { isTone } from '../model/validate'
import { FLOW_KINDS, type PacketShape } from './flowKinds'
import { pointAt, polylineLength, type Point } from './geometry'

/** Packet travel speed along a route, px/s. */
export const PACKET_SPEED = 240
/** Simultaneous moving packets per looping flow; further emissions are dropped. */
export const MAX_PACKETS_PER_FLOW = 12
/** Longest step one `tick` advances (tab-switch spikes), seconds. */
const MAX_DT = 0.25

const SVGNS = 'http://www.w3.org/2000/svg'
/**
 * Reduced-motion marker positions along a route (fractions), the n-th flow on the same edges
 * taking the n-th slot. They avoid the midpoint, where the edge label sits.
 */
export const MARKER_SLOTS = [0.3, 0.7, 0.18, 0.82, 0.42, 0.58]

export interface PlayCallbacks {
  onArrive?(f: ResolvedFlow): void
  onEnd?(): void
  /** With `repeat`: the schedule starts over (packets cleared, arrivals will fire again). */
  onRestart?(): void
  repeat?: boolean
}

interface Packet { el: SVGGElement; born: number }

const svgEl = <K extends keyof SVGElementTagNameMap>(doc: Document, tag: K, attrs: Record<string, string>) => {
  const e = doc.createElementNS(SVGNS, tag)
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v)
  return e
}

/** The packet glyph for a flow kind's shape, centered on the origin (also used by the legend). */
export function packetShape(doc: Document, shape: PacketShape): SVGElement {
  const cls = `packet-shape shape-${shape}`
  switch (shape) {
    case 'dot': return svgEl(doc, 'circle', { class: `${cls} pk-fill`, r: '6' })
    case 'ring': return svgEl(doc, 'circle', { class: `${cls} pk-line`, r: '6' })
    case 'square': return svgEl(doc, 'rect', { class: `${cls} pk-fill`, x: '-5', y: '-5', width: '10', height: '10' })
    case 'diamond': return svgEl(doc, 'polygon', { class: `${cls} pk-fill`, points: '0,-7 7,0 0,7 -7,0' })
    case 'cross': return svgEl(doc, 'path', { class: `${cls} pk-line`, d: 'M-5,-5L5,5M5,-5L-5,5' })
    case 'envelope': {
      const g = svgEl(doc, 'g', { class: cls })
      g.appendChild(svgEl(doc, 'rect', { class: 'pk-fill', x: '-7', y: '-5', width: '14', height: '10' }))
      g.appendChild(svgEl(doc, 'polyline', { class: 'pk-flap', points: '-7,-5 0,1 7,-5' }))
      return g
    }
  }
}

interface Run {
  flow: ResolvedFlow
  pts: Point[]
  travel: number
  /** Lifetime of one packet: travel, or there and back for bounce. */
  life: number
  start: number
  /** Infinite emission (looping flow without `count`). */
  endless: boolean
  total: number
  /** Emission slots used so far (dropped ones included). */
  emitted: number
  moving: Packet[]
  parked: Packet | null
  cross: SVGGElement | null
  arrived: boolean
}

/**
 * Animates the current step's flows as small shapes along their routes. The viewer owns the
 * rAF loop and drives `tick(dt)`; every `play()` / `stop()` drops all previous state.
 */
export class PacketPlayer {
  private readonly layer: SVGGElement
  private readonly route: (hops: Hop[]) => Point[]
  private readonly reducedMotion: boolean
  private runs: Run[] = []
  private cb: PlayCallbacks = {}
  private tl: Timeline | null = null
  private time = 0
  private ended = false
  private active = false
  /** Bumped by play/stop so a callback that replays aborts the rest of the current tick. */
  private gen = 0

  constructor(layer: SVGGElement, route: (hops: Hop[]) => Point[], opts: { reducedMotion?: boolean } = {}) {
    this.layer = layer
    this.route = route
    this.reducedMotion = opts.reducedMotion === true
  }

  get timeline(): Timeline | null {
    return this.tl
  }

  play(flows: ResolvedFlow[], cb: PlayCallbacks = {}): void {
    this.stop()
    const gen = this.gen
    const pts = new Map(flows.map((f) => [f.id, this.route(f.hops)]))
    const travelOf = (f: ResolvedFlow) => polylineLength(pts.get(f.id) ?? []) / PACKET_SPEED
    const tl = buildTimeline(flows, travelOf)
    this.tl = tl
    this.cb = cb
    this.runs = flows.map((f) => {
      const travel = travelOf(f)
      const endless = f.loop && f.count === null
      return {
        flow: f, pts: pts.get(f.id) ?? [], travel, life: f.bounce ? 2 * travel : travel,
        start: tl.start[f.id], endless, total: endless ? Infinity : (f.count ?? 1),
        emitted: 0, moving: [], parked: null, cross: null, arrived: false,
      }
    })

    if (this.reducedMotion) {
      // Markers on the same edges share it: each gets its own slot, in sequence order.
      const onEdge = new Map<string, number>()
      const order = [...this.runs].sort((a, b) => (a.flow.seqIndex ?? Infinity) - (b.flow.seqIndex ?? Infinity) || a.start - b.start)
      for (const r of order) {
        const key = r.flow.hops.map((h) => h.edgeId).sort().join(' ')
        const i = onEdge.get(key) ?? 0
        onEdge.set(key, i + 1)
        const slot = MARKER_SLOTS[i % MARKER_SLOTS.length]
        // Slots count from the edge's own start, so a reply running back does not land on the request.
        this.drawMarker(r, r.flow.hops[0]?.reversed ? 1 - slot : slot)
      }
      const byArrival = [...flows].sort((a, b) => tl.arrive[a.id] - tl.arrive[b.id])
      for (const f of byArrival) {
        cb.onArrive?.(f)
        if (this.gen !== gen) return
      }
      if (tl.end !== null) cb.onEnd?.()
      return
    }
    this.active = true
  }

  tick(dt: number): void {
    if (!this.active || !(dt > 0)) return
    this.time += Math.min(dt, MAX_DT)
    const tl = this.tl!

    if (this.ended && this.cb.repeat && tl.end !== null && this.time >= tl.end + SEQUENCE_PAUSE) {
      this.restart(this.time - (tl.end + SEQUENCE_PAUSE))
      const gen = this.gen
      this.cb.onRestart?.()
      if (this.gen !== gen) return
    }

    for (const r of this.runs) {
      this.emit(r)
      if (!this.advance(r)) return
    }

    if (!this.ended && tl.end !== null && this.time >= tl.end) {
      this.ended = true
      this.cb.onEnd?.()
    }
  }

  stop(): void {
    this.gen++
    this.active = false
    this.runs = []
    this.cb = {}
    this.tl = null
    this.time = 0
    this.ended = false
    this.layer.replaceChildren()
  }

  /**
   * Re-run the finite flows from `t` seconds in (their packets and marks cleared). Endless flows
   * keep flowing: their schedule is shifted with the clock, so their packets stay where they are.
   */
  private restart(t: number): void {
    const shift = this.time - t
    for (const r of this.runs) {
      if (r.endless) {
        r.start -= shift
        for (const p of r.moving) p.born -= shift
        continue
      }
      for (const p of r.moving) p.el.remove()
      r.parked?.el.remove()
      r.cross?.remove()
      r.emitted = 0
      r.moving = []
      r.parked = null
      r.cross = null
      r.arrived = false
    }
    this.time = t
    this.ended = false
  }

  /** Create every packet whose emission time has come; looping flows drop slots over the cap. */
  private emit(r: Run): void {
    const rate = r.flow.rate > 0 ? r.flow.rate : 1
    while (r.emitted < r.total) {
      const born = r.start + r.emitted / rate
      if (born > this.time) break
      r.emitted++
      const alive = r.moving.filter((p) => born - p.born < r.life).length
      if (r.endless && alive >= MAX_PACKETS_PER_FLOW) continue
      r.moving.push({ el: this.layer.appendChild(this.buildPacket(r.flow)), born })
    }
  }

  /** Move, retire and park packets; fires onArrive. Returns false if a callback replaced the play. */
  private advance(r: Run): boolean {
    const gen = this.gen
    const blocked = r.flow.kind === 'blocked'
    const keep: Packet[] = []
    for (const p of r.moving) {
      const age = this.time - p.born
      if (age >= r.travel && !r.arrived) {
        r.arrived = true
        this.cb.onArrive?.(r.flow)
        if (this.gen !== gen) return false
      }
      if (blocked && age >= r.travel) {
        this.park(r, p)
      } else if (age >= r.life) {
        p.el.remove()
      } else {
        const t = r.travel === 0 ? 1 : age < r.travel ? age / r.travel : 2 - age / r.travel
        this.place(p.el, r.pts, t)
        keep.push(p)
      }
    }
    r.moving = keep
    return true
  }

  /**
   * A blocked packet stays at the last node under a cross; a newer one replaces it. Its label
   * goes: the cross says "blocked", and a parked label would cover the target node's label.
   */
  private park(r: Run, p: Packet): void {
    this.place(p.el, r.pts, 1)
    p.el.querySelector('.packet-label')?.remove()
    r.parked?.el.remove()
    r.parked = p
    if (!r.cross) r.cross = this.crossAtEnd(r.pts)
  }

  /** The red ✕ a blocked flow leaves at the end of its route (null for an empty route). */
  private crossAtEnd(pts: Point[]): SVGGElement | null {
    if (pts.length === 0) return null
    const cross = this.el('g', { class: 'packet-cross' })
    cross.appendChild(this.el('path', { d: 'M-8,-8L8,8M8,-8L-8,8' }))
    this.place(cross, pts, 1)
    return this.layer.appendChild(cross)
  }

  private place(el: SVGGElement, pts: Point[], t: number): void {
    if (pts.length === 0) return
    const { x, y } = pointAt(pts, t)
    el.setAttribute('transform', `translate(${x} ${y})`)
  }

  private buildPacket(f: ResolvedFlow): SVGGElement {
    const cls = ['packet', `kind-${f.kind}`]
    if (f.color !== undefined && isTone(f.color)) cls.push(`tone-${f.color}`)
    const g = this.el('g', { class: cls.join(' ') })
    g.dataset.flow = f.id
    g.appendChild(packetShape(this.layer.ownerDocument, FLOW_KINDS[f.kind].shape))
    if (f.label !== undefined) {
      const text = this.el('text', { class: 'packet-label', x: '9', y: '-9' })
      text.textContent = f.label
      g.appendChild(text)
    }
    return g
  }

  /**
   * Reduced motion: one static arrow at `t` along the route in the kind's color, numbered with the
   * flow's seqIndex; a blocked flow also gets its ✕ at the target, as when animated.
   */
  private drawMarker(r: Run, t: number): void {
    const len = polylineLength(r.pts)
    if (r.pts.length === 0) return
    const mid = pointAt(r.pts, t)
    const d = len > 0 ? 1 / len : 0
    const a = pointAt(r.pts, t - d)
    const b = pointAt(r.pts, t + d)
    const angle = (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI
    const cls = ['seq-marker', `kind-${r.flow.kind}`]
    if (r.flow.color !== undefined && isTone(r.flow.color)) cls.push(`tone-${r.flow.color}`)
    const g = this.el('g', { class: cls.join(' '), transform: `translate(${mid.x} ${mid.y})` })
    g.dataset.flow = r.flow.id
    g.appendChild(this.el('path', { class: 'seq-arrow', d: 'M-14,0L14,0M6,-7L14,0L6,7', transform: `rotate(${angle})` }))
    if (r.flow.seqIndex !== undefined) {
      g.appendChild(this.el('circle', { class: 'seq-badge', cy: '-16', r: '9' }))
      const text = this.el('text', { class: 'seq-index', y: '-16' })
      text.textContent = String(r.flow.seqIndex)
      g.appendChild(text)
    }
    this.layer.appendChild(g)
    if (r.flow.kind === 'blocked') r.cross = this.crossAtEnd(r.pts)
  }

  private el<K extends keyof SVGElementTagNameMap>(tag: K, attrs: Record<string, string>): SVGElementTagNameMap[K] {
    return svgEl(this.layer.ownerDocument, tag, attrs)
  }
}
