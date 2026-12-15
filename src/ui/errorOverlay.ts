import type { ValidationError } from '../model/validate'
import { formatRoute } from '../router'
import { canEdit, h } from './dom'

/** Validation errors in place of the scene: `path` + message per line. All text via textContent. */
export function showErrors(root: HTMLElement, errors: ValidationError[], sceneId?: string): void {
  const box = h('section', 'error-overlay')
  box.setAttribute('role', 'alert')
  const n = errors.length
  const what = sceneId !== undefined ? `Scene "${sceneId}"` : 'Scene'
  box.appendChild(h('h1', undefined, `${what} has ${n} error${n === 1 ? '' : 's'}`))
  const list = box.appendChild(h('ul'))
  for (const e of errors) {
    const li = list.appendChild(h('li'))
    li.appendChild(h('code', undefined, e.path))
    li.append(` ${e.message}`)
  }
  const back = box.appendChild(h('a', undefined, '← all scenes'))
  back.href = formatRoute({ page: 'index' })
  if (sceneId !== undefined && canEdit()) {
    // The editor opens broken scenes and points at each problem.
    box.append(' · ')
    const edit = box.appendChild(h('a', 'error-edit', 'open in the editor'))
    edit.href = formatRoute({ page: 'edit', id: sceneId, step: 0 })
  }
  root.replaceChildren(box)
}

/** Unknown scene id: a short message and a link back to the index. */
export function showNotFound(root: HTMLElement, id: string): void {
  const box = h('section', 'not-found')
  box.appendChild(h('h1', undefined, 'Scene not found'))
  const p = box.appendChild(h('p', undefined, 'There is no scene '))
  p.appendChild(h('code', undefined, id))
  p.append('.')
  const back = box.appendChild(h('a', undefined, '← all scenes'))
  back.href = formatRoute({ page: 'index' })
  root.replaceChildren(box)
}
