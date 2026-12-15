// @vitest-environment happy-dom
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { hashSeed } from '../../src/render/seed'
import { Sketch } from '../../src/render/sketch'
import { FLOW_KINDS, NODE_STATES } from '../../src/render/flowKinds'
import { NODE_STATE_VALUES } from '../../src/model/validate'
import type { Tone } from '../../src/model/types'

const SVGNS = 'http://www.w3.org/2000/svg'
const newG = (): SVGGElement => {
  const svg = document.createElementNS(SVGNS, 'svg')
  const g = document.createElementNS(SVGNS, 'g')
  svg.appendChild(g)
  document.body.appendChild(svg)
  return g
}
const paths = (g: SVGGElement) => Array.from(g.querySelectorAll('path'))

describe('hashSeed', () => {
  it('is stable, discriminating and in 1..2^31-1', () => {
    expect(hashSeed('a')).toBe(hashSeed('a'))
    expect(hashSeed('a')).not.toBe(hashSeed('b'))
    for (const s of ['', 'a', 'b', 'db:0', 'Сервер БД', 'Žádost', 'x'.repeat(500)]) {
      const v = hashSeed(s)
      expect(Number.isInteger(v)).toBe(true)
      expect(v).toBeGreaterThanOrEqual(1)
      expect(v).toBeLessThanOrEqual(2 ** 31 - 1)
    }
  })
  it('is FNV-1a 32-bit', () => {
    // FNV-1a('a') = 0xe40c292c; reduced into 1..2^31-1
    expect(hashSeed('a')).toBe((0xe40c292c % 0x7fffffff) + 1)
  })
})

describe('Sketch', () => {
  it('same seedKey draws identical output', () => {
    const a = newG(), b = newG()
    new Sketch(a, 'db').cylinder(0, 0, 80, 60, { fill: 'solid' })
    new Sketch(b, 'db').cylinder(0, 0, 80, 60, { fill: 'solid' })
    expect(a.innerHTML.length).toBeGreaterThan(0)
    expect(a.innerHTML).toBe(b.innerHTML)
  })
  it('different seedKey draws different strokes', () => {
    const a = newG(), b = newG()
    new Sketch(a, 'db').cylinder(0, 0, 80, 60)
    new Sketch(b, 'cache').cylinder(0, 0, 80, 60)
    expect(a.innerHTML).not.toBe(b.innerHTML)
  })
  it('successive calls use different seeds', () => {
    const g = newG()
    const s = new Sketch(g, 'k')
    s.rect(0, 0, 50, 50)
    s.rect(0, 0, 50, 50)
    const [p1, p2] = paths(g)
    expect(p1.getAttribute('d')).not.toBe(p2.getAttribute('d'))
  })
  it('emits classes instead of inline colors', () => {
    const g = newG()
    const s = new Sketch(g, 'k')
    s.rect(0, 0, 50, 40, { fill: 'solid', tone: 'blue' })
    s.circle(20, 20, 30, { fill: 'hachure', tone: 'red' })
    s.cylinder(0, 0, 80, 60, { fill: 'solid' })
    s.line(0, 0, 10, 10, { dashed: true })
    const ps = paths(g)
    expect(ps.length).toBeGreaterThan(4)
    for (const p of ps) {
      expect(p.hasAttribute('stroke')).toBe(false)
      expect(p.hasAttribute('fill')).toBe(false)
      expect(p.getAttribute('style')).toBeNull()
      expect(p.classList.contains('sk-stroke') || p.classList.contains('sk-fill')).toBe(true)
      expect([...p.classList].some((c) => c.startsWith('tone-'))).toBe(true)
    }
    expect(g.innerHTML).not.toMatch(/\s(stroke|fill)="/)
    expect(ps.some((p) => p.classList.contains('sk-stroke'))).toBe(true)
    expect(g.querySelector('.sk-fill.sk-solid.tone-blue')).not.toBeNull()
    expect(g.querySelector('.sk-fill.sk-hachure.tone-red')).not.toBeNull()
    expect(g.querySelector('.sk-stroke.tone-neutral')).not.toBeNull()
    expect(g.querySelector('.sk-stroke.sk-dashed')).not.toBeNull()
  })
  it('fill none emits outline paths only; weight scales stroke width', () => {
    const g = newG()
    new Sketch(g, 'k').rect(0, 0, 50, 40, { weight: 2 })
    const ps = paths(g)
    expect(ps.length).toBeGreaterThan(0)
    expect(ps.every((p) => p.classList.contains('sk-stroke'))).toBe(true)
    expect(ps[0].getAttribute('stroke-width')).toBe('3.2')
  })
  it('hachure fill is deterministic for the same seedKey', () => {
    const a = newG(), b = newG()
    new Sketch(a, 'h').rect(0, 0, 60, 40, { fill: 'hachure', tone: 'teal' })
    new Sketch(b, 'h').rect(0, 0, 60, 40, { fill: 'hachure', tone: 'teal' })
    expect(a.querySelector('.sk-hachure')).not.toBeNull()
    expect(a.innerHTML).toBe(b.innerHTML)
  })
  it('default paint applies to every call unless overridden', () => {
    const g = newG()
    const s = new Sketch(g, 'k', { fill: 'solid', tone: 'blue' })
    s.rect(0, 0, 40, 30)
    expect(g.querySelector('.sk-fill.sk-solid.tone-blue')).not.toBeNull()
    const before = g.querySelectorAll('.sk-fill').length
    s.rect(0, 0, 40, 30, { fill: 'none' })
    expect(g.querySelectorAll('.sk-fill').length).toBe(before)
    s.circle(10, 10, 10, { tone: 'red' })
    expect(g.querySelector('.sk-fill.sk-solid.tone-red')).not.toBeNull()
  })
  it('no default paint means unfilled', () => {
    const g = newG()
    new Sketch(g, 'k').rect(0, 0, 40, 30)
    expect(g.querySelector('.sk-fill')).toBeNull()
  })
  it('ink fill is a class, not an inline color', () => {
    const g = newG()
    new Sketch(g, 'k').circle(10, 10, 8, { fill: 'ink', tone: 'green' })
    const ink = g.querySelector('.sk-fill.sk-ink.tone-green')
    expect(ink).not.toBeNull()
    expect(ink!.classList.contains('sk-solid')).toBe(false)
    expect(g.innerHTML).not.toMatch(/\s(stroke|fill|style)="/)
  })
  it('arrow draws a shaft and heads, deterministically', () => {
    const a = newG(), b = newG()
    new Sketch(a, 'arr').arrow(0, 0, 80, 20)
    new Sketch(b, 'arr').arrow(0, 0, 80, 20)
    expect(a.querySelectorAll('.sk-stroke').length).toBeGreaterThanOrEqual(2)
    expect(a.innerHTML).toBe(b.innerHTML)
    const one = a.querySelectorAll('.sk-stroke').length
    const c = newG()
    new Sketch(c, 'arr').arrow(0, 0, 80, 20, { head: 'both', fill: 'solid' })
    expect(c.querySelectorAll('.sk-stroke').length).toBeGreaterThan(one)
    expect(c.querySelector('.sk-fill')).toBeNull()
  })
  it('sub() draws on the same <g> without shifting the parent strokes', () => {
    const a = newG(), b = newG()
    new Sketch(a, 'n').rect(0, 0, 50, 40)
    const s = new Sketch(b, 'n', { fill: 'solid' })
    const badge = s.sub('badge')
    badge.circle(45, 5, 12)
    s.rect(0, 0, 50, 40, { fill: 'none' })
    const base = (g: SVGGElement) => [...g.querySelectorAll('path')].at(-1)!.getAttribute('d')
    expect(base(b)).toBe(base(a))
    expect(b.querySelector('.sk-fill.sk-solid')).not.toBeNull() // sub inherits the default paint
    const c = newG()
    new Sketch(c, 'n/badge').circle(45, 5, 12, { fill: 'solid' })
    expect(c.innerHTML).toBe(b.innerHTML.slice(0, c.innerHTML.length))
  })
  it('every shape primitive draws at least one tagged path', () => {
    const draws: Record<string, (s: Sketch) => void> = {
      rect: (s) => s.rect(0, 0, 40, 30),
      roundRect: (s) => s.roundRect(0, 0, 40, 30, 6),
      circle: (s) => s.circle(20, 20, 30),
      ellipse: (s) => s.ellipse(20, 20, 40, 20),
      line: (s) => s.line(0, 0, 40, 30),
      polyline: (s) => s.polyline([{ x: 0, y: 0 }, { x: 20, y: 10 }, { x: 40, y: 0 }]),
      polygon: (s) => s.polygon([{ x: 0, y: 0 }, { x: 40, y: 0 }, { x: 20, y: 30 }]),
      path: (s) => s.path('M0 0 L40 0 L20 30 Z'),
      cylinder: (s) => s.cylinder(0, 0, 40, 50),
      cloud: (s) => s.cloud(0, 0, 80, 50),
      person: (s) => s.person(0, 0, 40, 60),
      doc: (s) => s.doc(0, 0, 40, 50),
      hexagon: (s) => s.hexagon(0, 0, 50, 40),
      shield: (s) => s.shield(0, 0, 40, 50),
      gear: (s) => s.gear(30, 30, 25),
      lock: (s) => s.lock(0, 0, 40, 50),
      key: (s) => s.key(0, 0, 60, 24),
      cards: (s) => s.cards(0, 0, 60, 40, 3),
      terminal: (s) => s.terminal(0, 0, 80, 50),
      arrow: (s) => s.arrow(0, 0, 40, 30),
    }
    for (const [name, draw] of Object.entries(draws)) {
      const g = newG()
      draw(new Sketch(g, name))
      const ps = paths(g)
      expect(ps.length, name).toBeGreaterThan(0)
      for (const p of ps) {
        expect(p.getAttribute('d'), name).toMatch(/^M/)
        expect(p.classList.contains('sk-stroke') || p.classList.contains('sk-fill'), name).toBe(true)
      }
    }
  })
  it('text uses the label font class and textContent', () => {
    const g = newG()
    const t = new Sketch(g, 'k').text(10, 20, 'Сервер <БД>', { tone: 'green', size: 20, anchor: 'start' })
    expect(t.tagName.toLowerCase()).toBe('text')
    expect(t.parentNode).toBe(g)
    expect(t.textContent).toBe('Сервер <БД>')
    expect(t.classList.contains('sk-label')).toBe(true)
    expect(t.classList.contains('tone-green')).toBe(true)
    expect(t.getAttribute('x')).toBe('10')
    expect(t.getAttribute('y')).toBe('20')
    expect(t.getAttribute('font-size')).toBe('20')
    expect(t.getAttribute('text-anchor')).toBe('start')
    expect(t.hasAttribute('fill')).toBe(false)
  })
})

describe('flow kinds and states', () => {
  it('NODE_STATES is the validator list', () => {
    expect(NODE_STATES).toBe(NODE_STATE_VALUES)
  })
  it('every flow kind has a distinct css var', () => {
    const vars = Object.values(FLOW_KINDS).map((k) => k.cssVar)
    expect(vars.length).toBe(19)
    expect(new Set(vars).size).toBe(vars.length)
    for (const [kind, k] of Object.entries(FLOW_KINDS)) expect(k.cssVar).toBe(`--flow-${kind}`)
  })
})

describe('theme.css', () => {
  // read from disk: vitest stubs CSS imports (even ?raw) to empty strings
  const css = readFileSync(resolve(process.cwd(), 'src/styles/theme.css'), 'utf8')
  const block = (selector: string): string => {
    const i = css.indexOf(selector + ' {')
    expect(i, selector).toBeGreaterThanOrEqual(0)
    return css.slice(i, css.indexOf('}', i))
  }
  const tones: Tone[] = ['neutral', 'blue', 'green', 'amber', 'red', 'violet', 'teal', 'orange']
  it('defines every color token for light and dark', () => {
    for (const b of [block(':root'), block('[data-theme=dark]')]) {
      for (const v of ['--ink', '--paper', ...tones.flatMap((t) => [`--${t}-fill`, `--${t}-ink`])]) {
        expect(b).toContain(`${v}:`)
      }
    }
  })
  it('defines every flow var and tone class', () => {
    for (const k of Object.values(FLOW_KINDS)) expect(css).toContain(`${k.cssVar}:`)
    for (const t of tones) expect(css).toContain(`.tone-${t}`)
    expect(css).toMatch(/\.sk-fill\.sk-ink\s*\{[^}]*fill:\s*var\(--tone-ink/)
    expect(css).toMatch(/\.sk-label\s*\{[^}]*font-family:\s*'Inter', system-ui, sans-serif/)
  })
})
