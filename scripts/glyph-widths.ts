/**
 * Writes `src/render/glyphWidths.ts`: how wide each Inter glyph is, read from the font files the app loads.
 * Labels are wrapped and cut with these numbers, in the browser and in the checks alike.
 *
 *   npx tsx scripts/glyph-widths.ts           write the table
 *   npx tsx scripts/glyph-widths.ts --check   fail when the table does not match the fonts
 *
 * Run it again when the Inter font package changes.
 */
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { inflateSync } from 'node:zlib'

const ROOT = process.cwd()
const OUT = join(ROOT, 'src', 'render', 'glyphWidths.ts')
const INTER = join(ROOT, 'node_modules', '@fontsource', 'inter')

/** The subsets `@fontsource/inter/400.css` loads, each with the code points the browser takes from it. */
function subsets(): { name: string; ranges: [number, number][] }[] {
  const css = readFileSync(join(INTER, '400.css'), 'utf8')
  const out: { name: string; ranges: [number, number][] }[] = []
  for (const face of css.split('@font-face').slice(1)) {
    const name = /files\/inter-([a-z-]+)-400-normal\.woff\)/.exec(face)?.[1]
    const list = /unicode-range:\s*([^;]+);/.exec(face)?.[1]
    if (!name || !list) throw new Error('400.css of @fontsource/inter is not laid out as expected')
    const ranges = list.split(',').map((r): [number, number] => {
      const range = /^U\+([0-9a-f]+)(?:-([0-9a-f]+))?$/i.exec(r.trim())
      if (!range) throw new Error(`a unicode-range this script does not read: ${r.trim()}`)
      return [parseInt(range[1], 16), parseInt(range[2] ?? range[1], 16)]
    })
    out.push({ name, ranges })
  }
  if (out.length === 0) throw new Error('no font faces in 400.css of @fontsource/inter')
  return out
}

/** Advance of every code point a WOFF file maps to a glyph, in 1/1000 em. */
function advances(file: string): Map<number, number> {
  const buf = readFileSync(file)
  if (buf.toString('latin1', 0, 4) !== 'wOFF') throw new Error(`${file} is not a WOFF file`)
  const tables: Record<string, Buffer> = {}
  for (let i = 0; i < buf.readUInt16BE(12); i++) {
    const at = 44 + i * 20
    const [offset, packed, full] = [buf.readUInt32BE(at + 4), buf.readUInt32BE(at + 8), buf.readUInt32BE(at + 12)]
    const raw = buf.subarray(offset, offset + packed)
    tables[buf.toString('latin1', at, at + 4)] = packed < full ? inflateSync(raw) : raw
  }
  const { head, hhea, hmtx, cmap } = tables
  if (!head || !hhea || !hmtx || !cmap) throw new Error(`${file} lacks a table this script reads`)
  const em = head.readUInt16BE(18)
  const measured = hhea.readUInt16BE(34)
  // Glyphs past the measured ones share the last advance.
  const advance = (glyph: number) => Math.round((hmtx.readUInt16BE(Math.min(glyph, measured - 1) * 4) * 1000) / em)
  const out = new Map<number, number>()
  let read = false
  for (let i = 0; i < cmap.readUInt16BE(2); i++) {
    const at = cmap.readUInt32BE(8 + i * 8)
    const format = cmap.readUInt16BE(at)
    if (format === 4) {
      read = true
      const size = cmap.readUInt16BE(at + 6)
      const ends = at + 14
      const starts = ends + size + 2
      const deltas = starts + size
      const offsets = deltas + size
      for (let s = 0; s < size; s += 2) {
        const [end, start] = [cmap.readUInt16BE(ends + s), cmap.readUInt16BE(starts + s)]
        const [delta, offset] = [cmap.readInt16BE(deltas + s), cmap.readUInt16BE(offsets + s)]
        for (let cp = start; cp <= end && cp < 0xffff; cp++) {
          const listed = offset === 0 ? cp : cmap.readUInt16BE(offsets + s + offset + (cp - start) * 2)
          const glyph = listed === 0 ? 0 : (listed + delta) & 0xffff
          if (glyph) out.set(cp, advance(glyph))
        }
      }
    } else if (format === 12) {
      read = true
      for (let g = 0; g < cmap.readUInt32BE(at + 12); g++) {
        const [start, end, glyph] = [0, 4, 8].map((o) => cmap.readUInt32BE(at + 16 + g * 12 + o))
        for (let cp = start; cp <= end; cp++) out.set(cp, advance(glyph + cp - start))
      }
    }
  }
  if (!read) throw new Error(`${file} has no character map this script reads`)
  return out
}

const widths = new Map<number, number>()
for (const { name, ranges } of subsets()) {
  for (const [cp, w] of advances(join(INTER, 'files', `inter-${name}-400-normal.woff`))) {
    // The browser takes a character from a subset only inside that subset's unicode-range.
    if (cp >= 0x20 && ranges.some(([lo, hi]) => cp >= lo && cp <= hi)) widths.set(cp, w)
  }
}
if (widths.size < 400) throw new Error(`only ${widths.size} glyphs found: the font files are not what this script expects`)

// Runs of consecutive code points that the font has.
const runs: { start: number; widths: number[] }[] = []
for (const cp of [...widths.keys()].sort((a, b) => a - b)) {
  const last = runs.at(-1)
  if (last && last.start + last.widths.length === cp) last.widths.push(widths.get(cp)!)
  else runs.push({ start: cp, widths: [widths.get(cp)!] })
}

const lines = runs.map((r) => `  [0x${r.start.toString(16)}, [${r.widths.join(', ')}]],`)
const text = `// Generated by scripts/glyph-widths.ts from Inter 400 (@fontsource/inter). Do not edit by hand.

/**
 * Advance widths of Inter glyphs in 1/1000 em: each entry is a first code point and the widths of
 * the code points that follow it one by one.
 */
export const GLYPH_RUNS: readonly (readonly [number, readonly number[]])[] = [
${lines.join('\n')}
]
`
if (process.argv.includes('--check')) {
  if (readFileSync(OUT, 'utf8') !== text) {
    console.error(`${OUT} does not match the Inter font files. Run: npx tsx scripts/glyph-widths.ts`)
    process.exit(1)
  }
  console.log(`${OUT}: up to date, ${widths.size} glyphs`)
} else {
  writeFileSync(OUT, text)
  console.log(`${OUT}: ${widths.size} glyphs in ${runs.length} runs`)
}
