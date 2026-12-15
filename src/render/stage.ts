import { getComponent, LABEL_BAND, type ShapeBox } from '../components/registry'
import type { EdgeDef, GroupDef, Hop, NodeDef, Scene, Snapshot } from '../model/types'
import {
  cellOf, edgePoints, groupBounds, nodeRect, pointAt, sceneBounds, type Point, type Rect,
} from './geometry'
import { Sketch, STROKE_WIDTH } from './sketch'
import {
  edgeLabelWidth, EDGE_LABEL_FONT, groupLabelLine, GROUP_FONT, LABEL_CHAR_W, nodeLabelFont, nodeLabelLines,
  nodeSublabelLine, SUBLABEL_FONT,
} from './labels'
import { buildTags, pill, PILL_H } from './tags'

export {
  EDGE_LABEL_FONT, GROUP_FONT, LABEL_CHAR_W, LABEL_FONT, LABEL_INSET, LABEL_LINES, SUBLABEL_FONT, TEXT_FONT, wrapLabel,
} from './labels'

const SVGNS = 'http://www.w3.org/2000/svg'

/** Extra band at the bottom of a node rect that has a sublabel, px (under the label band). */
export const SUBLABEL_BAND = 14
/** Gap between the sublabel and the rect bottom, where bottom edges start (rough ends wobble). */
const SUBLABEL_CLEARANCE = 3
export { PILL_FONT } from './tags'
/**
 * Typical Inter advance (em per char) for sizing a zone label's paper patch. Unlike wrapping this
 * may run short: the glyphs' own paper halo masks the border under the letters.
 */
const TYPICAL_CHAR_W = 0.52
const LINE_H = 1.0 // line height, em
const STACK_OFFSET = 6
const HEAD_LEN = 5 * STROKE_WIDTH
const HEAD_ANGLE = Math.PI / 6.5
/** Paint weight per edge `weight` (1..3). */
const EDGE_WEIGHT: Record<1 | 2 | 3, number> = { 1: 1, 2: 1.75, 3: 2.5 }

interface Item {
  g: SVGGElement
  rect?: Rect
  link?: string
  baseLabel: string
  /** A zone's label patch + text on its top border; tag rows keep clear of it. */
  labelRect?: Rect
  shownLabel?: string
  setLabel(text: string): void
  state?: string
}

/** A node's shape area: its rect minus the label band and, with a sublabel, the sublabel band. */
export const shapeBox = (n: NodeDef, r: Rect): ShapeBox =>
  ({ w: r.w, h: r.h - LABEL_BAND - (n.sublabel ? SUBLABEL_BAND : 0) })

/**
 * The scene as one SVG: every node, edge and group is drawn once (rough.js, seeded by its id)
 * and `apply(snapshot)` only toggles classes, label text and the tag pills.
 */
export class Stage {
  readonly svg: SVGSVGElement
  readonly packetLayer: SVGGElement
  readonly bounds: Rect

  private readonly doc: Document
  private readonly cell: number
  private readonly items = new Map<string, Item>()
  private readonly edgePts: Record<string, Point[]> = {}
  private readonly tagLayer: SVGGElement
  private tagRows = new Map<string, { key: string; el: SVGGElement }>()
  private readonly activate: ((id: string, link?: string) => void)[] = []
  private highlighted: string | null = null

  constructor(host: HTMLElement, scene: Scene) {
    this.doc = host.ownerDocument
    this.cell = cellOf(scene)
    this.bounds = sceneBounds(scene)
    this.svg = this.el('svg', { class: 'stage', role: 'group', 'aria-label': scene.title })
    const { x, y, w, h } = this.bounds
    this.svg.setAttribute('viewBox', `${x} ${y} ${w} ${h}`)
    const layer = (name: string) => this.svg.appendChild(this.el('g', { class: `layer ${name}` }))
    const groupLayer = layer('groups')
    const edgeLayer = layer('edges')
    const nodeLayer = layer('nodes')
    this.tagLayer = layer('tags')
    this.packetLayer = layer('packets')

    const rects: Record<string, Rect> = {}
    for (const [id, n] of Object.entries(scene.nodes)) rects[id] = nodeRect(n, this.cell)
    const groups = scene.groups ?? {}
    const gb = groupBounds(groups, rects)
    for (const id of byDepth(groups)) groupLayer.appendChild(this.buildGroup(id, groups[id], gb[id]))
    for (const [id, e] of Object.entries(scene.edges ?? {})) {
      this.edgePts[id] = edgePoints(e, rects, this.cell)
      edgeLayer.appendChild(this.buildEdge(id, e, this.edgePts[id]))
    }
    for (const [id, n] of Object.entries(scene.nodes)) nodeLayer.appendChild(this.buildNode(id, n, rects[id]))
    host.appendChild(this.svg)
  }

  /** The polyline a flow travels: edge points per hop (reversed hops reversed), joints deduplicated. */
  route(hops: Hop[]): Point[] {
    const out: Point[] = []
    for (const hop of hops) {
      const pts = this.edgePts[hop.edgeId] ?? []
      for (const p of hop.reversed ? [...pts].reverse() : pts) {
        const last = out[out.length - 1]
        if (!last || last.x !== p.x || last.y !== p.y) out.push({ ...p })
      }
    }
    return out
  }

  apply(snap: Snapshot, opts: { instant?: boolean } = {}): void {
    this.svg.classList.toggle('is-instant', opts.instant === true)
    for (const [id, it] of this.items) {
      const shown = snap.visible.has(id)
      it.g.classList.toggle('is-visible', shown)
      it.g.setAttribute('aria-hidden', String(!shown))
      if (it.link !== undefined) it.g.setAttribute('tabindex', shown ? '0' : '-1')
      // Object.hasOwn: ids like 'constructor' would otherwise hit Object.prototype members.
      const state = Object.hasOwn(snap.state, id) ? snap.state[id] : undefined
      if (it.state !== state) {
        if (it.state) it.g.classList.remove(`state-${it.state}`)
        if (state) it.g.classList.add(`state-${state}`)
        it.state = state
      }
      const label = Object.hasOwn(snap.labels, id) ? snap.labels[id] : it.baseLabel
      if (label !== it.shownLabel) {
        it.setLabel(label)
        it.shownLabel = label
      }
    }
    const zoneLabels: Rect[] = []
    for (const [id, it] of this.items) if (it.labelRect && snap.visible.has(id)) zoneLabels.push(it.labelRect)
    // A tag row is rebuilt only when its tags or the zone labels it avoids change: re-inserting
    // it would replay its fade-in, and the viewer re-applies on every packet arrival.
    const zoneKey = zoneLabels.map((r) => `${r.x},${r.y},${r.w}`).join(';')
    const rows = new Map<string, { key: string; el: SVGGElement }>()
    for (const [id, tags] of Object.entries(snap.tags)) {
      const rect = this.items.get(id)?.rect
      if (!rect || !snap.visible.has(id) || !tags.length) continue
      const key = `${zoneKey}|${JSON.stringify(tags)}`
      const old = this.tagRows.get(id)
      if (old?.key === key) {
        rows.set(id, old)
        this.tagRows.delete(id)
      } else {
        rows.set(id, { key, el: this.tagLayer.appendChild(buildTags(this.doc, id, tags, rect, zoneLabels)) })
      }
    }
    for (const stale of this.tagRows.values()) stale.el.remove()
    this.tagRows = rows
  }

  highlight(id: string | null): void {
    if (this.highlighted !== null) this.items.get(this.highlighted)?.g.classList.remove('is-highlight')
    this.highlighted = id
    if (id !== null) this.items.get(id)?.g.classList.add('is-highlight')
  }

  onActivate(cb: (id: string, link?: string) => void): void {
    this.activate.push(cb)
  }

  destroy(): void {
    this.activate.length = 0
    this.svg.remove()
  }

  // ---- builders -------------------------------------------------------------------------------

  private buildNode(id: string, n: NodeDef, r: Rect): SVGGElement {
    const def = getComponent(n.type)
    if (!def) throw new Error(`node "${id}": unknown component type "${n.type}"`)
    const g = this.el('g', { class: 'node', 'data-id': id })
    const title = g.appendChild(this.el('title'))
    const box = shapeBox(n, r)
    const stack = Math.round(n.stack ?? 1)
    if (stack > 1) {
      for (const k of [2, 1]) {
        const off = k * STACK_OFFSET
        const sg = g.appendChild(this.el('g', { class: 'stack-shadow', transform: `translate(${r.x + off} ${r.y - off})` }))
        def.draw(new Sketch(sg, `${id}/stack${k}`, { fill: 'solid' }), box, n)
      }
    }
    const shape = g.appendChild(this.el('g', { class: 'shape', transform: `translate(${r.x} ${r.y})` }))
    def.draw(new Sketch(shape, id, { fill: 'solid' }), box, n)

    const isText = n.type === 'text'
    const font = nodeLabelFont(n)
    const cx = r.x + r.w / 2
    const label = g.appendChild(this.el('text', {
      class: `sk-label node-label${isText ? ' is-text' : ''}`, x: String(cx), 'font-size': String(font),
      'text-anchor': 'middle', 'dominant-baseline': 'middle',
    }))
    let sub: SVGTextElement | undefined
    if (n.sublabel) {
      sub = g.appendChild(this.el('text', {
        class: 'sk-label node-sublabel', x: String(cx), 'font-size': String(SUBLABEL_FONT),
        'text-anchor': 'middle', 'dominant-baseline': 'middle',
      }))
      // Inside the rect, under the label: nothing is drawn below the rect, where edges attach.
      sub.setAttribute('y', String(r.y + r.h - SUBLABEL_BAND / 2 - SUBLABEL_CLEARANCE))
      sub.textContent = nodeSublabelLine(n, this.cell)
    }
    if (n.badge) {
      g.appendChild(pill(this.doc, r.x + r.w, r.y, n.badge, 'badge', 'middle'))
    }
    if (stack > 1) {
      g.appendChild(pill(this.doc, r.x + r.w, r.y + box.h - PILL_H / 2, `×${stack}`, 'stack-count', 'middle'))
    }

    const setLabel = (text: string) => {
      const lines = nodeLabelLines(n, this.cell, text)
      const lh = font * LINE_H
      const y0 = isText ? r.y + box.h / 2 - ((lines.length - 1) * lh) / 2 : r.y + box.h + LABEL_BAND / 2
      label.setAttribute('y', String(y0))
      label.replaceChildren(...lines.map((line, i) => {
        const t = this.el('tspan', { x: String(cx), y: String(y0 + i * lh) })
        t.textContent = line
        return t
      }))
      title.textContent = [text, n.sublabel].filter(Boolean).join('\n')
    }
    this.register(id, { g, rect: r, link: n.link, baseLabel: n.label ?? '', setLabel })
    return g
  }

  private buildEdge(id: string, e: EdgeDef, pts: Point[]): SVGGElement {
    const weight = e.weight ?? 1
    const style = e.style ?? 'solid'
    const g = this.el('g', { class: `edge edge-${style} w-${weight}`, 'data-id': id })
    const paint = { weight: EDGE_WEIGHT[weight] }
    new Sketch(g.appendChild(this.el('g', { class: 'edge-line' })), id).polyline(pts, paint)
    const dir = e.dir ?? 'forward'
    const head = (key: string, tip: Point, from: Point) => {
      const a = Math.atan2(tip.y - from.y, tip.x - from.x)
      const len = HEAD_LEN * paint.weight
      const wing = (s: number) => ({ x: tip.x - len * Math.cos(a + s * HEAD_ANGLE), y: tip.y - len * Math.sin(a + s * HEAD_ANGLE) })
      new Sketch(g.appendChild(this.el('g', { class: 'edge-head' })), `${id}/${key}`).polyline([wing(1), tip, wing(-1)], paint)
    }
    const n = pts.length
    if (n >= 2 && (dir === 'forward' || dir === 'both')) head('head-end', pts[n - 1], pts[n - 2])
    if (n >= 2 && (dir === 'back' || dir === 'both')) head('head-start', pts[0], pts[1])

    const mid = n ? pointAt(pts, 0.5) : { x: 0, y: 0 }
    let labelG: SVGGElement | undefined
    const setLabel = (text: string) => {
      labelG?.remove()
      labelG = undefined
      if (!text) return
      const w = edgeLabelWidth(text)
      const h = EDGE_LABEL_FONT + 4
      labelG = g.appendChild(this.el('g', { class: 'edge-label' }))
      labelG.appendChild(this.el('rect', {
        class: 'label-bg', x: String(mid.x - w / 2), y: String(mid.y - h / 2), width: String(w), height: String(h), rx: '4',
      }))
      const t = labelG.appendChild(this.el('text', {
        class: 'sk-label', x: String(mid.x), y: String(mid.y), 'font-size': String(EDGE_LABEL_FONT),
        'text-anchor': 'middle', 'dominant-baseline': 'middle',
      }))
      t.textContent = text
    }
    this.register(id, { g, baseLabel: e.label ?? '', setLabel })
    return g
  }

  private buildGroup(id: string, def: GroupDef, r: Rect | undefined): SVGGElement {
    const g = this.el('g', { class: `group group-${def.style ?? 'solid'}`, 'data-id': id })
    const title = g.appendChild(this.el('title'))
    let label: SVGTextElement | undefined
    let labelBg: SVGRectElement | undefined
    if (r) {
      const tone = def.tone ?? 'neutral'
      // A linked zone is clickable over its whole area, not only along the sketched border.
      if (def.link !== undefined) {
        g.appendChild(this.el('rect', {
          class: 'group-hit', x: String(r.x), y: String(r.y), width: String(r.w), height: String(r.h),
          fill: 'transparent', 'pointer-events': 'fill',
        }))
      }
      const s = new Sketch(g, id)
      s.rect(r.x, r.y, r.w, r.h, { tone, dashed: def.style === 'dashed', fill: def.hatch ? 'hachure' : 'none' })
      // On the top border like a fieldset legend, on a paper patch that interrupts the line; tag
      // rows of the zone's top-row nodes keep clear of it (see `labelRect`).
      labelBg = g.appendChild(this.el('rect', {
        class: 'label-bg group-label-bg', x: String(r.x + 8), y: String(r.y - GROUP_FONT / 2), height: String(GROUP_FONT), rx: '3',
      }))
      label = s.text(r.x + 12, r.y, '', { tone, size: GROUP_FONT, anchor: 'start' })
      label.classList.add('group-label')
    }
    const setLabel = (text: string) => {
      title.textContent = text
      if (!label || !r) return
      const shown = groupLabelLine(text, r.w)
      label.textContent = shown
      const patch = shown ? shown.length * TYPICAL_CHAR_W * GROUP_FONT + 8 : 0
      labelBg?.setAttribute('width', String(patch))
      // The glyphs may run past the patch, so the kept-clear rect uses the wider wrap estimate.
      const ink = shown ? shown.length * LABEL_CHAR_W * GROUP_FONT + 4 : 0
      it.labelRect = shown ? { x: r.x + 8, y: r.y - GROUP_FONT / 2, w: Math.max(patch, ink), h: GROUP_FONT } : undefined
    }
    const it: Item = { g, rect: r, link: def.link, baseLabel: def.label, setLabel }
    this.register(id, it)
    return g
  }

  private register(id: string, it: Item): void {
    this.items.set(id, it)
    it.setLabel(it.baseLabel)
    it.shownLabel = it.baseLabel
    if (it.link === undefined) return
    const link = it.link
    it.g.classList.add('has-link')
    it.g.setAttribute('tabindex', '0')
    it.g.setAttribute('role', 'link')
    const fire = () => { for (const cb of this.activate) cb(id, link) }
    it.g.addEventListener('click', fire)
    it.g.addEventListener('keydown', (ev) => {
      if (ev.key === 'Enter') {
        ev.preventDefault()
        fire()
      }
    })
  }

  private el<K extends keyof SVGElementTagNameMap>(tag: K, attrs: Record<string, string> = {}): SVGElementTagNameMap[K] {
    const e = this.doc.createElementNS(SVGNS, tag)
    for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v)
    return e
  }
}

/** Group ids ordered outer → inner (by nesting depth, stable within a depth). */
function byDepth(groups: Record<string, GroupDef>): string[] {
  const parent = new Map<string, string>()
  for (const [id, g] of Object.entries(groups)) for (const c of g.groups ?? []) if (!parent.has(c)) parent.set(c, id)
  const depth = (id: string): number => {
    let d = 0
    const seen = new Set([id])
    for (let p = parent.get(id); p !== undefined && !seen.has(p); p = parent.get(p)) {
      seen.add(p)
      d++
    }
    return d
  }
  const ids = Object.keys(groups)
  const ds = new Map(ids.map((id) => [id, depth(id)]))
  return ids.sort((a, b) => ds.get(a)! - ds.get(b)!)
}
