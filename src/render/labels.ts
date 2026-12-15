import type { NodeDef } from '../model/types'

/** Node label font size (Inter), px. */
export const LABEL_FONT = 14
/** Label font size for `text` nodes, whose label is the content (ruling R7), px. */
export const TEXT_FONT = 17
export const SUBLABEL_FONT = 11
export const GROUP_FONT = 13
export const EDGE_LABEL_FONT = 12
/**
 * Estimated average advance of one Inter glyph as a fraction of the font size. There is no
 * layout API in unit tests (happy-dom has no getComputedTextLength), so labels are wrapped by
 * character count. Measured from Inter 400 advance widths over the scene labels: mean 0.52 em
 * per char, 90th percentile 0.60, Cyrillic ≈ 0.62, all-caps ≈ 0.65; 0.62 keeps ordinary labels
 * inside the box with headroom.
 */
export const LABEL_CHAR_W = 0.62
/** Max label lines; the rest is cut with `…` (Review Focus 2). Nodes with a sublabel: 1 + 1 line. */
export const LABEL_LINES = 2
/** Horizontal room left out of the node's cell width for its label, px. */
export const LABEL_INSET = 8
/** Horizontal padding inside an edge label's paper patch, px. */
export const EDGE_LABEL_PAD = 6
/** Room a zone label leaves free on its top border, px. */
export const GROUP_LABEL_INSET = 20

/** Greedy word wrap into at most `maxLines` lines of `maxChars`; overflow ends in `…`. */
export function wrapLabel(text: string, maxChars: number, maxLines: number): string[] {
  const max = Math.max(2, Math.floor(maxChars))
  // Tokens remember whether a space preceded them; overlong words break after hyphens, then hard.
  const tokens: { t: string; space: boolean }[] = []
  for (const word of text.trim().split(/\s+/).filter(Boolean)) {
    let space = tokens.length > 0
    const parts = word.length > max ? word.split(/(?<=-)/) : [word]
    for (const part of parts) {
      for (let i = 0; i < part.length; i += max) {
        tokens.push({ t: part.slice(i, i + max), space })
        space = false
      }
    }
  }
  const lines: { t: string; space: boolean }[][] = []
  let cur: typeof tokens = []
  let len = 0
  for (const tok of tokens) {
    const add = (cur.length && tok.space ? 1 : 0) + tok.t.length
    if (cur.length && len + add > max) {
      lines.push(cur)
      cur = [tok]
      len = tok.t.length
    } else {
      cur.push(tok)
      len += add
    }
  }
  if (cur.length) lines.push(cur)
  const join = (ts: typeof tokens) => ts.map((tok, i) => (i && tok.space ? ' ' : '') + tok.t).join('')
  if (lines.length <= maxLines) return lines.map(join)
  const head = lines.slice(0, maxLines - 1).map(join)
  const rest = join(lines.slice(maxLines - 1).flat())
  return [...head, `${rest.slice(0, max - 1).trimEnd()}…`]
}

export const charsFor = (px: number, font: number): number => px / (LABEL_CHAR_W * font)

export const nodeLabelFont = (n: NodeDef): number => (n.type === 'text' ? TEXT_FONT : LABEL_FONT)
/** Width a node's label and sublabel may take, px. */
export const nodeLabelWidth = (n: NodeDef, cell: number): number => (n.size?.[0] ?? 1) * cell - LABEL_INSET

/** The lines a node label is drawn as. With a sublabel the label keeps one line so both stay inside the rect. */
export function nodeLabelLines(n: NodeDef, cell: number, text: string): string[] {
  if (!text) return []
  return wrapLabel(text, charsFor(nodeLabelWidth(n, cell), nodeLabelFont(n)), n.sublabel ? 1 : LABEL_LINES)
}

/** The single line a node's sublabel is drawn as. */
export const nodeSublabelLine = (n: NodeDef, cell: number): string =>
  n.sublabel ? (wrapLabel(n.sublabel, charsFor(nodeLabelWidth(n, cell), SUBLABEL_FONT), 1)[0] ?? '') : ''

/** The single line a zone label is drawn as on a zone `width` px wide. */
export const groupLabelLine = (text: string, width: number): string =>
  wrapLabel(text, charsFor(width - GROUP_LABEL_INSET, GROUP_FONT), 1)[0] ?? ''

/** Width of an edge label's paper patch, px. */
export const edgeLabelWidth = (text: string): number => text.length * LABEL_CHAR_W * EDGE_LABEL_FONT + 2 * EDGE_LABEL_PAD
