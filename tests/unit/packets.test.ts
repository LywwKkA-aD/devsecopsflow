// @vitest-environment happy-dom
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { SEQUENCE_PAUSE } from '../../src/model/timeline'
import type { FlowKind, Hop, ResolvedFlow, Tone } from '../../src/model/types'
import { FLOW_KINDS } from '../../src/render/flowKinds'
import type { Point } from '../../src/render/geometry'
import { MARKER_SLOTS, MAX_PACKETS_PER_FLOW, PACKET_SPEED, PacketPlayer } from '../../src/render/packets'

const SVGNS = 'http://www.w3.org/2000/svg'

/** Fake routes: edge `e` is a 240 px horizontal line, `v` a 240 px vertical one, `x` is empty. */
const ROUTES: Record<string, Point[]> = {
  e: [{ x: 0, y: 0 }, { x: 240, y: 0 }],
  v: [{ x: 0, y: 0 }, { x: 0, y: 240 }],
  x: [],
}
const route = (hops: Hop[]): Point[] => (ROUTES[hops[0]?.edgeId ?? 'x'] ?? []).map((p) => ({ ...p }))

const flow = (id: string, o: Partial<ResolvedFlow> = {}): ResolvedFlow => ({
  id,
  hops: [{ edgeId: 'e', reversed: false }],
  kind: 'req',
  bounce: false,
  loop: false,
  rate: 1,
  count: 1,
  delay: 0,
  ...o,
})

let layer: SVGGElement
const packets = () => [...layer.querySelectorAll<SVGGElement>('.packet')]
const packetsOf = (id: string) => packets().filter((p) => p.dataset.flow === id)
const pos = (el: Element): Point => {
  const m = /translate\(\s*([-\d.e]+)[ ,]+([-\d.e]+)\s*\)/.exec(el.getAttribute('transform') ?? '')
  if (!m) throw new Error(`no translate on ${el.outerHTML}`)
  return { x: Number(m[1]), y: Number(m[2]) }
}

beforeEach(() => {
  document.body.innerHTML = ''
  const svg = document.createElementNS(SVGNS, 'svg')
  layer = svg.appendChild(document.createElementNS(SVGNS, 'g'))
  document.body.appendChild(svg)
})

describe('PacketPlayer', () => {
  it('moves a packet at PACKET_SPEED and fires onArrive once on arrival', () => {
    expect(PACKET_SPEED).toBe(240)
    const p = new PacketPlayer(layer, route)
    const onArrive = vi.fn()
    const f = flow('a')
    p.play([f], { onArrive })
    // 0.5 s and then 0.6 s more, in steps under the 0.25 s dt clamp
    p.tick(0.25)
    p.tick(0.25)
    expect(packets()).toHaveLength(1)
    expect(pos(packets()[0]).x).toBeCloseTo(120)
    expect(pos(packets()[0]).y).toBeCloseTo(0)
    expect(onArrive).not.toHaveBeenCalled()
    p.tick(0.25)
    p.tick(0.25)
    p.tick(0.1)
    expect(onArrive).toHaveBeenCalledTimes(1)
    expect(onArrive).toHaveBeenCalledWith(f)
    p.tick(0.2)
    p.tick(0.2)
    expect(onArrive).toHaveBeenCalledTimes(1)
    expect(packets()).toHaveLength(0)
  })

  it('exposes the timeline built from route length / PACKET_SPEED', () => {
    const p = new PacketPlayer(layer, route)
    expect(p.timeline).toBeNull()
    p.play([flow('a'), flow('b', { after: 'a', delay: 0.5 })])
    expect(p.timeline).toEqual({ start: { a: 0, b: 1.5 }, arrive: { a: 1, b: 2.5 }, end: 2.5 })
  })

  it('starts the second flow of a sequence only after the first arrives', () => {
    const p = new PacketPlayer(layer, route)
    const onArrive = vi.fn()
    const a = flow('a', { seqIndex: 1 })
    const b = flow('b', { seqIndex: 2, after: 'a', hops: [{ edgeId: 'v', reversed: false }] })
    p.play([a, b], { onArrive })
    p.tick(0.25)
    p.tick(0.25)
    expect(packetsOf('a')).toHaveLength(1)
    expect(packetsOf('b')).toHaveLength(0)
    p.tick(0.2)
    p.tick(0.2) // t = 0.9
    expect(packetsOf('b')).toHaveLength(0)
    p.tick(0.2) // t = 1.1
    expect(onArrive.mock.calls.map((c) => c[0].id)).toEqual(['a'])
    expect(packetsOf('b')).toHaveLength(1)
    expect(pos(packetsOf('b')[0]).y).toBeCloseTo(24)
    for (let i = 0; i < 4; i++) p.tick(0.25) // t = 2.1
    expect(onArrive.mock.calls.map((c) => c[0].id)).toEqual(['a', 'b'])
  })

  it('play(B) right after play(A) leaves only B packets and A never arrives (Review Focus 4)', () => {
    const p = new PacketPlayer(layer, route)
    const arriveA = vi.fn()
    const endA = vi.fn()
    const arriveB = vi.fn()
    p.play([flow('a1'), flow('a2', { kind: 'blocked' })], { onArrive: arriveA, onEnd: endA, repeat: true })
    p.tick(0.25)
    p.tick(0.25)
    expect(packetsOf('a1')).toHaveLength(1)
    p.play([flow('b', { hops: [{ edgeId: 'v', reversed: false }] })], { onArrive: arriveB })
    expect(packetsOf('a1')).toHaveLength(0)
    expect(packetsOf('a2')).toHaveLength(0)
    for (let i = 0; i < 12; i++) p.tick(0.25)
    expect(arriveA).not.toHaveBeenCalled()
    expect(endA).not.toHaveBeenCalled()
    expect(arriveB).toHaveBeenCalledTimes(1)
    expect(layer.querySelectorAll('.packet-cross')).toHaveLength(0)
    expect(packets().every((el) => el.dataset.flow === 'b')).toBe(true)
  })

  it('ignores the rest of a tick once a callback starts a new play()', () => {
    const p = new PacketPlayer(layer, route)
    const stale = vi.fn()
    const next = flow('n', { delay: 5 })
    p.play([flow('a'), flow('b')], {
      onArrive: (f) => {
        stale(f.id)
        p.play([next])
      },
    })
    p.tick(0.25)
    p.tick(0.25)
    p.tick(0.25)
    p.tick(0.25)
    p.tick(0.01)
    expect(stale.mock.calls).toEqual([['a']])
    expect(p.timeline?.start).toEqual({ n: 5 })
    expect(packets()).toHaveLength(0)
  })

  it('draws static numbered markers and no packets when reducedMotion (Review Focus 5)', () => {
    const p = new PacketPlayer(layer, route, { reducedMotion: true })
    const onArrive = vi.fn()
    const onEnd = vi.fn()
    const a = flow('a', { seqIndex: 1 })
    const b = flow('b', { seqIndex: 2, after: 'a', hops: [{ edgeId: 'v', reversed: false }] })
    p.play([a, b], { onArrive, onEnd, repeat: true })
    expect(packets()).toHaveLength(0)
    const markers = [...layer.querySelectorAll('.seq-marker')]
    expect(markers).toHaveLength(2)
    expect(markers.map((m) => m.querySelector('text')?.textContent)).toEqual(['1', '2'])
    // Off the midpoint, where the edge label sits.
    expect(MARKER_SLOTS[0]).toBe(0.3)
    expect(pos(markers[0])).toEqual({ x: 72, y: 0 })
    expect(pos(markers[1])).toEqual({ x: 0, y: 72 })
    expect(onArrive.mock.calls.map((c) => c[0].id)).toEqual(['a', 'b'])
    expect(onEnd).toHaveBeenCalledTimes(1)
    for (let i = 0; i < 20; i++) p.tick(0.25)
    expect(packets()).toHaveLength(0)
    expect(onArrive).toHaveBeenCalledTimes(2)
    expect(onEnd).toHaveBeenCalledTimes(1)
  })

  it('reducedMotion: flows on the same edge get their own marker slots, in sequence order', () => {
    const twoWay = (hops: Hop[]) => (hops[0].reversed ? route(hops).reverse() : route(hops))
    const p = new PacketPlayer(layer, twoWay, { reducedMotion: true })
    const back = [{ edgeId: 'e', reversed: true }]
    p.play([
      flow('s1', { seqIndex: 1 }),
      flow('s2', { seqIndex: 2, after: 's1', hops: back }),
      flow('s3', { seqIndex: 3, after: 's2' }),
    ])
    const xs = [...layer.querySelectorAll<SVGGElement>('.seq-marker')].map((m) => [m.dataset.flow, Math.round(pos(m).x)])
    // Slots 0.3, 0.7, 0.18 of the edge itself: the reply s2 runs back but still sits at 0.7.
    expect(xs).toEqual([['s1', 72], ['s2', 168], ['s3', 43]])
  })

  it('reducedMotion: a flow without seqIndex gets an arrow only; no onEnd without a timeline end', () => {
    const p = new PacketPlayer(layer, route, { reducedMotion: true })
    const onEnd = vi.fn()
    p.play([flow('a', { loop: true, count: null })], { onEnd })
    const markers = layer.querySelectorAll('.seq-marker')
    expect(markers).toHaveLength(1)
    expect(markers[0].querySelector('text')).toBeNull()
    expect(markers[0].querySelector('.seq-arrow')).not.toBeNull()
    expect(onEnd).not.toHaveBeenCalled()
  })

  it('reducedMotion: a blocked flow also shows the cross at its target; markers carry the kind class', () => {
    const p = new PacketPlayer(layer, route, { reducedMotion: true })
    p.play([flow('no', { kind: 'blocked', loop: true, count: null }), flow('ok', { kind: 'deploy', hops: [{ edgeId: 'v', reversed: false }] })])
    const crosses = [...layer.querySelectorAll('.packet-cross')]
    expect(crosses).toHaveLength(1)
    expect(pos(crosses[0])).toEqual({ x: 240, y: 0 })
    const markers = [...layer.querySelectorAll<SVGGElement>('.seq-marker')]
    expect(markers.map((m) => [m.dataset.flow, m.classList.contains(`kind-${m.dataset.flow === 'no' ? 'blocked' : 'deploy'}`)]))
      .toEqual([['no', true], ['ok', true]])
  })

  it('a blocked packet stops at the last node with a cross mark', () => {
    const p = new PacketPlayer(layer, route)
    p.play([flow('a', { kind: 'blocked' })])
    for (let i = 0; i < 4; i++) p.tick(0.25)
    p.tick(0.1)
    const crosses = layer.querySelectorAll('.packet-cross')
    expect(crosses).toHaveLength(1)
    expect(pos(crosses[0])).toEqual({ x: 240, y: 0 })
    for (let i = 0; i < 8; i++) p.tick(0.25)
    expect(packetsOf('a')).toHaveLength(1)
    expect(pos(packetsOf('a')[0]).x).toBeCloseTo(240)
    expect(layer.querySelectorAll('.packet-cross')).toHaveLength(1)
  })

  it('a parked blocked packet hides its label (the cross stays)', () => {
    const p = new PacketPlayer(layer, route)
    p.play([flow('a', { kind: 'blocked', label: 'denied' })])
    p.tick(0.25)
    expect(packetsOf('a')[0].querySelector('.packet-label')?.textContent).toBe('denied')
    for (let i = 0; i < 4; i++) p.tick(0.25)
    const [parked] = packetsOf('a')
    expect(pos(parked).x).toBeCloseTo(240)
    expect(parked.querySelector('.packet-label')).toBeNull()
    expect(layer.querySelectorAll('.packet-cross')).toHaveLength(1)
  })

  it('names the ping kind for handshakes in the legend', () => {
    expect(FLOW_KINDS.ping.label).toBe('Ping / handshake')
  })

  it('fires onEnd at timeline.end, once without repeat', () => {
    const p = new PacketPlayer(layer, route)
    const onEnd = vi.fn()
    p.play([flow('a'), flow('b', { after: 'a' })], { onEnd })
    expect(p.timeline?.end).toBe(2)
    for (let i = 0; i < 7; i++) p.tick(0.25) // 1.75
    expect(onEnd).not.toHaveBeenCalled()
    p.tick(0.25) // 2.0
    expect(onEnd).toHaveBeenCalledTimes(1)
    for (let i = 0; i < 20; i++) p.tick(0.25)
    expect(onEnd).toHaveBeenCalledTimes(1)
  })

  it('never fires onEnd when only looping flows run', () => {
    const p = new PacketPlayer(layer, route)
    const onEnd = vi.fn()
    p.play([flow('a', { loop: true, count: null })], { onEnd })
    expect(p.timeline?.end).toBeNull()
    for (let i = 0; i < 40; i++) p.tick(0.25)
    expect(onEnd).not.toHaveBeenCalled()
  })

  it('with repeat, restarts the schedule SEQUENCE_PAUSE after the end and fires onArrive again', () => {
    const p = new PacketPlayer(layer, route)
    const onArrive = vi.fn()
    const onEnd = vi.fn()
    p.play([flow('a', { kind: 'blocked' })], { onArrive, onEnd, repeat: true })
    for (let i = 0; i < 4; i++) p.tick(0.25) // 1.0 = end
    expect(onEnd).toHaveBeenCalledTimes(1)
    expect(onArrive).toHaveBeenCalledTimes(1)
    expect(layer.querySelectorAll('.packet-cross')).toHaveLength(1)
    expect(SEQUENCE_PAUSE).toBe(1.2)
    for (let i = 0; i < 5; i++) p.tick(0.2) // ≈ 2.0, still pausing
    expect(layer.querySelectorAll('.packet-cross')).toHaveLength(1)
    p.tick(0.25) // 2.25 ≥ end + pause: cleared, schedule re-run (0.05 s in)
    expect(layer.querySelectorAll('.packet-cross')).toHaveLength(0)
    expect(packetsOf('a')).toHaveLength(1)
    expect(pos(packetsOf('a')[0]).x).toBeCloseTo(12)
    for (let i = 0; i < 4; i++) p.tick(0.25)
    expect(onArrive).toHaveBeenCalledTimes(2)
    expect(onEnd).toHaveBeenCalledTimes(2)
  })

  it('with repeat, fires onRestart each time the schedule re-runs (not on the first play)', () => {
    const p = new PacketPlayer(layer, route)
    const calls: string[] = []
    p.play([flow('a')], { onArrive: () => calls.push('arrive'), onRestart: () => calls.push('restart'), repeat: true })
    for (let i = 0; i < 4; i++) p.tick(0.25) // end at 1.0
    expect(calls).toEqual(['arrive'])
    for (let i = 0; i < 6; i++) p.tick(0.25) // 2.5 ≥ end + pause
    expect(calls).toEqual(['arrive', 'restart'])
    for (let i = 0; i < 4; i++) p.tick(0.25)
    expect(calls).toEqual(['arrive', 'restart', 'arrive'])
  })

  it('a repeat restart re-runs the finite flows only; endless ones keep flowing', () => {
    const p = new PacketPlayer(layer, route)
    const arrived: string[] = []
    p.play([flow('a'), flow('loop', { loop: true, count: null, rate: 2, hops: [{ edgeId: 'v', reversed: false }] })], {
      onArrive: (f) => arrived.push(f.id), repeat: true,
    })
    for (let i = 0; i < 8; i++) p.tick(0.25) // 2.0: end 1.0, restart due at 2.2
    const before = packetsOf('loop')
    expect(before.length).toBeGreaterThan(0)
    p.tick(0.25) // 2.25: restart
    expect(packetsOf('a')).toHaveLength(1) // re-sent from the start
    expect(before.some((el) => el.isConnected)).toBe(true)
    for (let i = 0; i < 6; i++) p.tick(0.25)
    expect(arrived).toEqual(['a', 'loop', 'a'])
  })

  it('emits a looping flow every 1/rate s, capped at MAX_PACKETS_PER_FLOW', () => {
    expect(MAX_PACKETS_PER_FLOW).toBe(12)
    const p = new PacketPlayer(layer, route)
    const onArrive = vi.fn()
    p.play([flow('a', { loop: true, count: null, rate: 2 })], { onArrive })
    p.tick(0.25)
    expect(packets()).toHaveLength(1)
    p.tick(0.25)
    expect(packets()).toHaveLength(2) // second at 0.5
    p.tick(0.25)
    p.tick(0.25) // t = 1.0: first arrived and removed, third born
    expect(packets()).toHaveLength(2)
    for (let i = 0; i < 20; i++) p.tick(0.25)
    expect(onArrive).toHaveBeenCalledTimes(1)

    p.play([flow('fast', { loop: true, count: null, rate: 50, bounce: true })])
    for (let i = 0; i < 12; i++) p.tick(0.25)
    expect(packets()).toHaveLength(MAX_PACKETS_PER_FLOW)
  })

  it('emits a finite flow count times', () => {
    const p = new PacketPlayer(layer, route)
    p.play([flow('a', { count: 3, rate: 4 })])
    p.tick(0.25)
    p.tick(0.25)
    p.tick(0.25)
    expect(packets()).toHaveLength(3)
    p.tick(0.25)
    expect(packets()).toHaveLength(2) // first arrived at 1.0, nothing new
    for (let i = 0; i < 4; i++) p.tick(0.25)
    expect(packets()).toHaveLength(0)
    expect(p.timeline?.end).toBe(1.5)
  })

  it('bounces there and back', () => {
    const p = new PacketPlayer(layer, route)
    const onArrive = vi.fn()
    p.play([flow('a', { bounce: true })], { onArrive })
    for (let i = 0; i < 4; i++) p.tick(0.25)
    expect(onArrive).toHaveBeenCalledTimes(1)
    p.tick(0.25)
    p.tick(0.25)
    expect(pos(packets()[0]).x).toBeCloseTo(120)
    for (let i = 0; i < 2; i++) p.tick(0.25)
    p.tick(0.01)
    expect(packets()).toHaveLength(0)
  })

  it('clamps dt to 0.25 s', () => {
    const p = new PacketPlayer(layer, route)
    p.play([flow('a')])
    p.tick(5)
    expect(pos(packets()[0]).x).toBeCloseTo(60)
  })

  it('stop() clears the layer and state; tick after stop is a no-op', () => {
    const p = new PacketPlayer(layer, route)
    const onArrive = vi.fn()
    p.play([flow('a', { kind: 'blocked', label: 'denied' })], { onArrive })
    p.tick(0.25)
    p.stop()
    expect(layer.childNodes).toHaveLength(0)
    expect(p.timeline).toBeNull()
    for (let i = 0; i < 10; i++) p.tick(0.25)
    expect(layer.childNodes).toHaveLength(0)
    expect(onArrive).not.toHaveBeenCalled()
  })

  it('renders a shape per kind, a label, and a tone class only for valid tones', () => {
    const p = new PacketPlayer(layer, route)
    const kinds = Object.keys(FLOW_KINDS) as FlowKind[]
    p.play([
      ...kinds.map((kind) => flow(`k-${kind}`, { kind })),
      flow('lbl', { label: '<b>Žádost</b> Сервер', color: 'red' }),
      flow('bad', { color: 'hotpink; fill: red' as Tone }), // runtime guard behind the type
    ])
    p.tick(0.1)
    for (const kind of kinds) {
      const [el] = packetsOf(`k-${kind}`)
      expect(el.classList.contains(`kind-${kind}`)).toBe(true)
      expect(el.querySelector(`.shape-${FLOW_KINDS[kind].shape}`)).not.toBeNull()
    }
    const [lbl] = packetsOf('lbl')
    expect(lbl.classList.contains('tone-red')).toBe(true)
    const text = lbl.querySelector('.packet-label')
    expect(text?.textContent).toBe('<b>Žádost</b> Сервер')
    expect(text?.children).toHaveLength(0)
    const [bad] = packetsOf('bad')
    expect([...bad.classList].some((c) => c.startsWith('tone-'))).toBe(false)
    expect(layer.querySelector('[style]')).toBeNull()
    expect(layer.querySelector('[fill], [stroke]')).toBeNull()
  })

  it('tolerates an empty route', () => {
    const p = new PacketPlayer(layer, route)
    const onArrive = vi.fn()
    p.play([flow('a', { hops: [{ edgeId: 'x', reversed: false }] })], { onArrive })
    p.tick(0.1)
    expect(onArrive).toHaveBeenCalledTimes(1)
    const pr = new PacketPlayer(layer, route, { reducedMotion: true })
    expect(() => pr.play([flow('a', { hops: [{ edgeId: 'x', reversed: false }] })])).not.toThrow()
  })
})

describe('packet styles', () => {
  const css = readFileSync(resolve(__dirname, '../../src/styles/app.css'), 'utf8')
  it.each(Object.keys(FLOW_KINDS))('colors .kind-%s through its flow variable', (kind) => {
    expect(css).toMatch(new RegExp(`\\.kind-${kind}\\s*\\{[^}]*var\\(--flow-${kind}\\)`))
  })
  it('styles packet labels, crosses and sequence markers', () => {
    for (const cls of ['.packet-label', '.packet-cross', '.seq-marker', '.seq-arrow']) expect(css).toContain(cls)
  })
})
