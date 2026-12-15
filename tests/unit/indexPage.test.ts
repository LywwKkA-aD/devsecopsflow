import { describe, expect, it } from 'vitest'
import type { Scene } from '../../src/model/types'
import { groupByFolder } from '../../src/ui/indexPage'

const scene = (id: string, extra: Partial<Scene> = {}): Scene => ({ id, title: id, nodes: {}, steps: [], ...extra })
const ids = (scenes: Scene[]) => scenes.map((s) => s.id)

describe('groupByFolder', () => {
  it('lists scenes without a folder first, then folders by name', () => {
    const groups = groupByFolder([scene('c', { folder: 'Zeta' }), scene('a'), scene('b', { folder: 'Alpha' })])
    expect(groups.map((g) => g.name)).toEqual([null, 'Alpha', 'Zeta'])
  })

  it('sorts inside a folder by order, then id', () => {
    const [g] = groupByFolder([
      scene('b', { folder: 'F' }),
      scene('z', { folder: 'F', order: 0 }),
      scene('a', { folder: 'F' }),
      scene('y', { folder: 'F', order: 1 }),
    ])
    expect(ids(g.scenes)).toEqual(['z', 'y', 'a', 'b'])
  })

  it('treats a blank folder as no folder and omits the empty top group', () => {
    expect(groupByFolder([scene('a', { folder: '  ' })]).map((g) => g.name)).toEqual([null])
    expect(groupByFolder([scene('a', { folder: 'F' })]).map((g) => g.name)).toEqual(['F'])
  })
})
