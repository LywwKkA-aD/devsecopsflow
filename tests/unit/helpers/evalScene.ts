import { transformWithOxc } from 'vite'
import type { NodeDef, Scene } from '../../../src/model/types'

/** Catalog used by test sources that place nodes with `at(PARTS.x, [col, row], {...})`. */
export const PARTS: Record<string, Omit<NodeDef, 'at'>> = {
  web: { type: 'server', label: 'Web', sublabel: 'nginx' },
  db: { type: 'database', label: 'DB' },
}
const at = (p: Omit<NodeDef, 'at'>, pos: [number, number], extra: Partial<NodeDef> = {}): NodeDef => ({ ...p, ...extra, at: pos })

/** Evaluate scene source text: TypeScript is stripped, imports dropped, `defineScene`, `at` and `PARTS` provided. */
export async function evalScene(source: string): Promise<Scene> {
  const js = (await transformWithOxc(source, 'scene.ts')).code
  const body = js.replace(/^import\s.*$/gm, '').replace(/export default /, 'return ')
  const scene = new Function('defineScene', 'at', 'PARTS', body)((s: Scene) => s, at, PARTS) as Scene
  return JSON.parse(JSON.stringify(scene)) as Scene
}
