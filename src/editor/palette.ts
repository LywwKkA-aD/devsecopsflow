/** The left-hand pane: every component by category, with search. Click to add one to the view, or drag it to where it goes. */
import { componentInfo } from '../components/catalog'
import { listComponents, REQUIRED_TYPES } from '../components/registry'
import { resolveSteps } from '../model/resolve'
import type { GridPos, Scene } from '../model/types'
import { Stage } from '../render/stage'
import { h } from '../ui/dom'

export interface PaletteHost {
  /** Add a node of `type`: at the grid cell under the pointer when dropped on the canvas, else where there is room in view. */
  add(type: string, at: GridPos | null): void
  /** The grid cell under a client point, or null when the point is not over the canvas. */
  cellAt(clientX: number, clientY: number): GridPos | null
}

/** Pointer travel (px) before a press on a tile becomes a drag. */
const DRAG_PX = 5

function thumbnail(type: string): SVGSVGElement {
  const scene: Scene = { id: `palette/${type}`, title: type, nodes: { n: { type, at: [0, 0] } }, steps: [{ title: type, show: '*' }] }
  const stage = new Stage(document.createElement('div'), scene)
  stage.apply(resolveSteps(scene)[0], { instant: true })
  // Crop to the shape: the node rect without the empty label band.
  stage.svg.setAttribute('viewBox', '24 24 92 76')
  stage.svg.setAttribute('class', 'stage is-instant ed-thumb')
  stage.svg.setAttribute('aria-hidden', 'true')
  stage.svg.removeAttribute('role')
  stage.svg.removeAttribute('aria-label')
  return stage.svg
}

export class Palette {
  readonly el: HTMLElement
  private readonly search: HTMLInputElement
  private readonly list: HTMLElement
  private readonly tiles: { type: string; text: string; el: HTMLElement; section: HTMLElement }[] = []
  private readonly empty: HTMLElement
  private readonly off: (() => void)[] = []

  constructor(host: HTMLElement, private readonly actions: PaletteHost) {
    this.el = host.appendChild(h('aside', 'ed-palette'))
    this.el.setAttribute('aria-label', 'Components')
    this.search = this.el.appendChild(h('input', 'ed-input ed-search'))
    this.search.type = 'search'
    this.search.placeholder = 'Search components ( / )'
    this.search.setAttribute('aria-label', 'Search components')
    this.search.spellcheck = false
    this.search.addEventListener('input', () => this.filter())
    this.search.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        this.search.value = ''
        this.filter()
        this.search.blur()
      } else if (e.key === 'Enter') {
        const first = this.tiles.find((t) => !t.el.hidden)
        if (first) this.actions.add(first.type, null)
      }
    })
    this.list = this.el.appendChild(h('div', 'ed-palette-list'))
    this.empty = this.list.appendChild(h('p', 'ed-note', 'No component matches. docs/extending.md shows how to add one.'))
    this.empty.hidden = true

    const all = listComponents()
    for (const category of Object.keys(REQUIRED_TYPES)) {
      const items = all.filter((c) => c.def.category === category)
      if (items.length === 0) continue
      const section = this.list.appendChild(h('section', 'ed-palette-section'))
      section.appendChild(h('h3', 'ed-subtitle', category))
      const grid = section.appendChild(h('div', 'ed-palette-grid'))
      for (const { type } of items) {
        const summary = componentInfo(type)?.summary ?? ''
        const tile = grid.appendChild(h('button', 'ed-tile'))
        tile.type = 'button'
        tile.dataset.type = type
        tile.title = summary ? `${type}: ${summary}` : type
        tile.appendChild(thumbnail(type))
        tile.appendChild(h('span', 'ed-tile-name', type))
        this.bind(tile, type)
        this.tiles.push({ type, text: `${type} ${category} ${summary}`.toLowerCase(), el: tile, section })
      }
    }
  }

  destroy(): void {
    for (const fn of this.off) fn()
    this.el.remove()
  }

  focusSearch(): void {
    this.search.focus()
    this.search.select()
  }

  private filter(): void {
    const words = this.search.value.toLowerCase().split(/\s+/).filter(Boolean)
    let shown = 0
    const seen = new Map<HTMLElement, boolean>()
    for (const t of this.tiles) {
      const hit = words.every((w) => t.text.includes(w))
      t.el.hidden = !hit
      if (hit) shown++
      seen.set(t.section, (seen.get(t.section) ?? false) || hit)
    }
    for (const [section, any] of seen) section.hidden = !any
    this.empty.hidden = shown > 0
  }

  /** A click adds the component where there is room; a drag carries a ghost and drops it on the canvas. */
  private bind(tile: HTMLButtonElement, type: string): void {
    let start: { x: number; y: number } | null = null
    let ghost: HTMLElement | null = null
    let dragged = false
    const move = (e: PointerEvent) => {
      if (!start) return
      if (!ghost) {
        if (Math.hypot(e.clientX - start.x, e.clientY - start.y) < DRAG_PX) return
        ghost = document.body.appendChild(h('div', 'ed-ghost'))
        ghost.appendChild(tile.querySelector('svg')!.cloneNode(true))
        dragged = true
      }
      ghost.style.transform = `translate(${e.clientX}px, ${e.clientY}px)`
      ghost.classList.toggle('can-drop', this.actions.cellAt(e.clientX, e.clientY) !== null)
    }
    const up = (e: PointerEvent) => {
      if (!start) return
      start = null
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
      window.removeEventListener('pointercancel', up)
      if (!ghost) return
      ghost.remove()
      ghost = null
      const at = e.type === 'pointerup' ? this.actions.cellAt(e.clientX, e.clientY) : null
      if (at) this.actions.add(type, at)
    }
    tile.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return
      start = { x: e.clientX, y: e.clientY }
      dragged = false
      window.addEventListener('pointermove', move)
      window.addEventListener('pointerup', up)
      window.addEventListener('pointercancel', up)
    })
    // The click that ends a drag is not an "add here".
    tile.addEventListener('click', () => {
      if (!dragged) this.actions.add(type, null)
      dragged = false
    })
    this.off.push(() => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
      window.removeEventListener('pointercancel', up)
      ghost?.remove()
    })
  }
}
