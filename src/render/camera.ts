import type { Point, Rect } from './geometry'

const MIN_ZOOM = 0.2
const MAX_ZOOM = 4
/** A step `focus` never zooms in further than this times the fit view (user zoom may go to MAX_ZOOM). */
export const FOCUS_MAX_ZOOM = 1.5
/** Pointer travel (px) before a press becomes a pan; shorter presses stay clicks. */
export const DRAG_THRESHOLD = 4
const FOCUS_MARGIN = 40
const ANIM_MS = 400
const WHEEL_K = 0.0015

/** ViewBox with `content` centered and aspect ratio matching the viewport. */
export function fitRect(content: Rect, viewport: { w: number; h: number }): Rect {
  const aspect = viewport.w / viewport.h
  let w = content.w
  let h = content.h
  if (w / h < aspect) w = h * aspect
  else h = w / aspect
  return { x: content.x + content.w / 2 - w / 2, y: content.y + content.h / 2 - h / 2, w, h }
}

/** Zoom by `factor` (>1 = in), keeping the point `at` fixed on screen. */
export function zoomRect(view: Rect, factor: number, at: Point): Rect {
  return {
    x: at.x - (at.x - view.x) / factor,
    y: at.y - (at.y - view.y) / factor,
    w: view.w / factor,
    h: view.h / factor,
  }
}

/** Limit zoom to [min, max] times the fit view, scaling around the view center. */
export function clampZoom(view: Rect, fit: Rect, min = MIN_ZOOM, max = MAX_ZOOM): Rect {
  const z = fit.w / view.w
  const c = Math.min(max, Math.max(min, z))
  if (c === z) return view
  return zoomRect(view, c / z, { x: view.x + view.w / 2, y: view.y + view.h / 2 })
}

const same = (a: Rect, b: Rect) => a.x === b.x && a.y === b.y && a.w === b.w && a.h === b.h
const ease = (t: number) => 1 - Math.pow(1 - t, 3)
const lerp = (a: number, b: number, t: number) => a + (b - a) * t

export interface CameraOptions {
  /** Whether a press may become a pan (default: always). The editor says no when the press is on something draggable. */
  canPan?(e: PointerEvent): boolean
  /** Whether a double click fits the view (default true). */
  dblclickFit?: boolean
}

export class Camera {
  private view: Rect
  private fitView: Rect
  private viewport = { w: 0, h: 0 }
  private raf = 0
  private observer?: ResizeObserver
  private pointers = new Map<number, Point>()
  private pinchDist = 0
  /** Start of the current single-pointer press; null once it became a pan (or no press). */
  private pressStart: Point | null = null
  /** Set when a press turned into a pan/pinch: the click that follows is swallowed once. */
  private suppressClick = false
  /** Whether `viewport` comes from a real layout (not the content-size fallback). */
  private measured = false
  /** Re-applies the last programmatic view (fit or focus); null once the user zoomed or panned. */
  private replay: (() => void) | null = null
  private moves = 0

  constructor(private svg: SVGSVGElement, private content: Rect, private readonly opts: CameraOptions = {}) {
    this.svg.setAttribute('preserveAspectRatio', 'xMidYMid meet')
    const m = this.measure()
    this.measured = m !== null
    this.viewport = m ?? { w: content.w, h: content.h }
    this.fitView = fitRect(content, this.viewport)
    this.view = this.fitView
    this.replay = () => this.fit(false)
    this.write()
    svg.addEventListener('wheel', this.onWheel, { passive: false })
    svg.addEventListener('pointerdown', this.onDown)
    svg.addEventListener('pointermove', this.onMove)
    svg.addEventListener('pointerup', this.onUp)
    svg.addEventListener('pointercancel', this.onUp)
    svg.addEventListener('dblclick', this.onDbl)
    svg.addEventListener('click', this.onClickCapture, true)
    if (typeof ResizeObserver !== 'undefined') {
      this.observer = new ResizeObserver(() => this.onResize())
      this.observer.observe(svg)
    }
  }

  /** The content changed size (the editor moved something): later fits use the new bounds; the view stays. */
  setContent(content: Rect): void {
    this.content = content
    this.fitView = fitRect(content, this.viewport)
  }

  /** Scene coordinates of a point given in client (page) pixels. */
  toScene(clientX: number, clientY: number): Point {
    return this.toSvg(clientX, clientY)
  }

  /** Scene units per screen pixel at the current zoom. */
  get unitsPerPixel(): number {
    return 1 / this.scale()
  }

  /** How many wheel zooms, pans and pinches the user has made; the viewer compares it per step. */
  get userMoves(): number {
    return this.moves
  }

  fit(animate = true): void {
    this.replay = () => this.fit(false)
    this.fitView = fitRect(this.content, this.viewport)
    this.go(this.fitView, animate)
  }

  /** Show `r` with a margin, zoomed in at most FOCUS_MAX_ZOOM times the fit view. */
  focus(r: Rect, animate = true): void {
    this.replay = () => this.focus(r, false)
    const m = FOCUS_MARGIN
    const target = fitRect({ x: r.x - m, y: r.y - m, w: r.w + 2 * m, h: r.h + 2 * m }, this.viewport)
    this.go(clampZoom(target, this.fitView, MIN_ZOOM, FOCUS_MAX_ZOOM), animate)
  }

  zoomAt(factor: number, clientX: number, clientY: number): void {
    this.cancel()
    const z = this.fitView.w / this.view.w
    const f = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, z * factor)) / z
    this.view = zoomRect(this.view, f, this.toSvg(clientX, clientY))
    this.write()
  }

  panBy(dxPx: number, dyPx: number): void {
    this.cancel()
    const s = this.scale()
    this.view = { ...this.view, x: this.view.x - dxPx / s, y: this.view.y - dyPx / s }
    this.write()
  }

  destroy(): void {
    this.cancel()
    this.observer?.disconnect()
    this.svg.removeEventListener('wheel', this.onWheel)
    this.svg.removeEventListener('pointerdown', this.onDown)
    this.svg.removeEventListener('pointermove', this.onMove)
    this.svg.removeEventListener('pointerup', this.onUp)
    this.svg.removeEventListener('pointercancel', this.onUp)
    this.svg.removeEventListener('dblclick', this.onDbl)
    this.svg.removeEventListener('click', this.onClickCapture, true)
    this.pointers.clear()
  }

  // --- internals ---

  /** The svg's laid-out size, or null while it has none (not in the layout yet, hidden). */
  private measure(): { w: number; h: number } | null {
    const r = this.svg.getBoundingClientRect()
    return r.width > 0 && r.height > 0 ? { w: r.width, h: r.height } : null
  }

  private scale(): number {
    return Math.min(this.viewport.w / this.view.w, this.viewport.h / this.view.h)
  }

  private toSvg(clientX: number, clientY: number): Point {
    const r = this.svg.getBoundingClientRect()
    const s = this.scale()
    return {
      x: this.view.x + this.view.w / 2 + (clientX - r.left - this.viewport.w / 2) / s,
      y: this.view.y + this.view.h / 2 + (clientY - r.top - this.viewport.h / 2) / s,
    }
  }

  private write(): void {
    const { x, y, w, h } = this.view
    this.svg.setAttribute('viewBox', `${x} ${y} ${w} ${h}`)
  }

  private cancel(): void {
    if (this.raf) cancelAnimationFrame(this.raf)
    this.raf = 0
  }

  private reduced(): boolean {
    return typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches
  }

  private go(target: Rect, animate: boolean): void {
    this.cancel()
    if (!animate || this.reduced() || same(this.view, target)) {
      this.view = target
      this.write()
      return
    }
    const from = this.view
    let start = -1
    const tick = (now: number) => {
      if (start < 0) start = now
      const t = Math.min(1, (now - start) / ANIM_MS)
      const e = ease(t)
      this.view = {
        x: lerp(from.x, target.x, e),
        y: lerp(from.y, target.y, e),
        w: lerp(from.w, target.w, e),
        h: lerp(from.h, target.h, e),
      }
      this.write()
      this.raf = t < 1 ? requestAnimationFrame(tick) : 0
    }
    this.raf = requestAnimationFrame(tick)
  }

  private onResize(): void {
    const next = this.measure()
    if (!next || (next.w === this.viewport.w && next.h === this.viewport.h)) return
    if (!this.measured) {
      // First real layout: redo the initial fit/focus unless the user already moved the view.
      this.measured = true
      this.viewport = next
      this.fitView = fitRect(this.content, next)
      if (this.replay) {
        this.cancel()
        this.replay()
        return
      }
    }
    const cx = this.view.x + this.view.w / 2
    const cy = this.view.y + this.view.h / 2
    const zoom = this.fitView.w / this.view.w
    this.viewport = next
    this.fitView = fitRect(this.content, next)
    const w = this.fitView.w / zoom
    const h = this.fitView.h / zoom
    this.cancel()
    this.view = { x: cx - w / 2, y: cy - h / 2, w, h }
    this.write()
  }

  private onWheel = (e: WheelEvent): void => {
    e.preventDefault()
    this.replay = null
    this.moves++
    this.zoomAt(Math.exp(-e.deltaY * WHEEL_K), e.clientX, e.clientY)
  }

  /** Every press is tracked (links included); it only becomes a pan after DRAG_THRESHOLD px. */
  private onDown = (e: PointerEvent): void => {
    this.suppressClick = false
    if (this.opts.canPan && !this.opts.canPan(e)) return
    const p = { x: e.clientX, y: e.clientY }
    this.pointers.set(e.pointerId, p)
    if (this.pointers.size === 1) {
      this.pressStart = p
    } else {
      // Second finger: a pinch, never a click.
      this.pressStart = null
      this.startGesture()
      this.pinchDist = this.pinchDistance()
    }
  }

  private onMove = (e: PointerEvent): void => {
    const prev = this.pointers.get(e.pointerId)
    if (!prev) return
    const cur = { x: e.clientX, y: e.clientY }
    if (this.pressStart) {
      if (Math.hypot(cur.x - this.pressStart.x, cur.y - this.pressStart.y) < DRAG_THRESHOLD) return
      this.pressStart = null
      this.startGesture()
    }
    const before = this.midpoint()
    this.pointers.set(e.pointerId, cur)
    if (this.pointers.size >= 2) {
      // Two fingers: zoom by their spread around their midpoint, and pan as the midpoint moves.
      const d = this.pinchDistance()
      const mid = this.midpoint()
      if (this.pinchDist > 0 && d > 0) this.zoomAt(d / this.pinchDist, mid.x, mid.y)
      this.panBy(mid.x - before.x, mid.y - before.y)
      this.pinchDist = d
    } else {
      this.panBy(cur.x - prev.x, cur.y - prev.y)
    }
  }

  private onUp = (e: PointerEvent): void => {
    if (!this.pointers.delete(e.pointerId)) return
    try { this.svg.releasePointerCapture(e.pointerId) } catch { /* not captured */ }
    this.pinchDist = 0
    if (this.pointers.size === 0) this.pressStart = null
  }

  /** A press became a pan or pinch: capture the pointers and swallow the click that follows. */
  private startGesture(): void {
    this.suppressClick = true
    this.replay = null
    this.moves++
    for (const id of this.pointers.keys()) {
      try { this.svg.setPointerCapture(id) } catch { /* not capturable */ }
    }
  }

  /** Capture phase, so a click after a drag never reaches node/zone link handlers. */
  private onClickCapture = (e: MouseEvent): void => {
    if (!this.suppressClick) return
    this.suppressClick = false
    e.stopPropagation()
    e.preventDefault()
  }

  private onDbl = (): void => {
    if (this.opts.dblclickFit !== false) this.fit(true)
  }

  /** Midpoint of the first two tracked pointers (or the only one). */
  private midpoint(): Point {
    const [a, b = a] = [...this.pointers.values()]
    return a ? { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 } : { x: 0, y: 0 }
  }

  private pinchDistance(): number {
    const [a, b] = [...this.pointers.values()]
    return a && b ? Math.hypot(a.x - b.x, a.y - b.y) : 0
  }
}
