/**
 * The scene editor page (`#/edit/<scene id>/<step>`), dev server only: palette, canvas, step
 * strip and inspector around one `Store`. Loaded through a dynamic import, so builds leave it out.
 */
import '../styles/editor.css'
import type { GridPos, Scene } from '../model/types'
import { sceneIdProblem } from '../model/sceneId'
import { formatRoute } from '../router'
import { h } from '../ui/dom'
import { call, editorAvailable } from './api'
import { Canvas } from './canvas'
import { ask, prompt } from './dialogs'
import { button } from './forms'
import { Inspector } from './inspector'
import * as ops from './ops'
import { Palette } from './palette'
import { collectProblems } from './problems'
import { StepStrip } from './steps'
import { Store, type SaveHost } from './store'

/** Leaves the editor; resolves true when scene files were written, so the page must reload its scene list. */
export type Unmount = () => Promise<boolean>

const PROBLEMS_DELAY_MS = 150
/** What the mouse and the keyboard do, for the "?" button. Keep in step with `onKey` below and with canvas.ts. */
const HELP = [
  'Click a thing to select it. Shift+click selects several; Shift+drag on empty paper selects everything in the box. Drag empty paper to move the view, the wheel zooms.',
  'Drag a block to move it (Shift: bigger jumps, Alt: freely). Drag its corner square to resize it, and its round arrow button onto another block to connect them. Drag a zone by its border or its name.',
  'Double-click anything to rename it. Double-click an arrow to add a bend point; drag the point to move it, double-click it to remove it.',
  'Left side: click a block to add it, or drag it to its place. "/" jumps to the search.',
  'Arrow keys nudge the selected blocks; with nothing selected, Left and Right change the step (PageUp and PageDown always do).',
  'Delete removes what is selected. Ctrl+Z undo, Ctrl+Shift+Z redo, Ctrl+D copy, Ctrl+A select all blocks, Esc select nothing, G grid, 0 fit to the screen, Ctrl+S save now.',
  'Faded things are hidden in the current step. "Show or hide things" in the step panel switches them by clicking on the picture.',
]

/** A button that opens a short list of the rarer actions. A null entry draws a line between groups. */
function menu(caption: string, items: (HTMLElement | null)[]): HTMLDetailsElement {
  const box = h('details', 'ed-menu')
  box.appendChild(h('summary', 'btn ed-btn', caption))
  const list = box.appendChild(h('div', 'ed-menu-list'))
  for (const item of items) list.appendChild(item ?? h('hr', 'ed-menu-rule'))
  list.addEventListener('click', () => { box.open = false })
  return box
}

/**
 * Whether scene files were created, moved or deleted since the page loaded. The page's own scene
 * list is read once, so leaving the editor then means reloading the page.
 */
let filesChanged = false
const typingIn = (t: EventTarget | null): boolean =>
  t instanceof HTMLElement && (t instanceof HTMLInputElement || t instanceof HTMLTextAreaElement || t instanceof HTMLSelectElement || t.isContentEditable)

function message(root: HTMLElement, title: string, lines: string[], actions: HTMLElement[] = []): void {
  const page = h('section', 'page ed-message')
  page.appendChild(h('h1', 'page-title', title))
  for (const line of lines) page.appendChild(h('p', undefined, line))
  const row = page.appendChild(h('div', 'ed-actions'))
  const back = row.appendChild(h('a', 'btn', '← Scenes'))
  back.href = formatRoute({ page: 'index' })
  for (const a of actions) row.appendChild(a)
  root.replaceChildren(page)
}

/** Ask for an id and a title and create the scene; opens its editor. `ids` are the ids taken. */
/** A file name made from a scene's name: "My first scene" gives "my-first-scene". Empty when the name has no Latin letters or digits. */
export const fileName = (title: string): string => title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60).replace(/-+$/, '')

export async function newScene(ids: string[], suggestion = ''): Promise<void> {
  const values = await prompt('New scene', [
    { name: 'title', label: 'Name', placeholder: 'What the scene explains' },
    {
      name: 'id', label: 'File name (id)', value: suggestion, placeholder: 'my-scene', from: (v) => fileName(v.title),
      help: 'Small letters, digits and dashes. It becomes the file under src/scenes and the address of the scene. Start it with work/ to keep the scene private (git-ignored).',
    },
  ], 'Create', (v) => sceneIdProblem(v.id) ?? (ids.includes(v.id) ? 'a scene with this id already exists' : null))
  if (!values) return
  const res = await call('create', { id: values.id, title: values.title })
  if (res.status !== 200) {
    await ask('The scene was not created', [String(res.body.error ?? `the server answered ${res.status}`)], [{ label: 'OK', value: null, primary: true }], null)
    return
  }
  filesChanged = true
  location.hash = formatRoute({ page: 'edit', id: values.id, step: 0 })
}

async function sceneIds(): Promise<string[]> {
  const res = await call('list', {})
  const scenes = res.status === 200 && Array.isArray(res.body.scenes) ? (res.body.scenes as { id: string }[]) : []
  return scenes.map((s) => s.id)
}

/** Mount the editor of scene `id`. It loads the scene first; leaving before that is fine. */
export function mountEditor(root: HTMLElement, id: string, step: number): Unmount {
  let alive = true
  const ready = open(root, id, step, () => alive)
  return async () => {
    alive = false
    const wrote = await (await ready)()
    return wrote || filesChanged
  }
}

async function open(root: HTMLElement, id: string, step: number, alive: () => boolean): Promise<Unmount> {
  const none: Unmount = async () => false
  if (!editorAvailable()) {
    message(root, 'The editor needs the dev server', ['Scenes are edited as files, so the editor only works under "npm run dev".'])
    return none
  }
  root.replaceChildren(h('p', 'ed-loading', 'Loading the scene…'))
  const [loaded, known] = await Promise.all([call('scene', { id }), sceneIds()])
  if (!alive()) return none
  if (loaded.status === 404) {
    message(root, `No scene "${id}"`, ['There is no file for this id.'], [button('Create it', () => void newScene(known, sceneIdProblem(id) ? '' : id), { cls: 'primary' })])
    return none
  }
  if (loaded.status !== 200) {
    message(root, 'The scene cannot be opened', [
      String(loaded.body.error ?? `the server answered ${loaded.status}`),
      ...(loaded.body.detail ? [String(loaded.body.detail)] : []),
      'Fix the file in a text editor (or with "npm run scene -- check"), then reload this page.',
    ])
    return none
  }

  let ids = known
  let fileId = id
  const refreshIds = () => void sceneIds().then((next) => { ids = next })
  const view = h('div', 'editor')
  const toolbar = view.appendChild(h('header', 'ed-toolbar'))
  const main = view.appendChild(h('div', 'ed-main'))
  root.replaceChildren(view)

  const host: SaveHost = {
    save: (payload, keepalive) => call('save', payload, { keepalive }),
    confirmFlatten: (paths) => ask('Part of this file is written as code', [
      'The change touches values that the file computes (a variable, a function call or a shared constant). To save it, they are written out as plain data:',
      paths.slice(0, 8).join(', ') + (paths.length > 8 ? ` and ${paths.length - 8} more` : ''),
      'The scene will look the same. The rest of the file keeps its code and comments.',
    ], [{ label: 'Cancel', value: false }, { label: 'Write as plain data', value: true, primary: true }], false),
    confirmRewrite: (reason) => ask('The file has to be rewritten', [
      `The change cannot be patched into the file (${reason}).`,
      'It can be saved by writing the whole file again in the standard layout. Comments inside the scene and any code in it are lost.',
    ], [{ label: 'Cancel', value: false }, { label: 'Rewrite the file', value: true, danger: true }], false),
    resolveConflict: () => ask('The file changed on disk', [
      'Something else (a text editor, an agent, git) changed this scene\'s file after the editor loaded it.',
    ], [{ label: 'Load the file (drop my changes)', value: 'reload' as const }, { label: 'Keep my version', value: 'overwrite' as const, primary: true }], 'reload' as const),
    reload: async () => {
      const res = await call('scene', { id: store.fileId })
      if (res.status === 200) store.reset(res.body.scene as Scene, String(res.body.hash))
    },
    renamed: (next) => {
      history.replaceState(null, '', formatRoute({ page: 'edit', id: next, step: store.step }))
      // Right away, so the old id is free to take again; the list from the server follows.
      ids = [...ids.filter((x) => x !== fileId), next]
      fileId = next
      filesChanged = true
      refreshIds()
      syncToolbar()
    },
  }
  const store = new Store(loaded.body.scene as Scene, step, String(loaded.body.hash), host)

  // ---- panes -----------------------------------------------------------------------------------------
  const addNode = (type: string, at: GridPos | null) => {
    const where = at ?? canvas.centerCell()
    const spot = ops.freeSpot(store.scene, [ops.snap(where[0], 0.5), ops.snap(where[1], 0.5)])
    const made = ops.addNode(store.scene, type, spot, store.step)
    store.commit(made.scene, { select: [made.id] })
  }
  const palette = new Palette(main, {
    add: addNode,
    cellAt: (x, y) => (canvas.contains(x, y) ? canvas.cellAt(x, y) : null),
  })
  const center = main.appendChild(h('div', 'ed-center'))
  const canvas = new Canvas(center, store, { editLabel: (target) => inspector.editLabel(target) })
  const strip = new StepStrip(center, store)
  const inspector = new Inspector(main, { store, canvas, sceneIds: () => ids })

  // ---- toolbar ---------------------------------------------------------------------------------------
  const viewLink = toolbar.appendChild(h('a', 'btn ed-btn', '← View'))
  viewLink.title = 'See the scene as viewers do'
  const title = toolbar.appendChild(button('', () => inspector.show('scene'), { cls: 'ed-scene-title', title: 'Scene settings: its name, description and file name' }))
  const undo = toolbar.appendChild(button('Undo', () => store.undo(), { title: 'Undo (Ctrl+Z)' }))
  const redo = toolbar.appendChild(button('Redo', () => store.redo(), { title: 'Redo (Ctrl+Shift+Z)' }))
  toolbar.appendChild(h('span', 'ed-spacer'))
  const status = toolbar.appendChild(h('span', 'ed-status'))
  status.setAttribute('role', 'status')
  const saveNow = toolbar.appendChild(button('Save', () => void store.save(), { title: 'Save now (Ctrl+S)' }))
  const problemsBtn = toolbar.appendChild(button('', () => inspector.show('problems'), { cls: 'ed-problems-btn' }))
  const flows = toolbar.appendChild(button('Play movement', () => {
    canvas.setPlay(!canvas.playFlows)
    syncToolbar()
  }, { title: 'Play or stop the moving dots of this step' }))
  const grid = button('', () => toggleGrid(), { title: 'Show or hide the grid (G)' })
  const more = toolbar.appendChild(menu('More ▾', [
    button('Fit the picture to the screen', () => canvas.fit(), { title: 'Fit the picture to the screen (0)' }),
    grid,
    button('Scene settings', () => inspector.show('scene')),
    button('Mouse and keys', () => void ask('Mouse and keys', HELP, [{ label: 'Close', value: null, primary: true }], null)),
    null,
    button('New scene…', () => void newScene(ids), { title: 'Create another scene' }),
    button('Copy this scene…', () => void duplicateScene(), { title: 'Copy this scene under a new file name' }),
    button('Delete this scene…', () => void deleteScene(), { cls: 'danger', title: 'Delete this scene (the file is kept in .trash/)' }),
  ]))
  const closeMenu = (e: Event) => {
    if (more.open && e.target instanceof Node && !more.contains(e.target)) more.open = false
  }
  window.addEventListener('pointerdown', closeMenu, true)

  const toggleGrid = () => {
    canvas.setGrid(!canvas.showGrid)
    syncToolbar()
  }
  function syncToolbar(): void {
    viewLink.href = formatRoute({ page: 'scene', id: store.fileId, step: store.step })
    title.textContent = store.scene.title || store.scene.id
    document.title = `Edit: ${store.scene.title || store.scene.id}`
    undo.disabled = !store.canUndo
    redo.disabled = !store.canRedo
    grid.textContent = canvas.showGrid ? 'Hide the grid' : 'Show the grid'
    flows.setAttribute('aria-pressed', String(canvas.playFlows))
    const s = store.status
    status.className = `ed-status is-${s.kind}`
    status.textContent = s.kind === 'saved' ? 'Saved' : s.kind === 'dirty' ? 'Saving soon…' : s.kind === 'saving' ? 'Saving…' : s.message
    status.title = s.kind === 'error' || s.kind === 'blocked' ? s.message : ''
    saveNow.hidden = s.kind === 'saved' || s.kind === 'saving'
  }

  let problemsTimer: ReturnType<typeof setTimeout> | null = null
  function checkProblems(): void {
    problemsTimer = null
    const problems = collectProblems(store.scene)
    const errors = problems.filter((p) => p.level === 'error')
    inspector.setProblems(problems)
    canvas.setProblems(new Set(errors.flatMap((p) => (p.id === undefined ? [] : [p.id]))))
    const warnings = problems.length - errors.length
    // Nothing to say when all is well; what must be fixed comes before what is only worth a look.
    problemsBtn.hidden = problems.length === 0
    problemsBtn.textContent = errors.length ? `${errors.length} to fix` : `${warnings} to check`
    problemsBtn.title = 'Things the checks found in this scene'
    problemsBtn.classList.toggle('has-errors', errors.length > 0)
    problemsBtn.classList.toggle('has-warnings', errors.length === 0 && warnings > 0)
  }

  const offStore = store.on((c) => {
    if (c.transient) return
    syncToolbar()
    if (c.step) history.replaceState(null, '', formatRoute({ page: 'edit', id: store.fileId, step: store.step }))
    if (c.scene) {
      if (problemsTimer) clearTimeout(problemsTimer)
      problemsTimer = setTimeout(checkProblems, PROBLEMS_DELAY_MS)
    }
  })
  syncToolbar()
  checkProblems()
  history.replaceState(null, '', formatRoute({ page: 'edit', id: store.fileId, step: store.step }))

  // ---- scene files -----------------------------------------------------------------------------------
  async function duplicateScene(): Promise<void> {
    const values = await prompt('Copy the scene', [
      { name: 'id', label: 'File name (id) of the copy', value: `${store.fileId}-copy` },
      { name: 'title', label: 'Name', value: `${store.scene.title} (copy)` },
    ], 'Copy', (v) => sceneIdProblem(v.id) ?? (ids.includes(v.id) ? 'a scene with this id already exists' : null))
    if (!values) return
    await store.save()
    const res = await call('duplicate', { id: store.fileId, newId: values.id, title: values.title })
    if (res.status !== 200) {
      await ask('The scene was not copied', [String(res.body.error ?? `the server answered ${res.status}`)], [{ label: 'OK', value: null, primary: true }], null)
      return
    }
    filesChanged = true
    location.hash = formatRoute({ page: 'edit', id: values.id, step: 0 })
  }

  async function deleteScene(): Promise<void> {
    const sure = await ask(`Delete "${store.scene.title || store.fileId}"?`, [
      'The scene disappears from the app. Its file is moved to .trash/scenes/ in the project, so it can be brought back by hand.',
    ], [{ label: 'Cancel', value: false }, { label: 'Delete the scene', value: true, danger: true }], false)
    if (!sure) return
    const res = await call('delete', { id: store.fileId })
    if (res.status !== 200) {
      await ask('The scene was not deleted', [String(res.body.error ?? `the server answered ${res.status}`)], [{ label: 'OK', value: null, primary: true }], null)
      return
    }
    store.abandon()
    filesChanged = true
    location.hash = formatRoute({ page: 'index' })
  }

  // ---- keyboard --------------------------------------------------------------------------------------
  const removeSelection = () => {
    if (store.selection.length) store.commit(ops.removeIds(store.scene, store.selection))
  }
  const nudge = (dx: number, dy: number, e: KeyboardEvent) => {
    const scene = store.scene
    const nodes = [...new Set(store.selection.flatMap((x) => (ops.kindOf(scene, x) === 'group' ? ops.groupMembers(scene, x) : ops.kindOf(scene, x) === 'node' ? [x] : [])))]
    if (nodes.length === 0) return false
    const k = e.shiftKey ? 0.5 : 0.1
    store.commit(ops.moveNodes(scene, nodes, dx * k, dy * k), { merge: 'nudge' })
    return true
  }
  const onKey = (e: KeyboardEvent) => {
    if (document.querySelector('dialog[open]')) return
    if (more.open && e.key === 'Escape') {
      more.open = false
      return
    }
    const mod = e.ctrlKey || e.metaKey
    const key = e.key.length === 1 ? e.key.toLowerCase() : e.key
    if (mod && key === 's') {
      e.preventDefault()
      if (document.activeElement instanceof HTMLElement) document.activeElement.blur()
      void store.save()
      return
    }
    if (typingIn(e.target)) {
      // Text fields keep their own keys (and their own undo); Esc gives the keyboard back to the canvas.
      if (key === 'Escape' && e.target instanceof HTMLElement && !e.target.matches('.ed-search')) e.target.blur()
      return
    }
    let used = true
    if (mod && key === 'z') e.shiftKey ? store.redo() : store.undo()
    else if (mod && key === 'y') store.redo()
    else if (mod && key === 'd') {
      const made = ops.duplicateNodes(store.scene, store.selection.filter((x) => ops.kindOf(store.scene, x) === 'node'), store.step)
      if (made.ids.length) store.commit(made.scene, { select: made.ids })
    } else if (mod && key === 'a') store.select(Object.keys(store.scene.nodes))
    else if (mod || e.altKey) used = false
    else if (key === 'Delete' || key === 'Backspace') removeSelection()
    else if (key === 'Escape') {
      if (!inspector.cancelPick()) store.select([])
    } else if (key === 'g') toggleGrid()
    else if (key === '0') canvas.fit()
    else if (key === '/') palette.focusSearch()
    else if (key === 'ArrowLeft') nudge(-1, 0, e) || store.setStep(store.step - 1)
    else if (key === 'ArrowRight') nudge(1, 0, e) || store.setStep(store.step + 1)
    else if (key === 'ArrowUp') used = nudge(0, -1, e)
    else if (key === 'ArrowDown') used = nudge(0, 1, e)
    else if (key === 'PageUp') store.setStep(store.step - 1)
    else if (key === 'PageDown') store.setStep(store.step + 1)
    else used = false
    if (used) e.preventDefault()
  }
  window.addEventListener('keydown', onKey)

  const onUnload = (e: BeforeUnloadEvent) => {
    if (store.status.kind === 'saved') return
    void store.save(true)
    // Only what cannot save by itself needs the person to stay.
    if (store.status.kind === 'blocked' || store.status.kind === 'error') e.preventDefault()
  }
  window.addEventListener('beforeunload', onUnload)

  return async () => {
    window.removeEventListener('keydown', onKey)
    window.removeEventListener('pointerdown', closeMenu, true)
    window.removeEventListener('beforeunload', onUnload)
    if (problemsTimer) clearTimeout(problemsTimer)
    await store.save()
    store.close()
    offStore()
    inspector.destroy()
    strip.destroy()
    canvas.destroy()
    palette.destroy()
    root.replaceChildren()
    return store.wrote
  }
}
