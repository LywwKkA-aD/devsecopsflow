import { orderKeys, SCENE_KEYS } from './order.ts'

/** First path segments that are routes of the app, so no scene id may start with them. */
export const RESERVED_PREFIXES = ['folder', 'edit', 'gallery']

/** Longest scene id and longest segment of one: file systems stop at 255 bytes a name. */
export const MAX_ID = 200
export const MAX_SEGMENT = 80

/**
 * Why `id` cannot be a scene id, or null when it can. An id is the scene's path under
 * `src/scenes/` without `.ts`: segments of letters, digits, `.`, `_`, `-`, joined by `/`.
 */
export function sceneIdProblem(id: string): string | null {
  if (id === '') return 'the id is empty'
  if (!/^[A-Za-z0-9][A-Za-z0-9._-]*(\/[A-Za-z0-9][A-Za-z0-9._-]*)*$/.test(id)) {
    return 'use letters, digits, ".", "_" and "-" in segments joined by "/"'
  }
  const segments = id.split('/')
  if (id.length > MAX_ID || segments.some((s) => s.length > MAX_SEGMENT)) return `at most ${MAX_SEGMENT} characters in a segment and ${MAX_ID} in all`
  if (segments.some((s) => s.includes('..') || s.endsWith('.'))) return 'a segment must not contain ".." or end with "."'
  if (segments.some((s) => s.toLowerCase().endsWith('.ts'))) return 'a segment must not end with ".ts" (the file gets that ending itself)'
  const first = segments[0]
  if (RESERVED_PREFIXES.includes(first)) return `"${first}" is a page of the app, not a scene folder`
  if (id.toLowerCase() === 'index') return '"index" is the scene loader'
  if (/^-?\d+$/.test(id.split('/').pop()!)) return 'the last segment must not be a number (it would be read as a step)'
  return null
}

/**
 * `scene` under a new id. A scene is private exactly when it lives under `work/` (that folder is
 * kept out of public builds), so the `private` label follows the id.
 */
export function applySceneId<T extends { id: string; private?: boolean }>(scene: T, id: string): T {
  const out: T = { ...scene, id }
  if (id.startsWith('work/')) out.private = true
  else delete out.private
  return orderKeys(out, SCENE_KEYS)
}
