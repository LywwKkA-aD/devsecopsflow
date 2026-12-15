import { describe, expect, it } from 'vitest'
import {
  anchorPoint, anchorSide, cellOf, center, edgePoints, fitAspect, groupBounds, nodeRect, pointAt,
  polylineLength, sceneBounds, withZoneLabels, GROUP_LABEL, GROUP_PAD, SCENE_MARGIN,
} from '../../src/render/geometry'
import type { Scene } from '../../src/model/types'

const rects = {
  a: nodeRect({ type: 't', at: [0, 0] }, 100),
  b: nodeRect({ type: 't', at: [2, 0] }, 100),
  c: nodeRect({ type: 't', at: [2, 2] }, 100),
}

describe('nodeRect / cellOf', () => {
  it('maps grid to px with padding', () => {
    expect(nodeRect({ type: 't', at: [1, 2] }, 100)).toEqual({ x: 120, y: 220, w: 60, h: 60 })
    expect(nodeRect({ type: 't', at: [1, 2], size: [2, 1] }, 100).w).toBe(160)
  })
  it('cellOf defaults to 140', () => {
    expect(cellOf({ grid: {} } as Scene)).toBe(140)
    expect(cellOf({ grid: { cell: 90 } } as Scene)).toBe(90)
  })
})

describe('anchors', () => {
  const r = { x: 0, y: 0, w: 100, h: 100 }
  it('picks side by dominant axis, ties horizontal', () => {
    expect(anchorSide(r, { x: 300, y: 60 })).toBe('right')
    expect(anchorSide(r, { x: -300, y: 60 })).toBe('left')
    expect(anchorSide(r, { x: 50, y: 300 })).toBe('bottom')
    expect(anchorSide(r, { x: 50, y: -300 })).toBe('top')
    expect(anchorSide(r, { x: 150, y: 150 })).toBe('right')
  })
  it('anchorPoint and center', () => {
    expect(center(r)).toEqual({ x: 50, y: 50 })
    expect(anchorPoint(r, 'top')).toEqual({ x: 50, y: 0 })
    expect(anchorPoint(r, 'left')).toEqual({ x: 0, y: 50 })
  })
})

describe('edgePoints', () => {
  it('straight edge', () => {
    expect(edgePoints({ from: 'a', to: 'b' }, rects, 100)).toEqual([{ x: 80, y: 50 }, { x: 220, y: 50 }])
  })
  it('bend v on a diagonal', () => {
    const p = edgePoints({ from: 'a', to: 'c', bend: 'v' }, rects, 100)
    expect(p).toHaveLength(3)
    expect(p[1]).toEqual({ x: p[0].x, y: p[2].y })
    expect(p[0]).toEqual({ x: 50, y: 80 })
    expect(p[2]).toEqual({ x: 220, y: 250 })
  })
  it('bend h on a diagonal', () => {
    const p = edgePoints({ from: 'a', to: 'c', bend: 'h' }, rects, 100)
    expect(p[0]).toEqual({ x: 80, y: 50 })
    expect(p[1]).toEqual({ x: p[2].x, y: p[0].y })
    expect(p[2]).toEqual({ x: 250, y: 220 })
  })
  it('via passes through cell centers', () => {
    const p = edgePoints({ from: 'a', to: 'c', via: [[1, 1]] }, rects, 100)
    expect(p).toContainEqual({ x: 150, y: 150 })
    expect(p).toHaveLength(3)
  })
  it('explicit sides override', () => {
    const p = edgePoints({ from: 'a', to: 'b', fromSide: 'bottom', toSide: 'top' }, rects, 100)
    expect(p).toEqual([{ x: 50, y: 80 }, { x: 250, y: 20 }])
  })
})

describe('groupBounds', () => {
  const groups = {
    outer: { label: 'o', groups: ['inner'], nodes: ['b'] },
    inner: { label: 'i', nodes: ['a'] },
    empty: { label: 'e', nodes: ['zzz'] },
  }
  const gb = groupBounds(groups, rects)
  it('inner = node + pad + label on top', () => {
    const a = rects.a
    expect(gb.inner).toEqual({
      x: a.x - GROUP_PAD, y: a.y - GROUP_PAD - GROUP_LABEL,
      w: a.w + 2 * GROUP_PAD, h: a.h + 2 * GROUP_PAD + GROUP_LABEL,
    })
  })
  it('outer contains inner plus pad', () => {
    const i = gb.inner, o = gb.outer
    expect(o.x).toBeLessThanOrEqual(i.x - GROUP_PAD)
    expect(o.y).toBeLessThanOrEqual(i.y - GROUP_PAD - GROUP_LABEL)
    expect(o.x + o.w).toBeGreaterThanOrEqual(rects.b.x + rects.b.w + GROUP_PAD)
  })
  it('omits groups with no resolvable members', () => {
    expect(gb.empty).toBeUndefined()
  })
})

describe('sceneBounds', () => {
  it('empty scene', () => {
    expect(sceneBounds({ nodes: {}, steps: [] } as unknown as Scene))
      .toEqual({ x: -SCENE_MARGIN, y: -SCENE_MARGIN, w: 2 * SCENE_MARGIN, h: 2 * SCENE_MARGIN })
  })
  it('includes nodes with margin', () => {
    const s = { grid: { cell: 100 }, nodes: { a: { type: 't', at: [0, 0] } }, steps: [] } as unknown as Scene
    expect(sceneBounds(s)).toEqual({ x: 20 - SCENE_MARGIN, y: 20 - SCENE_MARGIN, w: 60 + 80, h: 60 + 80 })
  })
})

describe('polyline', () => {
  const L = [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 10 }]
  it('length', () => expect(polylineLength(L)).toBe(20))
  it('pointAt', () => {
    expect(pointAt(L, 0)).toEqual({ x: 0, y: 0 })
    expect(pointAt(L, 0.5)).toEqual({ x: 10, y: 0 })
    expect(pointAt(L, 0.75)).toEqual({ x: 10, y: 5 })
    expect(pointAt(L, 1)).toEqual({ x: 10, y: 10 })
    expect(pointAt(L, 2)).toEqual({ x: 10, y: 10 })
    expect(pointAt(L, -1)).toEqual({ x: 0, y: 0 })
  })
  it('degenerate', () => {
    expect(pointAt([{ x: 3, y: 4 }], 0.5)).toEqual({ x: 3, y: 4 })
    expect(pointAt([{ x: 3, y: 4 }, { x: 3, y: 4 }], 0.5)).toEqual({ x: 3, y: 4 })
  })
})

describe('fitAspect', () => {
  it('centers the largest rect of the given aspect, optionally capped', () => {
    expect(fitAspect({ w: 100, h: 50 }, 1)).toEqual({ x: 25, y: 0, w: 50, h: 50 })
    expect(fitAspect({ w: 100, h: 100 }, 2)).toEqual({ x: 0, y: 25, w: 100, h: 50 })
    expect(fitAspect({ w: 100, h: 100 }, 1, 0.5)).toEqual({ x: 25, y: 25, w: 50, h: 50 })
  })
})

describe('withZoneLabels', () => {
  const focus = { x: 100, y: 100, w: 200, h: 100 }
  it('raises the top to keep the label of a zone whose top border is just above', () => {
    // A zone label sits on the zone's top border, starting near its left edge.
    const r = withZoneLabels(focus, [{ x: 80, y: 60, w: 400, h: 400 }])
    expect(r.y).toBe(60 - GROUP_LABEL / 2)
    expect(r.y + r.h).toBe(200)
    expect(r.x).toBe(100)
    expect(r.w).toBe(200)
  })
  it('ignores zones far above, zones whose label is outside the rect, and zones below the top', () => {
    expect(withZoneLabels(focus, [{ x: 80, y: -400, w: 400, h: 900 }])).toEqual(focus)
    expect(withZoneLabels(focus, [{ x: 320, y: 60, w: 400, h: 400 }])).toEqual(focus)
    expect(withZoneLabels(focus, [{ x: 80, y: 120, w: 400, h: 400 }])).toEqual(focus)
  })
})
