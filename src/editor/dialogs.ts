/** Small modal dialogs on the native `<dialog>` element. All text goes through textContent. */
import { h } from '../ui/dom'

export interface Choice<T> { label: string; value: T; primary?: boolean; danger?: boolean }

/** Ask a question with buttons; resolves with the chosen value, or `fallback` when dismissed (Esc). */
export function ask<T>(title: string, lines: string[], choices: Choice<T>[], fallback: T): Promise<T> {
  return new Promise((resolve) => {
    const dlg = h('dialog', 'ed-dialog')
    dlg.appendChild(h('h2', undefined, title))
    for (const line of lines) dlg.appendChild(h('p', undefined, line))
    const row = dlg.appendChild(h('div', 'ed-dialog-actions'))
    let answer = fallback
    for (const c of choices) {
      const b = row.appendChild(h('button', `btn${c.primary ? ' primary' : ''}${c.danger ? ' danger' : ''}`, c.label))
      b.type = 'button'
      b.addEventListener('click', () => {
        answer = c.value
        dlg.close()
      })
    }
    dlg.addEventListener('close', () => {
      dlg.remove()
      resolve(answer)
    })
    document.body.appendChild(dlg)
    dlg.showModal()
  })
}

export interface PromptField {
  name: string
  label: string
  value?: string
  placeholder?: string
  help?: string
  /** Until the person types in this field, it is filled from the other fields with this. */
  from?(values: Record<string, string>): string
}

/**
 * Ask for a few text values. `check` returns an error to show (the dialog stays open) or null.
 * Resolves with the values, or null when cancelled.
 */
export function prompt(title: string, fields: PromptField[], okLabel: string, check: (v: Record<string, string>) => string | null): Promise<Record<string, string> | null> {
  return new Promise((resolve) => {
    const dlg = h('dialog', 'ed-dialog')
    const form = dlg.appendChild(h('form'))
    form.method = 'dialog'
    form.appendChild(h('h2', undefined, title))
    const inputs: Record<string, HTMLInputElement> = {}
    for (const f of fields) {
      const label = form.appendChild(h('label', 'ed-field'))
      label.appendChild(h('span', 'ed-label', f.label))
      const input = label.appendChild(h('input'))
      input.type = 'text'
      input.name = f.name
      input.value = f.value ?? ''
      input.placeholder = f.placeholder ?? ''
      input.autocomplete = 'off'
      input.spellcheck = false
      if (f.help) label.appendChild(h('small', 'ed-help', f.help))
      inputs[f.name] = input
    }
    const read = (): Record<string, string> => Object.fromEntries(Object.entries(inputs).map(([k, i]) => [k, i.value.trim()]))
    const own = new Set(fields.filter((f) => f.value).map((f) => f.name))
    form.addEventListener('input', (e) => {
      const typed = fields.find((f) => inputs[f.name] === e.target)
      if (typed) own.add(typed.name)
      for (const f of fields) if (f.from && !own.has(f.name)) inputs[f.name].value = f.from(read())
    })
    const error = form.appendChild(h('p', 'ed-error'))
    error.setAttribute('role', 'alert')
    const row = form.appendChild(h('div', 'ed-dialog-actions'))
    const cancel = row.appendChild(h('button', 'btn', 'Cancel'))
    cancel.type = 'button'
    const ok = row.appendChild(h('button', 'btn primary', okLabel))
    ok.type = 'submit'
    let result: Record<string, string> | null = null
    cancel.addEventListener('click', () => dlg.close())
    form.addEventListener('submit', (e) => {
      const values = read()
      const problem = check(values)
      if (problem) {
        e.preventDefault()
        error.textContent = problem
        return
      }
      result = values
    })
    dlg.addEventListener('close', () => {
      dlg.remove()
      resolve(result)
    })
    document.body.appendChild(dlg)
    dlg.showModal()
    inputs[fields[0].name]?.select()
  })
}
