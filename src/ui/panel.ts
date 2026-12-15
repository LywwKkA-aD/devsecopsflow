import { parseMarkup } from '../model/markup'
import type { Callout, FlowKind, GroupDef, Scene, Snapshot } from '../model/types'
import { FLOW_KINDS } from '../render/flowKinds'
import { packetShape } from '../render/packets'
import { formatRoute } from '../router'
import { h } from './dom'

const SVGNS = 'http://www.w3.org/2000/svg'

export interface PanelActions {
  go(index: number): void
  prev(): void
  next(): void
  toggleAutoplay(): void
  exportSvg(): void
  fit(): void
  back(): void
  hover(id: string | null): void
  /** Open the scene in the editor; given only where scenes can be edited (the dev server). */
  edit?(): void
}

const CALLOUT_LABEL: Record<Callout['kind'], string> = { tip: 'Tip', insight: 'Insight', warn: 'Warning', danger: 'Danger' }

const svg = <K extends keyof SVGElementTagNameMap>(tag: K, attrs: Record<string, string>): SVGElementTagNameMap[K] => {
  const e = document.createElementNS(SVGNS, tag)
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v)
  return e
}
const button = (cls: string, text: string, onClick: () => void): HTMLButtonElement => {
  const b = h('button', `btn ${cls}`, text)
  b.type = 'button'
  b.addEventListener('click', onClick)
  return b
}
/** ①..⑳ for sequence numbers, plain digits beyond. */
const circled = (n: number) => (n >= 1 && n <= 20 ? String.fromCodePoint(0x2460 + n - 1) : `(${n})`)

/** Flow kinds used anywhere in the scene, in FLOW_KINDS order. */
function usedKinds(scene: Scene): FlowKind[] {
  const used = new Set<FlowKind>()
  for (const s of scene.steps) for (const f of [...(s.flows ?? []), ...(s.sequence ?? [])]) used.add(f.kind ?? 'req')
  return (Object.keys(FLOW_KINDS) as FlowKind[]).filter((k) => used.has(k))
}

/** Distinct zone looks (tone, border style, hatch) with the zone labels that use each. */
function usedZoneStyles(scene: Scene): { def: GroupDef; labels: string[] }[] {
  const out = new Map<string, { def: GroupDef; labels: string[] }>()
  for (const g of Object.values(scene.groups ?? {})) {
    const key = `${g.tone ?? 'neutral'}|${g.style ?? 'solid'}|${g.hatch === true}`
    const entry = out.get(key) ?? { def: g, labels: [] }
    entry.labels.push(g.label)
    out.set(key, entry)
  }
  return [...out.values()]
}

function kindSwatch(kind: FlowKind): SVGSVGElement {
  const s = svg('svg', { class: 'legend-swatch', viewBox: '-10 -10 20 20', 'aria-hidden': 'true' })
  // Not `.packet`: those are the moving packets. `--pk` is the packet color variable.
  const g = s.appendChild(svg('g', { class: 'legend-packet', style: `--pk: var(${FLOW_KINDS[kind].cssVar})` }))
  g.appendChild(packetShape(document, FLOW_KINDS[kind].shape))
  return s
}

function zoneSwatch(def: GroupDef): SVGSVGElement {
  const tone = `tone-${def.tone ?? 'neutral'}`
  const s = svg('svg', { class: 'legend-swatch zone', viewBox: '0 0 28 18', 'aria-hidden': 'true' })
  if (def.hatch) {
    for (const x of [4, 10, 16, 22]) {
      s.appendChild(svg('line', { class: `sk-fill sk-hachure ${tone}`, x1: String(x), y1: '16', x2: String(x + 6), y2: '2' }))
    }
  }
  s.appendChild(svg('rect', {
    class: `sk-stroke ${tone}${def.style === 'dashed' ? ' sk-dashed' : ''}`, x: '1.5', y: '1.5', width: '25', height: '15',
    rx: '2', 'stroke-width': '1.6',
  }))
  return s
}

/** The step panel: text of the current step, step list, navigation, legend. Renders DOM only. */
export class Panel {
  readonly el: HTMLElement
  private readonly crumbSlot: HTMLElement
  private readonly counter: HTMLElement
  private readonly navCounter: HTMLElement
  private readonly title: HTMLElement
  private readonly body: HTMLElement
  private readonly sequence: HTMLOListElement
  private readonly callout: HTMLElement
  private readonly metrics: HTMLDListElement
  private readonly prevBtn: HTMLButtonElement
  private readonly nextBtn: HTMLButtonElement
  private readonly playBtn: HTMLButtonElement
  private readonly steps: HTMLButtonElement[] = []

  constructor(host: HTMLElement, private readonly scene: Scene, private readonly actions: PanelActions) {
    this.el = host.appendChild(h('aside', 'panel'))
    this.el.setAttribute('aria-label', 'Step panel')
    this.crumbSlot = this.el.appendChild(h('div', 'panel-crumb'))
    const head = this.el.appendChild(h('header', 'panel-head'))
    const where = head.appendChild(h('div', 'panel-where'))
    const folder = scene.folder?.trim()
    if (folder) {
      const up = where.appendChild(h('a', 'panel-folder', `← ${folder}`))
      up.href = formatRoute({ page: 'folder', name: folder })
    }
    where.appendChild(h('p', 'panel-scene', scene.title))
    this.counter = head.appendChild(h('p', 'panel-counter'))
    this.title = this.el.appendChild(h('h1', 'panel-title'))
    this.title.setAttribute('aria-live', 'polite')
    this.body = this.el.appendChild(h('div', 'panel-body'))
    this.sequence = this.el.appendChild(h('ol', 'panel-sequence'))
    this.callout = this.el.appendChild(h('div', 'callout'))
    this.metrics = this.el.appendChild(h('dl', 'panel-metrics'))

    const nav = this.el.appendChild(h('nav', 'panel-nav'))
    nav.setAttribute('aria-label', 'Steps')
    // The head's counter again, for the sticky nav bar on narrow screens (hidden on wide ones).
    this.navCounter = nav.appendChild(h('span', 'nav-counter'))
    this.navCounter.setAttribute('aria-hidden', 'true')
    this.prevBtn = nav.appendChild(button('prev', '← Prev', () => actions.prev()))
    this.playBtn = nav.appendChild(button('autoplay', '', () => actions.toggleAutoplay()))
    this.nextBtn = nav.appendChild(button('next', 'Next →', () => actions.next()))
    this.setAutoplay(false)

    const list = this.el.appendChild(h('ol', 'step-list'))
    scene.steps.forEach((s, i) => {
      const b = button('step-item', '', () => actions.go(i))
      b.append(h('span', 'step-num', String(i + 1)), h('span', 'step-name', s.short ?? s.title))
      list.appendChild(h('li')).appendChild(b)
      this.steps.push(b)
    })

    this.buildLegend()

    const tools = this.el.appendChild(h('div', 'panel-tools'))
    tools.append(button('export', 'Export SVG', () => actions.exportSvg()), button('fit', 'Fit view', () => actions.fit()))
    if (actions.edit) tools.append(button('edit', 'Edit', actions.edit))
    this.el.appendChild(h('p', 'panel-keys', '← → steps · Home/End · Space autoplay · 0 fit · wheel / drag to zoom and pan'))

    for (const zone of [this.body, this.callout]) {
      zone.addEventListener('mouseover', (e) => {
        const ref = (e.target as Element).closest<HTMLElement>('[data-ref]')
        actions.hover(ref?.dataset.ref ?? null)
      })
      zone.addEventListener('mouseleave', () => actions.hover(null))
    }
  }

  /** Show `snap`; `backTo` is the title of the scene a drill-down came from (or null). */
  update(snap: Snapshot, backTo: string | null): void {
    const { step, index } = snap
    const n = this.scene.steps.length
    this.counter.textContent = `Step ${index + 1} / ${n}`
    this.navCounter.textContent = `${index + 1} / ${n}`
    this.title.textContent = step.title
    const body = Array.isArray(step.body) ? step.body.join('\n\n') : (step.body ?? '')
    this.body.innerHTML = parseMarkup(body) // parseMarkup escapes all input

    const seq = snap.flows.filter((f) => f.seqIndex !== undefined && f.label !== undefined)
    this.sequence.replaceChildren(...seq.map((f) => {
      const li = h('li', `kind-${f.kind}`)
      li.append(h('span', 'seq-num', circled(f.seqIndex!)), h('span', undefined, f.label!))
      return li
    }))
    this.sequence.hidden = seq.length === 0

    this.callout.hidden = !step.callout
    this.callout.className = `callout${step.callout ? ` callout-${step.callout.kind}` : ''}`
    this.callout.replaceChildren()
    if (step.callout) {
      this.callout.appendChild(h('strong', 'callout-kind', CALLOUT_LABEL[step.callout.kind]))
      const text = this.callout.appendChild(h('div', 'callout-text'))
      text.innerHTML = parseMarkup(step.callout.text)
    }

    const metrics = Object.entries(snap.metrics)
    this.metrics.replaceChildren(...metrics.map(([k, v]) => {
      const row = h('div', 'metric')
      row.append(h('dt', undefined, k), h('dd', undefined, String(v)))
      return row
    }))
    this.metrics.hidden = metrics.length === 0

    this.prevBtn.disabled = index === 0
    this.nextBtn.disabled = index === n - 1
    this.steps.forEach((b, i) => {
      if (i === index) b.setAttribute('aria-current', 'step')
      else b.removeAttribute('aria-current')
    })

    this.crumbSlot.replaceChildren()
    if (backTo !== null) this.crumbSlot.appendChild(button('breadcrumb', `← back to ${backTo}`, () => this.actions.back()))
  }

  setAutoplay(on: boolean): void {
    this.playBtn.textContent = on ? '❚❚ Pause' : '▶ Autoplay'
    this.playBtn.setAttribute('aria-pressed', String(on))
  }

  private buildLegend(): void {
    const kinds = usedKinds(this.scene)
    const zones = usedZoneStyles(this.scene)
    if (kinds.length === 0 && zones.length === 0) return
    const legend = this.el.appendChild(h('section', 'legend'))
    legend.appendChild(h('h2', undefined, 'Legend'))
    const list = legend.appendChild(h('ul'))
    for (const k of kinds) {
      const li = list.appendChild(h('li'))
      li.append(kindSwatch(k), h('span', undefined, FLOW_KINDS[k].label))
    }
    for (const z of zones) {
      const li = list.appendChild(h('li', 'legend-zone'))
      const names = z.labels.length > 3 ? `${z.labels.slice(0, 3).join(', ')} +${z.labels.length - 3}` : z.labels.join(', ')
      li.append(zoneSwatch(z.def), h('span', undefined, names))
    }
  }
}
