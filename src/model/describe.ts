import { resolveSteps } from './resolve'
import type { Effects, Flow, Scene } from './types'

/** Characters per grid cell across, and text lines per grid cell down, in the text map. */
const MAP_COLS = 14
const MAP_ROWS = 3

/**
 * The node layout as text: each node id is written where the node's top-left corner is, so
 * relative positions, rows and columns can be read without a screenshot. A node that would be
 * written over another moves one line down.
 */
export function textMap(scene: Scene): string {
  const entries = Object.entries(scene.nodes)
  if (entries.length === 0) return '(no nodes)'
  const minCol = Math.min(...entries.map(([, n]) => n.at[0]))
  const minRow = Math.min(...entries.map(([, n]) => n.at[1]))
  const lines: string[][] = []
  const free = (line: number, from: number, len: number) => {
    const row = lines[line] ?? []
    for (let i = Math.max(0, from - 1); i < from + len + 1; i++) if (row[i] !== undefined && row[i] !== ' ') return false
    return true
  }
  const sorted = [...entries].sort(([, a], [, b]) => a.at[1] - b.at[1] || a.at[0] - b.at[0])
  for (const [id, n] of sorted) {
    const x = Math.round((n.at[0] - minCol) * MAP_COLS)
    let y = Math.round((n.at[1] - minRow) * MAP_ROWS)
    while (!free(y, x, id.length)) y++
    const row = (lines[y] ??= [])
    for (let i = 0; i < x; i++) row[i] ??= ' '
    for (let i = 0; i < id.length; i++) row[x + i] = id[i]
  }
  const out: string[] = []
  for (let y = 0; y < lines.length; y++) out.push((lines[y] ?? []).join('').trimEnd())
  return out.join('\n')
}

const fmt = (n: number) => String(Math.round(n * 100) / 100)

const effects = (fx: Effects): string[] => {
  const out: string[] = []
  const state = Object.entries(fx.state ?? {}).map(([id, v]) => `${id}=${v ?? 'cleared'}`)
  if (state.length) out.push(`state: ${state.join(', ')}`)
  const tags = Object.entries(fx.tags ?? {}).map(([id, v]) => `${id}=${v ? `[${v.map((t) => t.text).join(', ')}]` : 'cleared'}`)
  if (tags.length) out.push(`tags: ${tags.join(', ')}`)
  const labels = Object.entries(fx.labels ?? {}).map(([id, v]) => `${id}="${v}"`)
  if (labels.length) out.push(`labels: ${labels.join(', ')}`)
  return out
}

const flowLine = (f: Flow): string => {
  const bits = [f.path.join(' → '), `(${f.kind ?? 'req'}${f.label ? ` "${f.label}"` : ''})`]
  for (const k of ['id', 'after', 'count', 'rate', 'delay', 'color'] as const) if (f[k] !== undefined) bits.push(`${k}=${f[k]}`)
  if (f.bounce) bits.push('bounce')
  if (f.loop !== undefined) bits.push(f.loop ? 'loop' : 'once')
  const arrive = f.on?.arrive ? effects(f.on.arrive) : []
  if (arrive.length) bits.push(`on arrive: ${arrive.join('; ')}`)
  return bits.join(' ')
}

/**
 * A scene as text for reviewing without a browser: inventory, the text map, and per step what
 * appears, disappears and changes.
 */
export function describeScene(scene: Scene): string {
  const out: string[] = []
  const nodes = Object.entries(scene.nodes)
  const edges = Object.entries(scene.edges ?? {})
  const groups = Object.entries(scene.groups ?? {})
  out.push(`${scene.id}: ${scene.title}`)
  if (scene.summary) out.push(scene.summary)
  out.push(`cell ${scene.grid?.cell ?? 140} px · ${nodes.length} nodes · ${edges.length} edges · ${groups.length} zones · ${scene.steps.length} steps`)

  out.push('', 'MAP (ids at node positions; 1 cell = 14 chars across, 3 lines down)', textMap(scene))

  out.push('', 'NODES (id · type · at · size · label)')
  for (const [id, n] of nodes) {
    const extra = [n.sublabel && `sub "${n.sublabel}"`, n.variant && `variant ${n.variant}`, n.badge && `badge "${n.badge}"`,
      n.stack && `stack ${n.stack}`, n.link && `link ${n.link}`].filter(Boolean)
    out.push(`  ${id} · ${n.type} · [${fmt(n.at[0])}, ${fmt(n.at[1])}] · ${(n.size ?? [1, 1]).map(fmt).join('x')} · "${n.label ?? ''}"${extra.length ? ` · ${extra.join(' · ')}` : ''}`)
  }
  if (edges.length) {
    out.push('', 'EDGES (id · from → to · label · routing)')
    for (const [id, e] of edges) {
      const route = [e.style, e.dir && `dir ${e.dir}`, e.weight && `weight ${e.weight}`, e.bend && `bend ${e.bend}`,
        e.fromSide && `from ${e.fromSide}`, e.toSide && `to ${e.toSide}`, e.via && `via ${e.via.map((p) => `[${p.map(fmt).join(', ')}]`).join(' ')}`].filter(Boolean)
      out.push(`  ${id} · ${e.from} → ${e.to}${e.label ? ` · "${e.label}"` : ''}${route.length ? ` · ${route.join(', ')}` : ''}`)
    }
  }
  if (groups.length) {
    out.push('', 'ZONES (id · label · members)')
    for (const [id, g] of groups) {
      const inner = [...(g.nodes ?? []), ...(g.groups ?? []).map((c) => `zone ${c}`)]
      out.push(`  ${id} · "${g.label}" · ${inner.join(', ') || '(empty)'}`)
    }
  }

  out.push('', 'STEPS')
  const snaps = resolveSteps(scene)
  let before = new Set<string>()
  snaps.forEach((snap, i) => {
    const { step } = snap
    out.push(`${i + 1}. ${step.title}${step.short ? ` (${step.short})` : ''}`)
    const appears = [...snap.visible].filter((id) => !before.has(id))
    const leaves = [...before].filter((id) => !snap.visible.has(id))
    if (appears.length) out.push(`   appears: ${appears.join(', ')}`)
    if (leaves.length) out.push(`   disappears: ${leaves.join(', ')}`)
    for (const line of effects(step)) out.push(`   ${line}`)
    const metrics = Object.entries(step.metrics ?? {}).map(([k, v]) => `${k}=${v ?? 'removed'}`)
    if (metrics.length) out.push(`   metrics: ${metrics.join(', ')}`)
    step.flows?.forEach((f) => out.push(`   flow: ${flowLine(f)}`))
    step.sequence?.forEach((f, j) => out.push(`   sequence ${j + 1}: ${flowLine(f)}`))
    if (step.focus?.length) out.push(`   focus: ${step.focus.join(', ')}`)
    if (step.callout) out.push(`   callout (${step.callout.kind}): ${step.callout.text}`)
    const body = Array.isArray(step.body) ? step.body.join(' ') : (step.body ?? '')
    out.push(`   text: ${body.length} chars · visible: ${snap.visible.size} elements`)
    before = snap.visible
  })
  return out.join('\n')
}
