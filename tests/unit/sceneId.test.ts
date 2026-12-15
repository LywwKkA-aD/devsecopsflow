import { describe, expect, it } from 'vitest'
import { MAX_ID, MAX_SEGMENT, sceneIdProblem } from '../../src/model/sceneId'

describe('sceneIdProblem', () => {
  it.each(['a', 'deploy-flow', 'work/release_2', 'a/b/c.d', 'A1'])('accepts %s', (id) => {
    expect(sceneIdProblem(id)).toBeNull()
  })
  it.each([
    '', '/a', 'a/', 'a//b', '../x', 'a/../b', 'a/..b', 'a b', 'a\\b', '.hidden', 'a/.b', 'a.', 'index',
    'folder/x', 'edit/x', 'gallery', 'gallery/x', 'a/12', '7', 'a/b.ts/../c', 'x\0y', 'C:/x',
    'a.ts', 'a.TS/b', 'a/b.ts', 'Index',
  ])('rejects %j', (id) => {
    expect(sceneIdProblem(id)).not.toBeNull()
  })
  it('limits the length of a segment and of the whole id', () => {
    expect(sceneIdProblem('a'.repeat(MAX_SEGMENT))).toBeNull()
    expect(sceneIdProblem('a'.repeat(MAX_SEGMENT + 1))).not.toBeNull()
    const deep = Array.from({ length: 60 }, () => 'abc').join('/')
    expect(deep.length).toBeGreaterThan(MAX_ID)
    expect(sceneIdProblem(deep)).not.toBeNull()
  })
})
