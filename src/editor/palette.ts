/**
 * The left-hand pane: the blocks a scene can be built from. The most used ones are in view, the
 * rest is folded by category and found with the search. Click a block to add it, or drag it to
 * where it goes.
 */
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

/** The blocks shown without opening a category: enough for a first picture. */
export const MOST_USED = ['box', 'note', 'text', 'user', 'browser', 'internet', 'server', 'web-app', 'api', 'database', 'queue', 'cache']

/** Category names as a person reads them; the others get a capital letter. */
const CATEGORY_NAMES: Record<string, string> = { ai: 'AI', cicd: 'CI/CD' }
const categoryName = (c: string): string => CATEGORY_NAMES[c] ?? c.charAt(0).toUpperCase() + c.slice(1)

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
  private readonly sections: { el: HTMLDetailsElement; open: boolean; used: boolean }[] = []
  private readonly empty: HTMLElement
  private readonly off: (() => void)[] = []

  constructor(host: HTMLElement, private readonly actions: PaletteHost) {
    this.el = host.appendChild(h('aside', 'ed-palette'))
    this.el.setAttribute('aria-label', 'Blocks')
    const head = this.el.appendChild(h('div', 'ed-palette-head'))
    head.appendChild(h('h2', 'ed-title', 'Add a block'))
    head.appendChild(h('p', 'ed-note', 'Click one, or drag it onto the picture.'))
    this.search = this.el.appendChild(h('input', 'ed-input ed-search'))
    this.search.type = 'search'
    this.search.placeholder = 'Search all blocks'
    this.search.title = 'Search all blocks ( / )'
    this.search.setAttribute('aria-label', 'Search all blocks')
    this.search.spellcheck = false
    this.search.addEventListener('input', () => this.filter())
    this.search.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        this.search.value = ''
        this.filter()
        this.search.blur()
      } else if (e.key === 'Enter') {
        const first = this.tiles.find((t) => !t.el.hidden && !t.section.hidden)
        if (first) this.actions.add(first.type, null)
      }
    })
    this.list = this.el.appendChild(h('div', 'ed-palette-list'))
    this.empty = this.list.appendChild(h('p', 'ed-note', 'No block matches. docs/extending.md shows how to add one.'))
    this.empty.hidden = true

    const all = listComponents()
    const known = new Set(all.map((c) => c.type))
    this.section('Most used', MOST_USED.filter((t) => known.has(t)), true, true)
    for (const category of Object.keys(REQUIRED_TYPES)) {
      this.section(categoryName(category), all.filter((c) => c.def.category === category).map((c) => c.type), false, false)
    }
  }

  /** One group of tiles that folds. `used` marks the "Most used" group, which repeats tiles of the categories. */
  private section(name: string, types: string[], open: boolean, used: boolean): void {
    if (types.length === 0) return
    const section = this.list.appendChild(h('details', 'ed-palette-section'))
    section.open = open
    const summary = section.appendChild(h('summary', 'ed-palette-summary'))
    summary.appendChild(h('span', undefined, name))
    if (!used) summary.appendChild(h('span', 'ed-palette-count', String(types.length)))
    const entry = { el: section, open, used }
    // What a person opened stays open after a search; what the search opened does not.
    section.addEventListener('toggle', () => { if (this.search.value.trim() === '') entry.open = section.open })
    this.sections.push(entry)
    const grid = section.appendChild(h('div', 'ed-palette-grid'))
    for (const type of types) {
      const summaryText = componentInfo(type)?.summary ?? ''
      const tile = grid.appendChild(h('button', 'ed-tile'))
      tile.type = 'button'
      tile.dataset.type = type
      tile.title = summaryText ? `${type}: ${summaryText}` : type
      tile.appendChild(thumbnail(type))
      tile.appendChild(h('span', 'ed-tile-name', type))
      this.bind(tile, type)
      this.tiles.push({ type, text: `${type} ${used ? '' : name} ${componentInfo(type)?.category ?? ''} ${summaryText}`.toLowerCase(), el: tile, section })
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

  /** With words in the search every category opens on its matches; without, the folds are as the person left them. */
  private filter(): void {
    const words = this.search.value.toLowerCase().split(/\s+/).filter(Boolean)
    const searching = words.length > 0
    let shown = 0
    const hits = new Map<HTMLElement, number>()
    for (const t of this.tiles) {
      const hit = words.every((w) => t.text.includes(w))
      t.el.hidden = !hit
      hits.set(t.section, (hits.get(t.section) ?? 0) + (hit ? 1 : 0))
    }
    for (const s of this.sections) {
      const n = hits.get(s.el) ?? 0
      // "Most used" repeats tiles of the categories, so a search leaves it out.
      s.el.hidden = searching && (s.used || n === 0)
      s.el.open = searching ? true : s.open
      if (!s.el.hidden && !s.used) shown += n
    }
    this.empty.hidden = !searching || shown > 0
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
