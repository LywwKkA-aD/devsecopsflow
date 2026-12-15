/**
 * The right-hand pane: every field of the selected element (or of the scene), what the element
 * does in the current step, the whole current step, and the list of problems. The forms are
 * generated from the tables in `fields.ts`; `WIDGETS` holds the controls that are more than one input.
 */
import { variantsOf } from '../components/catalog'
import { hasComponent, listComponents, REQUIRED_TYPES } from '../components/registry'
import { resolveSteps } from '../model/resolve'
import { sceneIdProblem } from '../model/sceneId'
import type { Callout, EdgeDef, Effects, Flow, GridPos, GroupDef, NodeDef, NodeState, Scene, Step, Tag, Tone } from '../model/types'
import { TONE_VALUES } from '../model/validate'
import { h } from '../ui/dom'
import type { Canvas } from './canvas'
import { drawable } from './drawable'
import {
  CALLOUT_FIELDS, EDGE_FIELDS, FLOW_FIELDS, GROUP_FIELDS, NODE_FIELDS, SCENE_FIELDS, STATE_OPTIONS, STEP_FIELDS,
  type CustomEditor, type FieldSpec,
} from './fields'
import { addSelect, button, checkbox, chips, group, numberInput, row, selectInput, textInput, type NumberOpts, type Option } from './forms'
import * as ops from './ops'
import type { Problem } from './problems'
import type { Store } from './store'

export interface InspectorEnv {
  store: Store
  canvas: Canvas
  /** Ids of the scenes that exist, for links and for the id check. */
  sceneIds(): string[]
}

export type Tab = 'element' | 'step' | 'problems'

/** What a widget gets: the field, its value now, and how to change it. */
export interface Ctx {
  key: string
  field: string
  spec: FieldSpec
  value: unknown
  owner: Record<string, unknown>
  /** Set the field; `undefined` removes the key. `typing` marks an edit made by typing in a text field. */
  set(value: unknown, typing?: boolean): void
  /** The flow being edited, for widgets inside a flow card. */
  flow?: { list: ops.FlowList; index: number }
  /** The id of the element being edited. */
  self?: string
}

type Setter = (field: string, value: unknown, merge: string | undefined) => void
type Widget = (this: Inspector, c: Ctx) => HTMLElement
type Rec<T> = Record<string, T>

const KIND_NAME: Record<ops.Kind, string> = { node: 'Node', edge: 'Edge', group: 'Zone' }
const KIND_GROUP: Record<ops.Kind, string> = { node: 'Nodes', edge: 'Edges', group: 'Zones' }
/** Custom editors that are one input, so their row can be a `<label>`. */
const SINGLE = new Set<CustomEditor>(['component', 'variant', 'sceneLink', 'nodeRef', 'stringList', 'gridCell', 'body', 'flowAfter'])
const note = (text: string): HTMLElement => h('p', 'ed-note', text)
const numeric = (s: string): boolean => /^-?\d+(\.\d+)?$/.test(s.trim())

export class Inspector {
  readonly el: HTMLElement
  tab: Tab = 'element'
  private body: HTMLElement | null = null
  private problems: Problem[] = []
  private readonly open = new Set<string>()
  private pick: { list: ops.FlowList; index: number | null; path: string[] } | null = null
  private typingKey: string | null = null
  private lastSelection = ''
  private lastStep: number
  private readonly off: () => void

  // Members without `private` below are what the widgets at the end of the file use.
  constructor(host: HTMLElement, readonly env: InspectorEnv) {
    this.el = host.appendChild(h('aside', 'ed-inspector'))
    this.el.setAttribute('aria-label', 'Properties')
    this.lastStep = env.store.step
    this.off = env.store.on((c) => {
      if (c.transient || !(c.scene || c.step || c.selection)) return
      const store = env.store
      const sel = store.selection.join('\n')
      if (sel !== this.lastSelection) {
        this.lastSelection = sel
        if (store.selection.length && !this.pick) this.tab = 'element'
      }
      if (store.step !== this.lastStep) {
        this.lastStep = store.step
        this.stopPick()
      }
      this.render()
    })
    this.render()
  }

  destroy(): void {
    this.off()
    this.env.canvas.setPicking(null)
    this.el.remove()
  }

  /** New check results. Only the tab caption changes unless the list itself is on screen: a re-render here would interrupt typing. */
  setProblems(problems: Problem[]): void {
    this.problems = problems
    if (this.tab === 'problems') return this.render()
    const tab = this.el.querySelector<HTMLElement>('[data-key="tab:problems"]')
    if (!tab) return
    tab.textContent = this.problemsCaption()
    tab.classList.toggle('has-errors', problems.some((p) => p.level === 'error'))
  }

  private problemsCaption(): string {
    return this.problems.length ? `Problems (${this.problems.length})` : 'Problems'
  }

  show(tab: Tab): void {
    this.tab = tab
    this.render()
  }

  /** Put the cursor into the label of `id` (a double click on the canvas). */
  editLabel(id: string): void {
    const store = this.env.store
    const kind = ops.kindOf(store.scene, id)
    if (!kind) return
    store.select([id])
    this.tab = 'element'
    this.render()
    const input = this.el.querySelector<HTMLInputElement>(`[data-key="${CSS.escape(`${kind}:${id}.label`)}"]`)
    input?.focus()
    input?.select()
  }

  /** Leave path picking; false when it was not on. */
  cancelPick(): boolean {
    if (!this.pick) return false
    this.stopPick()
    this.render()
    return true
  }

  // ---- plumbing --------------------------------------------------------------------------------------

  get scene(): Scene { return this.env.store.scene }
  get step(): number { return this.env.store.step }

  private commit(next: Scene, merge?: string, opts: { select?: string[]; step?: number } = {}): void {
    this.env.store.commit(next, { merge, ...opts })
  }

  /** Run a change that comes from typing in the field `key`: the re-render keeps the text exactly as typed. */
  typing(key: string, fn: () => void): void {
    const outer = this.typingKey
    this.typingKey = outer ?? key // the field being typed in wins over the form field it belongs to
    try { fn() } finally { this.typingKey = outer }
  }

  private render(): void {
    const active = document.activeElement
    let key: string | undefined
    let raw: string | undefined
    let caret: [number | null, number | null] = [null, null]
    if (active instanceof HTMLElement && this.el.contains(active)) {
      key = active.dataset.key
      if (active instanceof HTMLInputElement || active instanceof HTMLTextAreaElement) {
        raw = active.value
        try { caret = [active.selectionStart, active.selectionEnd] } catch { /* number fields have no caret */ }
      }
    }
    const scroll = this.body?.scrollTop ?? 0

    const tabs = h('div', 'ed-tabs')
    tabs.setAttribute('role', 'tablist')
    const errors = this.problems.filter((p) => p.level === 'error').length
    const names: [Tab, string][] = [
      ['element', this.env.store.selection.length ? 'Selection' : 'Scene'],
      ['step', `Step ${this.step + 1}`],
      ['problems', this.problemsCaption()],
    ]
    for (const [tab, label] of names) {
      const b = tabs.appendChild(h('button', `ed-tab${tab === 'problems' && errors ? ' has-errors' : ''}`, label))
      b.type = 'button'
      b.dataset.key = `tab:${tab}`
      b.setAttribute('role', 'tab')
      b.setAttribute('aria-selected', String(this.tab === tab))
      b.addEventListener('click', () => this.show(tab))
    }
    const body = h('div', 'ed-inspector-body')
    body.setAttribute('role', 'tabpanel')
    if (this.pick) body.appendChild(this.pickBanner())
    if (this.tab === 'element') body.appendChild(this.elementTab())
    else if (this.tab === 'step') body.appendChild(this.stepTab())
    else body.appendChild(this.problemsTab())
    this.el.replaceChildren(tabs, body)
    this.body = body
    body.scrollTop = scroll

    if (key === undefined) return
    const next = this.el.querySelector<HTMLElement>(`[data-key="${CSS.escape(key)}"]`)
    if (!next) return
    next.focus({ preventScroll: true })
    if ((next instanceof HTMLInputElement || next instanceof HTMLTextAreaElement) && raw !== undefined) {
      if (this.typingKey === key) next.value = raw
      try {
        if (caret[0] !== null) next.setSelectionRange(caret[0], caret[1])
      } catch { /* not a text field */ }
    }
  }

  /** The form for one object, a row per entry of its field table. */
  private fields(table: Rec<FieldSpec>, owner: object, scope: string, set: Setter, extra: Partial<Ctx> = {}): HTMLElement {
    const box = h('div', 'ed-fields')
    const rec = owner as Rec<unknown>
    for (const [field, spec] of Object.entries(table)) {
      const key = `${scope}.${field}`
      const ctx: Ctx = {
        key, field, spec, value: rec[field], owner: rec, ...extra,
        set: (value, typing = false) => {
          if (typing) this.typing(key, () => set(field, value, key))
          else set(field, value, undefined)
        },
      }
      box.appendChild(this.control(ctx))
    }
    return box
  }

  private control(c: Ctx): HTMLElement {
    const { control, label, help } = c.spec
    if (control.kind === 'text') {
      const input = textInput(c.key, typeof c.value === 'string' ? c.value : '', (v) => c.set(v === '' && !control.required ? undefined : v, true), control)
      return row(label, input, help)
    }
    if (control.kind === 'number') {
      return row(label, numberInput(c.key, typeof c.value === 'number' ? c.value : undefined, (v) => c.set(v), control), help)
    }
    if (control.kind === 'select') {
      const options: Option<unknown>[] = control.options.map((o) => ({ label: String(o), value: o }))
      if (control.unset !== undefined) options.unshift({ label: control.unset, value: undefined })
      return row(label, selectInput(c.key, options, c.value, (v) => c.set(v)), help)
    }
    if (control.kind === 'bool') {
      if (control.default === 'auto') {
        const options: Option<unknown>[] = [{ label: 'auto', value: undefined }, { label: 'yes', value: true }, { label: 'no', value: false }]
        return row(label, selectInput(c.key, options, c.value, (v) => c.set(v)), help)
      }
      const dflt = control.default
      const box = checkbox(c.key, label, c.value === undefined ? dflt : c.value === true, (v) => c.set(v === dflt ? undefined : v))
      if (help) box.appendChild(h('small', 'ed-help', help))
      return group('ed-field', box)
    }
    return row(label, WIDGETS[control.editor].call(this, c), help, !SINGLE.has(control.editor))
  }

  /** Options for picking elements, grouped by kind. */
  idOptions(kinds: ops.Kind[], exclude: Iterable<string> = []): Option<string>[] {
    const skip = new Set(exclude)
    const scene = this.scene
    const out: Option<string>[] = []
    const add = (kind: ops.Kind, rec: Rec<{ label?: string }> | undefined) => {
      if (!kinds.includes(kind)) return
      for (const [id, def] of Object.entries(rec ?? {})) {
        if (!skip.has(id)) out.push({ label: def.label && def.label !== id ? `${id} · ${def.label}` : id, value: id, group: kinds.length > 1 ? KIND_GROUP[kind] : undefined })
      }
    }
    add('node', scene.nodes)
    add('edge', scene.edges)
    add('group', scene.groups)
    return out
  }

  idChips(key: string, ids: string[], onRemove: (id: string, i: number) => void): HTMLElement {
    const known = (id: string) => ops.kindOf(this.scene, id) !== null
    return chips(key, ids.map((id) => ({ id, bad: !known(id) })), onRemove, (id) => { if (known(id)) this.env.store.select([id]) })
  }

  /** A list of element ids: chips, a dropdown to add one, and a button to add what is selected. */
  idList(c: Ctx, kinds: ops.Kind[], exclude: string[] = []): HTMLElement {
    const list = (c.value as string[] | undefined) ?? []
    const put = (next: string[]) => c.set(next.length ? next : undefined)
    const selected = this.env.store.selection.filter((id) => !list.includes(id) && !exclude.includes(id) && kinds.includes(ops.kindOf(this.scene, id)!))
    return group('ed-list',
      list.length > 0 && this.idChips(c.key, list, (_, i) => put(list.filter((_, k) => k !== i))),
      group('ed-inline',
        addSelect(`${c.key}:add`, 'add…', this.idOptions(kinds, [...list, ...exclude]), (id) => put([...list, id])),
        selected.length > 0 && button(`+ selected (${selected.length})`, () => put([...list, ...selected]), { key: `${c.key}:sel` }),
      ),
    )
  }

  pair(key: string, captions: [string, string], values: [number | undefined, number | undefined], on: (a: number | undefined, b: number | undefined) => void, opts: NumberOpts = {}): HTMLElement {
    const cell = (i: 0 | 1) => {
      const wrap = h('label', 'ed-pair-cell')
      wrap.appendChild(h('span', undefined, captions[i]))
      wrap.appendChild(numberInput(`${key}:${i}`, values[i], (v) => (i === 0 ? on(v, values[1]) : on(values[0], v)), opts))
      return wrap
    }
    return group('ed-pair', cell(0), cell(1))
  }

  // ---- element tab -----------------------------------------------------------------------------------

  private elementTab(): HTMLElement {
    const store = this.env.store
    const scene = this.scene
    const sel = store.selection
    if (sel.length === 0) {
      return group('ed-section',
        h('h2', 'ed-title', 'Scene'),
        note('Nothing is selected, so these are the scene\'s own settings. Click an element on the canvas to edit it.'),
        this.fields(SCENE_FIELDS, scene, 'scene', (field, value, merge) => this.commit(ops.updateScene(scene, { [field]: value }), merge)),
      )
    }
    if (sel.length > 1) return this.manyTab(sel)
    const id = sel[0]
    const kind = ops.kindOf(scene, id)!
    const box = group('ed-section', h('h2', 'ed-title', `${KIND_NAME[kind]}`))
    box.appendChild(this.idField(id, kind))
    const scope = `${kind}:${id}`
    if (kind === 'node') {
      box.appendChild(this.fields(NODE_FIELDS, scene.nodes[id], scope, (f, v, m) => this.commit(ops.updateNode(scene, id, { [f]: v } as Partial<NodeDef>), m), { self: id }))
    } else if (kind === 'edge') {
      box.appendChild(this.fields(EDGE_FIELDS, scene.edges![id], scope, (f, v, m) => this.commit(ops.updateEdge(scene, id, { [f]: v } as Partial<EdgeDef>), m), { self: id }))
    } else {
      box.appendChild(this.fields(GROUP_FIELDS, scene.groups![id], scope, (f, v, m) => this.commit(ops.updateGroup(scene, id, { [f]: v } as Partial<GroupDef>), m), { self: id }))
    }
    box.appendChild(this.inStep([id], kind))
    const actions = box.appendChild(h('div', 'ed-actions'))
    if (kind === 'node') {
      actions.appendChild(button('Duplicate', () => this.duplicate([id]), { title: 'Duplicate (Ctrl+D)' }))
    } else if (kind === 'edge') {
      actions.appendChild(button('Reverse', () => this.commit(ops.reverseEdge(scene, id)), { title: 'Swap the two ends' }))
    } else {
      actions.appendChild(button('Select its nodes', () => store.select(ops.groupMembers(scene, id))))
    }
    actions.appendChild(button(kind === 'group' ? 'Delete the zone' : 'Delete', () => this.commit(ops.removeIds(scene, [id])), {
      cls: 'danger', title: kind === 'group' ? 'Delete the zone; its nodes stay' : 'Delete (Del)',
    }))
    return box
  }

  private idField(id: string, kind: ops.Kind): HTMLElement {
    const error = h('small', 'ed-error')
    const input = textInput(`${kind}:${id}#id`, id, (v) => {
      const to = v.trim()
      if (to === id) return void (error.textContent = '')
      const problem = ops.renameProblem(this.scene, id, to)
      if (problem) {
        error.textContent = problem
        return
      }
      this.commit(ops.renameId(this.scene, id, to), undefined, { select: [to] })
    }, { lazy: true })
    const wrap = row('Id', input, 'The name used in steps, flows and [[links]]. Renaming updates every reference.')
    wrap.appendChild(error)
    return wrap
  }

  private duplicate(ids: string[]): void {
    const made = ops.duplicateNodes(this.scene, ids, this.step)
    if (made.ids.length) this.commit(made.scene, undefined, { select: made.ids })
  }

  private manyTab(sel: string[]): HTMLElement {
    const store = this.env.store
    const scene = this.scene
    const nodes = sel.filter((id) => ops.kindOf(scene, id) === 'node')
    const box = group('ed-section', h('h2', 'ed-title', `${sel.length} elements`))
    box.appendChild(this.idChips('many', sel, (id) => store.select(sel.filter((x) => x !== id))))
    box.appendChild(this.inStep(sel, null))
    const actions = box.appendChild(h('div', 'ed-actions'))
    if (nodes.length >= 1) {
      actions.appendChild(button('Zone around them', () => {
        const made = ops.addGroup(scene, nodes, this.step)
        if (made) this.commit(made.scene, undefined, { select: [made.id] })
      }, { title: 'Make a zone that holds the selected nodes' }))
    }
    if (nodes.length === 2) {
      actions.appendChild(button(`Connect ${nodes[0]} → ${nodes[1]}`, () => {
        const made = ops.addEdge(scene, nodes[0], nodes[1], this.step)
        if (made) this.commit(made.scene, undefined, { select: [made.id] })
      }))
    }
    if (nodes.length >= 2) {
      const align = (axis: 0 | 1) => {
        const to = scene.nodes[nodes[0]].at[axis]
        let next = scene
        for (const id of nodes) {
          const at = [...next.nodes[id].at] as GridPos
          at[axis] = to
          next = ops.updateNode(next, id, { at })
        }
        this.commit(next)
      }
      actions.appendChild(button('Align in a row', () => align(1), { title: `Give all the row of ${nodes[0]}` }))
      actions.appendChild(button('Align in a column', () => align(0), { title: `Give all the column of ${nodes[0]}` }))
    }
    if (nodes.length) actions.appendChild(button('Duplicate', () => this.duplicate(nodes), { title: 'Duplicate (Ctrl+D)' }))
    actions.appendChild(button('Delete', () => this.commit(ops.removeIds(scene, sel)), { cls: 'danger', title: 'Delete (Del)' }))
    return box
  }

  /** What the selection does in the current step: visible or not, and for one element its state, tags and label. */
  private inStep(ids: string[], kind: ops.Kind | null): HTMLElement {
    const scene = this.scene
    const i = this.step
    const step = scene.steps[i]
    const box = group('ed-substep', h('h3', 'ed-subtitle', `In step ${i + 1}`))
    const shown = ids.filter((id) => ops.isShown(scene, i, id))
    if (ids.length === 1) {
      const id = ids[0]
      box.appendChild(checkbox(`instep:${id}.visible`, 'Visible', shown.length === 1, (v) => this.commit(ops.setShown(scene, i, ids, v))))
      const first = scene.steps.findIndex((_, k) => ops.isShown(scene, k, id))
      const edge = kind === 'edge' ? scene.edges![id] : null
      const hiddenEnd = edge && shown.length === 1 ? [edge.from, edge.to].find((n) => !ops.isShown(scene, i, n)) : undefined
      box.appendChild(h('small', 'ed-help',
        hiddenEnd !== undefined ? `Not drawn yet: its end "${hiddenEnd}" is hidden in this step.`
          : first === -1 ? 'Never shown: tick to show it from this step on.'
            : shown.length ? `Shown since step ${first + 1}. Untick to hide it from this step on.` : `First shown in step ${first + 1}.`))
    } else {
      box.appendChild(h('small', 'ed-help', `${shown.length} of ${ids.length} visible in this step.`))
      box.appendChild(group('ed-inline',
        button('Show from here', () => this.commit(ops.setShown(scene, i, ids, true))),
        button('Hide from here', () => this.commit(ops.setShown(scene, i, ids, false))),
      ))
      return box
    }
    const id = ids[0]
    let snap: ReturnType<typeof resolveSteps>[number] | undefined
    try {
      const snaps = resolveSteps(drawable(scene, hasComponent))
      snap = snaps[Math.min(i, snaps.length - 1)]
    } catch { /* the problems list says why */ }
    if (kind === 'node') {
      const own = step.state && Object.hasOwn(step.state, id) ? step.state[id] : undefined
      const options: Option<NodeState | null | undefined>[] = [
        { label: 'unchanged', value: undefined }, ...STATE_OPTIONS.map((s) => ({ label: s, value: s })), { label: 'none (clear the state)', value: null },
      ]
      const now = snap && Object.hasOwn(snap.state, id) ? snap.state[id] : undefined
      box.appendChild(row('State', selectInput(`instep:${id}.state`, options, own, (v) => this.commit(ops.setStepEffect(scene, i, 'state', id, v))),
        own === undefined ? (now ? `Now "${now}", set in an earlier step or by a flow.` : 'No state so far.') : 'Stays until another step changes it.'))
    }
    if (kind !== 'edge') {
      const own = step.tags && Object.hasOwn(step.tags, id) ? step.tags[id] : undefined
      box.appendChild(row('Tags', this.tagsEditor(`instep:${id}.tags`, own, (v, typing) => {
        const run = () => this.commit(ops.setStepEffect(scene, i, 'tags', id, v), typing)
        if (typing) this.typing(typing, run)
        else run()
      }), undefined, true))
    }
    const label = step.labels && Object.hasOwn(step.labels, id) ? step.labels[id] : undefined
    const key = `instep:${id}.label`
    box.appendChild(row('Label from this step', textInput(key, label ?? '', (v) => this.typing(key, () => this.commit(ops.setStepEffect(scene, i, 'labels', id, v === '' ? undefined : v), key)), {
      placeholder: 'unchanged',
    }), 'Replaces the label from this step on.'))
    return box
  }

  /** Tag pills for one element in one place: `undefined` = not touched here, `null` = cleared here. */
  tagsEditor(key: string, value: Tag[] | null | undefined, set: (v: Tag[] | null | undefined, typing?: string) => void): HTMLElement {
    const tones: Option<Tone | undefined>[] = [{ label: 'neutral', value: undefined }, ...TONE_VALUES.filter((t) => t !== 'neutral').map((t) => ({ label: t, value: t }))]
    const box = h('div', 'ed-tags')
    if (value === undefined) {
      box.appendChild(group('ed-inline',
        button('+ tag', () => set([{ text: 'tag' }]), { key: `${key}:add` }),
        button('Clear here', () => set(null), { key: `${key}:clear`, title: 'Remove the tags this element has from earlier steps' }),
      ))
      return box
    }
    if (value === null) {
      box.appendChild(note('Tags are cleared here.'))
      box.appendChild(button('Leave unchanged', () => set(undefined), { key: `${key}:unset` }))
      return box
    }
    value.forEach((tag, t) => {
      const k = `${key}[${t}]`
      const put = (next: Tag, typing?: string) => set(value.map((x, n) => (n === t ? next : x)), typing)
      box.appendChild(group('ed-inline',
        textInput(`${k}.text`, tag.text, (v) => put({ ...tag, text: v }, `${k}.text`), { placeholder: 'text' }),
        selectInput(`${k}.tone`, tones, tag.tone === 'neutral' ? undefined : tag.tone, (tone) => put(tone ? { text: tag.text, tone } : { text: tag.text })),
        button('×', () => {
          const rest = value.filter((_, n) => n !== t)
          set(rest.length ? rest : undefined)
        }, { cls: 'ed-x', title: 'Remove this tag', key: `${k}:x` }),
      ))
    })
    box.appendChild(button('+ tag', () => set([...value, { text: 'tag' }]), { key: `${key}:add` }))
    return box
  }

  // ---- step tab --------------------------------------------------------------------------------------

  private stepTab(): HTMLElement {
    const scene = this.scene
    const i = this.step
    return group('ed-section',
      h('h2', 'ed-title', `Step ${i + 1} of ${scene.steps.length}`),
      this.fields(STEP_FIELDS, scene.steps[i], 'step', (field, value, merge) => this.commit(ops.updateStep(scene, i, { [field]: value } as Partial<Step>), merge)),
    )
  }

  private pickBanner(): HTMLElement {
    const p = this.pick!
    const box = h('div', 'ed-pick-banner')
    box.setAttribute('role', 'status')
    box.appendChild(h('strong', undefined, p.path.length ? p.path.join(' → ') : 'Pick the path of the flow'))
    box.appendChild(h('p', undefined, p.path.length === 0 ? 'Click the node the packet starts at.' : 'Click the next node (the ones it can reach are outlined), then Done.'))
    box.appendChild(group('ed-inline',
      button('Done', () => this.finishPick(), { cls: 'primary', key: 'pick:done', disabled: p.path.length < 2 }),
      button('Back one', () => {
        p.path.pop()
        this.syncPick()
        this.render()
      }, { key: 'pick:back', disabled: p.path.length === 0 }),
      button('Cancel', () => this.cancelPick(), { key: 'pick:cancel', title: 'Cancel (Esc)' }),
    ))
    return box
  }

  startPick(list: ops.FlowList, index: number | null): void {
    this.pick = { list, index, path: [] }
    this.syncPick()
    this.render()
  }

  private syncPick(): void {
    const p = this.pick
    if (!p) return this.env.canvas.setPicking(null)
    const scene = this.scene
    const last = p.path[p.path.length - 1]
    const candidates = last === undefined ? Object.keys(scene.nodes).filter((id) => ops.neighbours(scene, id).length > 0) : ops.neighbours(scene, last)
    this.env.canvas.setPicking({
      path: p.path, candidates,
      onPick: (id) => {
        p.path.push(id)
        this.syncPick()
        this.render()
      },
    })
  }

  private stopPick(): void {
    this.pick = null
    this.env.canvas.setPicking(null)
  }

  private finishPick(): void {
    const p = this.pick
    if (!p || p.path.length < 2) return
    this.stopPick()
    const scene = this.scene
    if (p.index === null) {
      this.open.add(`step.${p.list}[${scene.steps[this.step][p.list]?.length ?? 0}]`)
      this.commit(ops.addFlow(scene, this.step, p.list, { path: p.path }))
    } else this.commit(ops.updateFlow(scene, this.step, p.list, p.index, { path: p.path }))
  }

  /** `state`, `tags` or `labels` of a step or of a flow's arrival: a row per element. */
  effectRows<T>(c: Ctx, kinds: ops.Kind[], fresh: (id: string) => T, cell: (id: string, value: T, put: (v: T | undefined, typing?: string) => void, key: string) => HTMLElement): HTMLElement {
    const rec = (c.value as Rec<T> | undefined) ?? {}
    const put = (next: Rec<T>, typing?: string) => {
      const value = Object.keys(next).length ? next : undefined
      if (typing) this.typing(typing, () => c.set(value, true))
      else c.set(value)
    }
    const box = h('div', 'ed-rows')
    for (const [id, value] of Object.entries(rec)) {
      const key = `${c.key}.${id}`
      const known = ops.kindOf(this.scene, id) !== null
      const name = h('button', `ed-row-id${known ? '' : ' is-bad'}`, id)
      name.type = 'button'
      name.dataset.key = `${key}:go`
      name.title = known ? `Select ${id}` : `No element "${id}"`
      name.addEventListener('click', () => { if (known) this.env.store.select([id]) })
      const without = () => {
        const { [id]: _gone, ...rest } = rec
        put(rest)
      }
      box.appendChild(group('ed-row',
        name,
        cell(id, value, (v, typing) => (v === undefined ? without() : put({ ...rec, [id]: v }, typing)), key),
        button('×', without, { cls: 'ed-x', title: `Leave ${id} unchanged here`, key: `${key}:x` }),
      ))
    }
    box.appendChild(addSelect(`${c.key}:add`, 'add an element…', this.idOptions(kinds, Object.keys(rec)), (id) => put({ ...rec, [id]: fresh(id) })))
    return box
  }

  /** One flow as a collapsible card with every flow field. */
  flowCard(c: Ctx, list: ops.FlowList, flows: Flow[], index: number): HTMLElement {
    const scene = this.scene
    const i = this.step
    const flow = flows[index]
    const key = `${c.key}[${index}]`
    const card = h('details', 'ed-flow')
    card.open = this.open.has(key)
    card.addEventListener('toggle', () => {
      if (card.open) this.open.add(key)
      else this.open.delete(key)
    })
    const summary = card.appendChild(h('summary'))
    summary.dataset.key = `${key}:summary`
    summary.appendChild(h('span', 'ed-flow-n', list === 'sequence' ? `${index + 1}.` : '•'))
    summary.appendChild(h('span', 'ed-flow-path', flow.path.join(' → ') || 'no path'))
    summary.appendChild(h('span', 'ed-flow-kind', flow.kind ?? 'req'))
    const other: ops.FlowList = list === 'flows' ? 'sequence' : 'flows'
    const move = (to: ops.FlowList, j: number) => {
      // The card keeps its open state where it lands.
      this.open.delete(key)
      const landed = to === list ? j : (scene.steps[i][to]?.length ?? 0)
      this.open.add(`step.${to}[${landed}]`)
      this.commit(ops.moveFlow(scene, i, list, index, to, j))
    }
    card.appendChild(group('ed-flow-tools',
      button('↑', () => move(list, index - 1), { title: 'Move up', key: `${key}:up`, disabled: index === 0 }),
      button('↓', () => move(list, index + 1), { title: 'Move down', key: `${key}:down`, disabled: index === flows.length - 1 }),
      button(list === 'flows' ? 'To sequence' : 'To flows', () => move(other, Infinity), {
        key: `${key}:swap`, title: list === 'flows' ? 'Run it one after another with the sequence' : 'Run it together with the other flows',
      }),
      button('Duplicate', () => {
        const { id: _id, ...copy } = flow
        this.open.add(`${c.key}[${flows.length}]`)
        this.commit(ops.addFlow(scene, i, list, structuredClone(copy)))
      }, { key: `${key}:dup` }),
      button('Delete', () => {
        this.open.delete(key)
        this.commit(ops.removeFlow(scene, i, list, index))
      }, { cls: 'danger', key: `${key}:del` }),
    ))
    card.appendChild(this.fields(FLOW_FIELDS, flow, key, (field, value, merge) => this.commit(ops.updateFlow(scene, i, list, index, { [field]: value } as Partial<Flow>), merge), { flow: { list, index } }))
    return card
  }

  // ---- problems tab ----------------------------------------------------------------------------------

  private problemsTab(): HTMLElement {
    const store = this.env.store
    const box = group('ed-section', h('h2', 'ed-title', 'Problems'))
    if (this.problems.length === 0) {
      box.appendChild(note('Nothing to fix: the scene is valid and the checks found nothing.'))
      return box
    }
    box.appendChild(note('Errors stop the scene from opening in the viewer. Warnings are things that usually look wrong.'))
    const list = box.appendChild(h('ul', 'ed-problems'))
    this.problems.forEach((p, n) => {
      const li = list.appendChild(h('li', `ed-problem-item is-${p.level}`))
      const b = li.appendChild(h('button', 'ed-problem-go'))
      b.type = 'button'
      b.dataset.key = `problem:${n}`
      b.appendChild(h('span', 'ed-problem-level', p.level))
      b.appendChild(h('code', undefined, p.path))
      b.appendChild(h('span', 'ed-problem-text', p.message))
      b.addEventListener('click', () => {
        if (p.id !== undefined) {
          store.select([p.id])
          this.show('element')
        } else if (p.step !== undefined) {
          store.setStep(p.step)
          this.show('step')
        }
      })
    })
    return box
  }
}

/** The controls behind every `custom` field of `fields.ts`. */
export const WIDGETS: Record<CustomEditor, Widget> = {
  component(c) {
    const options: Option<unknown>[] = []
    const all = listComponents()
    for (const category of Object.keys(REQUIRED_TYPES)) {
      for (const { type, def } of all) if (def.category === category) options.push({ label: type, value: type, group: category })
    }
    return selectInput(c.key, options, c.value, (v) => c.set(v))
  },

  variant(c) {
    const names = variantsOf(String(c.owner.type))
    if (names.length === 0 && c.value === undefined) return h('span', 'ed-static', 'This component has no variants.')
    const options: Option<unknown>[] = [{ label: 'default', value: undefined }, ...names.map((n) => ({ label: n, value: n }))]
    return selectInput(c.key, options, c.value, (v) => c.set(v))
  },

  position(c) {
    const at = c.value as GridPos
    return this.pair(c.key, ['col', 'row'], [at[0], at[1]], (col, r) => c.set([col ?? at[0], r ?? at[1]]), { step: 0.1 })
  },

  size(c) {
    const size = (c.value as [number, number] | undefined) ?? [1, 1]
    return this.pair(c.key, ['wide', 'tall'], [size[0], size[1]], (w, t) => {
      const next: [number, number] = [w ?? 1, t ?? 1]
      c.set(next[0] === 1 && next[1] === 1 ? undefined : next)
    }, { step: 0.1, min: 0.4 })
  },

  sceneLink(c) {
    const ids = this.env.sceneIds().filter((id) => id !== this.env.store.fileId)
    const options: Option<unknown>[] = [{ label: 'none', value: undefined }, ...ids.map((id) => ({ label: id, value: id }))]
    return selectInput(c.key, options, c.value, (v) => c.set(v))
  },

  nodeRef(c) {
    return selectInput<unknown>(c.key, this.idOptions(['node']), c.value, (v) => c.set(v))
  },

  waypoints(c) {
    const via = (c.value as GridPos[] | undefined) ?? []
    const put = (next: GridPos[]) => c.set(next.length ? next : undefined)
    const box = h('div', 'ed-rows')
    via.forEach((p, n) => {
      box.appendChild(group('ed-row',
        this.pair(`${c.key}[${n}]`, ['col', 'row'], [p[0], p[1]], (col, r) => put(via.map((x, k) => (k === n ? [col ?? p[0], r ?? p[1]] : x))), { step: 0.1 }),
        button('×', () => put(via.filter((_, k) => k !== n)), { cls: 'ed-x', title: 'Remove this waypoint', key: `${c.key}[${n}]:x` }),
      ))
    })
    box.appendChild(button('+ waypoint', () => {
      const a = this.scene.nodes[String(c.owner.from)]?.at
      const b = this.scene.nodes[String(c.owner.to)]?.at
      const last = via[via.length - 1] ?? a
      const mid: GridPos = last && b ? [ops.snap((last[0] + b[0]) / 2, 0.5), ops.snap((last[1] + b[1]) / 2, 0.5)] : [0, 0]
      put([...via, mid])
    }, { key: `${c.key}:add` }))
    return box
  },

  nodeList(c) { return this.idList(c, ['node']) },
  groupList(c) { return this.idList(c, ['group'], c.self ? [c.self] : []) },

  sceneId(c) {
    const store = this.env.store
    const error = h('small', 'ed-error')
    const input = textInput(c.key, String(c.value), (v) => {
      const id = v.trim()
      const problem = id === store.scene.id ? null
        : sceneIdProblem(id) ?? (id !== store.fileId && this.env.sceneIds().includes(id) ? 'a scene with this id already exists' : null)
      error.textContent = problem ?? ''
      if (!problem) c.set(id)
    }, { lazy: true })
    return group('ed-list', input, error)
  },

  stringList(c) {
    const list = (c.value as string[] | undefined) ?? []
    return textInput(c.key, list.join(', '), (v) => {
      const next = v.split(',').map((s) => s.trim()).filter(Boolean)
      c.set(next.length ? next : undefined, true)
    })
  },

  privateNote(c) {
    return h('span', 'ed-static', c.value === true
      ? 'Yes: the id starts with work/, so the file is git-ignored and left out of public builds.'
      : 'No. A scene is private when its id starts with work/.')
  },

  gridCell(c) {
    const cell = (c.value as { cell?: number } | undefined)?.cell
    return numberInput(c.key, cell, (n) => c.set(n === undefined ? undefined : { cell: n }), { min: 40, max: 400, step: 10, placeholder: '140' })
  },

  onCanvas(c) {
    const n = Array.isArray(c.value) ? c.value.length : Object.keys((c.value as object | undefined) ?? {}).length
    return h('span', 'ed-static', c.field === 'steps' ? `${n}, edited in the strip below the canvas.` : `${n}, edited on the canvas.`)
  },

  body(c) {
    const text = Array.isArray(c.value) ? c.value.join('\n\n') : typeof c.value === 'string' ? c.value : ''
    return textInput(c.key, text, (v) => {
      // An empty line starts a new paragraph; one paragraph is kept as a plain string.
      const parts = v.split(/\n[ \t]*\n/).map((p) => p.trim()).filter(Boolean)
      c.set(parts.length === 0 ? undefined : parts.length === 1 ? parts[0] : parts, true)
    }, { multiline: true })
  },

  callout(c) {
    const cur = c.value as Callout | undefined
    const kinds = (CALLOUT_FIELDS.kind.control as { options: readonly string[] }).options
    const options: Option<unknown>[] = [{ label: 'none', value: undefined }, ...kinds.map((k) => ({ label: k, value: k }))]
    return group('ed-list',
      selectInput(`${c.key}.kind`, options, cur?.kind, (kind) => c.set(kind === undefined ? undefined : { kind, text: cur?.text ?? '' })),
      cur && textInput(`${c.key}.text`, cur.text, (text) => this.typing(`${c.key}.text`, () => c.set({ kind: cur.kind, text }, true)), { multiline: true, placeholder: 'What to notice' }),
    )
  },

  show(c) {
    const all = c.value === '*'
    return group('ed-list',
      checkbox(`${c.key}:all`, 'Everything ("*")', all, (v) => c.set(v ? '*' : undefined)),
      !all && this.idList(c, ['node', 'edge', 'group']),
    )
  },

  idList(c) { return this.idList(c, ['node', 'edge', 'group']) },

  stateMap(c) {
    const options: Option<NodeState | null>[] = [...STATE_OPTIONS.map((s) => ({ label: s, value: s })), { label: 'none (clear)', value: null }]
    return this.effectRows<NodeState | null>(c, ['node'], () => 'ok', (_, value, put, key) => selectInput(key, options, value, (v) => put(v)))
  },

  tagMap(c) {
    return this.effectRows<Tag[] | null>(c, ['node', 'group'], () => [{ text: 'tag' }], (_, value, put, key) =>
      this.tagsEditor(key, value, (v, typing) => put(v, typing)))
  },

  labelMap(c) {
    const base = (id: string): string => {
      const kind = ops.kindOf(this.scene, id)
      const def = kind === 'node' ? this.scene.nodes[id] : kind === 'edge' ? this.scene.edges![id] : kind === 'group' ? this.scene.groups![id] : undefined
      return def?.label ?? ''
    }
    return this.effectRows<string>(c, ['node', 'edge', 'group'], base, (_, value, put, key) => textInput(key, value, (v) => put(v, key), { placeholder: 'label' }))
  },

  metrics(c) {
    const rec = (c.value as Rec<string | number | null> | undefined) ?? {}
    const put = (next: Rec<string | number | null>, typing?: string) => {
      const value = Object.keys(next).length ? next : undefined
      if (typing) this.typing(typing, () => c.set(value, true))
      else c.set(value)
    }
    const box = h('div', 'ed-rows')
    for (const [name, value] of Object.entries(rec)) {
      const key = `${c.key}.${name}`
      const without = () => {
        const { [name]: _gone, ...rest } = rec
        put(rest)
      }
      box.appendChild(group('ed-row',
        h('span', 'ed-row-id', name),
        value === null
          ? h('span', 'ed-static', 'removed from here on')
          : textInput(key, String(value), (v) => put({ ...rec, [name]: numeric(v) ? Number(v) : v }, key), { placeholder: 'value' }),
        button(value === null ? 'Set' : 'Remove', () => put({ ...rec, [name]: value === null ? '' : null }), {
          key: `${key}:null`, title: value === null ? 'Give it a value again' : 'Take this metric off the panel from this step on',
        }),
        button('×', without, { cls: 'ed-x', title: 'Leave this metric unchanged here', key: `${key}:x` }),
      ))
    }
    box.appendChild(textInput(`${c.key}:add`, '', (v) => {
      const name = v.trim()
      if (name && !Object.hasOwn(rec, name)) put({ ...rec, [name]: '' })
    }, { lazy: true, placeholder: 'new metric name, then Enter' }))
    return box
  },

  flowList(c) {
    const list = c.field as ops.FlowList
    const flows = (c.value as Flow[] | undefined) ?? []
    const box = h('div', 'ed-flows')
    flows.forEach((_, n) => box.appendChild(this.flowCard(c, list, flows, n)))
    const canConnect = Object.keys(this.scene.edges ?? {}).length > 0
    box.appendChild(button(list === 'flows' ? '+ flow' : '+ flow in the sequence', () => this.startPick(list, null), {
      key: `${c.key}:add`, disabled: !canConnect, title: canConnect ? 'Then click the nodes it visits on the canvas' : 'A flow runs along edges: connect two nodes first',
    }))
    return box
  },

  flowPath(c) {
    const path = (c.value as string[] | undefined) ?? []
    const scene = this.scene
    const flow = c.flow!
    const last = path[path.length - 1]
    const byEdges = path.length > 0 && path.every((p) => ops.kindOf(scene, p) === 'edge')
    const next = last === undefined || byEdges ? [] : ops.neighbours(scene, last)
    return group('ed-list',
      this.idChips(c.key, path, (_, n) => c.set(path.filter((_, k) => k !== n))),
      group('ed-inline',
        button('Pick on the canvas', () => this.startPick(flow.list, flow.index), { key: `${c.key}:pick` }),
        !byEdges && addSelect(`${c.key}:add`, 'then to…', next.map((id) => ({ label: id, value: id })), (id) => c.set([...path, id])),
      ),
      byEdges && note('This path is a list of edge ids: the packet follows those edges as drawn.'),
    )
  },

  flowAfter(c) {
    const step = this.scene.steps[this.step]
    const own = c.owner.id
    const ids = [...(step.flows ?? []), ...(step.sequence ?? [])].map((f) => f.id).filter((id): id is string => id !== undefined && id !== own)
    const options: Option<unknown>[] = [{ label: 'nothing (starts on its own)', value: undefined }, ...[...new Set(ids)].map((id) => ({ label: id, value: id }))]
    return selectInput(c.key, options, c.value, (v) => c.set(v))
  },

  arrive(c) {
    const arrive = (c.value as Flow['on'] | undefined)?.arrive ?? {}
    const part = (field: keyof Effects, editor: 'stateMap' | 'tagMap' | 'labelMap', label: string): HTMLElement => {
      const sub: Ctx = {
        ...c, key: `${c.key}.${field}`, field, value: arrive[field],
        set: (value, typing) => {
          const next: Effects = { ...arrive, [field]: value }
          if (value === undefined) delete next[field]
          c.set(Object.keys(next).length ? { arrive: next } : undefined, typing)
        },
      }
      return row(label, WIDGETS[editor].call(this, sub), undefined, true)
    }
    return group('ed-arrive', part('state', 'stateMap', 'States'), part('tags', 'tagMap', 'Tags'), part('labels', 'labelMap', 'Labels'))
  },
}
