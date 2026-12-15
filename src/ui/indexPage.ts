import type { Scene } from '../model/types'
import { formatRoute } from '../router'
import { canEdit, h } from './dom'

export interface SceneFolder { name: string | null; scenes: Scene[] }

/** Scene titles a folder card lists before "+N more". */
const PREVIEW = 4

const byOrder = (a: Scene, b: Scene) =>
  (a.order ?? Infinity) - (b.order ?? Infinity) || a.id.localeCompare(b.id)

const folderOf = (s: Scene): string | null => s.folder?.trim() || null

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`

/** Scenes without a folder first, then folders by name; inside each, by `order`, then id. */
export function groupByFolder(scenes: Scene[]): SceneFolder[] {
  const map = new Map<string | null, Scene[]>()
  for (const s of scenes) {
    const key = folderOf(s)
    map.set(key, [...(map.get(key) ?? []), s])
  }
  const names = [...map.keys()].filter((k): k is string => k !== null).sort((a, b) => a.localeCompare(b))
  const keys = map.has(null) ? [null, ...names] : names
  return keys.map((name) => ({ name, scenes: [...(map.get(name) ?? [])].sort(byOrder) }))
}

function sceneCards(scenes: Scene[]): HTMLElement {
  const list = h('ul', 'scene-cards')
  for (const s of scenes) {
    const card = list.appendChild(h('li')).appendChild(h('a', 'scene-card'))
    card.href = formatRoute({ page: 'scene', id: s.id, step: 0 })
    card.appendChild(h('h2', 'scene-title', s.title))
    if (s.summary) card.appendChild(h('p', 'scene-summary', s.summary))
    const foot = card.appendChild(h('div', 'scene-foot'))
    const tags = foot.appendChild(h('ul', 'tags'))
    for (const t of [...(s.private ? ['private'] : []), ...(s.tags ?? [])]) tags.appendChild(h('li', 'tag', t))
    foot.appendChild(h('span', 'step-count', plural(s.steps.length, 'step')))
  }
  return list
}

function folderCards(folders: SceneFolder[]): HTMLElement {
  const list = h('ul', 'scene-cards folder-cards')
  for (const f of folders) {
    if (f.name === null) continue
    const card = list.appendChild(h('li')).appendChild(h('a', 'scene-card folder-card'))
    card.href = formatRoute({ page: 'folder', name: f.name })
    card.appendChild(h('h2', 'scene-title', f.name))
    const titles = card.appendChild(h('ul', 'folder-preview'))
    for (const s of f.scenes.slice(0, PREVIEW)) titles.appendChild(h('li', undefined, s.title))
    const more = f.scenes.length - PREVIEW
    if (more > 0) titles.appendChild(h('li', 'folder-more', `+${more} more`))
    const foot = card.appendChild(h('div', 'scene-foot'))
    foot.appendChild(h('span', 'step-count', plural(f.scenes.length, 'scene')))
  }
  return list
}

/** Scene index: folder cards first, then cards of the scenes that have no folder. */
export function mountIndex(root: HTMLElement, scenes: Scene[]): void {
  const page = h('section', 'page index-page')
  page.appendChild(h('h1', 'page-title', 'Scenes'))
  page.appendChild(h('p', 'page-lead', 'Hand-drawn system diagrams you step through: pick one, then use ← → or the step list.'))
  // `import.meta.env.DEV` is spelled out so that builds drop the branch and with it the editor chunk.
  if (import.meta.env.DEV && canEdit()) {
    const add = page.appendChild(h('button', 'btn new-scene', '+ New scene'))
    add.type = 'button'
    // The editor is a separate chunk that only the dev server has.
    add.addEventListener('click', () => void import('../editor/editor').then((m) => m.newScene(scenes.map((s) => s.id))))
  }
  if (scenes.length === 0) page.appendChild(h('p', 'empty', canEdit() ? 'No scenes yet. Create one with the button above, or with "npm run scene -- new <id>".' : 'No scenes yet.'))
  const groups = groupByFolder(scenes)
  if (groups.some((g) => g.name !== null)) page.appendChild(folderCards(groups))
  const loose = groups.find((g) => g.name === null)
  if (loose) page.appendChild(sceneCards(loose.scenes))
  root.replaceChildren(page)
}

/** One folder: a way back to the index and the cards of its scenes. */
export function mountFolder(root: HTMLElement, scenes: Scene[], name: string): void {
  const page = h('section', 'page index-page')
  const back = page.appendChild(h('a', 'page-back', '← Scenes'))
  back.href = formatRoute({ page: 'index' })
  page.appendChild(h('h1', 'page-title', name))
  const inside = groupByFolder(scenes).find((g) => g.name === name.trim())?.scenes ?? []
  page.appendChild(h('p', 'page-lead', inside.length ? plural(inside.length, 'scene') : 'No scenes in this folder.'))
  if (inside.length) page.appendChild(sceneCards(inside))
  root.replaceChildren(page)
}
