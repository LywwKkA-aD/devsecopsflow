import '@fontsource/inter/400.css'
import '@fontsource/inter/600.css'
import './styles/theme.css'
import './styles/app.css'
import './styles/ui.css'
import './components'
import { parseRoute } from './router'
import { findScene, loadScenes } from './scenes'
import { showNotFound } from './ui/errorOverlay'
import { mountGallery } from './ui/gallery'
import { mountFolder, mountIndex } from './ui/indexPage'
import { mountViewer } from './ui/viewer'
import { h } from './ui/dom'

const APP = 'devsecopsflow'
const THEME_KEY = 'devsecopsflow:theme'

// ---- theme: follows prefers-color-scheme until the toggle stores a choice ----------------------
const darkQuery = matchMedia('(prefers-color-scheme: dark)')
const storedTheme = (): string | null => {
  try { return localStorage.getItem(THEME_KEY) } catch { return null }
}
function setTheme(button: HTMLButtonElement, theme: 'light' | 'dark'): void {
  document.documentElement.dataset.theme = theme
  button.textContent = theme === 'dark' ? '☀ Light' : '☾ Dark'
  button.setAttribute('aria-label', `Switch to ${theme === 'dark' ? 'light' : 'dark'} theme`)
}
function applyTheme(button: HTMLButtonElement): void {
  const stored = storedTheme()
  setTheme(button, stored === 'dark' || stored === 'light' ? stored : darkQuery.matches ? 'dark' : 'light')
}

// ---- shell -------------------------------------------------------------------------------------
const app = document.querySelector<HTMLDivElement>('#app')!
const header = app.appendChild(h('header', 'app-header'))
const brand = header.appendChild(h('a', 'brand', APP))
brand.href = '#/'
const nav = header.appendChild(h('nav', 'app-nav'))
const links = { index: nav.appendChild(h('a', undefined, 'Scenes')), gallery: nav.appendChild(h('a', undefined, 'Gallery')) }
links.index.href = '#/'
links.gallery.href = '#/gallery'
const themeBtn = header.appendChild(h('button', 'btn theme-toggle'))
themeBtn.type = 'button'
themeBtn.addEventListener('click', () => {
  const next = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark'
  try { localStorage.setItem(THEME_KEY, next) } catch { /* storage blocked: this page only */ }
  setTheme(themeBtn, next)
})
darkQuery.addEventListener('change', () => applyTheme(themeBtn))
applyTheme(themeBtn)
const main = app.appendChild(h('main', 'app-main'))

// ---- router ------------------------------------------------------------------------------------
const scenesReady = loadScenes()
/** Leaves the page that is mounted. The editor answers true when it wrote scene files: the scene list is stale then. */
let unmount: (() => void | Promise<boolean>) | null = null
let mountedScene: string | null = null
let leaving: Promise<boolean> = Promise.resolve(false)
let renders = 0

async function render(): Promise<void> {
  const run = ++renders
  const scenes = await scenesReady
  const route = parseRoute(location.hash)
  const found = route.page === 'scene' ? findScene(scenes, route.id, route.step) : null
  if (found && found.scene.id === mountedScene) return // the viewer syncs its own step
  if (unmount) {
    const leave = unmount
    unmount = null
    leaving = Promise.resolve(leave()).then((stale) => stale === true)
  }
  mountedScene = null
  if (await leaving) return location.reload()
  if (run !== renders) return // a newer navigation took over while the editor was saving
  main.replaceChildren()
  main.scrollTop = 0
  const current = route.page === 'folder' ? 'index' : route.page
  for (const [page, a] of Object.entries(links)) {
    if (page === current) a.setAttribute('aria-current', 'page')
    else a.removeAttribute('aria-current')
  }
  document.title = APP
  if (route.page === 'index') mountIndex(main, scenes)
  else if (route.page === 'folder') {
    document.title = `${route.name} · ${APP}`
    mountFolder(main, scenes, route.name)
  }
  else if (route.page === 'gallery') {
    document.title = `Gallery · ${APP}`
    mountGallery(main)
  } else if (route.page === 'edit') {
    document.title = `Edit · ${APP}`
    if (import.meta.env.DEV) {
      // Dev only: the editor writes scene files through the dev server, so builds leave it out.
      const { mountEditor } = await import('./editor/editor')
      if (run !== renders) return
      unmount = mountEditor(main, route.id, route.step)
    } else showNotFound(main, `edit/${route.id}`)
  } else if (found) {
    mountedScene = found.scene.id
    document.title = `${found.scene.title} · ${APP}`
    unmount = mountViewer(main, found.scene, found.step, scenes)
  } else showNotFound(main, route.id)
}

// hashchange only: a hash navigation also fires popstate, and listening to both mounted every page
// twice. Same-hash history moves (the breadcrumb) are the viewer's own popstate listener's job.
window.addEventListener('hashchange', () => void render())
void render()
