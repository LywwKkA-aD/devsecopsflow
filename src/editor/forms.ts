/** Form controls the inspector is built from. Every control carries `data-key`, which is how focus survives a re-render. */
import { h } from '../ui/dom'

export interface Option<V> { label: string; value: V; group?: string }

/** A labelled row. Single inputs sit inside the `<label>`; compound controls get a plain block with a caption. */
export function row(label: string, control: HTMLElement, help?: string, compound = false): HTMLElement {
  const wrap = h(compound ? 'div' : 'label', 'ed-field')
  wrap.appendChild(h('span', 'ed-label', label))
  wrap.appendChild(control)
  if (help) wrap.appendChild(h('small', 'ed-help', help))
  return wrap
}

export function button(label: string, onClick: () => void, opts: { cls?: string; title?: string; key?: string; disabled?: boolean } = {}): HTMLButtonElement {
  const b = h('button', `btn ed-btn${opts.cls ? ` ${opts.cls}` : ''}`, label)
  b.type = 'button'
  if (opts.title) {
    b.title = opts.title
    b.setAttribute('aria-label', opts.title)
  }
  if (opts.key) b.dataset.key = opts.key
  b.disabled = opts.disabled === true
  b.addEventListener('click', onClick)
  return b
}

/** A text field. `onText` runs on every edit unless `lazy` (then on Enter or when the field is left). */
export function textInput(
  key: string, value: string, onText: (v: string) => void,
  opts: { multiline?: boolean; placeholder?: string; lazy?: boolean } = {},
): HTMLInputElement | HTMLTextAreaElement {
  const input = opts.multiline ? h('textarea', 'ed-input') : h('input', 'ed-input')
  if (input instanceof HTMLInputElement) input.type = 'text'
  else input.rows = Math.min(12, Math.max(2, value.split('\n').length + 1))
  input.value = value
  input.dataset.key = key
  input.placeholder = opts.placeholder ?? ''
  input.spellcheck = false
  input.autocomplete = 'off'
  // Text being composed (dead keys, IME) is not committed until it is final.
  let composing = false
  input.addEventListener('compositionstart', () => { composing = true })
  input.addEventListener('compositionend', () => {
    composing = false
    if (!opts.lazy) onText(input.value)
  })
  if (opts.lazy) {
    input.addEventListener('change', () => onText(input.value))
  } else {
    input.addEventListener('input', () => { if (!composing) onText(input.value) })
  }
  if (input instanceof HTMLInputElement) {
    input.addEventListener('keydown', (e) => { if (e.key === 'Enter') input.blur() })
  }
  return input
}

export interface NumberOpts { min?: number; max?: number; step?: number; integer?: boolean; placeholder?: string }

/** A number field; committed on Enter, on leaving the field and on the spinner. Empty gives `undefined`. */
export function numberInput(key: string, value: number | undefined, onNumber: (v: number | undefined) => void, opts: NumberOpts = {}): HTMLInputElement {
  const input = h('input', 'ed-input ed-number')
  input.type = 'number'
  input.dataset.key = key
  input.value = value === undefined ? '' : String(value)
  if (opts.min !== undefined) input.min = String(opts.min)
  if (opts.max !== undefined) input.max = String(opts.max)
  input.step = String(opts.step ?? 'any')
  input.placeholder = opts.placeholder ?? ''
  input.addEventListener('change', () => {
    if (input.value.trim() === '') return onNumber(undefined)
    let n = Number(input.value)
    if (!Number.isFinite(n)) return
    if (opts.integer) n = Math.round(n)
    if (opts.min !== undefined) n = Math.max(opts.min, n)
    if (opts.max !== undefined) n = Math.min(opts.max, n)
    onNumber(Math.round(n * 1000) / 1000)
  })
  input.addEventListener('keydown', (e) => { if (e.key === 'Enter') input.blur() })
  return input
}

/** A dropdown over arbitrary values; a current value that is not among the options is shown as itself. */
export function selectInput<V>(key: string, options: Option<V>[], current: V, onPick: (v: V) => void): HTMLSelectElement {
  const all = options.some((o) => o.value === current) ? options : [...options, { label: String(current), value: current }]
  const sel = h('select', 'ed-input ed-select')
  sel.dataset.key = key
  const groups = new Map<string, HTMLOptGroupElement>()
  all.forEach((o, i) => {
    const opt = h('option', undefined, o.label)
    opt.value = String(i)
    opt.selected = o.value === current
    if (o.group === undefined) return void sel.appendChild(opt)
    let g = groups.get(o.group)
    if (!g) {
      g = sel.appendChild(h('optgroup'))
      g.label = o.group
      groups.set(o.group, g)
    }
    g.appendChild(opt)
  })
  // Said again on the finished list: not every DOM keeps `selected` of an option that was set before it was added.
  sel.value = String(all.findIndex((o) => o.value === current))
  sel.addEventListener('change', () => {
    const picked = all[Number(sel.value)]
    if (picked) onPick(picked.value)
  })
  return sel
}

/** A dropdown that only adds: shows `prompt`, calls `onPick`, and returns to the prompt. */
export function addSelect<V>(key: string, prompt: string, options: Option<V>[], onPick: (v: V) => void): HTMLSelectElement {
  const NONE = Symbol('none')
  const sel = selectInput<V | typeof NONE>(key, [{ label: prompt, value: NONE }, ...options], NONE, (v) => {
    if (v !== NONE) onPick(v as V)
  })
  sel.classList.add('ed-add')
  sel.disabled = options.length === 0
  return sel
}

/**
 * A few choices side by side, the current one pressed: quicker to read and to hit than a dropdown.
 * With `swatch` every choice that has a value is a color dot (the values are tone names). A current
 * value that is not among the options is shown as itself unless `strict`.
 */
export function choice<V>(key: string, options: Option<V>[], current: V, onPick: (v: V) => void, opts: { swatch?: boolean; strict?: boolean } = {}): HTMLElement {
  const all = opts.strict || options.some((o) => o.value === current) ? options : [...options, { label: String(current), value: current }]
  const box = h('div', 'ed-choice')
  box.setAttribute('role', 'radiogroup')
  for (const o of all) {
    const dot = opts.swatch === true && o.value !== undefined
    const b = box.appendChild(h('button', dot ? `ed-choice-btn is-swatch tone-${String(o.value)}` : 'ed-choice-btn', dot ? '' : o.label))
    b.type = 'button'
    b.dataset.key = `${key}=${o.label}`
    b.setAttribute('role', 'radio')
    b.setAttribute('aria-checked', String(o.value === current))
    if (dot) {
      b.title = o.label
      b.setAttribute('aria-label', o.label)
    }
    b.addEventListener('click', () => { if (o.value !== current) onPick(o.value) })
  }
  return box
}

/** Rarely needed controls, folded away under a caption. `onToggle` tells the owner, which remembers the state across re-renders. */
export function fold(key: string, caption: string, open: boolean, onToggle: (open: boolean) => void, children: (HTMLElement | null | undefined | false)[]): HTMLDetailsElement {
  const box = h('details', 'ed-more')
  box.open = open
  const summary = box.appendChild(h('summary', 'ed-more-summary', caption))
  summary.dataset.key = key
  box.addEventListener('toggle', () => onToggle(box.open))
  const body = box.appendChild(h('div', 'ed-more-body'))
  for (const c of children) if (c) body.appendChild(c)
  return box
}

export function checkbox(key: string, label: string, checked: boolean, onToggle: (v: boolean) => void): HTMLElement {
  const wrap = h('label', 'ed-check')
  const box = wrap.appendChild(h('input'))
  box.type = 'checkbox'
  box.checked = checked
  box.dataset.key = key
  box.addEventListener('change', () => onToggle(box.checked))
  wrap.appendChild(h('span', undefined, label))
  return wrap
}

/** Removable chips. `onClick` (optional) makes the chip text a button. */
export function chips(key: string, items: { id: string; label?: string; bad?: boolean }[], onRemove: (id: string, index: number) => void, onClick?: (id: string) => void): HTMLElement {
  const list = h('ul', 'ed-chips')
  items.forEach((it, i) => {
    const li = list.appendChild(h('li', `ed-chip${it.bad ? ' is-bad' : ''}`))
    if (onClick) {
      const b = li.appendChild(h('button', 'ed-chip-text', it.label ?? it.id))
      b.type = 'button'
      b.dataset.key = `${key}#${i}:go`
      b.addEventListener('click', () => onClick(it.id))
    } else li.appendChild(h('span', 'ed-chip-text', it.label ?? it.id))
    const x = li.appendChild(h('button', 'ed-chip-x', '×'))
    x.type = 'button'
    x.title = `Remove ${it.id}`
    x.setAttribute('aria-label', x.title)
    x.dataset.key = `${key}#${i}:x`
    x.addEventListener('click', () => onRemove(it.id, i))
  })
  return list
}

export const group = (cls: string, ...children: (HTMLElement | null | undefined | false)[]): HTMLElement => {
  const g = h('div', cls)
  for (const c of children) if (c) g.appendChild(c)
  return g
}
