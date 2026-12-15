/** Everything wrong with the scene right now: validation errors and lint warnings, with where to look. */
import { variantsOf } from '../components/catalog'
import { hasComponent } from '../components/registry'
import { lintScene } from '../model/lint'
import { allIds } from '../model/resolve'
import type { Scene } from '../model/types'
import { validateScene } from '../model/validate'
import { drawable } from './drawable'

export interface Problem {
  level: 'error' | 'warning'
  path: string
  message: string
  /** The element the path names, when it names one. */
  id?: string
  /** The step the path names, when it names one. */
  step?: number
}

/** `nodes.api.label` → the element `api`; `steps[2].flows[0]` → step 2. */
function locate(scene: Scene, path: string): Pick<Problem, 'id' | 'step'> {
  const step = /^steps\[(\d+)\]/.exec(path)
  if (step) return { step: Number(step[1]) }
  const m = /^(?:nodes|edges|groups)\.(.+)$/.exec(path)
  if (!m) return {}
  // Ids may hold dots in theory: take the longest prefix that is an id.
  const ids = allIds(scene)
  const parts = m[1].split(/(?=[.[])/)
  for (let n = parts.length; n > 0; n--) {
    const id = parts.slice(0, n).join('')
    if (ids.has(id)) return { id }
  }
  return {}
}

export function collectProblems(scene: Scene): Problem[] {
  const out: Problem[] = []
  let errors: { path: string; message: string }[] = []
  try {
    errors = validateScene(scene, { hasComponent })
  } catch (e) {
    errors = [{ path: 'scene', message: e instanceof Error ? e.message : String(e) }]
  }
  for (const e of errors) out.push({ level: 'error', ...e, ...locate(scene, e.path) })
  try {
    // Lint measures the drawing, so it gets the scene the canvas draws.
    for (const w of lintScene(drawable(scene, hasComponent), { variantsOf })) {
      out.push({ level: 'warning', path: w.path, message: w.message, ...locate(scene, w.path) })
    }
  } catch { /* a scene too broken to measure: the errors above say why */ }
  return out
}
