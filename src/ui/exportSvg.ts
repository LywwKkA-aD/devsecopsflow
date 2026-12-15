import latin400 from '@fontsource/inter/files/inter-latin-400-normal.woff2?url'
import latin600 from '@fontsource/inter/files/inter-latin-600-normal.woff2?url'
import latinExt400 from '@fontsource/inter/files/inter-latin-ext-400-normal.woff2?url'
import latinExt600 from '@fontsource/inter/files/inter-latin-ext-600-normal.woff2?url'
import cyrillic400 from '@fontsource/inter/files/inter-cyrillic-400-normal.woff2?url'
import cyrillic600 from '@fontsource/inter/files/inter-cyrillic-600-normal.woff2?url'
import cyrillicExt400 from '@fontsource/inter/files/inter-cyrillic-ext-400-normal.woff2?url'
import cyrillicExt600 from '@fontsource/inter/files/inter-cyrillic-ext-600-normal.woff2?url'

const SVGNS = 'http://www.w3.org/2000/svg'
/** Room around the drawing in the exported file, px. */
const EXPORT_PAD = 24

// ---- embedded font ------------------------------------------------------------------------------

/** One @fontsource Inter woff2 subset; `range` is its CSS unicode-range (from @fontsource's unicode.json). */
export interface FontSubset { name: string; weight: 400 | 600; url: string; range: string }

const RANGES: Record<string, string> = {
  latin: 'U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD',
  'latin-ext': 'U+0100-02BA,U+02BD-02C5,U+02C7-02CC,U+02CE-02D7,U+02DD-02FF,U+0304,U+0308,U+0329,U+1D00-1DBF,U+1E00-1E9F,U+1EF2-1EFF,U+2020,U+20A0-20AB,U+20AD-20C0,U+2113,U+2C60-2C7F,U+A720-A7FF',
  cyrillic: 'U+0301,U+0400-045F,U+0490-0491,U+04B0-04B1,U+2116',
  'cyrillic-ext': 'U+0460-052F,U+1C80-1C8A,U+20B4,U+2DE0-2DFF,U+A640-A69F,U+FE2E-FE2F',
}
const URLS: [string, 400 | 600, string][] = [
  ['latin', 400, latin400], ['latin-ext', 400, latinExt400], ['cyrillic', 400, cyrillic400], ['cyrillic-ext', 400, cyrillicExt400],
  ['latin', 600, latin600], ['latin-ext', 600, latinExt600], ['cyrillic', 600, cyrillic600], ['cyrillic-ext', 600, cyrillicExt600],
]
export const FONT_SUBSETS: FontSubset[] = URLS.map(([name, weight, url]) => ({ name, weight, url, range: RANGES[name] }))

const covers = (range: string, cp: number) => range.split(',').some((part) => {
  const [lo, hi = lo] = part.replace('U+', '').split('-').map((x) => parseInt(x, 16))
  return cp >= lo && cp <= hi
})

/** The subsets (in FONT_SUBSETS order) needed to draw `text` in the given CSS font weights. */
export function subsetsFor(text: string, weights: Iterable<number>): FontSubset[] {
  const want = new Set([...weights].map((w): 400 | 600 => (w >= 500 ? 600 : 400)))
  const cps = [...new Set(text)].map((c) => c.codePointAt(0)!)
  return FONT_SUBSETS.filter((s) => want.has(s.weight) && cps.some((cp) => covers(s.range, cp)))
}

const base64Of = async (url: string): Promise<string> => {
  const res = await fetch(url)
  if (!res.ok) throw new Error(`${res.status} ${url}`)
  const bytes = new Uint8Array(await res.arrayBuffer())
  let bin = ''
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  return btoa(bin)
}

/** `@font-face` rules embedding the Inter subsets `text` needs; a subset that fails to load is left out. */
export async function fontFaceCss(text: string, weights: Iterable<number>, load: (url: string) => Promise<string> = base64Of): Promise<string> {
  const faces = await Promise.all(subsetsFor(text, weights).map(async (s) => {
    try {
      const data = await load(s.url)
      return `@font-face { font-family: 'Inter'; font-style: normal; font-weight: ${s.weight}; ` +
        `src: url(data:font/woff2;base64,${data}) format('woff2'); unicode-range: ${s.range}; }`
    } catch {
      return ''
    }
  }))
  return faces.filter(Boolean).join('\n')
}

// ---- the picture ----------------------------------------------------------------------------------

/** Presentation properties copied from the live (themed) element, so the file stands alone. */
const PROPS = [
  'fill', 'fill-opacity', 'stroke', 'stroke-width', 'stroke-opacity', 'stroke-dasharray', 'stroke-linecap',
  'stroke-linejoin', 'opacity', 'paint-order', 'font-family', 'font-size', 'font-weight', 'text-anchor',
  'dominant-baseline',
] as const

/** Elements that are not part of the still picture: hidden ones and moving packets. */
const DROP = '.node:not(.is-visible), .edge:not(.is-visible), .group:not(.is-visible), .group-hit, .packet, .packet-cross, .arrive-pulse'

/** Containers only need their own opacity; drawn leaves get the full paint and font set. */
const CONTAINERS = new Set(['svg', 'g', 'title'])

function inlineStyles(live: Element, copy: Element): void {
  const cs = getComputedStyle(live)
  const props = CONTAINERS.has(live.tagName.toLowerCase()) ? ['opacity'] : PROPS
  copy.setAttribute('style', props.map((p) => `${p}:${cs.getPropertyValue(p)}`).join(';'))
  copy.removeAttribute('class')
  const a = live.children
  const b = copy.children
  for (let i = 0; i < a.length && i < b.length; i++) inlineStyles(a[i], b[i])
}

/**
 * Bounding box of what is drawn in `copy`, measured off-screen at 1:1 (text extents depend on the
 * scale, so the camera's zoom must not leak in), rounded out to whole units; null when empty.
 */
function drawnBounds(copy: SVGSVGElement): { x: number; y: number; w: number; h: number } | null {
  copy.removeAttribute('viewBox')
  copy.setAttribute('style', 'position:fixed;left:-100000px;top:0;visibility:hidden')
  document.body.appendChild(copy)
  try {
    const b = copy.getBBox()
    if (!(b.width > 0 && b.height > 0)) return null
    const x = Math.floor(b.x)
    const y = Math.floor(b.y)
    return { x, y, w: Math.ceil(b.x + b.width) - x, h: Math.ceil(b.y + b.height) - y }
  } catch {
    return null
  } finally {
    copy.remove()
  }
}

/**
 * Download the current step as a standalone SVG: colors resolved, Inter embedded, framed on the
 * drawing itself (not the camera's zoom), 1 px per scene unit.
 */
export async function exportSvg(svg: SVGSVGElement, filename: string): Promise<void> {
  const copy = svg.cloneNode(true) as SVGSVGElement
  // Drop before inlining would desync the trees, so mark first, inline, then remove.
  const drop = new Set(svg.querySelectorAll(DROP))
  const liveAll = [svg, ...svg.querySelectorAll('*')]
  const copyAll = [copy, ...copy.querySelectorAll('*')]
  inlineStyles(svg, copy)
  liveAll.forEach((el, i) => { if (drop.has(el)) copyAll[i].remove() })

  const [vx, vy, vw, vh] = (svg.getAttribute('viewBox') ?? '0 0 0 0').split(/\s+/).map(Number)
  const drawn = drawnBounds(copy)
  const x = drawn ? drawn.x - EXPORT_PAD : vx
  const y = drawn ? drawn.y - EXPORT_PAD : vy
  const w = drawn ? drawn.w + 2 * EXPORT_PAD : vw
  const h = drawn ? drawn.h + 2 * EXPORT_PAD : vh
  copy.setAttribute('xmlns', SVGNS)
  copy.setAttribute('viewBox', `${x} ${y} ${w} ${h}`)
  copy.setAttribute('width', String(Math.round(w)))
  copy.setAttribute('height', String(Math.round(h)))
  copy.removeAttribute('style')
  const bg = document.createElementNS(SVGNS, 'rect')
  for (const [k, v] of Object.entries({ x, y, width: w, height: h })) bg.setAttribute(k, String(v))
  bg.setAttribute('fill', getComputedStyle(svg).backgroundColor)
  copy.insertBefore(bg, copy.firstChild)

  const texts = [...copy.querySelectorAll('text')]
  const weights = texts.map((t) => Number(/font-weight:\s*(\d+)/.exec(t.getAttribute('style') ?? '')?.[1] ?? 400))
  const css = await fontFaceCss(texts.map((t) => t.textContent ?? '').join(''), weights)
  if (css) {
    const style = document.createElementNS(SVGNS, 'style')
    style.textContent = css
    copy.insertBefore(style, copy.firstChild)
  }

  const blob = new Blob([new XMLSerializer().serializeToString(copy)], { type: 'image/svg+xml' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 0)
}
