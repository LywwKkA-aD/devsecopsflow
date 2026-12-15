import { describe, expect, it } from 'vitest'
import { allIds, applyPicture, resolvePath, resolveSteps } from '../../src/model/resolve'
import type { Scene, Step } from '../../src/model/types'

const step = (s: Partial<Step> = {}): Step => ({ title: 't', ...s })
const scene = (steps: Step[]): Scene => ({
  id: 's',
  title: 'S',
  nodes: {
    user: { type: 'client', at: [0, 0] },
    web: { type: 'server', at: [1, 0] },
    db: { type: 'db', at: [2, 0] },
    cache: { type: 'db', at: [2, 1] },
  },
  edges: {
    h: { from: 'user', to: 'web' },
    wq: { from: 'web', to: 'db' },
  },
  groups: { zone: { label: 'Z', nodes: ['web', 'db'] } },
  steps,
})

describe('resolveSteps', () => {
  it('step 0 shows only what is listed', () => {
    const [s0] = resolveSteps(scene([step({ show: ['user'] })]))
    expect([...s0.visible]).toEqual(['user'])
  })
  it('show * shows nodes, edges, groups', () => {
    const [s0] = resolveSteps(scene([step({ show: '*' })]))
    expect(s0.visible).toEqual(allIds(scene([])))
    expect(s0.visible.has('zone')).toBe(true)
  })
  it('edge needs both endpoints; reappears when endpoint shown', () => {
    const sn = resolveSteps(scene([
      step({ show: ['user', 'h'] }),
      step({ show: ['web'] }),
      step({ hide: ['web'] }),
      step({ show: ['web'] }),
    ]))
    expect(sn[0].visible.has('h')).toBe(false)
    expect(sn[1].visible.has('h')).toBe(true)
    expect(sn[2].visible.has('h')).toBe(false)
    expect(sn[3].visible.has('h')).toBe(true)
  })
  it('state persists and null clears', () => {
    const sn = resolveSteps(scene([step({ state: { db: 'warn' } }), step(), step({ state: { db: null } })]))
    expect(sn[1].state.db).toBe('warn')
    expect(sn[2].state.db).toBeUndefined()
  })
  it('tags replace and null clears; labels persist', () => {
    const sn = resolveSteps(scene([
      step({ tags: { db: [{ text: 'a' }] }, labels: { db: 'DB' } }),
      step({ tags: { db: [{ text: 'b', tone: 'red' }] } }),
      step({ tags: { db: null } }),
    ]))
    expect(sn[0].tags.db).toEqual([{ text: 'a' }])
    expect(sn[1].tags.db).toEqual([{ text: 'b', tone: 'red' }])
    expect(sn[2].tags.db).toBeUndefined()
    expect(sn[2].labels.db).toBe('DB')
  })
  it('metrics persist and null removes', () => {
    const sn = resolveSteps(scene([
      step({ metrics: { rps: 5, p99: '10ms' } }),
      step(),
      step({ metrics: { rps: null } }),
    ]))
    expect(sn[1].metrics).toEqual({ rps: 5, p99: '10ms' })
    expect(sn[2].metrics).toEqual({ p99: '10ms' })
  })
  it('flows are not cumulative; defaults applied', () => {
    const sn = resolveSteps(scene([step({ flows: [{ path: ['user', 'web'] }] }), step()]))
    expect(sn[0].flows).toHaveLength(1)
    expect(sn[0].flows[0]).toMatchObject({ id: '0:0', kind: 'req', rate: 1, bounce: false, delay: 0, loop: true, count: null })
    expect(sn[0].hasTimeline).toBe(false)
    expect(sn[1].flows).toEqual([])
  })
  it('count disables default loop and marks timeline', () => {
    const [s0] = resolveSteps(scene([step({ flows: [{ path: ['user', 'web'], count: 3 }] })]))
    expect(s0.flows[0]).toMatchObject({ loop: false, count: 3 })
    expect(s0.hasTimeline).toBe(true)
  })
  it('sequence chains with after, loop false, count 1, seqIndex', () => {
    const [s0] = resolveSteps(scene([step({
      sequence: [{ path: ['user', 'web'] }, { path: ['web', 'db'], id: 'mid' }, { path: ['db', 'web'] }],
    })]))
    expect(s0.flows.map((f) => f.id)).toEqual(['0:s0', 'mid', '0:s2'])
    expect(s0.flows.map((f) => f.after)).toEqual([undefined, '0:s0', 'mid'])
    expect(s0.flows.map((f) => f.seqIndex)).toEqual([1, 2, 3])
    expect(s0.flows.every((f) => f.loop === false && f.count === 1)).toBe(true)
    expect(s0.hasTimeline).toBe(true)
  })
  it('on.arrive effects apply in same snapshot and persist', () => {
    const sn = resolveSteps(scene([
      step({ flows: [{ path: ['web', 'db'], on: { arrive: { state: { db: 'ok' } } } }] }),
      step(),
    ]))
    expect(sn[0].state.db).toBe('ok')
    expect(sn[1].state.db).toBe('ok')
  })
  it('entry holds the step picture before any on.arrive; the final picture holds them', () => {
    const sn = resolveSteps(scene([
      step({ state: { web: 'ok' } }),
      step({
        state: { db: 'queued' },
        labels: { db: 'waiting' },
        tags: { web: [{ text: 'old' }] },
        sequence: [
          { path: ['user', 'web'], on: { arrive: { state: { db: 'running' }, tags: { web: null } } } },
          { path: ['web', 'db'], on: { arrive: { state: { db: 'done', web: null }, labels: { db: 'ready' } } } },
        ],
      }),
    ]))
    expect(sn[1].entry).toEqual({
      state: { web: 'ok', db: 'queued' },
      tags: { web: [{ text: 'old' }] },
      labels: { db: 'waiting' },
    })
    expect(sn[1].state).toEqual({ db: 'done' })
    expect(sn[1].tags).toEqual({})
    expect(sn[1].labels).toEqual({ db: 'ready' })
    // A step without arrive effects: entry and final picture are the same.
    expect(sn[0].entry).toEqual({ state: sn[0].state, tags: sn[0].tags, labels: sn[0].labels })
  })
  it('applyPicture merges effects into a copy (null deletes), leaving the input alone', () => {
    const base = { state: { a: 'ok' as const }, tags: { a: [{ text: 't' }] }, labels: { a: 'A' } }
    const out = applyPicture(base, { state: { a: null, b: 'done' }, tags: { a: null }, labels: { b: 'B' } })
    expect(out).toEqual({ state: { b: 'done' }, tags: {}, labels: { a: 'A', b: 'B' } })
    expect(base).toEqual({ state: { a: 'ok' }, tags: { a: [{ text: 't' }] }, labels: { a: 'A' } })
  })
  it('repeat defaults to true', () => {
    const sn = resolveSteps(scene([step(), step({ repeat: false })]))
    expect(sn.map((s) => s.repeat)).toEqual([true, false])
  })
  it('omits unresolvable flows without throwing', () => {
    const [s0] = resolveSteps(scene([step({ flows: [{ path: ['web', 'dns'] }] })]))
    expect(s0.flows).toEqual([])
  })
})

describe('resolvePath', () => {
  const sc = scene([])
  it('resolves node path forward', () => {
    expect(resolvePath(sc, ['user', 'web', 'db'])).toEqual([
      { edgeId: 'h', reversed: false },
      { edgeId: 'wq', reversed: false },
    ])
  })
  it('resolves reverse', () => {
    expect(resolvePath(sc, ['db', 'web'])).toEqual([{ edgeId: 'wq', reversed: true }])
  })
  it('takes edge-id path as-is', () => {
    expect(resolvePath(sc, ['h', 'wq'])).toEqual([
      { edgeId: 'h', reversed: false },
      { edgeId: 'wq', reversed: false },
    ])
  })
  it('errors on missing edge', () => {
    expect(resolvePath(sc, ['web', 'dns'])).toBe('no edge web→dns')
  })
})
