/**
 * Every edit the editor can make, as pure functions: a scene in, a new scene out. Nothing here
 * touches the DOM, so each one is unit-tested, and undo is just keeping the previous scene.
 */
import { EDGE_KEYS, FLOW_KEYS, GROUP_KEYS, NODE_KEYS, orderKeys, SCENE_KEYS, STEP_KEYS } from '../model/order'
import { allIds, resolvePath } from '../model/resolve'
import { applySceneId } from '../model/sceneId'
import type { EdgeDef, Effects, Flow, GridPos, GroupDef, NodeDef, NodeState, Scene, Step, Tag } from '../model/types'
import { nodeRect } from '../render/geometry'

export type Kind = 'node' | 'edge' | 'group'
export type FlowList = 'flows' | 'sequence'

const has = (o: object, k: string) => Object.hasOwn(o, k)
const clone = <T>(v: T): T => structuredClone(v)
/** Grid positions and sizes are kept to two decimals, so files stay readable. */
export const round2 = (n: number): number => Math.round(n * 100) / 100
export const snap = (n: number, step: number): number => (step > 0 ? round2(Math.round(n / step) * step) : round2(n))

export function kindOf(scene: Scene, id: string): Kind | null {
  if (has(scene.nodes, id)) return 'node'
  if (has(scene.edges ?? {}, id)) return 'edge'
  if (has(scene.groups ?? {}, id)) return 'group'
  return null
}

/** `base`, or `base2`, `base3`… : the first that no node, edge or zone uses. */
export function uniqueId(scene: Scene, base: string, taken: Iterable<string> = []): string {
  const used = new Set([...allIds(scene), ...taken])
  const clean = base.replace(/[^A-Za-z0-9_]/g, '') || 'item'
  const start = /^[A-Za-z_]/.test(clean) ? clean : `n${clean}`
  if (!used.has(start)) return start
  for (let i = 2; ; i++) if (!used.has(`${start}${i}`)) return `${start}${i}`
}

/** `load-balancer` → `loadBalancer`: a readable id from a component type. */
export const idFromType = (type: string): string => type.replace(/-([a-z0-9])/g, (_, c: string) => c.toUpperCase())
/** `load-balancer` → `Load balancer`: a starting label from a component type. */
export const labelFromType = (type: string): string => {
  const words = type.replace(/-/g, ' ')
  return words.charAt(0).toUpperCase() + words.slice(1)
}

/** `obj` with `patch` merged in; a patch value of undefined (or '' when `dropEmpty`) removes the key. Keys follow `order`. */
function merged<T extends object>(obj: T, patch: Partial<T>, order: readonly PropertyKey[]): T {
  const out = { ...obj } as Record<string, unknown>
  for (const [k, v] of Object.entries(patch)) {
    if (v === undefined) delete out[k]
    else out[k] = v
  }
  return orderKeys(out as T, order)
}

/** Drop keys that hold nothing (`[]`, `{}`), so files do not collect empty leftovers. */
function prune<T extends object>(obj: T, keys: readonly string[]): T {
  const out = { ...obj } as Record<string, unknown>
  for (const k of keys) {
    const v = out[k]
    if (Array.isArray(v) ? v.length === 0 : typeof v === 'object' && v !== null && Object.keys(v).length === 0) delete out[k]
  }
  return out as T
}

const cleanStep = (s: Step): Step => orderKeys(prune(s, ['show', 'hide', 'state', 'tags', 'labels', 'metrics', 'flows', 'focus']), STEP_KEYS)
const cleanFlow = (f: Flow): Flow => {
  let out = { ...f }
  if (out.on) {
    const arrive = out.on.arrive ? prune(out.on.arrive, ['state', 'tags', 'labels']) : undefined
    if (arrive && Object.keys(arrive).length) out.on = { arrive }
    else delete out.on
  }
  out = orderKeys(out, FLOW_KEYS)
  return out
}
const withScene = (scene: Scene, patch: Partial<Scene>): Scene => merged(scene, patch, SCENE_KEYS)
const mapSteps = (scene: Scene, fn: (s: Step, i: number) => Step): Scene => ({ ...scene, steps: scene.steps.map((s, i) => cleanStep(fn(s, i))) })
const mapStep = (scene: Scene, index: number, fn: (s: Step) => Step): Scene => mapSteps(scene, (s, i) => (i === index ? fn(s) : s))
const eachFlow = (step: Step, fn: (f: Flow) => Flow | null): Step => {
  const out = { ...step }
  for (const list of ['flows', 'sequence'] as const) {
    if (!out[list]) continue
    const next = out[list]!.map(fn).filter((f): f is Flow => f !== null).map(cleanFlow)
    if (next.length) out[list] = next
    else delete out[list]
  }
  return out
}

// ---- scene -----------------------------------------------------------------------------------------

export function updateScene(scene: Scene, patch: Partial<Scene>): Scene {
  const next = withScene(scene, patch)
  return patch.id !== undefined && patch.id !== scene.id ? applySceneId(next, patch.id) : next
}

// ---- visibility ------------------------------------------------------------------------------------

/** Ids switched on (by `show`, minus `hide`) after steps `0..upTo` inclusive. An edge also needs both ends. */
export function shownAfter(scene: Scene, upTo: number): Set<string> {
  const shown = new Set<string>()
  scene.steps.slice(0, upTo + 1).forEach((step) => {
    if (step.show === '*') for (const id of allIds(scene)) shown.add(id)
    else for (const id of step.show ?? []) shown.add(id)
    for (const id of step.hide ?? []) shown.delete(id)
  })
  return shown
}

/** Whether `id` is switched on in step `index` (for an edge: the edge itself, whatever its ends). */
export const isShown = (scene: Scene, index: number, id: string): boolean => shownAfter(scene, index).has(id)

function showInStep(scene: Scene, index: number, ids: string[], want: boolean): Scene {
  const before = index > 0 ? shownAfter(scene, index - 1) : new Set<string>()
  return mapStep(scene, index, (step) => {
    const out = { ...step }
    let show = out.show === '*' ? '*' as const : [...(out.show ?? [])]
    let hide = [...(out.hide ?? [])]
    for (const id of ids) {
      if (want) {
        hide = hide.filter((x) => x !== id)
        if (show !== '*' && !before.has(id) && !show.includes(id)) show.push(id)
      } else {
        if (show !== '*') show = show.filter((x) => x !== id)
        if ((before.has(id) || show === '*') && !hide.includes(id)) hide.push(id)
      }
    }
    out.show = show
    out.hide = hide
    return out
  })
}

/**
 * Show or hide elements from step `index` on. Showing a node also shows its edges to nodes that
 * are already shown, which is what one means by "show this node" nearly every time.
 */
export function setShown(scene: Scene, index: number, ids: string[], want: boolean): Scene {
  let next = showInStep(scene, index, ids, want)
  if (!want) return next
  const shown = shownAfter(next, index)
  const edges = Object.entries(next.edges ?? {})
    .filter(([id, e]) => !shown.has(id) && shown.has(e.from) && shown.has(e.to) && (ids.includes(e.from) || ids.includes(e.to)))
    .map(([id]) => id)
  if (edges.length) next = showInStep(next, index, edges, true)
  return next
}

// ---- nodes -----------------------------------------------------------------------------------------

const overlaps = (scene: Scene, n: NodeDef, skip: Set<string>): boolean => {
  const cell = scene.grid?.cell ?? 140
  const r = nodeRect(n, cell)
  return Object.entries(scene.nodes).some(([id, o]) => {
    if (skip.has(id)) return false
    const q = nodeRect(o, cell)
    return r.x < q.x + q.w && q.x < r.x + r.w && r.y < q.y + q.h && q.y < r.y + r.h
  })
}

/** The free grid position closest to `at` for a node of `size` (searching outward in half cells). */
export function freeSpot(scene: Scene, at: GridPos, size: [number, number] = [1, 1]): GridPos {
  const probe = (p: GridPos) => !overlaps(scene, { type: 'box', at: p, size }, new Set())
  const start: GridPos = [snap(at[0], 0.5), snap(at[1], 0.5)]
  if (probe(start)) return start
  for (let ring = 1; ring < 40; ring++) {
    const found: { p: GridPos; d: number; back: number }[] = []
    for (let dx = -ring; dx <= ring; dx++) {
      for (let dy = -ring; dy <= ring; dy++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== ring) continue
        const p: GridPos = [round2(start[0] + dx * 0.5), round2(start[1] + dy * 0.5)]
        if (probe(p)) found.push({ p, d: dx * dx + dy * dy, back: (dx < 0 ? 2 : 0) + (dy < 0 ? 1 : 0) })
      }
    }
    // The nearest free spot of the ring; among equals, to the right or below rather than back.
    if (found.length) return found.sort((a, b) => a.d - b.d || a.back - b.back || Math.abs(a.p[1] - start[1]) - Math.abs(b.p[1] - start[1]))[0].p
  }
  return start
}

/** A new node of `type` near `at`, shown from step `step` on. */
export function addNode(scene: Scene, type: string, at: GridPos, step: number, extra: Partial<NodeDef> = {}): { scene: Scene; id: string } {
  const id = uniqueId(scene, idFromType(type))
  const node = orderKeys<NodeDef>({ type, at: freeSpot(scene, at, extra.size), label: labelFromType(type), ...extra }, NODE_KEYS)
  const next = { ...scene, nodes: { ...scene.nodes, [id]: node } }
  return { scene: setShown(next, step, [id], true), id }
}

export function updateNode(scene: Scene, id: string, patch: Partial<NodeDef>): Scene {
  if (!has(scene.nodes, id)) return scene
  return { ...scene, nodes: { ...scene.nodes, [id]: merged(scene.nodes[id], patch, NODE_KEYS) } }
}

/** Move nodes by a grid offset. Waypoints of edges between two moved nodes move with them. */
export function moveNodes(scene: Scene, ids: string[], dx: number, dy: number): Scene {
  if (dx === 0 && dy === 0) return scene
  const moving = new Set(ids.filter((id) => has(scene.nodes, id)))
  if (moving.size === 0) return scene
  const nodes = Object.fromEntries(Object.entries(scene.nodes).map(([id, n]) =>
    [id, moving.has(id) ? { ...n, at: [round2(n.at[0] + dx), round2(n.at[1] + dy)] as GridPos } : n]))
  const edges = scene.edges && Object.fromEntries(Object.entries(scene.edges).map(([id, e]) =>
    [id, e.via && moving.has(e.from) && moving.has(e.to) ? { ...e, via: e.via.map(([c, r]) => [round2(c + dx), round2(r + dy)] as GridPos) } : e]))
  return edges ? { ...scene, nodes, edges } : { ...scene, nodes }
}

/** Every node inside a zone, through nested zones. */
export function groupMembers(scene: Scene, groupId: string): string[] {
  const groups = scene.groups ?? {}
  const out = new Set<string>()
  const seen = new Set<string>()
  const walk = (id: string) => {
    if (seen.has(id) || !has(groups, id)) return
    seen.add(id)
    for (const n of groups[id].nodes ?? []) out.add(n)
    for (const c of groups[id].groups ?? []) walk(c)
  }
  walk(groupId)
  return [...out]
}

/** Copies of `ids` (nodes only), offset by half a cell, with the edges that run between them. */
export function duplicateNodes(scene: Scene, ids: string[], step: number): { scene: Scene; ids: string[] } {
  const map = new Map<string, string>()
  let next = scene
  for (const id of ids) {
    if (!has(scene.nodes, id)) continue
    const copy = uniqueId(next, id)
    map.set(id, copy)
    const src = scene.nodes[id]
    next = { ...next, nodes: { ...next.nodes, [copy]: { ...clone(src), at: freeSpot(next, [src.at[0] + 0.5, src.at[1] + 0.5], src.size) } } }
  }
  for (const [eid, e] of Object.entries(scene.edges ?? {})) {
    if (!map.has(e.from) || !map.has(e.to)) continue
    const copy = uniqueId(next, eid)
    map.set(eid, copy)
    const { via: _via, ...rest } = clone(e)
    next = { ...next, edges: { ...next.edges, [copy]: { ...rest, from: map.get(e.from)!, to: map.get(e.to)! } } }
  }
  const made = [...map.values()]
  return { scene: setShown(next, step, made, true), ids: made.filter((id) => has(next.nodes, id)) }
}

// ---- edges -----------------------------------------------------------------------------------------

/** An edge `from → to`, shown from step `step` on. An edge that already joins them that way is returned instead. */
export function addEdge(scene: Scene, from: string, to: string, step: number): { scene: Scene; id: string } | null {
  if (from === to || !has(scene.nodes, from) || !has(scene.nodes, to)) return null
  const existing = Object.entries(scene.edges ?? {}).find(([, e]) => e.from === from && e.to === to)
  if (existing) return { scene: setShown(scene, step, [existing[0]], true), id: existing[0] }
  const id = uniqueId(scene, `${from}${to.charAt(0).toUpperCase()}${to.slice(1)}`)
  const next = withScene(scene, { edges: { ...scene.edges, [id]: { from, to } } })
  return { scene: setShown(next, step, [id], true), id }
}

export function updateEdge(scene: Scene, id: string, patch: Partial<EdgeDef>): Scene {
  if (!scene.edges || !has(scene.edges, id)) return scene
  return { ...scene, edges: { ...scene.edges, [id]: prune(merged(scene.edges[id], patch, EDGE_KEYS), ['via']) } }
}

/** Swap an edge's ends (and the sides they are forced to). */
export function reverseEdge(scene: Scene, id: string): Scene {
  const e = scene.edges?.[id]
  if (!e) return scene
  return updateEdge(scene, id, { from: e.to, to: e.from, fromSide: e.toSide, toSide: e.fromSide, via: e.via ? [...e.via].reverse() : undefined })
}

// ---- zones -----------------------------------------------------------------------------------------

/** A zone around `nodeIds`, shown from step `step` on. */
export function addGroup(scene: Scene, nodeIds: string[], step: number, label = 'Zone'): { scene: Scene; id: string } | null {
  const nodes = nodeIds.filter((id) => has(scene.nodes, id))
  if (nodes.length === 0) return null
  const id = uniqueId(scene, 'zone')
  const next = withScene(scene, { groups: { ...scene.groups, [id]: { label, nodes } } })
  return { scene: setShown(next, step, [id], true), id }
}

export function updateGroup(scene: Scene, id: string, patch: Partial<GroupDef>): Scene {
  if (!scene.groups || !has(scene.groups, id)) return scene
  return { ...scene, groups: { ...scene.groups, [id]: prune(merged(scene.groups[id], patch, GROUP_KEYS), ['nodes', 'groups']) } }
}

// ---- delete and rename -----------------------------------------------------------------------------

const refPattern = /\[\[([^\]|]*)\|([^\]]+)\]\]/g
/** Body text with `[[text|id]]` references rewritten: `fn` returns the new id, or null to keep only the text. */
const rewriteRefs = (text: string, fn: (id: string) => string | null): string =>
  text.replace(refPattern, (whole, label: string, id: string) => {
    const next = fn(id.trim())
    if (next === null) return `[[${label}]]`
    return next === id.trim() ? whole : `[[${label}|${next}]]`
  })
const mapText = (step: Step, fn: (t: string) => string): Step => {
  const out = { ...step }
  if (typeof out.body === 'string') out.body = fn(out.body)
  else if (out.body) out.body = out.body.map(fn)
  if (out.callout) out.callout = { ...out.callout, text: fn(out.callout.text) }
  return out
}
const mapKeys = <V>(rec: Record<string, V> | undefined, fn: (k: string) => string | null): Record<string, V> | undefined => {
  if (!rec) return rec
  const out: Record<string, V> = {}
  for (const [k, v] of Object.entries(rec)) {
    const nk = fn(k)
    if (nk !== null) out[nk] = v
  }
  return out
}
const mapEffects = <T extends Effects>(fx: T, fn: (id: string) => string | null): T => {
  const out = { ...fx }
  for (const k of ['state', 'tags', 'labels'] as const) {
    if (out[k]) (out as Record<string, unknown>)[k] = mapKeys(out[k] as Record<string, unknown>, fn)
  }
  return out
}
const mapList = (list: string[] | undefined, fn: (id: string) => string | null): string[] | undefined =>
  list?.map(fn).filter((x): x is string => x !== null)

/**
 * Remove nodes, edges and zones, and everything that pointed at them: edges of a removed node,
 * zone membership (a zone left empty goes too), every mention in steps, and flows that can no
 * longer run. References in body text keep their words and lose the link.
 */
export function removeIds(scene: Scene, ids: string[]): Scene {
  const gone = new Set(ids.filter((id) => kindOf(scene, id) !== null))
  if (gone.size === 0) return scene
  for (const [id, e] of Object.entries(scene.edges ?? {})) if (gone.has(e.from) || gone.has(e.to)) gone.add(id)
  // Zones that end up with nothing inside disappear; repeat, since that can empty their parents.
  let groups = scene.groups ?? {}
  for (let changed = true; changed;) {
    changed = false
    const next: Record<string, GroupDef> = {}
    for (const [id, g] of Object.entries(groups)) {
      if (gone.has(id)) continue
      const nodes = (g.nodes ?? []).filter((n) => !gone.has(n))
      const inner = (g.groups ?? []).filter((c) => !gone.has(c))
      if (nodes.length === 0 && inner.length === 0) {
        gone.add(id)
        changed = true
        continue
      }
      next[id] = prune(orderKeys({ ...g, nodes, groups: inner }, GROUP_KEYS), ['nodes', 'groups'])
    }
    groups = next
  }
  const keep = (id: string) => (gone.has(id) ? null : id)
  const drop = <V>(rec: Record<string, V>) => Object.fromEntries(Object.entries(rec).filter(([id]) => !gone.has(id)))
  let next: Scene = { ...scene, nodes: drop(scene.nodes) }
  if (scene.edges) next.edges = drop(scene.edges)
  if (scene.groups) next.groups = groups
  next = withScene(next, { edges: next.edges && Object.keys(next.edges).length ? next.edges : undefined, groups: Object.keys(groups).length ? groups : undefined })
  next = mapSteps(next, (step) => {
    let out = mapEffects({ ...step }, keep)
    if (out.show !== '*') out.show = mapList(out.show, keep)
    out.hide = mapList(out.hide, keep)
    out.focus = mapList(out.focus, keep)
    out = mapText(out, (t) => rewriteRefs(t, keep))
    return out
  })
  return dropBrokenFlows(next)
}

/** Remove flows whose path no longer follows edges, and `after` references to flows that are gone. */
export function dropBrokenFlows(scene: Scene): Scene {
  return mapSteps(scene, (step) => {
    const out = eachFlow(step, (f) => {
      const path = resolvePath(scene, f.path)
      if (typeof path === 'string' || path.length === 0) return null
      return f.on?.arrive ? { ...f, on: { arrive: mapEffects(f.on.arrive, (id) => (allIds(scene).has(id) ? id : null)) } } : f
    })
    const known = new Set([...(out.flows ?? []), ...(out.sequence ?? [])].map((f) => f.id).filter((x): x is string => x !== undefined))
    return eachFlow(out, (f) => (f.after !== undefined && !known.has(f.after) ? (({ after: _a, ...rest }) => rest)(f) : f))
  })
}

/** Why `to` cannot replace `from` as an id, or null. */
export function renameProblem(scene: Scene, from: string, to: string): string | null {
  if (to === from) return null
  if (to.trim() === '') return 'the id is empty'
  if (!/^[A-Za-z_][A-Za-z0-9_-]*$/.test(to)) return 'use letters, digits, "_" and "-", starting with a letter'
  if (allIds(scene).has(to)) return `"${to}" is already used`
  return null
}

/** Rename a node, edge or zone and every reference to it (edges, zones, steps, flows, body text). */
export function renameId(scene: Scene, from: string, to: string): Scene {
  if (from === to || kindOf(scene, from) === null || renameProblem(scene, from, to) !== null) return scene
  const re = (id: string) => (id === from ? to : id)
  const rekey = <V>(rec: Record<string, V> | undefined) => rec && (mapKeys(rec, re) as Record<string, V>)
  let next: Scene = { ...scene, nodes: rekey(scene.nodes)! }
  if (scene.edges) next.edges = Object.fromEntries(Object.entries(rekey(scene.edges)!).map(([id, e]) => [id, { ...e, from: re(e.from), to: re(e.to) }]))
  if (scene.groups) {
    next.groups = Object.fromEntries(Object.entries(rekey(scene.groups)!).map(([id, g]) => {
      const out = { ...g }
      if (out.nodes) out.nodes = out.nodes.map(re)
      if (out.groups) out.groups = out.groups.map(re)
      return [id, out]
    }))
  }
  next = mapSteps(next, (step) => {
    let out = mapEffects({ ...step }, re)
    if (out.show !== '*') out.show = mapList(out.show, re)
    out.hide = mapList(out.hide, re)
    out.focus = mapList(out.focus, re)
    out = mapText(out, (t) => rewriteRefs(t, re))
    return eachFlow(out, (f) => {
      const flow = { ...f, path: f.path.map(re) }
      return flow.on?.arrive ? { ...flow, on: { arrive: mapEffects(flow.on.arrive, re) } } : flow
    })
  })
  return next
}

// ---- steps -----------------------------------------------------------------------------------------

export function updateStep(scene: Scene, index: number, patch: Partial<Step>): Scene {
  return mapStep(scene, index, (s) => merged(s, patch, STEP_KEYS))
}

/** A new step after `index` (an empty one unless `step` is given). Returns the new step's index. */
export function insertStep(scene: Scene, index: number, step: Step = { title: 'New step' }): { scene: Scene; index: number } {
  const at = Math.min(scene.steps.length, Math.max(0, index + 1))
  const steps = [...scene.steps]
  steps.splice(at, 0, cleanStep(step))
  return { scene: { ...scene, steps }, index: at }
}

/**
 * A copy of step `index` right after it. Only the text and the flows are copied: what a step
 * shows and changes is already in effect for the next one.
 */
export function duplicateStep(scene: Scene, index: number): { scene: Scene; index: number } {
  const src = scene.steps[index]
  if (!src) return { scene, index }
  const { show: _s, hide: _h, state: _st, tags: _t, labels: _l, metrics: _m, ...rest } = clone(src)
  return insertStep(scene, index, { ...rest, title: `${src.title} (copy)` })
}

/** Remove a step; a scene keeps at least one. Returns the index to stand on afterwards. */
export function removeStep(scene: Scene, index: number): { scene: Scene; index: number } {
  if (scene.steps.length <= 1 || !scene.steps[index]) return { scene, index }
  const steps = scene.steps.filter((_, i) => i !== index)
  return { scene: { ...scene, steps }, index: Math.min(index, steps.length - 1) }
}

export function moveStep(scene: Scene, from: number, to: number): Scene {
  if (from === to || !scene.steps[from] || to < 0 || to >= scene.steps.length) return scene
  const steps = [...scene.steps]
  const [s] = steps.splice(from, 1)
  steps.splice(to, 0, s)
  return { ...scene, steps }
}

type EffectKey = 'state' | 'tags' | 'labels'
/** Set one entry of a step's `state`, `tags` or `labels`; `undefined` removes the entry (the step no longer changes it). */
export function setStepEffect(scene: Scene, index: number, key: 'state', id: string, value: NodeState | null | undefined): Scene
export function setStepEffect(scene: Scene, index: number, key: 'tags', id: string, value: Tag[] | null | undefined): Scene
export function setStepEffect(scene: Scene, index: number, key: 'labels', id: string, value: string | undefined): Scene
export function setStepEffect(scene: Scene, index: number, key: EffectKey, id: string, value: unknown): Scene {
  return mapStep(scene, index, (s) => {
    const rec = { ...(s[key] as Record<string, unknown> | undefined) }
    if (value === undefined) delete rec[id]
    else rec[id] = value
    return { ...s, [key]: rec }
  })
}

/** Set a metric in a step: a value, `null` (remove it from the panel from here on), or `undefined` (the step no longer touches it). */
export function setStepMetric(scene: Scene, index: number, name: string, value: string | number | null | undefined): Scene {
  return mapStep(scene, index, (s) => {
    const rec = { ...s.metrics }
    if (value === undefined) delete rec[name]
    else rec[name] = value
    return { ...s, metrics: rec }
  })
}

// ---- flows -----------------------------------------------------------------------------------------

export function addFlow(scene: Scene, index: number, list: FlowList, flow: Flow): Scene {
  return mapStep(scene, index, (s) => ({ ...s, [list]: [...(s[list] ?? []), cleanFlow(flow)] }))
}

export function updateFlow(scene: Scene, index: number, list: FlowList, i: number, patch: Partial<Flow>): Scene {
  return mapStep(scene, index, (s) => {
    const cur = s[list]?.[i]
    if (!cur) return s
    const next = cleanFlow(merged(cur, patch, FLOW_KEYS))
    let out: Step = { ...s, [list]: s[list]!.map((f, k) => (k === i ? next : f)) }
    // A renamed flow id keeps the `after` references that pointed at it.
    if (cur.id !== undefined && next.id !== cur.id) {
      out = eachFlow(out, (f) => (f.after === cur.id ? (next.id === undefined ? (({ after: _a, ...rest }) => rest)(f) : { ...f, after: next.id }) : f))
    }
    return out
  })
}

export function removeFlow(scene: Scene, index: number, list: FlowList, i: number): Scene {
  const next = mapStep(scene, index, (s) => {
    const rest = (s[list] ?? []).filter((_, k) => k !== i)
    const out = { ...s }
    if (rest.length) out[list] = rest
    else delete out[list]
    return out
  })
  return dropBrokenFlows(next)
}

/** Move a flow inside its list, or to the other list (`flows` run together, `sequence` one after another). */
export function moveFlow(scene: Scene, index: number, from: FlowList, i: number, to: FlowList, j: number): Scene {
  return mapStep(scene, index, (s) => {
    const flow = s[from]?.[i]
    if (!flow) return s
    const src = (s[from] ?? []).filter((_, k) => k !== i)
    const dst = from === to ? src : [...(s[to] ?? [])]
    dst.splice(Math.min(Math.max(0, j), dst.length), 0, flow)
    const out: Step = { ...s, [from]: src, [to]: dst }
    for (const l of ['flows', 'sequence'] as const) if (out[l]?.length === 0) delete out[l]
    return out
  })
}

/** Nodes one edge away from `id`: where a flow path can go next. */
export function neighbours(scene: Scene, id: string): string[] {
  const out = new Set<string>()
  for (const e of Object.values(scene.edges ?? {})) {
    if (e.from === id) out.add(e.to)
    if (e.to === id) out.add(e.from)
  }
  return [...out]
}
