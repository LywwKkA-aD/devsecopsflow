import { describe, expect, it } from 'vitest'
import { DEFAULT_STEP_DURATION, SEQUENCE_PAUSE, buildTimeline, stepDuration } from '../../src/model/timeline'
import type { ResolvedFlow, Snapshot } from '../../src/model/types'

const flow = (id: string, p: Partial<ResolvedFlow> = {}): ResolvedFlow => ({
  id, hops: [], kind: 'req', bounce: false, loop: false, rate: 1, count: 1, delay: 0, ...p,
})
const one = () => 1
const snap = (duration?: number): Snapshot => ({ step: { title: 't', duration } } as Snapshot)

describe('buildTimeline', () => {
  it('sequences three flows', () => {
    const tl = buildTimeline([flow('a'), flow('b', { after: 'a' }), flow('c', { after: 'b' })], one)
    expect(tl.start).toEqual({ a: 0, b: 1, c: 2 })
    expect(tl.arrive).toEqual({ a: 1, b: 2, c: 3 })
    expect(tl.end).toBe(3)
  })
  it('handles dependants listed before their dependency', () => {
    const tl = buildTimeline([flow('b', { after: 'a' }), flow('a')], one)
    expect(tl.start).toEqual({ a: 0, b: 1 })
  })
  it('delay shifts start', () => {
    const tl = buildTimeline([flow('a', { delay: 0.5 }), flow('b', { after: 'a', delay: 0.5 })], one)
    expect(tl.start).toEqual({ a: 0.5, b: 2 })
    expect(tl.end).toBe(3)
  })
  it('finite count: last arrival counts for end, after uses first packet', () => {
    const tl = buildTimeline([flow('a', { count: 3, rate: 2 }), flow('b', { after: 'a' })], one)
    expect(tl.arrive.a).toBe(1)
    expect(tl.start.b).toBe(1)
    expect(tl.end).toBe(Math.max(2, 2))
  })
  it('bounce: arrive is far end, end is the return of the last packet', () => {
    const tl = buildTimeline([flow('a', { bounce: true, count: 3, rate: 2 }), flow('b', { after: 'a' })], one)
    expect(tl.arrive.a).toBe(1)
    expect(tl.start.b).toBe(1)
    expect(tl.end).toBe(1 + 2) // (3-1)/2 + 2*1
  })
  it('all looping flows: end is null; arrive still set', () => {
    const tl = buildTimeline([flow('a', { loop: true, count: null }), flow('b', { after: 'a', loop: true, count: null })], one)
    expect(tl.end).toBeNull()
    expect(tl.arrive.a).toBe(1)
    expect(tl.start.b).toBe(1)
  })
  it('looping flows do not contribute to end', () => {
    const tl = buildTimeline([flow('a', { loop: true, count: null }), flow('b')], one)
    expect(tl.end).toBe(1)
  })
  it('unknown after is treated as no dependency', () => {
    const tl = buildTimeline([flow('a', { after: 'ghost', delay: 0.5 })], one)
    expect(tl.start.a).toBe(0.5)
  })
  it('throws on cycles naming the flows', () => {
    expect(() => buildTimeline([flow('a', { after: 'b' }), flow('b', { after: 'a' })], one)).toThrow(/a.*b|b.*a/)
  })
})

describe('stepDuration', () => {
  it('uses end + pause, default, or explicit duration', () => {
    expect(stepDuration(snap(), { start: {}, arrive: {}, end: 3 })).toBeCloseTo(3 + SEQUENCE_PAUSE)
    expect(stepDuration(snap(), { start: {}, arrive: {}, end: null })).toBe(DEFAULT_STEP_DURATION)
    expect(stepDuration(snap(7), { start: {}, arrive: {}, end: 3 })).toBe(7)
  })
})
