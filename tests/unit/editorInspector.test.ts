// @vitest-environment happy-dom
import { beforeEach, describe, expect, it } from 'vitest'
import '../../src/components'
import type { Canvas, Picking } from '../../src/editor/canvas'
import { ALL_FIELDS, type CustomEditor, type FieldSpec } from '../../src/editor/fields'
import { Inspector, WIDGETS } from '../../src/editor/inspector'
import { collectProblems } from '../../src/editor/problems'
import { Store, type SaveHost } from '../../src/editor/store'
import type { Scene } from '../../src/model/types'

const scene = (): Scene => ({
  id: 't', title: 'T',
  nodes: {
    a: { type: 'database', at: [0, 0], label: 'A' },
    b: { type: 'box', at: [2, 0], label: 'B' },
    c: { type: 'box', at: [4, 0], label: 'C' },
  },
  edges: { ab: { from: 'a', to: 'b' }, bc: { from: 'b', to: 'c' } },
  groups: { g: { label: 'G', nodes: ['a'] } },
  steps: [
    { title: 'One', show: ['a', 'b', 'ab', 'g'], state: { a: 'ok' }, flows: [{ id: 'f1', path: ['a', 'b'] }] },
    { title: 'Two', show: ['c', 'bc'], sequence: [{ path: ['b', 'c'], on: { arrive: { state: { c: 'done' } } } }] },
  ],
})

const host: SaveHost = {
  save: async (p) => ({ status: 200, body: { id: (p.scene as Scene).id, hash: 'h' } }),
  confirmFlatten: async () => true, confirmRewrite: async () => true, resolveConflict: async () => 'overwrite',
  reload: async () => {}, renamed: () => {},
}

let store: Store
let inspector: Inspector
let picking: Picking | null
beforeEach(() => {
  document.body.replaceChildren()
  picking = null
  store = new Store(scene(), 0, 'h0', host)
  const canvas = { setPicking: (p: Picking | null) => { picking = p } } as unknown as Canvas
  inspector = new Inspector(document.body, { store, canvas, sceneIds: () => ['t', 'other'] })
})

const byKey = <T extends HTMLElement = HTMLElement>(key: string): T => {
  const el = [...document.querySelectorAll<T>('[data-key]')].find((e) => e.dataset.key === key)
  if (!el) throw new Error(`no control "${key}"; there are: ${[...document.querySelectorAll<HTMLElement>('[data-key]')].map((e) => e.dataset.key).join(', ')}`)
  return el
}
const labels = (): string[] => [...document.querySelectorAll('.ed-label, .ed-check > span')].map((e) => e.textContent ?? '')
const type = (key: string, text: string) => {
  const input = byKey<HTMLInputElement>(key)
  input.focus()
  input.value = text
  input.dispatchEvent(new Event('input', { bubbles: true }))
}
const choose = (key: string, label: string) => {
  const sel = byKey<HTMLSelectElement>(key)
  const opt = [...sel.querySelectorAll('option')].find((o) => o.textContent === label)
  if (!opt) throw new Error(`no option "${label}" in ${key}: ${[...sel.querySelectorAll('option')].map((o) => o.textContent).join(', ')}`)
  sel.value = opt.value
  sel.dispatchEvent(new Event('change', { bubbles: true }))
}
const change = (key: string, text: string) => {
  const input = byKey<HTMLInputElement>(key)
  input.value = text
  input.dispatchEvent(new Event('change', { bubbles: true }))
}
const expectLabels = (table: Record<string, FieldSpec>) => {
  const shown = labels()
  for (const spec of Object.values(table)) expect(shown, `a control labelled "${spec.label}"`).toContain(spec.label)
}

describe('field tables and widgets', () => {
  it('has a widget for every custom editor a table names', () => {
    const named = new Set<CustomEditor>()
    for (const table of Object.values(ALL_FIELDS)) {
      for (const spec of Object.values(table as Record<string, FieldSpec>)) if (spec.control.kind === 'custom') named.add(spec.control.editor)
    }
    for (const name of named) expect(typeof WIDGETS[name], name).toBe('function')
    // And no widget is left that no table uses.
    expect(Object.keys(WIDGETS).filter((w) => !named.has(w as CustomEditor) && !['stateMap', 'tagMap', 'labelMap'].includes(w))).toEqual([])
  })

  it('shows every scene field when nothing is selected', () => {
    expectLabels(ALL_FIELDS.scene)
  })

  it('shows every field of the selected node, edge and zone', () => {
    store.select(['a'])
    expectLabels(ALL_FIELDS.node)
    expect(byKey<HTMLInputElement>('node:a.label').value).toBe('A')
    store.select(['ab'])
    expectLabels(ALL_FIELDS.edge)
    store.select(['g'])
    expectLabels(ALL_FIELDS.group)
  })

  it('shows every step field, and every flow field inside a flow card', () => {
    inspector.show('step')
    expectLabels(ALL_FIELDS.step)
    expectLabels(ALL_FIELDS.flow)
    expect(document.querySelectorAll('.ed-flow')).toHaveLength(1)
  })

  it('shows the callout text once a callout kind is chosen', () => {
    inspector.show('step')
    choose('step.callout.kind', 'tip')
    expect(store.scene.steps[0].callout).toEqual({ kind: 'tip', text: '' })
    type('step.callout.text', 'Look')
    expect(store.scene.steps[0].callout).toEqual({ kind: 'tip', text: 'Look' })
    choose('step.callout.kind', 'none')
    expect(store.scene.steps[0].callout).toBeUndefined()
  })
})

describe('editing', () => {
  it('typing changes the scene, keeps the field focused, and is one undo step', () => {
    store.select(['a'])
    type('node:a.label', 'Al')
    type('node:a.label', 'Alpha')
    expect(store.scene.nodes.a.label).toBe('Alpha')
    expect((document.activeElement as HTMLElement).dataset.key).toBe('node:a.label')
    store.undo()
    expect(store.scene.nodes.a.label).toBe('A')
  })

  it('an emptied optional text removes the key, a required one keeps an empty string', () => {
    store.select(['a'])
    type('node:a.label', '')
    expect('label' in store.scene.nodes.a).toBe(false)
    store.select(['g'])
    type('group:g.label', '')
    expect(store.scene.groups!.g.label).toBe('')
  })

  it('keeps the text as typed while the model holds its normal form', () => {
    type('scene.tags', 'a, b, ')
    expect(store.scene.tags).toEqual(['a', 'b'])
    expect(byKey<HTMLInputElement>('scene.tags').value).toBe('a, b, ')
    inspector.show('step')
    type('step.body', 'One.\n\n')
    expect(store.scene.steps[0].body).toBe('One.')
    expect(byKey<HTMLTextAreaElement>('step.body').value).toBe('One.\n\n')
    type('step.body', 'One.\n\nTwo.')
    expect(store.scene.steps[0].body).toEqual(['One.', 'Two.'])
  })

  it('selects, numbers and checkboxes write the model value or remove the key', () => {
    store.select(['a'])
    choose('node:a.variant', 'columnar')
    expect(store.scene.nodes.a.variant).toBe('columnar')
    choose('node:a.variant', 'default')
    expect('variant' in store.scene.nodes.a).toBe(false)
    change('node:a.stack', '3')
    expect(store.scene.nodes.a.stack).toBe(3)
    change('node:a.stack', '')
    expect('stack' in store.scene.nodes.a).toBe(false)
    change('node:a.at:0', '1.5')
    expect(store.scene.nodes.a.at).toEqual([1.5, 0])
    change('node:a.size:1', '2')
    expect(store.scene.nodes.a.size).toEqual([1, 2])
    change('node:a.size:1', '1')
    expect('size' in store.scene.nodes.a).toBe(false)
    store.select(['ab'])
    choose('edge:ab.weight', '3')
    expect(store.scene.edges!.ab.weight).toBe(3)
    choose('edge:ab.to', 'c · C')
    expect(store.scene.edges!.ab.to).toBe('c')
    store.select(['g'])
    byKey<HTMLInputElement>('group:g.hatch').click()
    expect(store.scene.groups!.g.hatch).toBe(true)
    byKey<HTMLInputElement>('group:g.hatch').click()
    expect('hatch' in store.scene.groups!.g).toBe(false)
  })

  it('renames an element with its references, and refuses a taken id', () => {
    store.select(['a'])
    change('node:a#id', 'b')
    expect(document.querySelector('.ed-error')?.textContent).not.toBe('')
    expect(store.scene.nodes.a).toBeDefined()
    change('node:a#id', 'alpha')
    expect(Object.keys(store.scene.nodes)).toContain('alpha')
    expect(store.scene.edges!.ab.from).toBe('alpha')
    expect(store.scene.steps[0].flows![0].path).toEqual(['alpha', 'b'])
    expect(store.selection).toEqual(['alpha'])
  })

  it('refuses a scene id that is not allowed or is taken', () => {
    change('scene.id', 'gallery/x')
    expect(store.scene.id).toBe('t')
    change('scene.id', 'other')
    expect(store.scene.id).toBe('t')
    change('scene.id', 'work/mine')
    expect([store.scene.id, store.scene.private]).toEqual(['work/mine', true])
  })

  it('sets what an element does in the current step', () => {
    store.setStep(1)
    store.select(['a'])
    choose('instep:a.state', 'warn')
    expect(store.scene.steps[1].state).toEqual({ a: 'warn' })
    choose('instep:a.state', 'none (clear the state)')
    expect(store.scene.steps[1].state).toEqual({ a: null })
    choose('instep:a.state', 'unchanged')
    expect(store.scene.steps[1].state).toBeUndefined()
    byKey('instep:a.tags:add').click()
    type('instep:a.tags[0].text', 'hot')
    choose('instep:a.tags[0].tone', 'red')
    expect(store.scene.steps[1].tags).toEqual({ a: [{ text: 'hot', tone: 'red' }] })
    type('instep:a.label', 'Primary')
    expect(store.scene.steps[1].labels).toEqual({ a: 'Primary' })
    byKey<HTMLInputElement>('instep:a.visible').click()
    expect(store.scene.steps[1].hide).toEqual(['a'])
  })

  it('edits the step maps: states, metrics, focus', () => {
    inspector.show('step')
    choose('step.state.a', 'error')
    expect(store.scene.steps[0].state).toEqual({ a: 'error' })
    choose('step.state:add', 'b · B')
    expect(store.scene.steps[0].state).toEqual({ a: 'error', b: 'ok' })
    byKey('step.state.a:x').click()
    expect(store.scene.steps[0].state).toEqual({ b: 'ok' })
    change('step.metrics:add', 'rps')
    type('step.metrics.rps', '120')
    expect(store.scene.steps[0].metrics).toEqual({ rps: 120 })
    type('step.metrics.rps', '1.50')
    expect(byKey<HTMLInputElement>('step.metrics.rps').value).toBe('1.50')
    byKey('step.metrics.rps:null').click()
    expect(store.scene.steps[0].metrics).toEqual({ rps: null })
    choose('step.focus:add', 'a · A')
    expect(store.scene.steps[0].focus).toEqual(['a'])
    byKey<HTMLInputElement>('step.show:all').click()
    expect(store.scene.steps[0].show).toBe('*')
  })
})

describe('flows', () => {
  it('edits every kind of flow field', () => {
    inspector.show('step')
    choose('step.flows[0].kind', 'data')
    type('step.flows[0].label', 'rows')
    change('step.flows[0].count', '3')
    choose('step.flows[0].loop', 'no')
    byKey<HTMLInputElement>('step.flows[0].bounce').click()
    expect(store.scene.steps[0].flows![0]).toEqual({ id: 'f1', path: ['a', 'b'], kind: 'data', label: 'rows', bounce: true, loop: false, count: 3 })
    choose('step.flows[0].on.state:add', 'b · B')
    expect(store.scene.steps[0].flows![0].on).toEqual({ arrive: { state: { b: 'ok' } } })
    byKey('step.flows[0].on.state.b:x').click()
    expect('on' in store.scene.steps[0].flows![0]).toBe(false)
  })

  it('adds a flow by picking its path on the canvas', () => {
    inspector.show('step')
    byKey('step.sequence:add').click()
    expect(picking?.candidates.sort()).toEqual(['a', 'b', 'c'])
    expect(byKey<HTMLButtonElement>('pick:done').disabled).toBe(true)
    picking!.onPick('a')
    expect(picking?.candidates).toEqual(['b'])
    picking!.onPick('b')
    expect(picking?.candidates.sort()).toEqual(['a', 'c'])
    picking!.onPick('c')
    byKey('pick:back').click()
    expect(picking?.path).toEqual(['a', 'b'])
    byKey('pick:done').click()
    expect(picking).toBeNull()
    expect(store.scene.steps[0].sequence).toEqual([{ path: ['a', 'b'] }])
    expect(document.querySelectorAll<HTMLDetailsElement>('.ed-flow')[1].open).toBe(true)
  })

  it('cancels picking on Cancel and on a step change', () => {
    inspector.show('step')
    byKey('step.flows:add').click()
    expect(inspector.cancelPick()).toBe(true)
    expect(picking).toBeNull()
    expect(inspector.cancelPick()).toBe(false)
    byKey('step.flows:add').click()
    store.setStep(1)
    expect(picking).toBeNull()
  })

  it('moves a flow to the sequence and deletes it', () => {
    inspector.show('step')
    byKey('step.flows[0]:swap').click()
    expect(store.scene.steps[0].flows).toBeUndefined()
    expect(store.scene.steps[0].sequence).toHaveLength(1)
    byKey('step.sequence[0]:del').click()
    expect(store.scene.steps[0].sequence).toBeUndefined()
  })
})

describe('selection of several and problems', () => {
  it('offers a zone, a connection and show/hide for several elements', () => {
    store.select(['a', 'c'])
    const buttons = [...document.querySelectorAll('.ed-actions button, .ed-inline button')].map((b) => b.textContent)
    expect(buttons).toEqual(expect.arrayContaining(['Zone around them', 'Connect a → c', 'Align in a row', 'Duplicate', 'Delete', 'Show from here', 'Hide from here']))
    ;[...document.querySelectorAll<HTMLButtonElement>('.ed-actions button')].find((b) => b.textContent === 'Connect a → c')!.click()
    expect(store.scene.edges!.aC).toEqual({ from: 'a', to: 'c' })
  })

  it('lists problems and goes to the element or the step', () => {
    store.commit({ ...store.scene, nodes: { ...store.scene.nodes, a: { ...store.scene.nodes.a, type: 'nope' } } })
    const problems = collectProblems(store.scene)
    expect(problems.some((p) => p.level === 'error' && p.id === 'a')).toBe(true)
    inspector.setProblems(problems)
    expect(byKey('tab:problems').textContent).toBe(`Problems (${problems.length})`)
    inspector.show('problems')
    const index = problems.findIndex((p) => p.id === 'a')
    byKey(`problem:${index}`).click()
    expect(store.selection).toEqual(['a'])
    expect(inspector.tab).toBe('element')
  })
})
