/** Scene data as TypeScript source, in the style scene files are written in. Pure, no I/O. */
import { orderKeys, SCENE_KEYS } from '../src/model/order.ts'
import type { Scene } from '../src/model/types.ts'

/** Line width the printer tries to keep; a value that fits goes on one line. */
export const WIDTH = 110
const STEP = '  '

const isPlain = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v)

/** A string literal: single quotes unless that needs escaping and double quotes do not. */
export function printString(s: string): string {
  const q = s.includes("'") && !s.includes('"') ? '"' : "'"
  let out = q
  for (const ch of s) {
    const code = ch.codePointAt(0)!
    if (ch === q || ch === '\\') out += `\\${ch}`
    else if (ch === '\n') out += '\\n'
    else if (ch === '\r') out += '\\r'
    else if (ch === '\t') out += '\\t'
    // Control characters, and half a surrogate pair (UTF-8 cannot hold one), go in as escapes.
    else if (code < 0x20 || code === 0x7f || code === 0x2028 || code === 0x2029 || (code >= 0xd800 && code <= 0xdfff)) out += `\\u${code.toString(16).padStart(4, '0')}`
    else out += ch
  }
  return out + q
}

/** An object key: bare when it is an identifier, quoted otherwise. */
export const printKey = (key: string): string => (/^[A-Za-z_$][A-Za-z0-9_$]*$/.test(key) ? key : printString(key))

function inline(v: unknown): string {
  if (v === null) return 'null'
  if (typeof v === 'string') return printString(v)
  if (typeof v === 'number') {
    if (!Number.isFinite(v)) throw new Error(`cannot print the number ${v}`)
    return Object.is(v, -0) ? '0' : String(v)
  }
  if (typeof v === 'boolean') return String(v)
  if (Array.isArray(v)) return `[${v.map(inline).join(', ')}]`
  if (isPlain(v)) {
    const parts = Object.entries(v).filter(([, x]) => x !== undefined).map(([k, x]) => `${printKey(k)}: ${inline(x)}`)
    return parts.length ? `{ ${parts.join(', ')} }` : '{}'
  }
  throw new Error(`cannot print a value of type ${typeof v}`)
}

/**
 * `value` as source text. `indent` is the indentation of the line the value starts on and `col`
 * the column it starts at: a value that fits in the rest of the line stays on one line, otherwise
 * its entries go on their own lines, one level deeper than `indent`. `spread` forces that for
 * the outermost container whatever its length.
 */
export function printValue(value: unknown, indent = '', col = indent.length, spread = false): string {
  const flat = inline(value)
  const container = Array.isArray(value) ? value.length > 0 : isPlain(value) && Object.values(value).some((x) => x !== undefined)
  if (!container || (!spread && col + flat.length + 1 <= WIDTH && !flat.includes('\n'))) return flat
  const inner = indent + STEP
  if (Array.isArray(value)) {
    return `[\n${value.map((x) => `${inner}${printValue(x, inner)},\n`).join('')}${indent}]`
  }
  const lines = Object.entries(value as Record<string, unknown>).filter(([, x]) => x !== undefined).map(([k, x]) => {
    const key = `${printKey(k)}: `
    return `${inner}${key}${printValue(x, inner, inner.length + key.length)},\n`
  })
  return `{\n${lines.join('')}${indent}}`
}

/** Scene keys whose entries always go one per line. */
const SPREAD = new Set(['nodes', 'edges', 'groups', 'steps'])

/** Whether the scene key `key` is printed one entry per line. */
export const spreadsEntries = (key: string): boolean => SPREAD.has(key)

/** The argument of `defineScene(...)`: one scene key per line, nodes, edges, zones and steps one per line. */
export function printScene(scene: Scene, indent = ''): string {
  const all = orderKeys(scene, SCENE_KEYS) as unknown as Record<string, unknown>
  const keys = Object.keys(all)
  const inner = indent + STEP
  const lines = keys.map((k) => {
    const key = `${printKey(k)}: `
    return `${inner}${key}${printValue(all[k], inner, inner.length + key.length, SPREAD.has(k))},\n`
  })
  return `{\n${lines.join('')}${indent}}`
}

/** A whole scene file in canonical form. `header` is a comment block kept above the export. */
export function printSceneFile(scene: Scene, defineSceneImport: string, header = ''): string {
  const head = header.trim() ? `${header.trim()}\n` : ''
  return `import { defineScene } from ${printString(defineSceneImport)}\n\n${head}export default defineScene(${printScene(scene)})\n`
}
