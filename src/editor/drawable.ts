import type { Flow, Scene, Step } from '../model/types'
import { isFlowKind, isSide } from '../model/validate'

/**
 * A scene the stage can always draw, made from one that may be broken mid-edit: unknown
 * component types become boxes, edges without both ends are left out, zones only list members
 * that exist, an arrow told to leave from a side that is none leaves where it would by itself, a
 * packet of an unknown kind is a plain request. The editor draws this and lists the real problems
 * next to it.
 */
export function drawable(scene: Scene, hasComponent: (type: string) => boolean): Scene {
  const has = (rec: object, id: string) => Object.hasOwn(rec, id)
  const nodes = Object.fromEntries(Object.entries(scene.nodes).map(([id, n]) => {
    const at: [number, number] = Array.isArray(n.at) && n.at.every((v) => Number.isFinite(v)) ? [n.at[0], n.at[1]] : [0, 0]
    const size = n.size && n.size.every((v) => Number.isFinite(v) && v > 0) ? n.size : undefined
    return [id, { ...n, at, size, type: hasComponent(n.type) ? n.type : 'box' }]
  }))
  const edges = Object.fromEntries(Object.entries(scene.edges ?? {}).filter(([, e]) => {
    if (!has(nodes, e.from) || !has(nodes, e.to) || e.from === e.to) return false
    const [a, b] = [nodes[e.from].at, nodes[e.to].at]
    return a[0] !== b[0] || a[1] !== b[1]
  }).map(([id, e]) => {
    if ((e.fromSide === undefined || isSide(e.fromSide)) && (e.toSide === undefined || isSide(e.toSide))) return [id, e]
    const { fromSide, toSide, ...rest } = e
    return [id, { ...rest, ...(isSide(fromSide) ? { fromSide } : {}), ...(isSide(toSide) ? { toSide } : {}) }]
  }))
  const groupIds = new Set(Object.keys(scene.groups ?? {}))
  const groups = Object.fromEntries(Object.entries(scene.groups ?? {}).map(([id, g]) => [id, {
    ...g,
    nodes: (g.nodes ?? []).filter((n) => has(nodes, n)),
    groups: (g.groups ?? []).filter((c) => c !== id && groupIds.has(c)),
  }]))
  const flow = (f: Flow): Flow => {
    if (f.kind === undefined || isFlowKind(f.kind)) return f
    const { kind: _unknown, ...rest } = f
    return rest
  }
  const flows = (step: Step): Step => ({
    ...step,
    ...(step.flows ? { flows: step.flows.map(flow) } : {}),
    ...(step.sequence ? { sequence: step.sequence.map(flow) } : {}),
  })
  const steps = scene.steps.length ? scene.steps.map(flows) : [{ title: '' }]
  return { ...scene, nodes, edges, groups, steps }
}
