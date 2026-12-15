import { hasComponent } from '../components/registry'
import { applyPicture, resolveSteps } from '../model/resolve'
import { stepDuration } from '../model/timeline'
import type { Picture, ResolvedFlow, Scene } from '../model/types'
import { validateLinks, validateScene } from '../model/validate'
import { Camera } from '../render/camera'
import { cellOf, groupBounds, nodeRect, withZoneLabels, type Rect } from '../render/geometry'
import { PacketPlayer } from '../render/packets'
import { shapeBox, Stage } from '../render/stage'
import { formatRoute, parseRoute } from '../router'
import { findScene } from '../scenes'
import { canEdit, h } from './dom'
import { showErrors } from './errorOverlay'
import { exportSvg } from './exportSvg'
import { Panel } from './panel'

/** Scene clock rate: below 1 slows packets, sequence pauses and autoplay alike. */
const TIME_SCALE = 0.6

/** History state of an entry reached by drill-down: origin `<sceneId>/<step>` and in-scene moves since. */
interface BackState { from: string; depth: number }

const backState = (): BackState | null => {
  const s = history.state as Partial<BackState> | null
  return s && typeof s.from === 'string' ? { from: s.from, depth: s.depth ?? 0 } : null
}

const union = (rs: Rect[]): Rect | null => {
  if (rs.length === 0) return null
  const x = Math.min(...rs.map((r) => r.x))
  const y = Math.min(...rs.map((r) => r.y))
  return { x, y, w: Math.max(...rs.map((r) => r.x + r.w)) - x, h: Math.max(...rs.map((r) => r.y + r.h)) - y }
}

/**
 * The scene page: stage + camera + packet player + panel, keyboard, autoplay and URL sync.
 * Returns the unmount function.
 */
export function mountViewer(root: HTMLElement, scene: Scene, step: number, scenes: Scene[]): () => void {
  const errors = [
    ...validateScene(scene, { hasComponent }),
    ...validateLinks(scenes).filter((e) => e.path.startsWith(`${scene.id}: `)),
  ]
  if (errors.length > 0) {
    showErrors(root, errors, scene.id)
    return () => root.replaceChildren()
  }

  const snaps = resolveSteps(scene)
  const last = snaps.length - 1
  const view = h('div', 'viewer')
  const stageHost = view.appendChild(h('div', 'viewer-stage'))
  const panelHost = view.appendChild(h('div', 'viewer-panel'))
  root.replaceChildren(view)

  const stage = new Stage(stageHost, scene)
  const camera = new Camera(stage.svg, stage.bounds)
  const motion = matchMedia('(prefers-reduced-motion: reduce)')
  const makePlayer = () => new PacketPlayer(stage.packetLayer, (hops) => stage.route(hops), { reducedMotion: motion.matches })
  let player = makePlayer()

  // Geometry for camera focus and arrival pulses.
  const cell = cellOf(scene)
  const rects: Record<string, Rect> = {}
  for (const [id, n] of Object.entries(scene.nodes)) rects[id] = nodeRect(n, cell)
  const zones = groupBounds(scene.groups ?? {}, rects)
  const edges = scene.edges ?? {}
  const rectOf = (id: string): Rect[] => {
    if (Object.hasOwn(rects, id)) return [rects[id]]
    if (Object.hasOwn(zones, id)) return [zones[id]]
    return Object.hasOwn(edges, id) ? [rects[edges[id].from], rects[edges[id].to]] : []
  }

  let index = -1
  /** camera.userMoves when the current step was entered. */
  let movesAtEntry = 0
  let autoplay = false
  let elapsed = 0
  let wait = Infinity

  const panel = new Panel(panelHost, scene, {
    go: (i) => show(i, 'push'),
    prev: () => show(index - 1, 'push'),
    next: () => show(index + 1, 'push'),
    toggleAutoplay,
    exportSvg: exportStep,
    edit: canEdit() ? () => { location.hash = formatRoute({ page: 'edit', id: scene.id, step: index }) } : undefined,
    fit: () => camera.fit(),
    back: () => history.go(-((backState()?.depth ?? 0) + 1)),
    hover: (id) => stage.highlight(id),
  })

  /** A subtle ring on the node a packet just reached (cleared with the packet layer on step change). */
  const pulse = (f: ResolvedFlow) => {
    if (motion.matches) return
    const hop = f.hops[f.hops.length - 1]
    const e = hop && edges[hop.edgeId]
    const id = e && (hop.reversed ? e.from : e.to)
    const r = id !== undefined ? rects[id] : undefined
    if (id === undefined || !r) return
    const ring = document.createElementNS('http://www.w3.org/2000/svg', 'rect')
    const attrs = { class: 'arrive-pulse', x: r.x, y: r.y, width: r.w, height: Math.max(shapeBox(scene.nodes[id], r).h, 1), rx: 10 }
    for (const [k, v] of Object.entries(attrs)) ring.setAttribute(k, String(v))
    ring.addEventListener('animationend', () => ring.remove())
    stage.packetLayer.appendChild(ring)
  }

  /**
   * The step's picture while its packets run: it starts at the entry picture and each arrival
   * merges that flow's `on.arrive`. Null under reduced motion, where the final picture is shown.
   */
  let picture: Picture | null = null
  /** Endless flows that have arrived this step: a repeat restart does not re-run them. */
  let arrivedEndless: ResolvedFlow[] = []
  const showPicture = (instant: boolean) => {
    const snap = snaps[index]
    stage.apply(picture ? { ...snap, ...picture } : snap, { instant })
  }
  const arrive = (f: ResolvedFlow) => {
    pulse(f)
    if (f.loop && f.count === null) arrivedEndless.push(f)
    if (!picture || !f.arrive) return
    picture = applyPicture(picture, f.arrive)
    showPicture(false)
  }
  /** A repeat restart: back to the entry picture, plus what the still-running endless flows did. */
  const restart = () => {
    picture = arrivedEndless.reduce((p, f) => (f.arrive ? applyPicture(p, f.arrive) : p), snaps[index].entry)
    showPicture(false)
  }

  /** Download the current step's final picture (it is drawn, copied and put back synchronously). */
  function exportStep(): void {
    const name = `${scene.id.replace(/\//g, '-')}-${index + 1}.svg`
    stage.apply(snaps[index], { instant: true })
    void exportSvg(stage.svg, name)
    showPicture(true)
  }

  /** Start the current step: its entry picture (final one under reduced motion), then its packets. */
  const play = (instant = false) => {
    const snap = snaps[index]
    picture = motion.matches ? null : snap.entry
    arrivedEndless = []
    showPicture(instant)
    player.play(snap.flows, { repeat: snap.repeat, onArrive: arrive, onRestart: restart })
    wait = player.timeline ? stepDuration(snap, player.timeline) : Infinity
    elapsed = 0
  }

  const backTitle = (): string | null => {
    const st = backState()
    if (!st) return null
    const cut = st.from.lastIndexOf('/')
    const id = cut > 0 ? st.from.slice(0, cut) : st.from
    return scenes.find((s) => s.id === id)?.title ?? id
  }

  /** Go to step `i` (clamped). `push` = a user move (new history entry); `replace` rewrites in place. */
  function show(i: number, how: 'push' | 'replace'): void {
    const target = Math.min(last, Math.max(0, Number.isFinite(i) ? Math.trunc(i) : 0))
    if (target !== index) {
      const first = index < 0
      index = target
      const snap = snaps[index]
      stage.highlight(null) // the hovered term is gone with the old body
      play(first)
      // A step without focus shows the whole scene, however it was reached, unless the user
      // zoomed or panned during the step just left.
      const visibleZones = Object.entries(zones).filter(([id]) => snap.visible.has(id)).map(([, z]) => z)
      const focused = union((snap.step.focus ?? []).flatMap(rectOf))
      const focus = focused && withZoneLabels(focused, visibleZones)
      if (focus) camera.focus(focus, !first)
      else if (!first && camera.userMoves === movesAtEntry) camera.fit(true)
      movesAtEntry = camera.userMoves
      if (autoplay && index === last) setAutoplay(false)
    }
    const url = formatRoute({ page: 'scene', id: scene.id, step: index })
    if (location.hash !== url) {
      if (how === 'push') {
        const st = backState()
        history.pushState(st ? { from: st.from, depth: st.depth + 1 } : null, '', url)
      } else {
        history.replaceState(history.state, '', url)
      }
    }
    panel.update(snaps[index], backTitle())
  }

  function setAutoplay(on: boolean): void {
    autoplay = on
    elapsed = 0
    panel.setAutoplay(on)
  }

  function toggleAutoplay(): void {
    if (autoplay) return setAutoplay(false)
    setAutoplay(true)
    if (index === last) show(0, 'push')
  }

  // ---- the one rAF loop: packets + autoplay clock; paused while the tab is hidden ---------------
  let raf = 0
  let prev = 0
  const frame = (now: number) => {
    raf = requestAnimationFrame(frame)
    const dt = prev ? ((now - prev) / 1000) * TIME_SCALE : 0
    prev = now
    player.tick(dt)
    if (autoplay) {
      elapsed += dt
      if (elapsed >= wait) {
        if (index < last) show(index + 1, 'replace')
        else setAutoplay(false)
      }
    }
  }
  const startLoop = () => {
    if (raf === 0 && !document.hidden) {
      prev = 0
      raf = requestAnimationFrame(frame)
    }
  }
  const stopLoop = () => {
    cancelAnimationFrame(raf)
    raf = 0
  }

  // ---- events --------------------------------------------------------------------------------
  const onVisibility = () => (document.hidden ? stopLoop() : startLoop())
  const onMotion = () => {
    player.stop()
    player = makePlayer()
    play()
  }
  const onHash = () => {
    const r = parseRoute(location.hash)
    if (r.page !== 'scene') return
    const m = findScene(scenes, r.id, r.step)
    if (m?.scene === scene) show(m.step, 'replace')
  }
  const onKey = (e: KeyboardEvent) => {
    if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey) return
    const target = e.target as Element | null
    if (target?.closest?.('input, textarea, select, [contenteditable]')) return
    // Space on a button or link is that control's own activation, not autoplay.
    if (e.key === ' ' && target?.closest?.('button, a[href], summary, [role=button], [role=link]')) return
    switch (e.key) {
      case 'ArrowRight': show(index + 1, 'push'); break
      case 'ArrowLeft': show(index - 1, 'push'); break
      case 'Home': show(0, 'push'); break
      case 'End': show(last, 'push'); break
      case ' ': toggleAutoplay(); break
      case '0': camera.fit(); break
      default: return
    }
    e.preventDefault()
  }
  stage.onActivate((_, link) => {
    if (link === undefined) return
    const from: BackState = { from: `${scene.id}/${index + 1}`, depth: 0 }
    history.pushState(from, '', formatRoute({ page: 'scene', id: link, step: 0 }))
    window.dispatchEvent(new HashChangeEvent('hashchange'))
  })
  document.addEventListener('visibilitychange', onVisibility)
  motion.addEventListener('change', onMotion)
  // popstate too: going back to an entry with the same hash (e.g. via the breadcrumb) fires no hashchange.
  window.addEventListener('hashchange', onHash)
  window.addEventListener('popstate', onHash)
  window.addEventListener('keydown', onKey)

  show(step, 'replace')
  startLoop()

  return () => {
    stopLoop()
    document.removeEventListener('visibilitychange', onVisibility)
    motion.removeEventListener('change', onMotion)
    window.removeEventListener('hashchange', onHash)
    window.removeEventListener('popstate', onHash)
    window.removeEventListener('keydown', onKey)
    player.stop()
    camera.destroy()
    stage.destroy()
    root.replaceChildren()
  }
}
