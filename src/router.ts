import type { Route } from './model/types'

/** Folder routes live under this prefix, so a scene id must not start with `folder/`. */
const FOLDER = 'folder/'
/** Editor routes: `#/edit/<scene id>/<step>`. Reserved in `sceneIdProblem` as well. */
const EDIT = 'edit/'

const decode = (s: string): string => {
  try {
    return decodeURIComponent(s)
  } catch {
    return s // malformed escape: keep it as typed
  }
}

export function parseRoute(hash: string): Route {
  const path = hash.replace(/^#\/?/, '').replace(/\/+$/, '')
  if (path === '') return { page: 'index' }
  if (path === 'gallery') return { page: 'gallery' }
  if (path.startsWith(FOLDER) && path.length > FOLDER.length) return { page: 'folder', name: decode(path.slice(FOLDER.length)) }
  const edit = path.startsWith(EDIT) && path.length > EDIT.length
  const rest = edit ? path.slice(EDIT.length) : path
  const page = edit ? 'edit' : 'scene'
  const parts = rest.split('/')
  const last = parts[parts.length - 1]
  if (parts.length > 1 && /^-?\d+$/.test(last)) {
    return { page, id: parts.slice(0, -1).join('/'), step: Math.max(0, parseInt(last, 10) - 1) }
  }
  return { page, id: rest, step: 0 }
}

export function formatRoute(r: Route): string {
  if (r.page === 'index') return '#/'
  if (r.page === 'gallery') return '#/gallery'
  if (r.page === 'folder') return `#/${FOLDER}${encodeURIComponent(r.name)}`
  return `#/${r.page === 'edit' ? EDIT : ''}${r.id}/${r.step + 1}`
}
