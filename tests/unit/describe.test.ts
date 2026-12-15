import { describe, expect, it } from 'vitest'
import { describeScene, textMap } from '../../src/model/describe'
import type { Scene } from '../../src/model/types'

const scene: Scene = {
  id: 't', title: 'Title', summary: 'Sum',
  nodes: {
    user: { type: 'user', at: [0, 0], label: 'User' },
    web: { type: 'server', at: [2, 0], label: 'Web', sublabel: 'nginx' },
    db: { type: 'database', at: [2, 1.5], label: 'DB', variant: 'kv' },
  },
  edges: { visit: { from: 'user', to: 'web', label: 'HTTPS' }, query: { from: 'web', to: 'db', style: 'dashed', bend: 'v' } },
  groups: { dc: { label: 'DC', nodes: ['web', 'db'] } },
  steps: [
    { title: 'One', short: '1', show: ['user', 'web', 'visit'], flows: [{ path: ['user', 'web'], kind: 'req', label: 'GET' }] },
    { title: 'Two', show: '*', hide: ['user'], state: { db: 'error', web: null }, tags: { db: [{ text: 'down' }] }, focus: ['db'],
      sequence: [{ path: ['web', 'db'], on: { arrive: { state: { db: 'ok' } } } }], callout: { kind: 'warn', text: 'Careful' } },
  ],
}

describe('textMap', () => {
  it('writes ids at their grid positions', () => {
    expect(textMap(scene).split('\n')).toEqual([
      'user                        web',
      '', '', '', '',
      '                            db',
    ].filter((l, i, a) => !(l === '' && a.slice(i).every((x) => x === ''))))
  })
  it('moves a colliding id one line down instead of overwriting', () => {
    const s: Scene = { id: 'c', title: 'c', nodes: { alpha: { type: 'box', at: [0, 0] }, beta: { type: 'box', at: [0.1, 0.1] } }, steps: [{ title: 's' }] }
    expect(textMap(s).split('\n')).toEqual(['alpha', ' beta'])
  })
  it('handles a scene without nodes', () => {
    expect(textMap({ id: 'e', title: 'e', nodes: {}, steps: [{ title: 's' }] })).toBe('(no nodes)')
  })
})

describe('describeScene', () => {
  const text = describeScene(scene)
  it('lists the inventory', () => {
    expect(text).toContain('t: Title')
    expect(text).toContain('3 nodes · 2 edges · 1 zones · 2 steps')
    expect(text).toContain('web · server · [2, 0] · 1x1 · "Web" · sub "nginx"')
    expect(text).toContain('query · web → db · dashed, bend v')
    expect(text).toContain('dc · "DC" · web, db')
  })
  it('tells per step what appears, disappears and changes', () => {
    expect(text).toContain('1. One (1)\n   appears: user, web, visit\n   flow: user → web (req "GET")')
    expect(text).toContain('2. Two\n   appears: db, query, dc\n   disappears: user, visit\n   state: db=error, web=cleared\n   tags: db=[down]')
    expect(text).toContain('sequence 1: web → db (req) on arrive: state: db=ok')
    expect(text).toContain('focus: db')
    expect(text).toContain('callout (warn): Careful')
  })
})
