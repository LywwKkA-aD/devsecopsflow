import { describe, expect, it } from 'vitest'
import '../../src/components'
import { hasComponent } from '../../src/components/registry'
import { sceneIdProblem } from '../../src/model/sceneId'
import { validateLinks, validateScene } from '../../src/model/validate'
import type { Scene } from '../../src/model/types'
import { findScene, loadScenes } from '../../src/scenes'

// Every glob imported directly, so a scene the loader forgets still gets validated here.
const pub = import.meta.glob<{ default: Scene }>(['../../src/scenes/**/*.ts', '!../../src/scenes/index.ts', '!../../src/scenes/work/**'], { eager: true })
const priv = import.meta.glob<{ default: Scene }>('../../src/scenes/work/**/*.ts', { eager: true })
const fixtures = import.meta.glob<{ default: Scene }>('../../tests/fixtures/scenes/*.ts', { eager: true })
const files = Object.entries({ ...pub, ...priv, ...fixtures })
const all = files.map(([, m]) => m.default)

/** A scene id is its path under `src/scenes/`, or the file name for a test fixture. */
const idOf = (path: string) =>
  path.replace('../../src/scenes/', '').replace(/^(\.\.\/)+(tests\/)?fixtures\/scenes\//, '').replace(/\.ts$/, '')

describe('scene files', () => {
  it('finds at least one scene', () => {
    expect(files.length).toBeGreaterThan(0)
  })
  it.each(files)('%s passes validateScene with the real registry', (_, m) => {
    expect(validateScene(m.default, { hasComponent })).toEqual([])
  })
  it.each(files)('%s has the id of its file path', (path, m) => {
    expect(m.default.id).toBe(idOf(path))
  })
  it.each(files)('%s has an id the app can open', (path) => {
    expect(sceneIdProblem(idOf(path))).toBeNull()
  })
  // Only the folder keeps a scene out of public builds; `private` is the index label for it.
  it.each(files)('%s is labelled private exactly when it lives under work/', (path, m) => {
    expect(m.default.private === true).toBe(path.startsWith('../../src/scenes/work/'))
  })
  it('all links resolve across scenes', () => {
    expect(validateLinks(all)).toEqual([])
  })
})

describe('loadScenes', () => {
  it('returns every scene file once, sorted by id', async () => {
    const scenes = await loadScenes()
    const ids = scenes.map((s) => s.id)
    expect(ids).toEqual(all.map((s) => s.id).sort((a, b) => a.localeCompare(b)))
  })
})

describe('findScene', () => {
  const scenes: Scene[] = [
    { id: 'a', title: 'A', nodes: {}, steps: [{ title: 's' }] },
    { id: 'g/b', title: 'B', nodes: {}, steps: [{ title: 's' }] },
  ]
  it('matches by id and keeps the step', () => {
    expect(findScene(scenes, 'a', 4)).toEqual({ scene: scenes[0], step: 4 })
    expect(findScene(scenes, 'g/b', 0)).toEqual({ scene: scenes[1], step: 0 })
  })
  it('treats a non-numeric last segment as a bad step of the parent scene', () => {
    expect(findScene(scenes, 'a/abc', 0)).toEqual({ scene: scenes[0], step: 0 })
    expect(findScene(scenes, 'g/b/x', 0)).toEqual({ scene: scenes[1], step: 0 })
  })
  it('returns null for unknown ids', () => {
    expect(findScene(scenes, 'nope', 0)).toBeNull()
    expect(findScene(scenes, 'nope/abc', 0)).toBeNull()
  })
})
