/** The strip under the picture: the steps of the scene in order, like slides. Click to stand on one, drag to reorder; add, copy, move and delete. */
import { h } from '../ui/dom'
import { button } from './forms'
import * as ops from './ops'
import type { Store } from './store'

export class StepStrip {
  readonly el: HTMLElement
  private readonly list: HTMLElement
  private readonly tools: HTMLElement
  private readonly adder: HTMLElement
  private readonly off: () => void
  /** The step being dragged to a new place. */
  private dragging: number | null = null

  constructor(host: HTMLElement, private readonly store: Store) {
    this.el = host.appendChild(h('nav', 'ed-steps'))
    this.el.setAttribute('aria-label', 'Steps')
    this.el.appendChild(h('span', 'ed-steps-caption', 'Steps'))
    this.list = this.el.appendChild(h('ol', 'ed-steps-list'))
    // Outside the list, which scrolls when there are many steps: adding one is always in reach.
    this.adder = this.el.appendChild(h('div', 'ed-step-add'))
    this.tools = this.el.appendChild(h('div', 'ed-steps-tools'))
    this.off = store.on((c) => {
      if (c.transient || !(c.scene || c.step)) return
      this.render()
    })
    this.render()
  }

  destroy(): void {
    this.off()
    this.el.remove()
  }

  private render(): void {
    const store = this.store
    const scene = store.scene
    const i = store.step
    const active = document.activeElement instanceof HTMLElement && this.el.contains(document.activeElement) ? document.activeElement.dataset.key : undefined
    const n = scene.steps.length
    const add = button('+ Add step', () => {
      const made = ops.insertStep(scene, i)
      store.commit(made.scene, { step: made.index })
    }, { cls: 'primary', title: 'Add an empty step after this one', key: 'steps:add' })
    this.tools.replaceChildren(
      h('span', 'ed-steps-caption', `Step ${i + 1}:`),
      button('Copy', () => {
        const made = ops.duplicateStep(scene, i)
        store.commit(made.scene, { step: made.index })
      }, { title: 'Copy this step (its text and movement) after it', key: 'steps:copy' }),
      button('←', () => store.commit(ops.moveStep(scene, i, i - 1), { step: i - 1 }), { title: 'Move this step earlier', key: 'steps:left', disabled: i === 0 }),
      button('→', () => store.commit(ops.moveStep(scene, i, i + 1), { step: i + 1 }), { title: 'Move this step later', key: 'steps:right', disabled: i === n - 1 }),
      button('Delete', () => {
        const made = ops.removeStep(scene, i)
        store.commit(made.scene, { step: made.index })
      }, { cls: 'danger', title: 'Delete this step', key: 'steps:del', disabled: n <= 1 }),
    )
    const items = scene.steps.map((step, k) => {
      const li = h('li', 'ed-step')
      const b = li.appendChild(h('button', 'ed-step-btn'))
      b.type = 'button'
      b.dataset.key = `step:${k}`
      b.draggable = true
      if (k === i) b.setAttribute('aria-current', 'step')
      b.appendChild(h('span', 'ed-step-n', String(k + 1)))
      b.appendChild(h('span', 'ed-step-title', step.short || step.title || 'untitled'))
      b.title = step.title
      b.addEventListener('click', () => store.setStep(k))
      b.addEventListener('dragstart', (e) => {
        this.dragging = k
        e.dataTransfer?.setData('text/plain', String(k))
        if (e.dataTransfer) e.dataTransfer.effectAllowed = 'move'
      })
      b.addEventListener('dragend', () => { this.dragging = null })
      li.addEventListener('dragover', (e) => {
        if (this.dragging === null || this.dragging === k) return
        e.preventDefault()
        li.classList.add('is-drop')
      })
      li.addEventListener('dragleave', () => li.classList.remove('is-drop'))
      li.addEventListener('drop', (e) => {
        e.preventDefault()
        li.classList.remove('is-drop')
        const from = this.dragging
        this.dragging = null
        if (from === null || from === k) return
        store.commit(ops.moveStep(store.scene, from, k), { step: k })
      })
      return li
    })
    this.adder.replaceChildren(add)
    this.list.replaceChildren(...items)
    if (active) this.el.querySelector<HTMLElement>(`[data-key="${CSS.escape(active)}"]`)?.focus({ preventScroll: true })
    this.list.querySelector('[aria-current]')?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  }
}
