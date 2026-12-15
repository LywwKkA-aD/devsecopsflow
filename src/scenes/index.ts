import type { Scene } from '../model/types'

type SceneModule = { default: Scene }

const byId = (a: Scene, b: Scene) => a.id.localeCompare(b.id)

/**
 * Every scene module: public ones bundled eagerly; private ones (`work/`, git-ignored) loaded
 * lazily and only when SHOW_PRIVATE is on, so a public build never contains them. Test fixtures
 * (`tests/fixtures/scenes/`) load only when SHOW_FIXTURES is on, for the e2e tests.
 */
export async function loadScenes(): Promise<Scene[]> {
  const pub = import.meta.glob<SceneModule>(['./**/*.ts', '!./index.ts', '!./work/**'], { eager: true })
  const scenes = Object.values(pub).map((m) => m.default)
  if (SHOW_PRIVATE) {
    const priv = import.meta.glob<SceneModule>('./work/**/*.ts')
    const mods = await Promise.all(Object.values(priv).map((load) => load()))
    scenes.push(...mods.map((m) => m.default))
  }
  if (SHOW_FIXTURES) {
    const fixtures = import.meta.glob<SceneModule>('../../tests/fixtures/scenes/*.ts')
    const mods = await Promise.all(Object.values(fixtures).map((load) => load()))
    scenes.push(...mods.map((m) => m.default))
  }
  return scenes.sort(byId)
}

/**
 * The scene a route points at. Scene ids may contain `/`, so a non-numeric last segment
 * (`#/x/abc`) is read as a bad step of scene `x` (step 0, later clamped and rewritten).
 */
export function findScene(scenes: Scene[], id: string, step: number): { scene: Scene; step: number } | null {
  const exact = scenes.find((s) => s.id === id)
  if (exact) return { scene: exact, step }
  const cut = id.lastIndexOf('/')
  const parent = cut > 0 ? scenes.find((s) => s.id === id.slice(0, cut)) : undefined
  return parent ? { scene: parent, step: 0 } : null
}
