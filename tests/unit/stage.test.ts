// @vitest-environment happy-dom
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import '../../src/components'
import { resolveSteps } from '../../src/model/resolve'
import type { Scene } from '../../src/model/types'
import { NODE_STATES } from '../../src/render/flowKinds'
import { cellOf, edgePoints, groupBounds, nodeRect, sceneBounds, type Rect } from '../../src/render/geometry'
import { GLYPH_RUNS } from '../../src/render/glyphWidths'
import { isCut } from '../../src/render/labels'
import { GROUP_FONT, LABEL_CHAR_W, LABEL_FONT, shapeBox, Stage, SUBLABEL_BAND, textWidth, wrapLabel } from '../../src/render/stage'
import { LABEL_BAND } from '../../src/components/registry'

const LONG = 'kube-prometheus-stack (Prometheus, Alertmanager)'

const scene = (): Scene => ({
  id: 't',
  title: 'T',
  nodes: {
    a: { type: 'box', at: [0, 0], label: 'A', badge: 'v3.0.6', link: 'other-scene' },
    b: { type: 'box', at: [2, 0], label: LONG, sublabel: 'monitoring', stack: 3 },
    c: { type: 'box', at: [2, 2], label: 'C' },
    note: { type: 'text', at: [0, 2], label: 'Free text' },
  },
  edges: {
    ab: { from: 'a', to: 'b', label: 'HTTPS', style: 'dashed', weight: 2 },
    bc: { from: 'b', to: 'c', dir: 'both', bend: 'v' },
  },
  groups: {
    outer: { label: 'Cluster', groups: ['inner'], nodes: ['a'], tone: 'blue', link: 'cluster-scene' },
    inner: { label: 'Namespace', nodes: ['b', 'c'], style: 'dashed', hatch: true, tone: 'red' },
  },
  steps: [
    { title: 's0', show: ['a', 'b', 'ab', 'bc', 'inner'] },
    { title: 's1', show: ['c', 'outer'], state: { b: 'warn' }, tags: { a: [{ text: 'cached', tone: 'amber' }, { text: 'TTL' }] } },
    { title: 's2', hide: ['b'], state: { b: null }, labels: { c: 'Renamed' } },
  ],
})

let host: HTMLElement
let stage: Stage
let sc: Scene
let snaps: ReturnType<typeof resolveSteps>

beforeEach(() => {
  host = document.createElement('div')
  document.body.appendChild(host)
  sc = scene()
  stage = new Stage(host, sc)
  snaps = resolveSteps(sc)
})
afterEach(() => {
  stage.destroy()
  host.remove()
})

const el = (id: string) => stage.svg.querySelector<SVGGElement>(`[data-id="${id}"]`)!
const visibleIds = () =>
  Array.from(stage.svg.querySelectorAll('.is-visible')).map((e) => e.getAttribute('data-id')).sort()

describe('Stage structure', () => {
  it('builds layers in order and one element per id with data-id', () => {
    const layers = Array.from(stage.svg.children).map((c) => c.getAttribute('class'))
    expect(layers).toEqual(['layer groups', 'layer edges', 'layer nodes', 'layer tags', 'layer packets'])
    expect(stage.packetLayer).toBe(stage.svg.children[4])
    for (const id of ['a', 'b', 'c', 'note']) expect(el(id).classList.contains('node')).toBe(true)
    for (const id of ['ab', 'bc']) expect(el(id).classList.contains('edge')).toBe(true)
    for (const id of ['outer', 'inner']) expect(el(id).classList.contains('group')).toBe(true)
    expect(stage.svg.querySelectorAll('[data-id]').length).toBe(8)
    expect(host.contains(stage.svg)).toBe(true)
  })
  it('viewBox is the scene bounds', () => {
    const b = sceneBounds(sc)
    expect(stage.bounds).toEqual(b)
    expect(stage.svg.getAttribute('viewBox')).toBe(`${b.x} ${b.y} ${b.w} ${b.h}`)
  })
  it('draws outer groups before inner ones', () => {
    const order = Array.from(stage.svg.querySelectorAll('.group')).map((g) => g.getAttribute('data-id'))
    expect(order).toEqual(['outer', 'inner'])
  })
  it('group: label top-left, dashed style, hatch fill, tone', () => {
    const inner = el('inner')
    expect(inner.querySelector('.sk-stroke.sk-dashed')).not.toBeNull()
    expect(inner.querySelector('.sk-hachure')).not.toBeNull()
    expect(inner.querySelector('.tone-red')).not.toBeNull()
    expect(inner.querySelector('text')!.textContent).toBe('Namespace')
    expect(inner.querySelector('text')!.getAttribute('text-anchor')).toBe('start')
    expect(el('outer').querySelector('.sk-hachure')).toBeNull()
  })
  it('group label sits on the top border over a paper patch, leaving the band below for tags', () => {
    const cell = cellOf(sc)
    const rects: Record<string, Rect> = {}
    for (const [id, n] of Object.entries(sc.nodes)) rects[id] = nodeRect(n, cell)
    const b = groupBounds(sc.groups!, rects).inner
    const label = el('inner').querySelector('.group-label')!
    expect(Number(label.getAttribute('y'))).toBe(b.y)
    const bg = el('inner').querySelector('rect.group-label-bg')!
    expect(Number(bg.getAttribute('width'))).toBeGreaterThan(0)
    expect(bg.compareDocumentPosition(label) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })
  it('group label is cut to the group width with the full text in <title>', () => {
    const s: Scene = {
      id: 'g', title: 'G',
      nodes: { a: { type: 'box', at: [0, 0] } },
      groups: { z: { label: 'A very long zone name that cannot fit one cell' } },
      steps: [{ title: 's' }],
    }
    s.groups!.z.nodes = ['a']
    const st = new Stage(document.createElement('div'), s)
    const z = st.svg.querySelector('[data-id="z"]')!
    expect(z.querySelector('text')!.textContent!.endsWith('…')).toBe(true)
    expect(z.querySelector('title')!.textContent).toBe('A very long zone name that cannot fit one cell')
    st.destroy()
  })
  it('edge: style, weight, arrowheads per dir, mid label', () => {
    const ab = el('ab')
    expect(ab.classList.contains('edge-dashed')).toBe(true)
    expect(ab.classList.contains('w-2')).toBe(true)
    expect(ab.querySelectorAll('.edge-head').length).toBe(1)
    expect(el('bc').querySelectorAll('.edge-head').length).toBe(2)
    expect(el('bc').classList.contains('w-1')).toBe(true)
    expect(ab.querySelector('.edge-label text')!.textContent).toBe('HTTPS')
    expect(ab.querySelector('.edge-label rect.label-bg')).not.toBeNull()
  })
  it('component shapes are solid-filled and translated to the node rect', () => {
    const shape = el('a').querySelector('.shape')!
    const r = nodeRect(sc.nodes.a, cellOf(sc))
    expect(shape.getAttribute('transform')).toBe(`translate(${r.x} ${r.y})`)
    expect(shape.querySelector('.sk-fill.sk-solid')).not.toBeNull()
  })
})

describe('Stage accessibility', () => {
  it('the svg is a labelled group, so its linked nodes stay reachable for assistive tech', () => {
    // role=img would make every child presentational, hiding the role=link nodes.
    expect(stage.svg.getAttribute('role')).toBe('group')
    expect(stage.svg.getAttribute('aria-label')).toBe(sc.title)
    expect(stage.svg.querySelector('[role=link]')).not.toBeNull()
  })
})

describe('Stage reconcile', () => {
  it('after apply only shown elements are visible', () => {
    stage.apply(snaps[0])
    expect(visibleIds()).toEqual(['a', 'ab', 'b', 'inner'])
    stage.apply(snaps[1])
    expect(visibleIds()).toEqual(['a', 'ab', 'b', 'bc', 'c', 'inner', 'outer'])
  })
  it('reuses the same DOM element and never redraws paths', () => {
    stage.apply(snaps[0])
    const before = el('b')
    const d = Array.from(before.querySelectorAll('path')).map((p) => p.getAttribute('d'))
    const edgeD = el('ab').querySelector('path')!.getAttribute('d')
    stage.apply(snaps[1])
    stage.apply(snaps[2])
    stage.apply(snaps[0])
    expect(el('b')).toBe(before)
    expect(Array.from(el('b').querySelectorAll('path')).map((p) => p.getAttribute('d'))).toEqual(d)
    expect(el('ab').querySelector('path')!.getAttribute('d')).toBe(edgeD)
  })
  it('state class appears and disappears', () => {
    stage.apply(snaps[0])
    expect(el('b').classList.contains('state-warn')).toBe(false)
    stage.apply(snaps[1])
    expect(el('b').classList.contains('state-warn')).toBe(true)
    stage.apply(snaps[2])
    expect(el('b').classList.contains('state-warn')).toBe(false)
  })
  it('edge is hidden when an endpoint is hidden', () => {
    stage.apply(snaps[1])
    expect(el('ab').classList.contains('is-visible')).toBe(true)
    stage.apply(snaps[2])
    expect(el('b').classList.contains('is-visible')).toBe(false)
    expect(el('ab').classList.contains('is-visible')).toBe(false)
    expect(el('bc').classList.contains('is-visible')).toBe(false)
  })
  it('label overrides change the text and revert', () => {
    stage.apply(snaps[2])
    expect(el('c').querySelector('.node-label')!.textContent).toBe('Renamed')
    expect(el('c').querySelector('title')!.textContent).toBe('Renamed')
    stage.apply(snaps[0])
    expect(el('c').querySelector('.node-label')!.textContent).toBe('C')
  })
  it('tags render as pills above the node and are rebuilt per apply', () => {
    stage.apply(snaps[1])
    const tags = stage.svg.querySelectorAll('.tags .tag')
    expect(tags.length).toBe(2)
    expect(Array.from(tags).map((t) => t.textContent)).toEqual(['cached', 'TTL'])
    expect(tags[0].classList.contains('tone-amber')).toBe(true)
    // "Cluster" wraps the inner zone, so its label sits a zone band higher than a's tag row.
    const r = nodeRect(sc.nodes.a, cellOf(sc))
    for (const t of tags) {
      const pill = t.querySelector('rect')!
      expect(Number(pill.getAttribute('y')) + Number(pill.getAttribute('height'))).toBeLessThanOrEqual(r.y)
    }
    stage.apply(snaps[0])
    expect(stage.svg.querySelectorAll('.tags .tag').length).toBe(0)
  })
  it('keeps an unchanged tag row in place across applies (no re-fade on each packet arrival)', () => {
    stage.apply(snaps[1])
    const row = stage.svg.querySelector('.layer.tags > *')!
    stage.apply({ ...snaps[1], state: { ...snaps[1].state, c: 'done' } })
    expect(stage.svg.querySelector('.layer.tags > *')).toBe(row)
    stage.apply({ ...snaps[1], tags: { a: [{ text: 'changed' }] } })
    const next = stage.svg.querySelector('.layer.tags > *')!
    expect(next).not.toBe(row)
    expect(next.textContent).toBe('changed')
    expect(stage.svg.querySelectorAll('.layer.tags > *')).toHaveLength(1)
  })
  it('tags of a top-row node move below it when they would cover a visible zone label', () => {
    const s: Scene = {
      id: 'tz', title: 'TZ',
      nodes: { a: { type: 'box', at: [0, 0], label: 'A' }, b: { type: 'box', at: [3, 0], label: 'B' } },
      groups: { z: { label: 'Production VPC', nodes: ['a'] } },
      steps: [
        { title: 's0', show: ['a', 'b'], tags: { a: [{ text: 'cached' }], b: [{ text: 'TTL' }] } },
        { title: 's1', show: ['z'] },
      ],
    }
    const st = new Stage(document.createElement('div'), s)
    const ss = resolveSteps(s)
    const cell = cellOf(s)
    const ra = nodeRect(s.nodes.a, cell)
    const rb = nodeRect(s.nodes.b, cell)
    const pillOf = (id: string): Rect => {
      const p = st.svg.querySelector(`.node-tags[data-for="${id}"] rect.pill`)!
      const n = (k: string) => Number(p.getAttribute(k))
      return { x: n('x'), y: n('y'), w: n('width'), h: n('height') }
    }
    const hits = (a: Rect, b: Rect) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h
    // Zone hidden: nothing to avoid, both rows stay above their nodes.
    st.apply(ss[0])
    expect(pillOf('a').y + pillOf('a').h).toBeLessThanOrEqual(ra.y)
    // Zone shown: its label patch + text on the top border would sit under a's tag row.
    st.apply(ss[1])
    const g = st.svg.querySelector('[data-id="z"]')!
    const bg = g.querySelector('rect.group-label-bg')!
    const text = g.querySelector('.group-label')!
    const gy = Number(text.getAttribute('y'))
    const labelRect: Rect = {
      x: Number(bg.getAttribute('x')), y: gy - GROUP_FONT / 2,
      w: Math.max(Number(bg.getAttribute('width')), textWidth(text.textContent!, GROUP_FONT) + 4),
      h: GROUP_FONT,
    }
    const pa = pillOf('a')
    expect(hits(pa, labelRect)).toBe(false)
    expect(pa.y).toBeGreaterThanOrEqual(ra.y + ra.h)
    expect(pa.y + pa.h).toBeLessThanOrEqual(st.bounds.y + st.bounds.h)
    expect(pa.x + pa.w / 2).toBeCloseTo(ra.x + ra.w / 2)
    // b has no zone above it: its tags stay above.
    expect(pillOf('b').y + pillOf('b').h).toBeLessThanOrEqual(rb.y)
    st.destroy()
  })
  it('instant toggles the no-transition class', () => {
    stage.apply(snaps[0], { instant: true })
    expect(stage.svg.classList.contains('is-instant')).toBe(true)
    stage.apply(snaps[1])
    expect(stage.svg.classList.contains('is-instant')).toBe(false)
  })
  it('highlight marks exactly one element', () => {
    stage.highlight('b')
    expect(el('b').classList.contains('is-highlight')).toBe(true)
    stage.highlight('inner')
    expect(el('b').classList.contains('is-highlight')).toBe(false)
    expect(el('inner').classList.contains('is-highlight')).toBe(true)
    stage.highlight(null)
    expect(stage.svg.querySelectorAll('.is-highlight').length).toBe(0)
  })
})

describe('node decorations', () => {
  it('long label wraps to ≤ 2 lines ending with … and <title> has the full text (Review Focus 2)', () => {
    stage.apply(snaps[0])
    const label = el('b').querySelector('.node-label')!
    const lines = Array.from(label.querySelectorAll('tspan')).map((t) => t.textContent!)
    expect(lines.length).toBeGreaterThanOrEqual(1)
    expect(lines.length).toBeLessThanOrEqual(2)
    expect(lines[lines.length - 1].endsWith('…')).toBe(true)
    const maxPx = cellOf(sc) - 8
    for (const l of lines) expect(textWidth(l, LABEL_FONT)).toBeLessThanOrEqual(maxPx)
    expect(el('b').querySelector('title')!.textContent).toBe(`${LONG}\nmonitoring`)
    expect(el('b').querySelector('.node-sublabel')!.textContent).toBe('monitoring')
  })
  it('a sublabel renders inside the node rect, under a one-line label (R10)', () => {
    stage.apply(snaps[0])
    const r = nodeRect(sc.nodes.b, cellOf(sc))
    const sub = el('b').querySelector('.node-sublabel')!
    const subY = Number(sub.getAttribute('y'))
    expect(subY + SUBLABEL_BAND / 2).toBeLessThanOrEqual(r.y + r.h)
    expect(subY - SUBLABEL_BAND / 2).toBeGreaterThanOrEqual(r.y)
    const tspans = el('b').querySelectorAll('.node-label tspan')
    expect(tspans.length).toBe(1)
    expect(Number(tspans[0].getAttribute('y'))).toBeLessThan(subY)
    expect(Number(tspans[0].getAttribute('y')) + LABEL_FONT / 2).toBeLessThanOrEqual(subY - SUBLABEL_BAND / 2 + 1)
  })
  it('a sublabel shrinks the shape area by its band; other nodes keep rect minus label band', () => {
    const r = nodeRect(sc.nodes.b, cellOf(sc))
    expect(shapeBox(sc.nodes.b, r)).toEqual({ w: r.w, h: r.h - LABEL_BAND - SUBLABEL_BAND })
    const ra = nodeRect(sc.nodes.a, cellOf(sc))
    expect(shapeBox(sc.nodes.a, ra)).toEqual({ w: ra.w, h: ra.h - LABEL_BAND })
  })
  it('stack: 3 renders two shadow copies and a ×3 pill', () => {
    const b = el('b')
    expect(b.querySelectorAll('.stack-shadow').length).toBe(2)
    expect(b.querySelector('.stack-count')!.textContent).toBe('×3')
    expect(el('a').querySelector('.stack-count')).toBeNull()
  })
  it('badge renders a corner pill', () => {
    expect(el('a').querySelector('.badge')!.textContent).toBe('v3.0.6')
    expect(el('b').querySelector('.badge')).toBeNull()
  })
  it('text nodes render the label centered in the shape area with a bigger font', () => {
    const t = el('note').querySelector<SVGTextElement>('.node-label')!
    const r = nodeRect(sc.nodes.note, cellOf(sc))
    expect(t.classList.contains('is-text')).toBe(true)
    expect(Number(t.getAttribute('font-size'))).toBeGreaterThan(LABEL_FONT)
    expect(Number(t.getAttribute('x'))).toBe(r.x + r.w / 2)
    expect(Number(t.getAttribute('y'))).toBeLessThan(r.y + r.h - 24)
  })
  it('linked nodes and groups are focusable and activate on click and Enter', () => {
    const got: [string, string | undefined][] = []
    stage.onActivate((id, link) => got.push([id, link]))
    stage.apply(snaps[1])
    const a = el('a')
    expect(a.classList.contains('has-link')).toBe(true)
    expect(a.getAttribute('tabindex')).toBe('0')
    expect(el('b').classList.contains('has-link')).toBe(false)
    expect(el('b').hasAttribute('tabindex')).toBe(false)
    a.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    el('outer').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
    el('outer').dispatchEvent(new KeyboardEvent('keydown', { key: 'x', bubbles: true }))
    expect(got).toEqual([['a', 'other-scene'], ['outer', 'cluster-scene']])
  })
  it('linked groups get a transparent hit rect over their whole bounds, behind the sketch', () => {
    const outer = el('outer')
    const hit = outer.querySelector('rect.group-hit')!
    expect(hit).not.toBeNull()
    expect(hit.getAttribute('fill')).toBe('transparent')
    expect(hit.getAttribute('pointer-events')).toBe('fill')
    const drawn = Array.from(outer.children).filter((c) => c.tagName.toLowerCase() !== 'title')
    expect(drawn[0]).toBe(hit)
    const cell = cellOf(sc)
    const rects: Record<string, Rect> = {}
    for (const [id, n] of Object.entries(sc.nodes)) rects[id] = nodeRect(n, cell)
    const b = groupBounds(sc.groups!, rects).outer
    expect(['x', 'y', 'width', 'height'].map((k) => Number(hit.getAttribute(k)))).toEqual([b.x, b.y, b.w, b.h])
    expect(el('inner').querySelector('.group-hit')).toBeNull()
    const got: string[] = []
    stage.onActivate((id) => got.push(id))
    hit.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    expect(got).toEqual(['outer'])
  })
  it('hidden linked elements are taken out of the tab order', () => {
    stage.apply(snaps[0])
    expect(el('outer').getAttribute('tabindex')).toBe('-1')
    stage.apply(snaps[1])
    expect(el('outer').getAttribute('tabindex')).toBe('0')
  })
})

describe('wrapLabel', () => {
  it('keeps short text on one line', () => {
    expect(wrapLabel('Postgres', 14, 2)).toEqual(['Postgres'])
  })
  it('wraps on spaces greedily', () => {
    expect(wrapLabel('Web server cluster', 10, 2)).toEqual(['Web server', 'cluster'])
  })
  it('truncates overflow on the last line with …', () => {
    const lines = wrapLabel(LONG, 14, 2)
    expect(lines.length).toBe(2)
    expect(lines.every((l) => l.length <= 14)).toBe(true)
    expect(lines[1].endsWith('…')).toBe(true)
  })
  it('breaks an overlong word', () => {
    const lines = wrapLabel('Supercalifragilistic', 8, 2)
    expect(lines.every((l) => l.length <= 8)).toBe(true)
    expect(lines[1].endsWith('…')).toBe(true)
  })
  it('handles Cyrillic', () => {
    expect(wrapLabel('Сервер БД', 14, 2)).toEqual(['Сервер БД'])
  })
  it('measures with the function it is given', () => {
    const px = (s: string) => textWidth(s, 14)
    // Narrow letters: more of them fit into the same room than wide ones.
    expect(wrapLabel('illicit little lilt', 100, 1, px)).toEqual(['illicit little lilt'])
    const wide = wrapLabel('WWWW MMMM WWWW', 100, 1, px)
    expect(wide[0].endsWith('…')).toBe(true)
    expect(px(wide[0])).toBeLessThanOrEqual(100)
    expect(wrapLabel('WWWW MMMM WWWW', 100, 3, px).every((l) => px(l) <= 100)).toBe(true)
  })
  it('keeps as much of a cut line as fits, however long the text is', () => {
    const px = (s: string) => textWidth(s, 14)
    // Every start of a single line, longest first: what the cut must agree with.
    const slow = (text: string, max: number, width: (s: string) => number) => {
      const tail = [...text.trim().split(/\s+/).join(' ')]
      for (let keep = tail.length - 1; keep > 1; keep--) {
        const line = `${tail.slice(0, keep).join('').trimEnd()}…`
        if (width(line) <= Math.max(max, width('MM'))) return line
      }
      return `${tail[0]}…`
    }
    for (const text of [LONG, 'one two three four five six seven', 'aaa  bbb ccc-ddd-eee fff', 'Сервер баз данных и очередь сообщений']) {
      for (const max of [20, 40, 61, 100, 132]) {
        const got = wrapLabel(text, max, 1, px)
        expect(got[0], `${text} in ${max}`).toBe(slow(text, max, px))
      }
    }
    const page = 'word '.repeat(20_000)
    const start = performance.now()
    const cut = wrapLabel(page, 132, 2, px)
    expect(performance.now() - start).toBeLessThan(1500)
    expect(cut).toEqual(['word word word', 'word word word…'])
    // Characters without width do not fill a line, so they must not be measured again for each one added.
    const hollow = performance.now()
    expect(wrapLabel(`a${'\u200b'.repeat(40_000)}b`, 132, 2, px)).toHaveLength(1)
    expect(performance.now() - hollow).toBeLessThan(1500)
  })
  it('never splits a letter from its marks or a joined emoji', () => {
    const family = '\u{1F469}\u200D\u{1F4BB}'
    const lines = wrapLabel(`${family}${family}${family}${family}${family}${family}`, 3, 1)
    expect(lines[0].endsWith('…')).toBe(true)
    expect(lines[0].slice(0, -1).split(family).join('')).toBe('')
    const marks = wrapLabel('e\u0301e\u0301e\u0301e\u0301e\u0301e\u0301', 4, 1)
    expect(marks[0]).toMatch(/^(e\u0301)+…$/)
  })
})

describe('isCut', () => {
  it('compares what is drawn with the text, whatever either ends with', () => {
    expect(isCut(['Web server', 'cluster'], 'Web server cluster')).toBe(false)
    expect(isCut(['Supercal-', 'ifragilistic'], ' Supercal-ifragilistic ')).toBe(false)
    expect(isCut(['wait…'], 'wait…')).toBe(false)
    expect(isCut(['Web serv…'], 'Web server cluster')).toBe(true)
    expect(isCut(['again an…'], 'again and again…')).toBe(true)
  })
})

describe('textWidth', () => {
  it('adds up the glyph advances of Inter', () => {
    expect(textWidth('', 14)).toBe(0)
    expect(textWidth('i', 100)).toBeLessThan(textWidth('m', 100))
    expect(textWidth('ab', 10) * 2).toBeCloseTo(textWidth('ab', 20))
    // Far from the old guess of 0.62 em a letter, which made this 113 px.
    expect(textWidth('Load balancer', 14)).toBeGreaterThan(80)
    expect(textWidth('Load balancer', 14)).toBeLessThan(100)
  })
  it('knows Cyrillic and Latin with accents, and guesses safely for what it does not know', () => {
    expect(textWidth('Ж', 1000)).toBeGreaterThan(textWidth('г', 1000) * 1.5)
    expect(textWidth('ř', 1000)).toBeLessThan(500)
    expect(textWidth('\u4e2d', 1000)).toBeGreaterThanOrEqual(1000)
    expect(textWidth('\u0e01', 1000)).toBeGreaterThanOrEqual(LABEL_CHAR_W * 1000)
  })
  it('knows every script the app loads Inter for, and gives marks and joiners no width', () => {
    // Greek capitals are wide: the old guess of 0.62 em a letter ran a fifth short of them.
    expect(textWidth('ΩΜΕΓΑ', 1000)).toBeGreaterThan(5 * 700)
    expect(textWidth('ệ', 1000)).toBeLessThan(620)
    expect(textWidth('e\u0301', 1000)).toBe(textWidth('e', 1000))
    expect(textWidth('a\u00adb\u200db\ufe0f', 1000)).toBe(textWidth('abb', 1000))
    // The dot below has an advance in the font file; on a letter it takes no room.
    expect(textWidth('e\u0323', 1000)).toBe(textWidth('e', 1000))
  })
  it('takes its widths from the font files', () => {
    const table = new Map<number, number>()
    for (const [start, widths] of GLYPH_RUNS) widths.forEach((w, i) => table.set(start + i, w))
    expect(table.size).toBeGreaterThan(1500)
    // A few advances of Inter 400, in 1/1000 em.
    expect([' ', 'i', 'm', 'W', 'Ж', 'Ω'].map((ch) => table.get(ch.codePointAt(0)!))).toEqual([281, 242, 876, 985, 960, 770])
    // What Inter does not have is not in the table: the browser draws it in another font.
    expect(table.has(0x2192)).toBe(false)
    expect(table.has(0x2024)).toBe(false)
  })
})

describe('route', () => {
  it('concatenates edge points and reverses a reversed hop', () => {
    const cell = cellOf(sc)
    const rects: Record<string, Rect> = {}
    for (const [id, n] of Object.entries(sc.nodes)) rects[id] = nodeRect(n, cell)
    const ab = edgePoints(sc.edges!.ab, rects, cell)
    const bc = edgePoints(sc.edges!.bc, rects, cell)
    expect(stage.route([{ edgeId: 'ab', reversed: true }])).toEqual([...ab].reverse())
    expect(stage.route([{ edgeId: 'ab', reversed: false }, { edgeId: 'bc', reversed: false }])).toEqual([...ab, ...bc])
    expect(stage.route([{ edgeId: 'bc', reversed: true }, { edgeId: 'ab', reversed: true }]))
      .toEqual([...[...bc].reverse(), ...[...ab].reverse()])
  })
  it('drops duplicate joint points', () => {
    const s: Scene = {
      id: 'j', title: 'J',
      nodes: { a: { type: 'box', at: [0, 0] }, b: { type: 'box', at: [1, 0] }, c: { type: 'box', at: [2, 0] } },
      edges: { x: { from: 'a', to: 'b', toSide: 'top' }, y: { from: 'b', to: 'c', fromSide: 'top' } },
      steps: [{ title: 's' }],
    }
    const st = new Stage(document.createElement('div'), s)
    const pts = st.route([{ edgeId: 'x', reversed: false }, { edgeId: 'y', reversed: false }])
    expect(pts.length).toBe(3)
    st.destroy()
  })
})

describe('destroy', () => {
  it('removes the svg from the host', () => {
    stage.destroy()
    expect(host.querySelector('svg')).toBeNull()
  })
})

describe('app.css', () => {
  const css = readFileSync(resolve(__dirname, '../../src/styles/app.css'), 'utf8')
  it.each(NODE_STATES)('has a rule for .state-%s', (state) => {
    expect(css).toMatch(new RegExp(`\\.state-${state}[\\s.,:{\\[]`))
  })
  it('defines visibility, instant, highlight, edge style and weight classes', () => {
    for (const cls of ['is-visible', 'is-instant', 'is-highlight', 'edge-dashed', 'edge-dotted', 'w-1', 'w-2', 'w-3', 'has-link']) {
      expect(css).toContain(`.${cls}`)
    }
    expect(css).toMatch(/prefers-reduced-motion/)
  })
  it('hidden linked groups take no pointer events through their hit rect', () => {
    expect(css).toMatch(/\.group:not\(\.is-visible\)\s*>\s*\.group-hit\s*\{[^}]*pointer-events:\s*none/)
  })
  it('uses no literal colors', () => {
    expect(css).not.toMatch(/#[0-9a-f]{3,8}\b|rgba?\(|hsla?\(/i)
  })
  it('ui.css (page chrome) uses no literal colors either', () => {
    const ui = readFileSync(resolve(__dirname, '../../src/styles/ui.css'), 'utf8')
    expect(ui).not.toMatch(/#[0-9a-f]{3,8}\b|rgba?\(|hsla?\(/i)
  })
})
