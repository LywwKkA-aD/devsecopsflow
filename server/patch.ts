/**
 * Edits a scene's source file so that it evaluates to a new scene, changing as little text as
 * possible: values that did not change keep their source (comments, catalog references, layout),
 * changed values are replaced in place. Pure: source text in, source text out.
 */
import { dirname, posix, relative, resolve, sep } from 'node:path'
import { parseSync } from 'vite'
import type { Scene } from '../src/model/types.ts'
import { printKey, printScene, printString, printValue, spreadsEntries } from './print.ts'

/** The file is not shaped like a scene module (`export default defineScene({...})`). */
export class Unpatchable extends Error {}

export interface PatchResult {
  source: string
  /** Paths whose value was produced by code (a variable, a call, a spread) and is now plain data. */
  flattened: string[]
}

interface Node { type: string; start: number; end: number; [key: string]: any } // eslint-disable-line @typescript-eslint/no-explicit-any
interface Comment { type: string; start: number; end: number }
interface Prop { key: string; prop: Node }
type Rec = Record<string, unknown>

const isPlain = (v: unknown): v is Rec => typeof v === 'object' && v !== null && !Array.isArray(v)
const has = (o: object, k: string) => Object.hasOwn(o, k)
const keysOf = (o: Rec) => Object.keys(o).filter((k) => o[k] !== undefined)

/** Deep equality of JSON-like data; object key order does not matter, `undefined` equals a missing key. */
export function equal(a: unknown, b: unknown): boolean {
  if (a === b) return true
  if (Array.isArray(a) || Array.isArray(b)) {
    return Array.isArray(a) && Array.isArray(b) && a.length === b.length && a.every((x, i) => equal(x, b[i]))
  }
  if (!isPlain(a) || !isPlain(b)) return false
  const ka = keysOf(a)
  return ka.length === keysOf(b).length && ka.every((k) => has(b, k) && equal(a[k], b[k]))
}

const WRAPPERS = new Set(['TSAsExpression', 'TSSatisfiesExpression', 'TSNonNullExpression', 'TSTypeAssertion', 'ParenthesizedExpression'])
const unwrap = (n: Node): Node => {
  let cur = n
  while (WRAPPERS.has(cur.type)) cur = cur.expression as Node
  return cur
}

const propKey = (p: Node): string | null => {
  if (p.type !== 'Property' || p.computed || p.method || p.kind !== 'init') return null
  if (p.key.type === 'Identifier') return p.key.name as string
  return p.key.type === 'Literal' && typeof p.key.value === 'string' ? p.key.value : null
}

/** Whether a node is written as plain data: literals, and arrays and objects of them. */
export function isLiteral(node: Node): boolean {
  const n = unwrap(node)
  switch (n.type) {
    case 'Literal': return n.value === null || ['string', 'number', 'boolean'].includes(typeof n.value)
    case 'TemplateLiteral': return n.expressions.length === 0
    case 'UnaryExpression': return (n.operator === '-' || n.operator === '+') && unwrap(n.argument).type === 'Literal' && typeof unwrap(n.argument).value === 'number'
    case 'ArrayExpression': return n.elements.every((e: Node | null) => e !== null && e.type !== 'SpreadElement' && isLiteral(e))
    case 'ObjectExpression': return n.properties.every((p: Node) => propKey(p) !== null && !p.shorthand && isLiteral(p.value))
    default: return false
  }
}

/** The value of a node for which `isLiteral` holds. */
export function literalValue(node: Node): unknown {
  const n = unwrap(node)
  switch (n.type) {
    case 'Literal': return n.value
    case 'TemplateLiteral': return n.quasis[0].value.cooked
    case 'UnaryExpression': return n.operator === '-' ? -(unwrap(n.argument).value as number) : unwrap(n.argument).value
    case 'ArrayExpression': return n.elements.map((e: Node) => literalValue(e))
    case 'ObjectExpression': return Object.fromEntries(n.properties.map((p: Node) => [propKey(p), literalValue(p.value)]))
    default: throw new Error(`not a literal: ${n.type}`)
  }
}

function parse(source: string, file: string): { program: Node; comments: Comment[] } {
  const out = parseSync(file, source) as unknown as { program: Node; comments: Comment[]; errors: { message: string }[] }
  if (out.errors.length) throw new Unpatchable(`the file does not parse: ${out.errors[0].message}`)
  return { program: out.program, comments: [...out.comments].sort((a, b) => a.start - b.start) }
}

/** The node holding the scene data: the argument of `defineScene(...)` in the default export. */
function sceneNode(program: Node): Node {
  const body = program.body as Node[]
  const exported = body.find((s) => s.type === 'ExportDefaultDeclaration')
  if (!exported) throw new Unpatchable('the file has no default export')
  let d = unwrap(exported.declaration)
  if (d.type === 'Identifier') {
    const name = d.name as string
    const decl = body.flatMap((s) => (s.type === 'VariableDeclaration' ? (s.declarations as Node[]) : []))
      .find((v) => v.id.type === 'Identifier' && v.id.name === name && v.init)
    if (!decl) throw new Unpatchable(`the default export "${name}" is not defined in this file`)
    d = unwrap(decl.init)
  }
  if (d.type === 'CallExpression' && d.callee.type === 'Identifier' && d.callee.name === 'defineScene' && d.arguments.length === 1) {
    return unwrap(d.arguments[0])
  }
  if (d.type === 'ObjectExpression') return d
  throw new Unpatchable('the default export is not defineScene({...})')
}

class Patcher {
  readonly flattened: string[] = []
  private readonly commentEnd = new Map<number, Comment>()

  constructor(private readonly src: string, comments: Comment[]) {
    for (const c of comments) this.commentEnd.set(c.start, c)
  }

  root(node: Node, oldV: Scene, newV: Scene): string {
    const before = this.src.slice(0, node.start)
    const after = this.src.slice(node.end)
    const props = node.type === 'ObjectExpression' && this.multiline(node) ? this.plainProps(node, oldV as unknown as Rec) : null
    if (props) return before + this.object(node, props, oldV as unknown as Rec, newV as unknown as Rec, '') + after
    if (!isLiteral(node)) this.flattened.push('(the whole scene)')
    return before + printScene(newV, this.lineIndent(node.start)) + after
  }

  // ---- source helpers ----------------------------------------------------------------------------
  private text(n: Node): string { return this.src.slice(n.start, n.end) }
  private multiline(n: Node): boolean { return this.src.slice(n.start, n.end).includes('\n') }
  private lineStart(pos: number): number { return this.src.lastIndexOf('\n', pos - 1) + 1 }
  private lineIndent(pos: number): string { return /^[ \t]*/.exec(this.src.slice(this.lineStart(pos), pos))![0] }
  private col(pos: number): number { return pos - this.lineStart(pos) }
  private ownLine(pos: number): boolean { return this.src.slice(this.lineStart(pos), pos).trim() === '' }

  private skipTrivia(from: number): number {
    let pos = from
    for (;;) {
      while (pos < this.src.length && /\s/.test(this.src[pos])) pos++
      const c = this.commentEnd.get(pos)
      if (!c) return pos
      pos = c.end
    }
  }

  /** `pos` is just after a comma: the end of a comment that closes that line, or `pos` itself. */
  private trailingComment(pos: number): number {
    let q = pos
    while (this.src[q] === ' ' || this.src[q] === '\t') q++
    const c = this.commentEnd.get(q)
    if (!c || this.src.slice(c.start, c.end).includes('\n')) return pos
    const nl = this.src.indexOf('\n', c.end)
    return this.src.slice(c.end, nl < 0 ? this.src.length : nl).trim() === '' ? c.end : pos
  }

  // ---- values ------------------------------------------------------------------------------------
  /** New source text for `outer`, whose value changes from `oldV` to `newV`. */
  private node(outer: Node, oldV: unknown, newV: unknown, path: string, atCall = false): string {
    if (equal(oldV, newV)) return this.text(outer)
    const n = unwrap(outer)
    const wrap = (inner: string) => this.src.slice(outer.start, n.start) + inner + this.src.slice(n.end, outer.end)
    if (n.type === 'ObjectExpression' && isPlain(oldV) && isPlain(newV) && this.multiline(n)) {
      const props = this.plainProps(n, oldV)
      if (props) return wrap(this.object(n, props, oldV, newV, path))
    }
    if (n.type === 'ArrayExpression' && Array.isArray(oldV) && Array.isArray(newV) && this.multiline(n)
      && n.elements.length === oldV.length && n.elements.every((e: Node | null) => e !== null && e.type !== 'SpreadElement')) {
      return wrap(this.array(n, oldV, newV, path))
    }
    if (atCall && n.type === 'CallExpression') {
      const text = this.atCall(n, oldV, newV)
      if (text !== null) return wrap(text)
    }
    if (!isLiteral(n)) this.flattened.push(path)
    return wrap(printValue(newV, this.lineIndent(n.start), this.col(n.start), spreadsEntries(path)))
  }

  /** The object's properties by key when every one is a plain `key: value` and they are exactly the keys of `oldV`. */
  private plainProps(n: Node, oldV: Rec): Prop[] | null {
    const out: Prop[] = []
    const seen = new Set<string>()
    for (const prop of n.properties as Node[]) {
      const key = propKey(prop)
      if (key === null || seen.has(key) || !has(oldV, key) || oldV[key] === undefined) return null
      seen.add(key)
      out.push({ key, prop })
    }
    return out.length === keysOf(oldV).length ? out : null
  }

  private object(n: Node, props: Prop[], oldV: Rec, newV: Rec, path: string): string {
    const newKeys = keysOf(newV)
    const child = (key: string) => (path ? `${path}.${key}` : key)
    const patched = ({ key, prop }: Prop): string => {
      if (prop.shorthand) {
        if (equal(oldV[key], newV[key])) return this.text(prop)
        this.flattened.push(child(key))
        const head = `${printKey(key)}: `
        return head + printValue(newV[key], this.lineIndent(prop.start), this.col(prop.start) + head.length, path === '' && spreadsEntries(key))
      }
      const value = this.node(prop.value, oldV[key], newV[key], child(key), path === 'nodes')
      return this.src.slice(prop.start, prop.value.start) + value + this.src.slice(prop.value.end, prop.end)
    }
    if (newKeys.length === props.length && newKeys.every((k) => has(oldV, k))) {
      // Same keys: only values change, every other character stays.
      let out = ''
      let pos = n.start
      for (const p of props) {
        out += this.src.slice(pos, p.prop.start) + patched(p)
        pos = p.prop.end
      }
      return out + this.src.slice(pos, n.end)
    }
    const index = new Map(props.map((p, i) => [p.key, i]))
    const plan = newKeys.map((k): PlanEntry => {
      const i = index.get(k)
      if (i !== undefined) return { reuse: i, text: patched(props[i]) }
      const head = `${printKey(k)}: `
      return { fresh: (indent) => head + printValue(newV[k], indent, indent.length + head.length, path === '' && spreadsEntries(k)) }
    })
    return this.rebuild(n, props.map((p) => p.prop), plan)
  }

  private array(n: Node, oldV: unknown[], newV: unknown[], path: string): string {
    const els = n.elements as Node[]
    const used = oldV.map(() => false)
    const match: (number | null)[] = newV.map(() => null)
    // 1. unchanged at the same index, 2. unchanged but moved, 3. the most similar leftover (an edit in place).
    newV.forEach((v, j) => {
      if (j < oldV.length && equal(oldV[j], v)) { match[j] = j; used[j] = true }
    })
    newV.forEach((v, j) => {
      if (match[j] !== null) return
      const i = oldV.findIndex((o, k) => !used[k] && equal(o, v))
      if (i >= 0) { match[j] = i; used[i] = true }
    })
    const similarity = (a: unknown, b: unknown): number => {
      if (isPlain(a) && isPlain(b)) return keysOf(a).filter((k) => has(b, k) && equal(a[k], b[k])).length + 1
      if (Array.isArray(a) && Array.isArray(b)) return a.filter((x, k) => equal(x, b[k])).length + 1
      return 0
    }
    newV.forEach((v, j) => {
      if (match[j] !== null) return
      let best = -1
      let score = 0
      oldV.forEach((o, i) => {
        if (used[i]) return
        const s = similarity(o, v) + (i === j ? 0.5 : 0)
        if (s > score) { best = i; score = s }
      })
      if (best >= 0 && score >= 1) { match[j] = best; used[best] = true }
    })
    const patched = (j: number) => this.node(els[match[j]!], oldV[match[j]!], newV[j], `${path}[${j}]`)
    if (newV.length === oldV.length && match.every((i, j) => i === j)) {
      let out = ''
      let pos = n.start
      els.forEach((el, j) => {
        out += this.src.slice(pos, el.start) + patched(j)
        pos = el.end
      })
      return out + this.src.slice(pos, n.end)
    }
    const plan = newV.map((v, j): PlanEntry => (match[j] !== null ? { reuse: match[j]!, text: patched(j) } : { fresh: (indent) => printValue(v, indent) }))
    return this.rebuild(n, els, plan)
  }

  /**
   * A container written again from its entries: kept entries bring their leading comments and
   * the comment that closes their line, new entries go on their own lines.
   */
  private rebuild(n: Node, items: Node[], plan: PlanEntry[]): string {
    if (plan.length === 0) return this.src[n.start] + this.src[n.end - 1]
    let prev = n.start + 1
    const info = items.map((it) => {
      const lead = this.src.slice(prev, it.start)
      const p = this.skipTrivia(it.end)
      const comma = this.src[p] === ','
      const end = comma ? this.trailingComment(p + 1) : it.end
      prev = end
      return { lead, tail: this.src.slice(it.end, end), comma }
    })
    const closing = this.src.slice(prev, n.end)
    const own = items.find((it) => this.ownLine(it.start))
    const indent = own ? this.lineIndent(own.start) : `${this.lineIndent(n.start)}  `
    let out = this.src[n.start]
    // A kept entry can end with a `//` comment: what comes after it must start on a new line.
    const after = (next: string, pad: string) => (/\/\/[^\n]*$/.test(out) && !/^[ \t]*\r?\n/.test(next) ? `\n${pad}` : '')
    plan.forEach((e, j) => {
      const last = j === plan.length - 1
      if ('reuse' in e) {
        const inf = info[e.reuse]
        const nl = after(inf.lead, indent)
        out += nl + (nl ? inf.lead.replace(/^[ \t]+/, '') : inf.lead) + e.text + (inf.comma ? inf.tail : last ? '' : ',')
      } else {
        out += `\n${indent}${e.fresh(indent)},`
      }
    })
    return out + after(closing, this.lineIndent(n.start)) + closing
  }

  /**
   * A node written as `at(PROTO, [col, row], { ...overrides })` stays that way: the position is
   * replaced, and fields that differ from the prototype go into the overrides. Returns null when
   * the call is not of that shape or the change cannot be said with it.
   */
  private atCall(n: Node, oldV: unknown, newV: unknown): string | null {
    const args = n.arguments as Node[]
    if (n.callee.type !== 'Identifier' || args.length < 2 || args.length > 3 || args.some((a) => a.type === 'SpreadElement')) return null
    if (!isPlain(oldV) || !isPlain(newV) || !Array.isArray(newV.at)) return null
    const pos = unwrap(args[1])
    if (pos.type !== 'ArrayExpression' || !isLiteral(pos) || !equal(literalValue(pos), oldV.at)) return null
    let extraOld: Rec = {}
    if (args[2]) {
      const e = unwrap(args[2])
      if (e.type !== 'ObjectExpression' || !isLiteral(e)) return null
      extraOld = literalValue(e) as Rec
      if (Object.keys(extraOld).some((k) => !equal(extraOld[k], oldV[k]))) return null
      // An override that goes away would let the prototype's own value through.
      if (Object.keys(extraOld).some((k) => !has(newV, k) || newV[k] === undefined)) return null
    }
    // What the prototype contributes: every field of the node that is neither `at` nor an override.
    const proto: Rec = {}
    for (const k of keysOf(oldV)) if (k !== 'at' && !has(extraOld, k)) proto[k] = oldV[k]
    if (Object.keys(proto).some((k) => !has(newV, k) || newV[k] === undefined)) return null
    const extraNew: Rec = {}
    for (const k of keysOf(newV)) if (k !== 'at' && !(has(proto, k) && equal(proto[k], newV[k]))) extraNew[k] = newV[k]
    const posText = equal(oldV.at, newV.at) ? this.text(args[1]) : printValue(newV.at)
    let out = this.src.slice(n.start, args[1].start) + posText
    if (Object.keys(extraNew).length) {
      out += `, ${args[2] && equal(extraOld, extraNew) ? this.text(args[2]) : printValue(extraNew, this.lineIndent(n.start), this.col(n.start) + out.length + 2)}`
    }
    return `${out})`
  }
}

type PlanEntry = { reuse: number; text: string } | { fresh(indent: string): string }

/**
 * `source` edited so that its scene is `newScene`. `oldScene` must be what `source` evaluates to
 * now: it tells which values changed. Check the result by evaluating it; the patcher cannot see
 * through code and relies on that check.
 */
export function patchScene(source: string, oldScene: Scene, newScene: Scene, file = 'scene.ts'): PatchResult {
  const { program, comments } = parse(source, file)
  const patcher = new Patcher(source, comments)
  const out = patcher.root(sceneNode(program), oldScene, newScene)
  return { source: out, flattened: [...new Set(patcher.flattened)] }
}

/** The comment block directly above the default export (a scene's notes and sources), or ''. */
export function sceneHeader(source: string, file = 'scene.ts'): string {
  let parsed: ReturnType<typeof parse>
  try {
    parsed = parse(source, file)
  } catch {
    return ''
  }
  const exported = (parsed.program.body as Node[]).find((s) => s.type === 'ExportDefaultDeclaration')
  if (!exported) return ''
  let start = exported.start
  for (const c of [...parsed.comments].reverse()) {
    if (c.end > start) continue
    if (source.slice(c.end, start).trim() !== '') break
    start = c.start
  }
  return source.slice(start, exported.start).trimEnd()
}

/** `source` with its relative imports rewritten for a move of the file from `from` to `to`. */
export function moveImports(source: string, from: string, to: string): string {
  const { program } = parse(source, from)
  let out = source
  const specs = (program.body as Node[])
    .filter((s) => ['ImportDeclaration', 'ExportNamedDeclaration', 'ExportAllDeclaration'].includes(s.type) && s.source)
    .map((s) => s.source as Node)
    .filter((s) => typeof s.value === 'string' && s.value.startsWith('.'))
  for (const s of specs.sort((a, b) => b.start - a.start)) {
    const target = resolve(dirname(from), s.value as string)
    let rel = relative(dirname(to), target).split(sep).join(posix.sep)
    if (!rel.startsWith('.')) rel = `./${rel}`
    out = out.slice(0, s.start) + printString(rel) + out.slice(s.end)
  }
  return out
}
