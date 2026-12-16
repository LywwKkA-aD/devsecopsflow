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

/**
 * At scale 1 the browser sets small text up to 1.5 % wider than the sum of its advances; the estimate
 * stays above that. Zoomed in or out, glyph positions are rounded differently and a line can run a few
 * percent wider still: `LABEL_INSET` leaves room for that.
 */
const WIDTH_MARGIN = 1.02
/** Soft hyphens, marks that sit on the letter before them, joiners and selectors take no room of their own. */
const zeroWidth = (cp: number): boolean =>
  cp === 0xad || (cp >= 0x300 && cp <= 0x36f) || (cp >= 0x200b && cp <= 0x200d) || cp === 0x2060 || (cp >= 0xfe00 && cp <= 0xfe0f) || cp === 0xfeff

let advances: Map<number, number> | undefined
/** Advance of one character in em: from the table measured from Inter 400, or a safe guess. */
function glyphWidth(cp: number): number {
  if (!advances) {
    advances = new Map()
    for (const [start, widths] of GLYPH_RUNS) widths.forEach((w, i) => advances!.set(start + i, w / 1000))
  }
  // Outside Inter the browser falls back to a system font: wide scripts and pictographs take about a full em.
  if (zeroWidth(cp)) return 0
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

const segmenter = typeof Intl !== 'undefined' && 'Segmenter' in Intl ? new Intl.Segmenter(undefined, { granularity: 'grapheme' }) : null
/** What a reader sees as single characters: a letter with its marks or a joined emoji is never split. */
const graphemes = (s: string): string[] => (segmenter ? Array.from(segmenter.segment(s), (g) => g.segment) : [...s])

/** Most characters of an overlong word kept in one piece while it is broken up. */
const PIECE_MAX = 200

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
      let held = 0
      for (const ch of graphemes(part)) {
        // A piece also ends after PIECE_MAX characters, or a run of characters without width would be measured over and over.
        if (piece && (held >= PIECE_MAX || width(piece + ch) > room)) {
          tokens.push({ t: piece, space })
          space = false
          piece = ''
          held = 0
        }
        piece += ch
        held++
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
  const tail = graphemes(join(lines.slice(maxLines - 1).flat()))
  const cut = (keep: number) => `${tail.slice(0, keep).join('').trimEnd()}…`
  // The longest start that fits together with the ellipsis, found by halving: a pasted page of text must not stall the editor.
  let keep = 1
  let most = tail.length - 1
  while (keep < most) {
    const mid = Math.ceil((keep + most) / 2)
    if (width(cut(mid)) <= room) keep = mid
    else most = mid - 1
  }
  return [...head, cut(keep)]
}

/** Whether `lines`, as `wrapLabel` returned them, leave out a part of `text`. */
export const isCut = (lines: string[], text: string): boolean => lines.join('').replace(/\s+/g, '') !== text.replace(/\s+/g, '')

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
