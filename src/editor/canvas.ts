/**
 * The editing surface: the real stage of the scene at the current step, with everything
 * selectable (elements hidden in this step are drawn faded), plus the overlay of selection,
 * handles and guides, and all pointer interaction.
 */
import { hasComponent } from '../components/registry'
import { resolveSteps } from '../model/resolve'
import type { GridPos, Scene } from '../model/types'
import { Camera } from '../render/camera'
import { cellOf, edgePoints, groupBounds, nodeRect, sceneBounds, type Point, type Rect } from '../render/geometry'
import { PacketPlayer } from '../render/packets'
import { Stage } from '../render/stage'
import { h } from '../ui/dom'
import { drawable } from './drawable'
import * as ops from './ops'
import type { Store } from './store'

const SVGNS = 'http://www.w3.org/2000/svg'
/** Pointer travel (px) before a press on an element becomes a drag. */
const DRAG_PX = 4
const MIN_SIZE = 0.4
/** Scene clock rate for packets, as in the viewer. */
const TIME_SCALE = 0.6

type Attrs = Record<string, string | number>
function svgEl<K extends keyof SVGElementTagNameMap>(tag: K, attrs: Attrs = {}): SVGElementTagNameMap[K] {
  const e = document.createElementNS(SVGNS, tag)
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, String(v))
  return e
}

/** A path being picked for a flow: the nodes so far, and where it may continue. */
export interface Picking { path: string[]; candidates: string[]; onPick(id: string): void }

export interface CanvasHost {
  /** A double click on an element: put the cursor into its label. */
  editLabel(id: string): void
}

interface Drag {
  kind: 'move' | 'resize' | 'connect' | 'via' | 'marquee'
  startClient: Point
  started: boolean
  move(e: PointerEvent): void
  end(e: PointerEvent, moved: boolean): void
}

export class Canvas {
  readonly el: HTMLElement
  showGrid = true
  playFlows = true

  private readonly svg: SVGSVGElement
  private readonly content: SVGGElement
  private readonly overlay: SVGGElement
  private readonly camera: Camera
  private stage: Stage | null = null
  private player: PacketPlayer | null = null
  private cell = 140
  private rects: Record<string, Rect> = {}
  private zones: Record<string, Rect> = {}
  private lines: Record<string, Point[]> = {}
  private drag: Drag | null = null
  private picking: Picking | null = null
  private toggling: ((id: string) => void) | null = null
  private problems = new Set<string>()
  private renderQueued = false
  private raf = 0
  private prev = 0
  private readonly off: (() => void)[] = []

  constructor(host: HTMLElement, private readonly store: Store, private readonly actions: CanvasHost) {
    this.el = host.appendChild(h('div', 'ed-canvas'))
    this.svg = svgEl('svg', { class: 'stage ed-stage', role: 'application', 'aria-label': 'Scene canvas' })
    const defs = this.svg.appendChild(svgEl('defs'))
    const pattern = defs.appendChild(svgEl('pattern', { id: 'ed-grid-pattern', patternUnits: 'userSpaceOnUse', width: 140, height: 140 }))
    pattern.appendChild(svgEl('path', { class: 'ed-grid-line', d: 'M140 0H0V140' }))
    this.svg.appendChild(svgEl('rect', { class: 'ed-grid', x: -50000, y: -50000, width: 100000, height: 100000, fill: 'url(#ed-grid-pattern)' }))
    this.content = this.svg.appendChild(svgEl('g', { class: 'ed-content' }))
    this.overlay = this.svg.appendChild(svgEl('g', { class: 'ed-overlay' }))
    this.el.appendChild(this.svg)

    this.camera = new Camera(this.svg, sceneBounds(store.scene), {
      dblclickFit: false,
      // Empty paper pans; anything with a handle or a hit area is the editor's to drag.
      canPan: (e) => e.button === 1 || (e.button === 0 && !e.shiftKey && !this.picking && this.hitOf(e.target) === null),
      // Handles keep their size on screen, so they are redrawn whenever the zoom changes.
      onChange: () => this.onZoom(),
    })

    const on = <K extends keyof SVGSVGElementEventMap>(type: K, fn: (e: SVGSVGElementEventMap[K]) => void, opts?: AddEventListenerOptions) => {
      this.svg.addEventListener(type, fn, opts)
      this.off.push(() => this.svg.removeEventListener(type, fn, opts))
    }
    on('pointerdown', (e) => this.onDown(e))
    on('dblclick', (e) => this.onDouble(e))
    const move = (e: PointerEvent) => this.onMove(e)
    const up = (e: PointerEvent) => this.onUp(e)
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
    window.addEventListener('pointercancel', up)
    this.off.push(() => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
      window.removeEventListener('pointercancel', up)
    })

    this.off.push(store.on((c) => {
      if (c.scene || c.step) this.queueRender()
      else if (c.selection) this.drawOverlay()
    }))
    this.render()
    this.loop()
  }

  destroy(): void {
    cancelAnimationFrame(this.raf)
    this.player?.stop()
    this.camera.destroy()
    for (const fn of this.off) fn()
    this.el.remove()
  }

  fit(): void {
    this.camera.fit()
    requestAnimationFrame(() => this.drawOverlay())
  }

  setGrid(on: boolean): void {
    this.showGrid = on
    this.svg.classList.toggle('no-grid', !on)
  }

  setPlay(on: boolean): void {
    this.playFlows = on
    this.restartPackets()
  }

  /** Ids (nodes, edges, zones) that have a validation error: outlined in red. */
  setProblems(ids: Set<string>): void {
    this.problems = ids
    this.drawOverlay()
  }

  /** Enter or leave path picking: clicks on candidate nodes go to `onPick` instead of selecting. */
  setPicking(p: Picking | null): void {
    this.picking = p
    this.svg.classList.toggle('is-picking', p !== null)
    this.drawOverlay()
  }

  /** Enter or leave click-to-toggle: a click on an element goes to `onToggle` instead of selecting it. */
  setToggling(onToggle: ((id: string) => void) | null): void {
    this.toggling = onToggle
    this.svg.classList.toggle('is-toggling', onToggle !== null)
    this.drawOverlay()
  }

  /** The grid position (top-left cell corner) under a client point, for placing a node there. */
  cellAt(clientX: number, clientY: number): GridPos {
    const p = this.camera.toScene(clientX, clientY)
    return [p.x / this.cell - 0.5, p.y / this.cell - 0.5]
  }

  /** The grid position at the middle of what is on screen. */
  centerCell(): GridPos {
    const r = this.svg.getBoundingClientRect()
    return this.cellAt(r.left + r.width / 2, r.top + r.height / 2)
  }

  contains(clientX: number, clientY: number): boolean {
    const r = this.svg.getBoundingClientRect()
    return clientX >= r.left && clientX <= r.right && clientY >= r.top && clientY <= r.bottom
  }

  // ---- drawing ---------------------------------------------------------------------------------------

  /** Scene units per screen pixel the overlay was last drawn for. */
  private zoomPx = 0

  private queueRender(): void {
    if (this.renderQueued) return
    this.renderQueued = true
    requestAnimationFrame(() => {
      this.renderQueued = false
      this.render()
    })
  }

  private render(): void {
    const scene = drawable(this.store.scene, hasComponent)
    this.cell = cellOf(scene)
    const pattern = this.svg.querySelector('#ed-grid-pattern')!
    pattern.setAttribute('width', String(this.cell))
    pattern.setAttribute('height', String(this.cell))
    pattern.firstElementChild!.setAttribute('d', `M${this.cell} 0H0V${this.cell}`)

    this.rects = {}
    for (const [id, n] of Object.entries(scene.nodes)) this.rects[id] = nodeRect(n, this.cell)
    this.zones = groupBounds(scene.groups ?? {}, this.rects)
    this.lines = {}
    for (const [id, e] of Object.entries(scene.edges ?? {})) this.lines[id] = edgePoints(e, this.rects, this.cell)

    let stage: Stage
    try {
      stage = new Stage(document.createElement('div'), scene)
    } catch (e) {
      // Nothing the editor does should get here; if it does, keep the last picture and say why.
      console.error('editor: the scene cannot be drawn', e)
      return
    }
    const snaps = resolveSteps(scene)
    const snap = snaps[Math.min(this.store.step, snaps.length - 1)]
    stage.apply(snap, { instant: true })
    this.stage = stage
    this.content.replaceChildren(...Array.from(stage.svg.childNodes))
    this.addHits(scene)
    this.camera.setContent(sceneBounds(scene))
    this.drawOverlay()
    if (!this.drag) this.restartPackets()
  }

  /** Transparent shapes that take the pointer: zone borders under the edges, edge lines under the nodes, node boxes on top. */
  private addHits(scene: Scene): void {
    const zoneHits = svgEl('g', { class: 'ed-hits' })
    for (const [id, r] of Object.entries(this.zones)) {
      zoneHits.appendChild(svgEl('rect', { class: 'ed-hit ed-hit-zone', 'data-hit': id, x: r.x, y: r.y, width: r.w, height: r.h, rx: 6 }))
      zoneHits.appendChild(svgEl('rect', { class: 'ed-hit ed-hit-zone-label', 'data-hit': id, x: r.x, y: r.y - 10, width: Math.min(r.w, 160), height: 20 }))
    }
    const edgeHits = svgEl('g', { class: 'ed-hits' })
    for (const [id, pts] of Object.entries(this.lines)) {
      edgeHits.appendChild(svgEl('polyline', { class: 'ed-hit ed-hit-edge', 'data-hit': id, points: pts.map((p) => `${p.x},${p.y}`).join(' ') }))
    }
    const nodeHits = svgEl('g', { class: 'ed-hits' })
    for (const id of Object.keys(scene.nodes)) {
      const r = this.rects[id]
      nodeHits.appendChild(svgEl('rect', { class: 'ed-hit ed-hit-node', 'data-hit': id, x: r.x - 4, y: r.y - 4, width: r.w + 8, height: r.h + 8, rx: 8 }))
    }
    this.content.insertBefore(zoneHits, this.content.querySelector('.layer.edges'))
    this.content.insertBefore(edgeHits, this.content.querySelector('.layer.nodes'))
    this.content.insertBefore(nodeHits, this.content.querySelector('.layer.tags'))
  }

  /** The view changed. A pan moves the overlay with the picture; a zoom changes what a screen pixel is. */
  private onZoom(): void {
    const px = this.camera.unitsPerPixel
    if (px === this.zoomPx) return
    this.zoomPx = px
    this.drawOverlay()
  }

  private drawOverlay(): void {
    const px = this.camera.unitsPerPixel
    const o = this.overlay
    // What a drag in progress draws (the line of a new arrow, the selection frame) stays through a redraw.
    o.replaceChildren(...o.querySelectorAll('.ed-rubber, .ed-marquee'))
    const scene = this.store.scene
    for (const id of this.problems) {
      const r = this.rects[id] ?? this.zones[id]
      if (r) o.appendChild(svgEl('rect', { class: 'ed-problem', x: r.x - 6, y: r.y - 6, width: r.w + 12, height: r.h + 12, rx: 10 }))
      else if (this.lines[id]) o.appendChild(svgEl('polyline', { class: 'ed-problem', points: this.lines[id].map((p) => `${p.x},${p.y}`).join(' ') }))
    }
    const sel = this.store.selection
    for (const id of sel) {
      const kind = ops.kindOf(scene, id)
      if (kind === 'node' && this.rects[id]) {
        const r = this.rects[id]
        o.appendChild(svgEl('rect', { class: 'ed-sel', x: r.x - 5, y: r.y - 5, width: r.w + 10, height: r.h + 10, rx: 9 }))
      } else if (kind === 'group' && this.zones[id]) {
        const r = this.zones[id]
        o.appendChild(svgEl('rect', { class: 'ed-sel ed-sel-zone', x: r.x - 3, y: r.y - 3, width: r.w + 6, height: r.h + 6, rx: 8 }))
      } else if (kind === 'edge' && this.lines[id]) {
        o.appendChild(svgEl('polyline', { class: 'ed-sel-edge', points: this.lines[id].map((p) => `${p.x},${p.y}`).join(' ') }))
      }
    }
    if (sel.length === 1 && !this.picking && !this.toggling) {
      const id = sel[0]
      const kind = ops.kindOf(scene, id)
      if (kind === 'node' && this.rects[id]) {
        const r = this.rects[id]
        const grip = o.appendChild(svgEl('rect', {
          class: 'ed-handle ed-handle-resize', 'data-handle': 'resize', x: r.x + r.w + 5 - 5 * px, y: r.y + r.h + 5 - 5 * px, width: 10 * px, height: 10 * px,
        }))
        grip.appendChild(svgEl('title')).textContent = 'Drag to resize'
        const cx = r.x + r.w + 5 + 17 * px
        const cy = r.y + r.h / 2
        const plug = o.appendChild(svgEl('g', { class: 'ed-handle ed-handle-connect', 'data-handle': 'connect' }))
        plug.appendChild(svgEl('circle', { cx, cy, r: 12 * px }))
        plug.appendChild(svgEl('path', { d: `M${cx - 6 * px} ${cy}H${cx + 6 * px}M${cx + 2 * px} ${cy - 4 * px}L${cx + 6 * px} ${cy}L${cx + 2 * px} ${cy + 4 * px}` }))
        plug.appendChild(svgEl('title')).textContent = 'Drag onto another block to connect them'
      } else if (kind === 'edge' && this.lines[id]) {
        const via = scene.edges?.[id]?.via ?? []
        via.forEach(([c, r], i) => {
          const dot = o.appendChild(svgEl('circle', {
            class: 'ed-handle ed-handle-via', 'data-handle': 'via', 'data-index': i, cx: (c + 0.5) * this.cell, cy: (r + 0.5) * this.cell, r: 6 * px,
          }))
          dot.appendChild(svgEl('title')).textContent = 'Drag to move, double-click to remove'
        })
      }
    }
    if (this.picking) {
      for (const id of this.picking.candidates) {
        const r = this.rects[id]
        if (r) o.appendChild(svgEl('rect', { class: 'ed-pick', x: r.x - 6, y: r.y - 6, width: r.w + 12, height: r.h + 12, rx: 10 }))
      }
      const pts = this.picking.path.map((id) => this.rects[id]).filter(Boolean).map((r) => `${r.x + r.w / 2},${r.y + r.h / 2}`)
      if (pts.length) o.appendChild(svgEl('polyline', { class: 'ed-pick-path', points: pts.join(' ') }))
      for (const id of this.picking.path) {
        const r = this.rects[id]
        if (r) o.appendChild(svgEl('rect', { class: 'ed-pick ed-picked', x: r.x - 6, y: r.y - 6, width: r.w + 12, height: r.h + 12, rx: 10 }))
      }
    }
  }

  // ---- packets ---------------------------------------------------------------------------------------

  private restartPackets(): void {
    this.player?.stop()
    this.player = null
    const stage = this.stage
    if (!stage || !this.playFlows) return
    const scene = drawable(this.store.scene, hasComponent)
    const snaps = resolveSteps(scene)
    const snap = snaps[Math.min(this.store.step, snaps.length - 1)]
    if (snap.flows.length === 0) return
    try {
      this.player = new PacketPlayer(stage.packetLayer, (hops) => stage.route(hops), { reducedMotion: matchMedia('(prefers-reduced-motion: reduce)').matches })
      this.player.play(snap.flows, { repeat: true })
    } catch {
      this.player = null // a flow timeline that cannot be built (cycle in "after"): the problems list says so
    }
  }

  private loop(): void {
    const frame = (now: number) => {
      this.raf = requestAnimationFrame(frame)
      const dt = this.prev ? ((now - this.prev) / 1000) * TIME_SCALE : 0
      this.prev = now
      if (!document.hidden) this.player?.tick(Math.min(dt, 0.1))
    }
    this.raf = requestAnimationFrame(frame)
  }

  // ---- pointer ---------------------------------------------------------------------------------------

  private hitOf(target: EventTarget | null): { id?: string; handle?: string; index?: number } | null {
    const el = target instanceof Element ? target : null
    const handle = el?.closest<SVGElement>('[data-handle]')
    if (handle) return { handle: handle.dataset.handle, index: Number(handle.dataset.index ?? -1) }
    const hit = el?.closest<SVGElement>('[data-hit]')
    return hit ? { id: hit.dataset.hit } : null
  }

  private snapStep(e: { shiftKey: boolean; altKey: boolean }): number {
    return e.altKey ? 0.01 : e.shiftKey ? 0.5 : 0.1
  }

  private onDown(e: PointerEvent): void {
    if (e.button !== 0) return
    // Presses here are handled without the browser's default, so a focused field would keep the
    // keyboard; blurring it also commits what was typed before the selection changes.
    const focused = document.activeElement
    if (focused instanceof HTMLElement && focused !== document.body) focused.blur()
    const hit = this.hitOf(e.target)
    const store = this.store
    if (this.picking) {
      if (hit?.id && this.picking.candidates.includes(hit.id)) this.picking.onPick(hit.id)
      e.preventDefault()
      return
    }
    if (this.toggling) {
      if (hit?.id) {
        this.toggling(hit.id)
        e.preventDefault()
      }
      return
    }
    const start = { x: e.clientX, y: e.clientY }
    if (hit?.handle) {
      e.preventDefault()
      const id = store.selection[0]
      if (hit.handle === 'resize') this.drag = this.resizeDrag(id, start)
      else if (hit.handle === 'connect') this.drag = this.connectDrag(id, start)
      else if (hit.handle === 'via') this.drag = this.viaDrag(id, hit.index ?? 0, start)
      return
    }
    if (hit?.id) {
      e.preventDefault()
      const id = hit.id
      const already = store.selection.includes(id)
      if (e.shiftKey) store.select(already ? store.selection.filter((x) => x !== id) : [...store.selection, id])
      else if (!already) store.select([id])
      if (!e.shiftKey || !already) this.drag = this.moveDrag(id, start)
      return
    }
    if (e.shiftKey) {
      e.preventDefault()
      this.drag = this.marqueeDrag(start)
      return
    }
    // Empty paper: the camera pans. A press that does not move clears the selection.
    this.drag = { kind: 'marquee', startClient: start, started: false, move: () => {}, end: (_, moved) => { if (!moved) store.select([]) } }
  }

  private onMove(e: PointerEvent): void {
    const d = this.drag
    if (!d) return
    if (!d.started) {
      if (Math.hypot(e.clientX - d.startClient.x, e.clientY - d.startClient.y) < DRAG_PX) return
      d.started = true
      this.svg.classList.add('is-dragging')
    }
    d.move(e)
  }

  private onUp(e: PointerEvent): void {
    const d = this.drag
    if (!d) return
    this.drag = null
    this.svg.classList.remove('is-dragging')
    d.end(e, d.started)
    this.restartPackets()
  }

  /** Grid offset of the pointer from where the drag began. */
  private cells(d: { startClient: Point }, e: PointerEvent): { dx: number; dy: number } {
    const k = this.camera.unitsPerPixel / this.cell
    return { dx: (e.clientX - d.startClient.x) * k, dy: (e.clientY - d.startClient.y) * k }
  }

  private moveDrag(id: string, startClient: Point): Drag {
    const store = this.store
    const base = store.scene
    // What moves: the selected nodes, and the nodes of selected zones.
    const picked = store.selection.includes(id) ? store.selection : [id]
    const ids = [...new Set(picked.flatMap((x) => (ops.kindOf(base, x) === 'group' ? ops.groupMembers(base, x) : ops.kindOf(base, x) === 'node' ? [x] : [])))]
    const anchor = ids.length ? base.nodes[ids.includes(id) ? id : ids[0]].at : null
    let last = { dx: 0, dy: 0 }
    const offset = (e: PointerEvent) => {
      if (!anchor) return { dx: 0, dy: 0 }
      const raw = this.cells(drag, e)
      const step = this.snapStep(e)
      // Snap where the grabbed node lands, not the distance travelled.
      return { dx: ops.round2(ops.snap(anchor[0] + raw.dx, step) - anchor[0]), dy: ops.round2(ops.snap(anchor[1] + raw.dy, step) - anchor[1]) }
    }
    const drag: Drag = {
      kind: 'move', startClient, started: false,
      move: (e) => {
        const next = offset(e)
        if (next.dx === last.dx && next.dy === last.dy) return
        last = next
        store.preview(ops.moveNodes(base, ids, next.dx, next.dy))
      },
      end: (e, moved) => {
        if (!moved || !anchor) return store.cancelPreview()
        const { dx, dy } = offset(e)
        store.commit(ops.moveNodes(base, ids, dx, dy))
      },
    }
    return drag
  }

  private resizeDrag(id: string, startClient: Point): Drag {
    const store = this.store
    const base = store.scene
    const from = base.nodes[id]?.size ?? [1, 1]
    const sized = (e: PointerEvent): Scene => {
      const raw = this.cells(drag, e)
      const step = this.snapStep(e)
      const size: [number, number] = [Math.max(MIN_SIZE, ops.snap(from[0] + raw.dx, step)), Math.max(MIN_SIZE, ops.snap(from[1] + raw.dy, step))]
      return ops.updateNode(base, id, { size: size[0] === 1 && size[1] === 1 ? undefined : size })
    }
    const drag: Drag = {
      kind: 'resize', startClient, started: false,
      move: (e) => store.preview(sized(e)),
      end: (e, moved) => (moved ? store.commit(sized(e)) : store.cancelPreview()),
    }
    return drag
  }

  private connectDrag(id: string, startClient: Point): Drag {
    const store = this.store
    const from = this.rects[id]
    const line = svgEl('line', { class: 'ed-rubber' })
    return {
      kind: 'connect', startClient, started: false,
      move: (e) => {
        if (!from) return
        const p = this.camera.toScene(e.clientX, e.clientY)
        for (const [k, v] of Object.entries({ x1: from.x + from.w / 2, y1: from.y + from.h / 2, x2: p.x, y2: p.y })) line.setAttribute(k, String(v))
        if (!line.isConnected) this.overlay.appendChild(line)
        this.svg.classList.add('is-connecting')
      },
      end: (e, moved) => {
        line.remove()
        this.svg.classList.remove('is-connecting')
        if (!moved) return
        const target = this.hitOf(document.elementFromPoint(e.clientX, e.clientY))?.id
        if (!target || ops.kindOf(store.scene, target) !== 'node') return
        const made = ops.addEdge(store.scene, id, target, store.step)
        if (made) store.commit(made.scene, { select: [made.id] })
      },
    }
  }

  private viaDrag(id: string, index: number, startClient: Point): Drag {
    const store = this.store
    const base = store.scene
    const via = base.edges?.[id]?.via ?? []
    const moved = (e: PointerEvent): Scene => {
      const p = this.cellAt(e.clientX, e.clientY)
      const step = this.snapStep(e)
      return ops.updateEdge(base, id, { via: via.map((v, i) => (i === index ? [ops.snap(p[0], step), ops.snap(p[1], step)] as GridPos : v)) })
    }
    return {
      kind: 'via', startClient, started: false,
      move: (e) => store.preview(moved(e)),
      end: (e, didMove) => (didMove ? store.commit(moved(e)) : store.cancelPreview()),
    }
  }

  private marqueeDrag(startClient: Point): Drag {
    const store = this.store
    const a = this.camera.toScene(startClient.x, startClient.y)
    const box = svgEl('rect', { class: 'ed-marquee' })
    const rectTo = (e: PointerEvent): Rect => {
      const b = this.camera.toScene(e.clientX, e.clientY)
      return { x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), w: Math.abs(a.x - b.x), h: Math.abs(a.y - b.y) }
    }
    return {
      kind: 'marquee', startClient, started: false,
      move: (e) => {
        const r = rectTo(e)
        for (const [k, v] of Object.entries({ x: r.x, y: r.y, width: r.w, height: r.h })) box.setAttribute(k, String(v))
        if (!box.isConnected) this.overlay.appendChild(box)
      },
      end: (e, moved) => {
        box.remove()
        if (!moved) return
        const r = rectTo(e)
        const inside = Object.entries(this.rects)
          .filter(([, n]) => n.x < r.x + r.w && r.x < n.x + n.w && n.y < r.y + r.h && r.y < n.y + n.h)
          .map(([id]) => id)
        store.select([...store.selection, ...inside])
      },
    }
  }

  private onDouble(e: MouseEvent): void {
    if (this.picking || this.toggling) return
    const hit = this.hitOf(e.target)
    const store = this.store
    const scene = store.scene
    if (hit?.handle === 'via') {
      const id = store.selection[0]
      const via = scene.edges?.[id]?.via ?? []
      store.commit(ops.updateEdge(scene, id, { via: via.filter((_, i) => i !== hit.index) }))
      return
    }
    if (!hit?.id) return
    if (ops.kindOf(scene, hit.id) === 'edge' && this.lines[hit.id]) {
      // A new waypoint goes into the segment that was clicked.
      const p = this.camera.toScene(e.clientX, e.clientY)
      const pts = this.lines[hit.id]
      let best = 0
      let dist = Infinity
      for (let i = 1; i < pts.length; i++) {
        const d = distToSegment(p, pts[i - 1], pts[i])
        if (d < dist) { dist = d; best = i - 1 }
      }
      const via = [...(scene.edges![hit.id].via ?? [])]
      via.splice(best, 0, [ops.snap(p.x / this.cell - 0.5, 0.25), ops.snap(p.y / this.cell - 0.5, 0.25)])
      store.commit(ops.updateEdge(scene, hit.id, { via }), { select: [hit.id] })
      return
    }
    this.actions.editLabel(hit.id)
  }
}

function distToSegment(p: Point, a: Point, b: Point): number {
  const dx = b.x - a.x
  const dy = b.y - a.y
  const len = dx * dx + dy * dy
  const t = len === 0 ? 0 : Math.min(1, Math.max(0, ((p.x - a.x) * dx + (p.y - a.y) * dy) / len))
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy))
}
