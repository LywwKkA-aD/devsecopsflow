import type { Tag } from '../model/types'
import type { Rect } from './geometry'

const SVGNS = 'http://www.w3.org/2000/svg'

/** Pill text font size (Inter), px. */
export const PILL_FONT = 11
export const PILL_H = 18
const PILL_PAD = 6
const TAG_GAP = 4
/** Estimated Inter advance per char, em (same estimate as node labels, see stage.ts). */
const CHAR_W = 0.62
/** Gap between a node's top and its tag row: clears the corner badge and stack shadows. */
const ABOVE_GAP = PILL_H / 2 + 3 + TAG_GAP
/** Gap between a node's bottom and a tag row moved below it (labels sit inside the rect). */
const BELOW_GAP = TAG_GAP

export const pillWidth = (text: string): number => text.length * CHAR_W * PILL_FONT + 2 * PILL_PAD

const svg = <K extends keyof SVGElementTagNameMap>(doc: Document, tag: K, attrs: Record<string, string>) => {
  const e = doc.createElementNS(SVGNS, tag)
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v)
  return e
}

const intersects = (a: Rect, b: Rect) =>
  a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h

/** A pill anchored at (x, y): `start` = left edge, `middle` = center, vertically centered. */
export function pill(doc: Document, x: number, y: number, text: string, cls: string, anchor: 'start' | 'middle'): SVGGElement {
  const w = pillWidth(text)
  const left = anchor === 'start' ? x : x - w / 2
  const g = svg(doc, 'g', { class: `pill-g ${cls}` })
  g.appendChild(svg(doc, 'rect', {
    class: 'pill', x: String(left), y: String(y - PILL_H / 2), width: String(w), height: String(PILL_H), rx: String(PILL_H / 2),
  }))
  const t = g.appendChild(svg(doc, 'text', {
    class: 'pill-text', x: String(left + w / 2), y: String(y), 'font-size': String(PILL_FONT),
    'text-anchor': 'middle', 'dominant-baseline': 'central',
  }))
  t.textContent = text
  return g
}

/**
 * A node's tag pills in one centered row above its rect `r`; when that row would cover one of the
 * `avoid` rects (visible zone labels on a top border), the row goes below the rect instead.
 */
export function buildTags(doc: Document, id: string, tags: Tag[], r: Rect, avoid: Rect[]): SVGGElement {
  const g = svg(doc, 'g', { class: 'node-tags', 'data-for': id })
  const widths = tags.map((t) => pillWidth(t.text))
  const total = widths.reduce((a, b) => a + b, 0) + TAG_GAP * (tags.length - 1)
  const left = r.x + r.w / 2 - total / 2
  const above: Rect = { x: left, y: r.y - ABOVE_GAP - PILL_H, w: total, h: PILL_H }
  const top = avoid.some((a) => intersects(above, a)) ? r.y + r.h + BELOW_GAP : above.y
  let x = left
  tags.forEach((t, i) => {
    g.appendChild(pill(doc, x, top + PILL_H / 2, t.text, `tag tone-${t.tone ?? 'neutral'}`, 'start'))
    x += widths[i] + TAG_GAP
  })
  return g
}
