import { markupRefs } from './markup'
import { nodeRect, type Rect } from '../render/geometry'
import { allIds, resolvePath } from './resolve'
import type { Callout, EdgeDef, Effects, Flow, FlowKind, GroupDef, NodeState, Scene, Side, Tone } from './types'

export interface ValidationError {
  path: string
  message: string
}

const STATE_RECORD: Record<NodeState, true> = {
  ok: true, busy: true, warn: true, error: true, off: true, focus: true, queued: true, running: true,
  done: true, failed: true, degraded: true, locked: true, planned: true, legacy: true,
}
/** Single runtime list of valid node states (derived from the NodeState union). */
export const NODE_STATE_VALUES = Object.keys(STATE_RECORD) as NodeState[]
const TONE_RECORD: Record<Tone, true> = {
  neutral: true, blue: true, green: true, amber: true, red: true, violet: true, teal: true, orange: true,
}
/** Single runtime list of tones (derived from the Tone union). */
export const TONE_VALUES = Object.keys(TONE_RECORD) as Tone[]
export const isTone = (c: string): c is Tone => Object.hasOwn(TONE_RECORD, c)
const KIND_RECORD: Record<FlowKind, true> = {
  req: true, res: true, data: true, ping: true, event: true, secret: true, alert: true, attack: true, blocked: true, email: true,
  metric: true, log: true, git: true, image: true, deploy: true, approval: true, token: true, query: true, retry: true,
}
/** Single runtime list of flow kinds (derived from the FlowKind union). */
export const FLOW_KIND_VALUES = Object.keys(KIND_RECORD) as FlowKind[]
export const isFlowKind = (k: unknown): k is FlowKind => typeof k === 'string' && Object.hasOwn(KIND_RECORD, k)

/** Every value of the union `T`; leaving one out is a type error, so the lists follow the model. */
const values = <T>() => <const L extends readonly T[]>(list: L & ([T] extends [L[number]] ? unknown : never)): L => list
const EDGE_STYLES = values<NonNullable<EdgeDef['style']>>()(['solid', 'dashed', 'dotted'])
const EDGE_WEIGHTS = values<NonNullable<EdgeDef['weight']>>()([1, 2, 3])
const EDGE_DIRS = values<NonNullable<EdgeDef['dir']>>()(['forward', 'back', 'both', 'none'])
const EDGE_BENDS = values<NonNullable<EdgeDef['bend']>>()(['h', 'v'])
const SIDES = values<Side>()(['top', 'right', 'bottom', 'left'])
export const isSide = (s: unknown): s is Side => (SIDES as readonly unknown[]).includes(s)
const GROUP_STYLES = values<NonNullable<GroupDef['style']>>()(['solid', 'dashed'])
const CALLOUT_KINDS = values<Callout['kind']>()(['tip', 'insight', 'warn', 'danger'])

/** Packets per second a flow may emit: more is unreadable and only costs frames. */
export const MAX_RATE = 20
/** Packets a counted flow may send. */
export const MAX_COUNT = 500

const intersects = (a: Rect, b: Rect): boolean =>
  a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h

export function validateScene(
  scene: Scene,
  opts: { hasComponent(type: string): boolean; cell?: number },
): ValidationError[] {
  const errors: ValidationError[] = []
  const err = (path: string, message: string) => errors.push({ path, message })
  const cell = opts.cell ?? scene.grid?.cell ?? 140
  const nodes = scene.nodes
  const edges = scene.edges ?? {}
  const groups = scene.groups ?? {}
  const ids = allIds(scene)

  /** A field with a fixed list of values. Anything else is a typo: it would be drawn as the default, or break the drawing. */
  const oneOf = (path: string, value: unknown, allowed: readonly (string | number)[]) => {
    if (value === undefined || allowed.includes(value as string | number)) return
    err(path, `${typeof value === 'string' ? `"${value}"` : String(value)} is not one of: ${allowed.join(', ')}`)
  }

  if (scene.steps.length === 0) err('steps', 'scene has no steps')

  // nodes
  const nodeIds = Object.keys(nodes)
  for (const id of nodeIds) {
    if (!opts.hasComponent(nodes[id].type)) err(`nodes.${id}.type`, `unknown component type "${nodes[id].type}"`)
  }
  nodeIds.forEach((id, i) => {
    const r = nodeRect(nodes[id], cell)
    if (nodeIds.slice(0, i).some((o) => intersects(r, nodeRect(nodes[o], cell)))) {
      err(`nodes.${id}.at`, 'node overlaps another node')
    }
  })

  // id uniqueness
  /** Own-key membership: an id like "toString" must not find Object.prototype. */
  const has = (rec: object, id: string) => Object.hasOwn(rec, id)
  for (const id of Object.keys(edges)) if (has(nodes, id)) err(`edges.${id}`, 'id already used by a node')
  for (const id of Object.keys(groups)) {
    if (has(nodes, id)) err(`groups.${id}`, 'id already used by a node')
    else if (has(edges, id)) err(`groups.${id}`, 'id already used by an edge')
  }

  // edges
  for (const [id, e] of Object.entries(edges)) {
    const ends = (['from', 'to'] as const).filter((k) => {
      if (has(nodes, e[k])) return true
      err(`edges.${id}.${k}`, `unknown node "${e[k]}"`)
      return false
    })
    if (ends.length === 2) {
      const [a, b] = [nodes[e.from].at, nodes[e.to].at]
      if (a[0] === b[0] && a[1] === b[1]) err(`edges.${id}`, 'edge endpoints are at the same position')
    }
    oneOf(`edges.${id}.style`, e.style, EDGE_STYLES)
    oneOf(`edges.${id}.weight`, e.weight, EDGE_WEIGHTS)
    oneOf(`edges.${id}.dir`, e.dir, EDGE_DIRS)
    oneOf(`edges.${id}.bend`, e.bend, EDGE_BENDS)
    oneOf(`edges.${id}.fromSide`, e.fromSide, SIDES)
    oneOf(`edges.${id}.toSide`, e.toSide, SIDES)
  }

  // groups
  for (const [id, g] of Object.entries(groups)) {
    g.nodes?.forEach((n, i) => {
      if (!has(nodes, n)) err(`groups.${id}.nodes[${i}]`, `unknown node "${n}"`)
    })
    g.groups?.forEach((c, i) => {
      if (!has(groups, c)) err(`groups.${id}.groups[${i}]`, `unknown group "${c}"`)
    })
    oneOf(`groups.${id}.tone`, g.tone, TONE_VALUES)
    oneOf(`groups.${id}.style`, g.style, GROUP_STYLES)
  }
  const inCycle = new Set<string>()
  const findPath = (from: string, target: string, seen: Set<string>): string[] | null => {
    if (from === target) return [from]
    if (seen.has(from) || !has(groups, from)) return null
    seen.add(from)
    for (const c of groups[from].groups ?? []) {
      const p = findPath(c, target, seen)
      if (p) return [from, ...p]
    }
    return null
  }
  for (const [id, g] of Object.entries(groups) as [string, GroupDef][]) {
    if (inCycle.has(id)) continue
    const children = g.groups ?? []
    for (let i = 0; i < children.length; i++) {
      const p = findPath(children[i], id, new Set())
      if (p) {
        err(`groups.${id}.groups[${i}]`, `cycle ${[id, ...p].join('→')}`)
        for (const m of p) inCycle.add(m)
        break
      }
    }
  }

  // steps
  const checkIds = (path: string, list: string[] | undefined) =>
    list?.forEach((id, i) => {
      if (!ids.has(id)) err(`${path}[${i}]`, `unknown id "${id}"`)
    })
  const checkEffects = (p: string, fx: Effects) => {
    for (const [id, v] of Object.entries(fx.state ?? {})) {
      if (!ids.has(id)) err(`${p}.state.${id}`, `unknown id "${id}"`)
      else if (v !== null && !NODE_STATE_VALUES.includes(v)) err(`${p}.state.${id}`, `invalid state "${v}"`)
    }
    for (const [id, tags] of Object.entries(fx.tags ?? {})) {
      if (!ids.has(id)) err(`${p}.tags.${id}`, `unknown id "${id}"`)
      if (tags === null) continue
      if (!Array.isArray(tags)) {
        err(`${p}.tags.${id}`, 'tags are a list, [{ text: "…" }], or null to take them away')
        continue
      }
      tags.forEach((tag: unknown, i) => {
        if (typeof tag !== 'object' || tag === null) err(`${p}.tags.${id}[${i}]`, 'a tag is { text: "…" }, with a `tone` if it has a color')
        else oneOf(`${p}.tags.${id}[${i}].tone`, (tag as { tone?: unknown }).tone, TONE_VALUES)
      })
    }
    for (const id of Object.keys(fx.labels ?? {})) if (!ids.has(id)) err(`${p}.labels.${id}`, `unknown id "${id}"`)
  }
  const checkText = (path: string, text: string) => {
    for (const id of markupRefs(text)) if (!ids.has(id)) err(path, `unknown id "${id}" in reference`)
  }

  scene.steps.forEach((step, si) => {
    const p = `steps[${si}]`
    if (step.show !== '*') checkIds(`${p}.show`, step.show)
    checkIds(`${p}.hide`, step.hide)
    checkIds(`${p}.focus`, step.focus)
    checkEffects(p, step)

    if (typeof step.body === 'string') checkText(`${p}.body`, step.body)
    else step.body?.forEach((t, j) => checkText(`${p}.body[${j}]`, t))
    if (step.callout) {
      checkText(`${p}.callout.text`, step.callout.text)
      oneOf(`${p}.callout.kind`, step.callout.kind, CALLOUT_KINDS)
    }

    const checkFlow = (fp: string, f: Flow) => {
      const tooShort = f.path.length < 2 && !(f.path.length === 1 && has(edges, f.path[0]))
      if (tooShort) {
        err(`${fp}.path`, 'path needs at least 2 nodes')
      } else {
        for (let i = 1; i < f.path.length; i++) {
          const r = resolvePath(scene, f.path.slice(0, i + 1))
          if (typeof r === 'string') {
            err(`${fp}.path[${i}]`, r)
            break
          }
        }
      }
      if (f.rate !== undefined && !(Number.isFinite(f.rate) && f.rate > 0 && f.rate <= MAX_RATE)) {
        err(`${fp}.rate`, `rate must be a finite number in (0, ${MAX_RATE}]`)
      }
      if (f.count !== undefined && !(Number.isInteger(f.count) && f.count >= 1 && f.count <= MAX_COUNT)) {
        err(`${fp}.count`, `count must be an integer from 1 to ${MAX_COUNT}`)
      }
      if (f.delay !== undefined && !(Number.isFinite(f.delay) && f.delay >= 0)) {
        err(`${fp}.delay`, 'delay must be a finite number ≥ 0')
      }
      if (f.color !== undefined && !isTone(f.color)) err(`${fp}.color`, `unknown tone "${f.color}"`)
      oneOf(`${fp}.kind`, f.kind, FLOW_KIND_VALUES)
      if (f.on?.arrive) checkEffects(`${fp}.on.arrive`, f.on.arrive)
    }

    const flows = step.flows ?? []
    flows.forEach((f, j) => checkFlow(`${p}.flows[${j}]`, f))
    if (step.sequence?.length === 0) err(`${p}.sequence`, 'empty sequence')
    const seq = step.sequence ?? []
    seq.forEach((f, j) => checkFlow(`${p}.sequence[${j}]`, f))

    // flow ids and `after`
    const plainIds = new Set<string>()
    const seen = new Set<string>()
    const dup = (path: string, id: string | undefined) => {
      if (id === undefined) return false
      if (seen.has(id)) {
        err(`${path}.id`, `duplicate flow id "${id}"`)
        return true
      }
      seen.add(id)
      return false
    }
    flows.forEach((f, j) => {
      if (!dup(`${p}.flows[${j}]`, f.id) && f.id !== undefined) plainIds.add(f.id)
    })
    const afterOf = new Map<string, string>()
    flows.forEach((f, j) => {
      if (f.after === undefined) return
      if (!plainIds.has(f.after)) err(`${p}.flows[${j}].after`, `unknown flow id "${f.after}"`)
      else if (f.id !== undefined) afterOf.set(f.id, f.after)
    })
    const inFlowCycle = new Set<string>()
    flows.forEach((f, j) => {
      if (f.id === undefined || inFlowCycle.has(f.id) || !afterOf.has(f.id)) return
      const chain = [f.id]
      for (let cur = afterOf.get(f.id); cur !== undefined; cur = afterOf.get(cur)) {
        chain.push(cur)
        if (cur === f.id) {
          err(`${p}.flows[${j}].after`, `cycle ${chain.join('→')}`)
          for (const m of chain) inFlowCycle.add(m)
          break
        }
        if (chain.length > plainIds.size + 1) break
      }
    })
    const earlier = new Set(plainIds)
    seq.forEach((f, j) => {
      dup(`${p}.sequence[${j}]`, f.id)
      if (f.after !== undefined && !earlier.has(f.after)) {
        err(`${p}.sequence[${j}].after`, `unknown flow id "${f.after}"`)
      }
      if (f.id !== undefined) earlier.add(f.id)
    })
  })

  return errors
}

export function validateLinks(scenes: Scene[]): ValidationError[] {
  const known = new Set(scenes.map((s) => s.id))
  const errors: ValidationError[] = []
  for (const s of scenes) {
    const check = (path: string, link: string | undefined) => {
      if (link !== undefined && !known.has(link)) {
        errors.push({ path: `${s.id}: ${path}`, message: `unknown scene "${link}"` })
      }
    }
    for (const [id, n] of Object.entries(s.nodes)) check(`nodes.${id}.link`, n.link)
    for (const [id, g] of Object.entries(s.groups ?? {})) check(`groups.${id}.link`, g.link)
  }
  return errors
}
