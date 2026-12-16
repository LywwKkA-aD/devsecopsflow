import { cellOf, edgePoints, groupBounds, nodeRect, polylineLength, type Point, type Rect } from '../render/geometry'
import { edgeLabelWidth, groupLabelLine, isCut, nodeLabelLines, nodeSublabelLine } from '../render/labels'
import { ARRIVE_KEYS, CALLOUT_KEYS, EDGE_KEYS, EFFECT_KEYS, FLOW_KEYS, GRID_KEYS, GROUP_KEYS, NODE_KEYS, SCENE_KEYS, STEP_KEYS, TAG_KEYS } from './order'
import { allIds, resolvePath, resolveSteps } from './resolve'
import type { Effects, Flow, Scene } from './types'

export interface LintWarning {
  /** Where the problem is, in the same form as validation paths (`nodes.db.label`, `steps[2].focus[0]`). */
  path: string
  /** Stable rule name, for filtering and for docs. */
  rule: LintRule
  message: string
}

export type LintRule =
  | 'label-cut' | 'edge-label-wide' | 'edge-over-node' | 'edges-overlap' | 'zone-covers-node' | 'zones-overlap'
  | 'never-shown' | 'flow-hidden' | 'focus-hidden' | 'unknown-variant' | 'no-effect' | 'unknown-field'

/** What each rule means and how to fix it (the CLI and docs print this). */
export const LINT_RULES: Record<LintRule, string> = {
  'label-cut': 'A label does not fit and is cut with "…". Shorten it, widen the node with `size`, or drop the sublabel (a node with a sublabel has one label line instead of two).',
  'edge-label-wide': 'An edge label is wider than the edge it sits on, so it covers the nodes at its ends. Shorten the label or move the nodes apart.',
  'edge-over-node': 'An edge is drawn across a node it does not connect. Move the node, or route the edge with `via`, `bend`, `fromSide`, `toSide`.',
  'edges-overlap': 'Two edges run along the same line, so they look like one. Give one of them another side (`fromSide`/`toSide`), a `bend` or a `via` point.',
  'zone-covers-node': 'A zone is drawn around a node that is not its member. Move the node out, or add it to the zone.',
  'zones-overlap': 'Two zones overlap without one containing the other. Move their members apart or nest one zone in the other.',
  'never-shown': 'An element is defined but no step ever shows it. Add it to a `show` list or delete it. An edge also needs both its ends shown.',
  'flow-hidden': 'A flow runs over an edge that is hidden in that step, so the packet travels over nothing. Show the edge (and both its ends) in this step or earlier.',
  'focus-hidden': 'A step focuses the camera only on elements that are hidden in that step, so it shows empty paper. (Hidden elements next to visible ones are fine: that frames the camera.)',
  'unknown-variant': 'The node sets a `variant` its component does not draw. See docs/components.md for the variants of each type.',
  'no-effect': 'This setting changes nothing in the picture: `state` is drawn only on nodes, and tags only on nodes and zones.',
  'unknown-field': 'A key the scene model does not have, so it does nothing: a typo (`lable`) or a field of another kind of element (`tone` on a node). The fields are in docs/scenes.md.',
}

/** Shrink applied to node rects before crossing tests, px: anchors sit on the border and rough lines wobble. */
const CROSS_INSET = 6
/** Shared run (px) two edges need before they are reported as overlapping. */
const OVERLAP_MIN = 24
/** Distance (px) under which two parallel segments count as the same line. */
const OVERLAP_GAP = 4

const inset = (r: Rect, d: number): Rect => ({ x: r.x + d, y: r.y + d, w: r.w - 2 * d, h: r.h - 2 * d })
const rectsIntersect = (a: Rect, b: Rect): boolean =>
  a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h
const contains = (outer: Rect, inner: Rect): boolean =>
  inner.x >= outer.x && inner.y >= outer.y && inner.x + inner.w <= outer.x + outer.w && inner.y + inner.h <= outer.y + outer.h

/** Whether segment a→b touches the inside of `r` (Liang–Barsky clipping). */
export function segmentHitsRect(a: Point, b: Point, r: Rect): boolean {
  if (r.w <= 0 || r.h <= 0) return false
  let t0 = 0
  let t1 = 1
  const dx = b.x - a.x
  const dy = b.y - a.y
  const clip = (p: number, q: number): boolean => {
    if (p === 0) return q > 0
    const t = q / p
    if (p < 0) {
      if (t > t1) return false
      if (t > t0) t0 = t
    } else {
      if (t < t0) return false
      if (t < t1) t1 = t
    }
    return true
  }
  return clip(-dx, a.x - r.x) && clip(dx, r.x + r.w - a.x) && clip(-dy, a.y - r.y) && clip(dy, r.y + r.h - a.y) && t0 < t1
}

/** Length two segments share when they lie on (almost) the same line, else 0. */
export function sharedRun(a1: Point, a2: Point, b1: Point, b2: Point): number {
  const dx = a2.x - a1.x
  const dy = a2.y - a1.y
  const len = Math.hypot(dx, dy)
  if (len === 0) return 0
  const ux = dx / len
  const uy = dy / len
  const dist = (p: Point) => Math.abs((p.x - a1.x) * uy - (p.y - a1.y) * ux)
  if (dist(b1) > OVERLAP_GAP || dist(b2) > OVERLAP_GAP) return 0
  const along = (p: Point) => (p.x - a1.x) * ux + (p.y - a1.y) * uy
  const [lo, hi] = [along(b1), along(b2)].sort((x, y) => x - y)
  return Math.max(0, Math.min(len, hi) - Math.max(0, lo))
}

/**
 * Problems validation does not catch: the scene renders, but something is cut, covered, drawn on
 * top of something else, or has no effect. Meant for scenes that already pass `validateScene`;
 * on an invalid scene it reports what it can and skips the rest.
 */
export function lintScene(scene: Scene, opts: { variantsOf?(type: string): string[] } = {}): LintWarning[] {
  const out: LintWarning[] = []
  const warn = (path: string, rule: LintRule, message: string) => out.push({ path, rule, message })
  const cell = cellOf(scene)
  const nodes = scene.nodes
  const edges = scene.edges ?? {}
  const groups = scene.groups ?? {}
  const has = (rec: object, id: string) => Object.hasOwn(rec, id)

  const rects: Record<string, Rect> = {}
  for (const [id, n] of Object.entries(nodes)) rects[id] = nodeRect(n, cell)
  const zones = groupBounds(groups, rects)

  // ---- fields ------------------------------------------------------------------------------------
  const fields = (path: string, value: unknown, known: readonly string[], what: string) => {
    if (typeof value !== 'object' || value === null || Array.isArray(value)) return
    for (const key of Object.keys(value)) {
      if (!known.includes(key)) warn(path ? `${path}.${key}` : key, 'unknown-field', `${what} has no field "${key}"`)
    }
  }
  // Scenes come from files: a part of the wrong shape is skipped here, validation and the type check report it.
  const record = (value: unknown): Record<string, unknown> => (typeof value === 'object' && value !== null && !Array.isArray(value) ? value as Record<string, unknown> : {})
  const list = (value: unknown): unknown[] => (Array.isArray(value) ? value : [])
  const effectFields = (p: string, fx: unknown) => {
    for (const [id, tags] of Object.entries(record(record(fx).tags))) list(tags).forEach((tag, i) => fields(`${p}.tags.${id}[${i}]`, tag, TAG_KEYS, 'a tag'))
  }
  fields('', scene, SCENE_KEYS, 'a scene')
  fields('grid', scene.grid, GRID_KEYS, '`grid`')
  for (const [id, n] of Object.entries(nodes)) fields(`nodes.${id}`, n, NODE_KEYS, 'a node')
  for (const [id, e] of Object.entries(edges)) fields(`edges.${id}`, e, EDGE_KEYS, 'an edge')
  for (const [id, g] of Object.entries(groups)) fields(`groups.${id}`, g, GROUP_KEYS, 'a zone')
  list(scene.steps).forEach((step, si) => {
    const p = `steps[${si}]`
    fields(p, step, STEP_KEYS, 'a step')
    fields(`${p}.callout`, record(step).callout, CALLOUT_KEYS, 'a callout')
    effectFields(p, step)
    const flowFields = (fp: string, f: unknown) => {
      const on = record(f).on
      fields(fp, f, FLOW_KEYS, 'a flow')
      fields(`${fp}.on`, on, ARRIVE_KEYS, '`on`')
      fields(`${fp}.on.arrive`, record(on).arrive, EFFECT_KEYS, '`on.arrive`')
      effectFields(`${fp}.on.arrive`, record(on).arrive)
    }
    list(record(step).flows).forEach((f, j) => flowFields(`${p}.flows[${j}]`, f))
    list(record(step).sequence).forEach((f, j) => flowFields(`${p}.sequence[${j}]`, f))
  })

  // ---- labels ------------------------------------------------------------------------------------
  const cut = (lines: string[], text: string) => lines.length > 0 && isCut(lines, text)
  const checkNodeLabel = (path: string, id: string, text: string) => {
    const lines = nodeLabelLines(nodes[id], cell, text)
    if (cut(lines, text)) warn(path, 'label-cut', `label "${text}" is drawn as "${lines.join(' / ')}"`)
  }
  const checkGroupLabel = (path: string, id: string, text: string) => {
    const zone = zones[id]
    if (!zone) return
    const line = groupLabelLine(text, zone.w)
    if (cut([line], text)) warn(path, 'label-cut', `zone label "${text}" is drawn as "${line}"`)
  }
  const checkEdgeLabel = (path: string, id: string, text: string) => {
    const e = edges[id]
    if (!has(rects, e.from) || !has(rects, e.to)) return
    const room = polylineLength(edgePoints(e, rects, cell))
    const width = edgeLabelWidth(text)
    if (width > room) warn(path, 'edge-label-wide', `label "${text}" needs about ${Math.round(width)} px, the edge is ${Math.round(room)} px long`)
  }
  const checkLabel = (path: string, id: string, text: string) => {
    if (has(nodes, id)) checkNodeLabel(path, id, text)
    else if (has(groups, id)) checkGroupLabel(path, id, text)
    else if (has(edges, id) && text) checkEdgeLabel(path, id, text)
  }
  for (const [id, n] of Object.entries(nodes)) {
    if (n.label) checkNodeLabel(`nodes.${id}.label`, id, n.label)
    if (n.sublabel) {
      const line = nodeSublabelLine(n, cell)
      if (cut([line], n.sublabel)) warn(`nodes.${id}.sublabel`, 'label-cut', `sublabel "${n.sublabel}" is drawn as "${line}"`)
    }
    if (n.variant !== undefined && opts.variantsOf) {
      const known = opts.variantsOf(n.type)
      if (!known.includes(n.variant)) {
        const hint = known.length ? `"${n.type}" has: ${known.join(', ')}` : `"${n.type}" has no variants`
        warn(`nodes.${id}.variant`, 'unknown-variant', `variant "${n.variant}" is not drawn; ${hint}`)
      }
    }
  }
  for (const [id, g] of Object.entries(groups)) checkGroupLabel(`groups.${id}.label`, id, g.label)
  for (const [id, e] of Object.entries(edges)) if (e.label) checkEdgeLabel(`edges.${id}.label`, id, e.label)

  // ---- edges against nodes and each other ----------------------------------------------------------
  const lines: Record<string, Point[]> = {}
  for (const [id, e] of Object.entries(edges)) {
    if (has(rects, e.from) && has(rects, e.to)) lines[id] = edgePoints(e, rects, cell)
  }
  for (const [id, pts] of Object.entries(lines)) {
    const e = edges[id]
    for (const [nid, r] of Object.entries(rects)) {
      if (nid === e.from || nid === e.to) continue
      const body = inset(r, CROSS_INSET)
      if (pts.some((p, i) => i > 0 && segmentHitsRect(pts[i - 1], p, body))) {
        warn(`edges.${id}`, 'edge-over-node', `edge ${e.from}→${e.to} is drawn across node "${nid}"`)
      }
    }
  }
  const edgeIds = Object.keys(lines)
  edgeIds.forEach((a, i) => {
    for (const b of edgeIds.slice(i + 1)) {
      let run = 0
      const pa = lines[a]
      const pb = lines[b]
      for (let m = 1; m < pa.length; m++) for (let n = 1; n < pb.length; n++) run += sharedRun(pa[m - 1], pa[m], pb[n - 1], pb[n])
      if (run >= OVERLAP_MIN) warn(`edges.${b}`, 'edges-overlap', `edge runs on top of edge "${a}" for about ${Math.round(run)} px`)
    }
  })

  // ---- zones ---------------------------------------------------------------------------------------
  const members = (id: string, seen = new Set<string>()): { nodes: Set<string>; groups: Set<string> } => {
    const acc = { nodes: new Set<string>(), groups: new Set<string>() }
    const walk = (g: string) => {
      if (seen.has(g) || !has(groups, g)) return
      seen.add(g)
      for (const n of groups[g].nodes ?? []) acc.nodes.add(n)
      for (const c of groups[g].groups ?? []) {
        acc.groups.add(c)
        walk(c)
      }
    }
    walk(id)
    return acc
  }
  const inside = Object.fromEntries(Object.keys(groups).map((id) => [id, members(id)]))
  for (const [gid, zone] of Object.entries(zones)) {
    for (const [nid, r] of Object.entries(rects)) {
      if (!inside[gid].nodes.has(nid) && rectsIntersect(zone, inset(r, CROSS_INSET))) {
        warn(`groups.${gid}`, 'zone-covers-node', `zone "${groups[gid].label}" is drawn around node "${nid}", which is not its member`)
      }
    }
  }
  const zoneIds = Object.keys(zones)
  zoneIds.forEach((a, i) => {
    for (const b of zoneIds.slice(i + 1)) {
      if (inside[a].groups.has(b) || inside[b].groups.has(a)) continue
      if (!rectsIntersect(zones[a], zones[b])) continue
      // One fully inside the other reads as nesting even when it is not declared.
      if (contains(zones[a], zones[b]) || contains(zones[b], zones[a])) continue
      warn(`groups.${b}`, 'zones-overlap', `zone "${groups[b].label}" overlaps zone "${groups[a].label}"`)
    }
  })

  // ---- steps ---------------------------------------------------------------------------------------
  let snaps: ReturnType<typeof resolveSteps> = []
  try {
    snaps = resolveSteps(scene)
  } catch {
    return out // an invalid scene: validation reports why
  }
  const everVisible = new Set<string>()
  for (const s of snaps) for (const id of s.visible) everVisible.add(id)
  for (const id of allIds(scene)) {
    if (everVisible.has(id)) continue
    const kind = has(nodes, id) ? 'nodes' : has(edges, id) ? 'edges' : 'groups'
    const why = kind === 'edges' ? 'no step shows it together with both its ends' : 'no step shows it'
    warn(`${kind}.${id}`, 'never-shown', why)
  }

  const checkEffects = (p: string, fx: Effects) => {
    for (const id of Object.keys(fx.state ?? {})) {
      if (!has(nodes, id) && allIds(scene).has(id)) warn(`${p}.state.${id}`, 'no-effect', `"${id}" is not a node, so its state is not drawn`)
    }
    for (const id of Object.keys(fx.tags ?? {})) {
      if (has(edges, id)) warn(`${p}.tags.${id}`, 'no-effect', `"${id}" is an edge, so its tags are not drawn`)
    }
    for (const [id, text] of Object.entries(fx.labels ?? {})) checkLabel(`${p}.labels.${id}`, id, text)
  }
  scene.steps.forEach((step, si) => {
    const snap = snaps[si]
    const p = `steps[${si}]`
    checkEffects(p, step)
    // Hidden elements in `focus` are a way to frame the camera; a focus with nothing visible is not.
    if (step.focus?.length && !step.focus.some((id) => snap.visible.has(id))) {
      warn(`${p}.focus`, 'focus-hidden', 'none of the focused elements is visible in this step')
    }
    const checkFlow = (fp: string, f: Flow) => {
      const hops = resolvePath(scene, f.path)
      if (typeof hops !== 'string') {
        const hidden = [...new Set(hops.map((h) => h.edgeId).filter((id) => !snap.visible.has(id)))]
        if (hidden.length) {
          warn(`${fp}.path`, 'flow-hidden', `the flow runs over hidden ${hidden.length === 1 ? 'edge' : 'edges'} ${hidden.map((id) => `"${id}"`).join(', ')}`)
        }
      }
      if (f.on?.arrive) checkEffects(`${fp}.on.arrive`, f.on.arrive)
    }
    step.flows?.forEach((f, j) => checkFlow(`${p}.flows[${j}]`, f))
    step.sequence?.forEach((f, j) => checkFlow(`${p}.sequence[${j}]`, f))
  })

  return out
}
