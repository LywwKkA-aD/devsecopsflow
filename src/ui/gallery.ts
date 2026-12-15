import { componentInfo, variantsOf } from '../components/catalog'
import { listComponents, REQUIRED_TYPES, type Category } from '../components/registry'
import { resolveSteps } from '../model/resolve'
import type { NodeState, Scene } from '../model/types'
import { Stage } from '../render/stage'
import { h } from './dom'

/** The states every gallery card shows, left to right. */
const GALLERY_STATES: NodeState[] = ['ok', 'warn', 'error', 'off', 'planned']

/** One row of the component, one node per state, labelled with the state; then one node per variant. */
function sampleScene(type: string): Scene {
  const nodes: Scene['nodes'] = {}
  const state: Record<string, NodeState> = {}
  GALLERY_STATES.forEach((s, i) => {
    nodes[s] = { type, at: [i, 0], label: s }
    state[s] = s
  })
  // Variants get a second row, labelled `variant: <name>`.
  variantsOf(type).forEach((v, i) => {
    nodes[`variant-${v}`] = { type, at: [i * 1.5, 1], size: [1.5, 1], label: `variant: ${v}`, variant: v }
  })
  return { id: `gallery/${type}`, title: type, nodes, steps: [{ title: type, show: '*', state }] }
}

/** Every registered component, grouped by category, each in GALLERY_STATES. */
export function mountGallery(root: HTMLElement): void {
  const page = h('section', 'page gallery-page')
  const all = listComponents()
  page.appendChild(h('h1', 'page-title', 'Components'))
  page.appendChild(h('p', 'page-lead', `${all.length} component types, each shown as ${GALLERY_STATES.join(' · ')}.`))
  for (const cat of Object.keys(REQUIRED_TYPES) as Category[]) {
    const items = all.filter((c) => c.def.category === cat)
    if (items.length === 0) continue
    const section = page.appendChild(h('section', 'gallery-category'))
    section.appendChild(h('h2', undefined, cat))
    const grid = section.appendChild(h('div', 'gallery-grid'))
    for (const { type } of items) {
      const card = grid.appendChild(h('figure', 'gallery-card'))
      card.dataset.type = type
      const host = card.appendChild(h('div', 'gallery-stage'))
      const scene = sampleScene(type)
      const stage = new Stage(host, scene)
      stage.apply(resolveSteps(scene)[0], { instant: true })
      host.style.aspectRatio = `${stage.bounds.w} / ${stage.bounds.h}`
      const caption = card.appendChild(h('figcaption'))
      caption.appendChild(h('code', undefined, type))
      const summary = componentInfo(type)?.summary
      if (summary) caption.appendChild(h('span', 'gallery-summary', summary))
    }
  }
  root.replaceChildren(page)
}
