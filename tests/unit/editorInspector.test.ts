// @vitest-environment happy-dom
import { beforeEach, describe, expect, it } from 'vitest'
import '../../src/components'
import type { Canvas, Picking } from '../../src/editor/canvas'
import { ALL_FIELDS, type CustomEditor, type FieldSpec } from '../../src/editor/fields'
import { componentInfo } from '../../src/components/catalog'
import { Inspector, WIDGETS } from '../../src/editor/inspector'
import { MOST_USED } from '../../src/editor/palette'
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
let toggling: ((id: string) => void) | null
beforeEach(() => {
  document.body.replaceChildren()
  localStorage.clear()
  picking = null
  toggling = null
  store = new Store(scene(), 0, 'h0', host)
  const canvas = { setPicking: (p: Picking | null) => { picking = p }, setToggling: (f: ((id: string) => void) | null) => { toggling = f } } as unknown as Canvas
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

  it('shows the step when nothing is selected, and every scene field in the scene settings', () => {
    expect(inspector.tab).toBe('step')
    expect(document.querySelector('.ed-title')?.textContent).toBe('Step 1 of 2')
    inspector.show('scene')
    expectLabels(ALL_FIELDS.scene)
    byKey('panel:back').click()
    expect(inspector.tab).toBe('step')
  })

  it('shows the few basic fields first and folds the rest under "More options"', () => {
    store.select(['a'])
    const fold = document.querySelector<HTMLDetailsElement>('.ed-more')!
    expect(fold.open).toBe(false)
    const folded = (key: string) => fold.contains(byKey(key))
    expect([folded('node:a.label'), folded('node:a.type'), folded('instep:a.visible=Hidden')]).toEqual([false, false, false])
    expect([folded('node:a.at:0'), folded('node:a.stack'), folded('node:a#id')]).toEqual([true, true, true])
    for (const table of Object.values(ALL_FIELDS)) {
      expect(Object.values(table as Record<string, FieldSpec>).filter((f) => f.basic).length).toBeLessThanOrEqual(3)
    }
  })

  it('lists what is under "More options" in the order of the tables: most used first', () => {
    const inFold = (key: string): string[] => {
      const fold = byKey(key).closest('.ed-more')!
      return [...fold.querySelectorAll('.ed-label, .ed-check > span')].map((e) => e.textContent ?? '')
    }
    const rest = (table: Record<string, FieldSpec>) => Object.values(table).filter((f) => !f.basic).map((f) => f.label)
    const expectOrder = (key: string, table: Record<string, FieldSpec>) => {
      const wanted = rest(table)
      expect(inFold(key).filter((l) => wanted.includes(l))).toEqual(wanted)
    }
    store.select(['a'])
    expectOrder('more:node', ALL_FIELDS.node)
    expect(inFold('more:node').at(-1)).toBe('Id')
    store.select(['ab'])
    expectOrder('more:edge', ALL_FIELDS.edge)
    store.select(['g'])
    expectOrder('more:group', ALL_FIELDS.group)
    store.select([])
    expectOrder('more:step', ALL_FIELDS.step)
  })

  it('offers only blocks that exist as the most used ones', () => {
    expect(MOST_USED.filter((type) => !componentInfo(type))).toEqual([])
    expect(new Set(MOST_USED).size).toBe(MOST_USED.length)
  })

  it('follows the selection: an element when one is selected, the step again when none is', () => {
    store.select(['a'])
    expect([inspector.tab, document.querySelector('.ed-title')?.textContent]).toEqual(['element', 'Block'])
    byKey('panel:back').click()
    expect(store.selection).toEqual([])
    expect(inspector.tab).toBe('step')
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
    inspector.show('scene')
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
    byKey('edge:ab.weight=3').click()
    expect(store.scene.edges!.ab.weight).toBe(3)
    byKey('edge:ab.weight=1').click()
    expect('weight' in store.scene.edges!.ab).toBe(false)
    byKey('edge:ab.dir=both ways').click()
    expect(store.scene.edges!.ab.dir).toBe('both')
    expect(byKey('edge:ab.dir=both ways').getAttribute('aria-checked')).toBe('true')
    choose('edge:ab.to', 'C (c)')
    expect(store.scene.edges!.ab.to).toBe('c')
    store.select(['g'])
    byKey<HTMLInputElement>('group:g.hatch').click()
    expect(store.scene.groups!.g.hatch).toBe(true)
    byKey<HTMLInputElement>('group:g.hatch').click()
    expect('hatch' in store.scene.groups!.g).toBe(false)
    byKey('group:g.tone=green').click()
    expect(store.scene.groups!.g.tone).toBe('green')
    byKey('group:g.tone=plain').click()
    expect('tone' in store.scene.groups!.g).toBe(false)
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
    inspector.show('scene')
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
    byKey('instep:a.state=warn').click()
    expect(store.scene.steps[1].state).toEqual({ a: 'warn' })
    choose('instep:a.state:other', 'none (take the status off)')
    expect(store.scene.steps[1].state).toEqual({ a: null })
    choose('instep:a.state:other', 'locked')
    expect(store.scene.steps[1].state).toEqual({ a: 'locked' })
    expect([...byKey<HTMLSelectElement>('instep:a.state:other').options].filter((o) => o.selected).map((o) => o.textContent)).toEqual(['locked'])
    byKey('instep:a.state=no change').click()
    expect(store.scene.steps[1].state).toBeUndefined()
    byKey('instep:a.tags:add').click()
    type('instep:a.tags[0].text', 'hot')
    choose('instep:a.tags[0].tone', 'red')
    expect(store.scene.steps[1].tags).toEqual({ a: [{ text: 'hot', tone: 'red' }] })
    type('instep:a.label', 'Primary')
    expect(store.scene.steps[1].labels).toEqual({ a: 'Primary' })
    byKey('instep:a.visible=Hidden').click()
    expect(store.scene.steps[1].hide).toEqual(['a'])
    byKey('instep:a.visible=Visible').click()
    expect(store.scene.steps[1].hide).toBeUndefined()
  })

  it('shows and hides by clicking on the picture, from the step panel', () => {
    store.setStep(1)
    byKey('step:eye').click()
    const toggle = toggling!
    expect(document.querySelector('.ed-pick-banner')?.textContent).toContain('Click things on the picture')
    toggle('a')
    expect(store.scene.steps[1].hide).toEqual(['a'])
    expect(store.selection).toEqual([])
    toggle('a')
    expect(store.scene.steps[1].hide).toBeUndefined()
    expect(inspector.cancelPick()).toBe(true)
    expect(toggling).toBeNull()
    expect(inspector.cancelPick()).toBe(false)
  })

  it('edits the step maps: states, metrics, focus', () => {
    inspector.show('step')
    choose('step.state.a', 'error')
    expect(store.scene.steps[0].state).toEqual({ a: 'error' })
    choose('step.state:add', 'B (b)')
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
    choose('step.focus:add', 'A (a)')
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
    choose('step.flows[0].on.state:add', 'B (b)')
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

  it('opens "More options" of one movement card, not of all of them', () => {
    store.commit({ ...store.scene, steps: [{ ...store.scene.steps[0], flows: [{ path: ['a', 'b'] }, { path: ['b', 'a'] }] }, store.scene.steps[1]] })
    const folds = () => [...document.querySelectorAll<HTMLDetailsElement>('.ed-flow .ed-more')].map((d) => d.open)
    expect(folds()).toEqual([false, false])
    const first = byKey('more:step.flows[0]').closest('details')!
    first.open = true
    first.dispatchEvent(new Event('toggle'))
    // Any edit draws the panel again.
    type('step.flows[0].label', 'q')
    expect(folds()).toEqual([true, false])
  })

  it('keeps "More options" with its card when cards are deleted, moved or the step changes', () => {
    const flows = [{ path: ['a', 'b'], label: 'A' }, { path: ['a', 'b'], label: 'B' }, { path: ['a', 'b'], label: 'C' }]
    store.commit({ ...store.scene, steps: [{ ...store.scene.steps[0], flows }, { ...store.scene.steps[1], flows: [{ path: ['b', 'c'], label: 'X' }, { path: ['b', 'c'], label: 'Y' }] }] })
    const state = () => [...document.querySelectorAll<HTMLDetailsElement>('.ed-flow')].map((card) =>
      `${card.querySelector<HTMLInputElement>('input[data-key$=".label"]')!.value}:${card.querySelector<HTMLDetailsElement>('.ed-more')!.open}`)
    const openMore = (n: number) => {
      const fold = byKey(`more:step.flows[${n}]`).closest('details')!
      fold.open = true
      fold.dispatchEvent(new Event('toggle'))
    }
    openMore(1)
    byKey('step.flows[0]:del').click()
    expect(state()).toEqual(['B:true', 'C:false'])
    // B goes down past C: its state goes with it.
    byKey('step.flows[0]:down').click()
    expect(state()).toEqual(['C:false', 'B:true'])
    // B moves to the other list: C stays closed, and a card added later does not inherit an open fold.
    byKey('step.flows[1]:swap').click()
    expect(state()).toEqual(['C:false', 'B:true'])
    byKey('step.sequence[0]:del').click()
    expect(state()).toEqual(['C:false'])
    openMore(0)
    store.setStep(1)
    expect(state()).toEqual(['X:false', 'Y:false', ':false'])
  })

  it('shows a default that the file writes out as the default choice, once', () => {
    store.commit({
      ...store.scene,
      edges: { ...store.scene.edges, ab: { from: 'a', to: 'b', style: 'solid', dir: 'forward', weight: 1 } },
      groups: { g: { label: 'G', nodes: ['a'], tone: 'neutral', style: 'solid' } },
      steps: [{ ...store.scene.steps[0], flows: [{ id: 'f1', path: ['a', 'b'], kind: 'req' }] }, store.scene.steps[1]],
    })
    const kind = byKey<HTMLSelectElement>('step.flows[0].kind')
    expect([...kind.options].map((o) => o.textContent).filter((k) => k?.startsWith('req'))).toEqual(['req (request)'])
    expect(kind.selectedOptions[0].textContent).toBe('req (request)')
    const choices = (key: string) => [...document.querySelectorAll<HTMLElement>('[data-key]')]
      .filter((e) => e.dataset.key!.startsWith(`${key}=`)).map((e) => `${e.dataset.key!.slice(key.length + 1)}:${e.getAttribute('aria-checked')}`)
    store.select(['ab'])
    expect(choices('edge:ab.style')).toEqual(['solid:true', 'dashed:false', 'dotted:false'])
    expect(choices('edge:ab.dir')).toEqual(['one way:true', 'backwards:false', 'both ways:false', 'none:false'])
    expect(choices('edge:ab.weight')).toEqual(['1:true', '2:false', '3:false'])
    store.select(['g'])
    expect(choices('group:g.style')).toEqual(['solid:true', 'dashed:false'])
    expect(choices('group:g.tone').filter((c) => c.endsWith(':true'))).toEqual(['plain:true'])
    expect(choices('group:g.tone')).toHaveLength(8)
  })
})

describe('selection of several and problems', () => {
  it('offers a zone, a connection and show/hide for several elements', () => {
    store.select(['a', 'c'])
    const buttons = [...document.querySelectorAll('.ed-actions button, .ed-inline button')].map((b) => b.textContent)
    expect(buttons).toEqual(expect.arrayContaining(['Zone around them', 'Connect A → C', 'Line up in a row', 'Make copies', 'Delete', 'Show from this step', 'Hide from this step']))
    ;[...document.querySelectorAll<HTMLButtonElement>('.ed-actions button')].find((b) => b.textContent === 'Connect A → C')!.click()
    expect(store.scene.edges!.aC).toEqual({ from: 'a', to: 'c' })
  })

  it('lists problems and goes to the element or the step', () => {
    store.commit({ ...store.scene, nodes: { ...store.scene.nodes, a: { ...store.scene.nodes.a, type: 'nope' } } })
    const problems = collectProblems(store.scene)
    expect(problems.some((p) => p.level === 'error' && p.id === 'a')).toBe(true)
    inspector.setProblems(problems)
    inspector.show('problems')
    expect(document.querySelector('.ed-title')?.textContent).toBe('Things to check')
    const index = problems.findIndex((p) => p.id === 'a')
    byKey(`problem:${index}`).click()
    expect(store.selection).toEqual(['a'])
    expect(inspector.tab).toBe('element')
  })
})
