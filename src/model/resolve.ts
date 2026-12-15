import type { Effects, Flow, Hop, NodeState, Picture, ResolvedFlow, Scene, Snapshot, Tag } from './types'

/** Every node, edge and group id of the scene. */
export function allIds(scene: Scene): Set<string> {
  return new Set([
    ...Object.keys(scene.nodes),
    ...Object.keys(scene.edges ?? {}),
    ...Object.keys(scene.groups ?? {}),
  ])
}

/**
 * Resolve a flow path to hops. A path made only of edge ids is taken as-is;
 * otherwise it is a node path and each consecutive pair must have an edge
 * (a→b forward, or b→a reversed). Returns an error message on failure.
 */
export function resolvePath(scene: Scene, path: string[]): Hop[] | string {
  const edges = scene.edges ?? {}
  if (path.length > 0 && path.every((p) => Object.hasOwn(edges, p))) {
    return path.map((edgeId) => ({ edgeId, reversed: false }))
  }
  const hops: Hop[] = []
  for (let i = 0; i < path.length - 1; i++) {
    const a = path[i]
    const b = path[i + 1]
    const fwd = Object.keys(edges).find((id) => edges[id].from === a && edges[id].to === b)
    if (fwd !== undefined) {
      hops.push({ edgeId: fwd, reversed: false })
      continue
    }
    const back = Object.keys(edges).find((id) => edges[id].from === b && edges[id].to === a)
    if (back !== undefined) {
      hops.push({ edgeId: back, reversed: true })
      continue
    }
    return `no edge ${a}→${b}`
  }
  return hops
}

function applyEffects(
  fx: Effects,
  state: Record<string, NodeState>,
  tags: Record<string, Tag[]>,
  labels: Record<string, string>,
): void {
  for (const [id, v] of Object.entries(fx.state ?? {})) {
    if (v === null) delete state[id]
    else state[id] = v
  }
  for (const [id, v] of Object.entries(fx.tags ?? {})) {
    if (v === null) delete tags[id]
    else tags[id] = v
  }
  Object.assign(labels, fx.labels ?? {})
}

/** `pic` with `fx` applied (null deletes), as a new picture; `pic` is left unchanged. */
export function applyPicture(pic: Picture, fx: Effects): Picture {
  const out = { state: { ...pic.state }, tags: { ...pic.tags }, labels: { ...pic.labels } }
  applyEffects(fx, out.state, out.tags, out.labels)
  return out
}

function resolveFlow(scene: Scene, f: Flow, fallbackId: string, seq?: { prev?: string; index: number }): ResolvedFlow | null {
  const hops = resolvePath(scene, f.path)
  if (typeof hops === 'string') return null
  const id = f.id ?? fallbackId
  const count = f.count ?? (seq ? 1 : null)
  const out: ResolvedFlow = {
    id,
    hops,
    kind: f.kind ?? 'req',
    bounce: f.bounce ?? false,
    loop: f.loop ?? (seq ? false : f.count === undefined),
    rate: f.rate ?? 1,
    count,
    delay: f.delay ?? 0,
  }
  if (f.label !== undefined) out.label = f.label
  if (f.color !== undefined) out.color = f.color
  const after = seq ? (f.after ?? seq.prev) : f.after
  if (after !== undefined) out.after = after
  if (seq) out.seqIndex = seq.index
  if (f.on?.arrive) out.arrive = f.on.arrive
  return out
}

/** Replay all steps cumulatively into one full snapshot per step. */
export function resolveSteps(scene: Scene): Snapshot[] {
  const edges = scene.edges ?? {}
  const shown = new Set<string>()
  let state: Record<string, NodeState> = {}
  let tags: Record<string, Tag[]> = {}
  let labels: Record<string, string> = {}
  let metrics: Record<string, string | number> = {}
  const snapshots: Snapshot[] = []

  scene.steps.forEach((step, index) => {
    if (step.show === '*') for (const id of allIds(scene)) shown.add(id)
    else for (const id of step.show ?? []) shown.add(id)
    for (const id of step.hide ?? []) shown.delete(id)

    state = { ...state }
    tags = { ...tags }
    labels = { ...labels }
    applyEffects(step, state, tags, labels)

    metrics = { ...metrics }
    for (const [k, v] of Object.entries(step.metrics ?? {})) {
      if (v === null) delete metrics[k]
      else metrics[k] = v
    }

    const flows: ResolvedFlow[] = []
    ;(step.flows ?? []).forEach((f, i) => {
      const r = resolveFlow(scene, f, `${index}:${i}`)
      if (r) flows.push(r)
    })
    let prev: string | undefined
    ;(step.sequence ?? []).forEach((f, i) => {
      const id = f.id ?? `${index}:s${i}`
      const r = resolveFlow(scene, f, id, { prev, index: i + 1 })
      prev = id
      if (r) flows.push(r)
    })
    const entry = { state: { ...state }, tags: { ...tags }, labels: { ...labels } }
    for (const f of flows) if (f.arrive) applyEffects(f.arrive, state, tags, labels)

    const visible = new Set<string>()
    for (const id of shown) {
      const e = edges[id]
      if (e) {
        if (shown.has(e.from) && shown.has(e.to)) visible.add(id)
      } else visible.add(id)
    }

    const hasTimeline =
      step.sequence !== undefined ||
      (step.flows ?? []).some((f) => f.after !== undefined || f.delay !== undefined || f.count !== undefined)

    snapshots.push({
      index,
      step,
      visible,
      state: { ...state },
      tags: { ...tags },
      labels: { ...labels },
      entry,
      metrics: { ...metrics },
      flows,
      hasTimeline,
      repeat: step.repeat ?? true,
    })
  })
  return snapshots
}
