import type { NodeDef } from '../model/types'
import { GLYPH_RUNS } from './glyphWidths'

/** Node label font size (Inter), px. */
export const LABEL_FONT = 14
/** Label font size for `text` nodes, whose label is the content (ruling R7), px. */
export const TEXT_FONT = 17
export const SUBLABEL_FONT = 11
export const GROUP_FONT = 13
export const EDGE_LABEL_FONT = 12
/**
 * Advance of a glyph the width table does not know, as a fraction of the font size. Inter's mean
 * is about 0.52 em and its capitals about 0.65, so 0.62 keeps an unknown letter on the safe side.
 */
export const LABEL_CHAR_W = 0.62

/** The browser sets small text up to 1.5 % wider than the sum of its advances; the estimate stays above that. */
const WIDTH_MARGIN = 1.02

let advances: Map<number, number> | undefined
/** Advance of one character in em: from the table measured from Inter 400, or a safe guess. */
function glyphWidth(cp: number): number {
  if (!advances) {
    advances = new Map()
    for (const [start, widths] of GLYPH_RUNS) widths.forEach((w, i) => advances!.set(start + i, w / 1000))
  }
  // Wide scripts and pictographs take about a full em.
  return advances.get(cp) ?? (cp >= 0x1100 ? 1 : LABEL_CHAR_W)
}

/**
 * Width of `text` set in Inter at `font` px. There is no layout API in unit tests or in the CLI,
 * so the width is the sum of the glyph advances (kerning, which only tightens Inter, is left out).
 */
export function textWidth(text: string, font: number): number {
  let em = 0
  for (const ch of text) em += glyphWidth(ch.codePointAt(0)!)
  return em * font * WIDTH_MARGIN
}

/** Max label lines; the rest is cut with `…` (Review Focus 2). Nodes with a sublabel: 1 + 1 line. */
export const LABEL_LINES = 2
/** Horizontal room left out of the node's cell width for its label, px. */
export const LABEL_INSET = 8
/** Horizontal padding inside an edge label's paper patch, px. */
export const EDGE_LABEL_PAD = 6
/** Room a zone label leaves free on its top border, px. */
export const GROUP_LABEL_INSET = 20

/**
 * Greedy word wrap into at most `maxLines` lines no wider than `max`; overflow ends in `…`.
 * `width` measures a string in the unit of `max`: characters by default, px for the labels below.
 */
export function wrapLabel(text: string, max: number, maxLines: number, width: (s: string) => number = (s) => s.length): string[] {
  const room = Math.max(max, width('MM'))
  // Tokens remember whether a space preceded them; overlong words break after hyphens, then hard.
  const tokens: { t: string; space: boolean }[] = []
  for (const word of text.trim().split(/\s+/).filter(Boolean)) {
    let space = tokens.length > 0
    const parts = width(word) > room ? word.split(/(?<=-)/) : [word]
    for (const part of parts) {
      let piece = ''
      for (const ch of part) {
        if (piece && width(piece + ch) > room) {
          tokens.push({ t: piece, space })
          space = false
          piece = ''
        }
        piece += ch
      }
      if (piece) tokens.push({ t: piece, space })
      space = false
    }
  }
  const join = (ts: typeof tokens) => ts.map((tok, i) => (i && tok.space ? ' ' : '') + tok.t).join('')
  const lines: (typeof tokens)[] = []
  let cur: typeof tokens = []
  for (const tok of tokens) {
    if (cur.length && width(join([...cur, tok])) > room) {
      lines.push(cur)
      cur = [tok]
    } else {
      cur.push(tok)
    }
  }
  if (cur.length) lines.push(cur)
  if (lines.length <= maxLines) return lines.map(join)
  const head = lines.slice(0, maxLines - 1).map(join)
  const chars = [...join(lines.slice(maxLines - 1).flat())]
  let keep = chars.length - 1
  while (keep > 1 && width(`${chars.slice(0, keep).join('').trimEnd()}…`) > room) keep--
  return [...head, `${chars.slice(0, keep).join('').trimEnd()}…`]
}

export const nodeLabelFont = (n: NodeDef): number => (n.type === 'text' ? TEXT_FONT : LABEL_FONT)
/** Width a node's label and sublabel may take, px. */
export const nodeLabelWidth = (n: NodeDef, cell: number): number => (n.size?.[0] ?? 1) * cell - LABEL_INSET

/** The lines a node label is drawn as. With a sublabel the label keeps one line so both stay inside the rect. */
export function nodeLabelLines(n: NodeDef, cell: number, text: string): string[] {
  if (!text) return []
  const font = nodeLabelFont(n)
  return wrapLabel(text, nodeLabelWidth(n, cell), n.sublabel ? 1 : LABEL_LINES, (s) => textWidth(s, font))
}

/** The single line a node's sublabel is drawn as. */
export const nodeSublabelLine = (n: NodeDef, cell: number): string =>
  n.sublabel ? (wrapLabel(n.sublabel, nodeLabelWidth(n, cell), 1, (s) => textWidth(s, SUBLABEL_FONT))[0] ?? '') : ''

/** The single line a zone label is drawn as on a zone `width` px wide. */
export const groupLabelLine = (text: string, width: number): string =>
  wrapLabel(text, width - GROUP_LABEL_INSET, 1, (s) => textWidth(s, GROUP_FONT))[0] ?? ''

/** Width of an edge label's paper patch, px. */
export const edgeLabelWidth = (text: string): number => textWidth(text, EDGE_LABEL_FONT) + 2 * EDGE_LABEL_PAD
