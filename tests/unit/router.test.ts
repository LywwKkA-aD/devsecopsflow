import { describe, it, expect } from 'vitest'
import { parseRoute, formatRoute } from '../../src/router'

describe('router', () => {
  it('parses index and gallery', () => {
    expect(parseRoute('')).toEqual({ page: 'index' })
    expect(parseRoute('#/')).toEqual({ page: 'index' })
    expect(parseRoute('#/gallery')).toEqual({ page: 'gallery' })
  })
  it('parses scene routes with 1-based step', () => {
    expect(parseRoute('#/request-lifecycle/3')).toEqual({ page: 'scene', id: 'request-lifecycle', step: 2 })
    expect(parseRoute('#/request-lifecycle')).toEqual({ page: 'scene', id: 'request-lifecycle', step: 0 })
    expect(parseRoute('#/work/overview/2')).toEqual({ page: 'scene', id: 'work/overview', step: 1 })
  })
  it('treats non-numeric last segment as part of id', () => {
    expect(parseRoute('#/request-lifecycle/abc')).toEqual({ page: 'scene', id: 'request-lifecycle/abc', step: 0 })
  })
  it('clamps 0 and negatives to step 0', () => {
    const r0 = parseRoute('#/x/0')
    expect(r0.page === 'scene' && r0.step).toBe(0)
    const rn = parseRoute('#/x/-2')
    expect(rn).toEqual({ page: 'scene', id: 'x', step: 0 })
  })
  it('parses and formats folder routes, names with spaces, colons and slashes included', () => {
    for (const name of ['Plans', 'Platform: how it works', 'a/b', 'Žluťoučký kůň']) {
      const hash = formatRoute({ page: 'folder', name })
      expect(hash.startsWith('#/folder/')).toBe(true)
      expect(parseRoute(hash)).toEqual({ page: 'folder', name })
    }
    expect(parseRoute('#/folder/%E0%A4%A')).toEqual({ page: 'folder', name: '%E0%A4%A' })
    expect(parseRoute('#/folder')).toEqual({ page: 'scene', id: 'folder', step: 0 })
  })
  it('parses editor routes like scene routes under edit/', () => {
    expect(parseRoute('#/edit/request-lifecycle/3')).toEqual({ page: 'edit', id: 'request-lifecycle', step: 2 })
    expect(parseRoute('#/edit/work/overview')).toEqual({ page: 'edit', id: 'work/overview', step: 0 })
    expect(parseRoute('#/edit/x/0')).toEqual({ page: 'edit', id: 'x', step: 0 })
    expect(parseRoute('#/edit')).toEqual({ page: 'scene', id: 'edit', step: 0 })
    expect(parseRoute(formatRoute({ page: 'edit', id: 'a/b', step: 4 }))).toEqual({ page: 'edit', id: 'a/b', step: 4 })
  })
  it('formats routes', () => {
    expect(formatRoute({ page: 'scene', id: 'work/some-release', step: 0 })).toBe('#/work/some-release/1')
    expect(formatRoute({ page: 'edit', id: 'work/some-release', step: 2 })).toBe('#/edit/work/some-release/3')
    expect(formatRoute({ page: 'index' })).toBe('#/')
    expect(formatRoute({ page: 'gallery' })).toBe('#/gallery')
  })
})
