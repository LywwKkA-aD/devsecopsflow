import type { ResolvedFlow, Snapshot } from './types'

export const SEQUENCE_PAUSE = 1.2
export const DEFAULT_STEP_DURATION = 4

export interface Timeline {
  start: Record<string, number>
  arrive: Record<string, number>
  end: number | null
}

/** Start/arrival times (seconds) for ordered flows. `travelTime` is the one-way travel time of a flow. */
export function buildTimeline(flows: ResolvedFlow[], travelTime: (f: ResolvedFlow) => number): Timeline {
  const byId = new Map(flows.map((f) => [f.id, f]))
  const start: Record<string, number> = {}
  const arrive: Record<string, number> = {}
  const visiting: string[] = []

  const visit = (f: ResolvedFlow): void => {
    if (Object.hasOwn(start, f.id)) return
    if (visiting.includes(f.id)) {
      const cycle = [...visiting.slice(visiting.indexOf(f.id)), f.id]
      throw new Error(`Cycle in flow "after" references: ${cycle.join(' -> ')}`)
    }
    visiting.push(f.id)
    const dep = f.after !== undefined ? byId.get(f.after) : undefined
    if (dep) visit(dep)
    visiting.pop()
    start[f.id] = f.delay + (dep ? arrive[dep.id] : 0)
    arrive[f.id] = start[f.id] + travelTime(f)
  }
  flows.forEach(visit)

  let end: number | null = null
  for (const f of flows) {
    if (f.loop && f.count === null) continue
    const n = f.count ?? 1
    const travel = travelTime(f)
    const last = start[f.id] + (n - 1) / f.rate + (f.bounce ? 2 * travel : travel)
    end = end === null ? last : Math.max(end, last)
  }
  return { start, arrive, end }
}

/** Autoplay wait for a step, in seconds. */
export function stepDuration(snap: Snapshot, tl: Timeline): number {
  return snap.step.duration ?? (tl.end !== null ? tl.end + SEQUENCE_PAUSE : DEFAULT_STEP_DURATION)
}
