/**
 * Dev-server side of the scene editor: `POST /__editor/<action>` with a JSON body, answered by
 * `editorApi.ts`. Serve only: a build has neither the endpoints nor the editor.
 *
 * The endpoints write files, so a request must prove it comes from the app's own page on this
 * machine: a loopback connection, a loopback host name (a rebound DNS name is not one), a token
 * that only the page gets (injected into index.html), a same-origin `Origin`, and a JSON content
 * type (which a cross-site form cannot send).
 */
import { randomBytes, timingSafeEqual } from 'node:crypto'
import type { IncomingMessage } from 'node:http'
import { join } from 'node:path'
import type { Plugin } from 'vite'
import type { Scene } from '../src/model/types.ts'
import { createEditorApi, hashOf } from './editorApi.ts'
import { rootsOf } from './sceneFiles.ts'

export const EDITOR_PATH = '/__editor'
export const TOKEN_HEADER = 'x-editor-token'
export const TOKEN_META = 'editor-token'
/** Largest request body accepted, bytes. A big scene is a few hundred kilobytes. */
export const MAX_BODY = 4 * 1024 * 1024

type Headers = Record<string, string | string[] | undefined>
const one = (v: string | string[] | undefined): string | undefined => (Array.isArray(v) ? v[0] : v)

/** Whether a socket address is this machine talking to itself. */
export function isLoopback(address: string | undefined): boolean {
  if (!address) return false
  const a = address.startsWith('::ffff:') ? address.slice(7) : address
  return a === '::1' || /^127(\.\d{1,3}){3}$/.test(a)
}

const LOCAL_NAMES = new Set(['localhost', '127.0.0.1', '[::1]'])
const no = (status: number, error: string) => ({ status, error })

/** Why a request is refused, or null when it may write. `remote` is the address of the socket it came over. */
export function refusal(method: string | undefined, headers: Headers, token: string, remote: string | undefined): { status: number; error: string } | null {
  const foreign = no(403, 'the editor answers only its own page, opened on this machine as localhost')
  if (!isLoopback(remote)) return foreign
  if (method !== 'POST') return no(405, 'use POST')
  const sent = Buffer.from(one(headers[TOKEN_HEADER]) ?? '')
  const want = Buffer.from(token)
  if (sent.length !== want.length || !timingSafeEqual(sent, want)) return no(403, 'missing or wrong editor token')
  // HTTP/2 (Vite uses it with `server.https`) has `:authority` in place of `Host`.
  const host = one(headers.host) ?? one(headers[':authority'])
  const sentOrigin = one(headers.origin) ?? ''
  let origin: URL | null = null
  try {
    origin = new URL(sentOrigin)
  } catch {
    origin = null
  }
  // A browser sends the origin exactly as `URL` writes it: anything else (a user name, a path) is not a page.
  if (!host || !origin || origin.origin !== sentOrigin || !['http:', 'https:'].includes(origin.protocol)) return foreign
  if (origin.host !== host.toLowerCase() || !LOCAL_NAMES.has(origin.hostname)) return foreign
  const site = one(headers['sec-fetch-site'])
  if (site !== undefined && site !== 'same-origin') return foreign
  if (!(one(headers['content-type']) ?? '').toLowerCase().startsWith('application/json')) return no(415, 'send JSON')
  return null
}

class TooLarge extends Error {}

/** The request body as text. A body over the limit rejects with `TooLarge`; the rest of it is read and dropped. */
function readBody(req: IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    if (Number(req.headers['content-length'] ?? 0) > MAX_BODY) return reject(new TooLarge())
    const chunks: Buffer[] = []
    let size = 0
    req.on('data', (c: Buffer) => {
      size += c.length
      if (size > MAX_BODY) {
        chunks.length = 0
        reject(new TooLarge())
      } else chunks.push(c)
    })
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')))
    req.on('error', reject)
  })
}

export function editorPlugin(opts: { fixtures: boolean }): Plugin {
  const token = randomBytes(24).toString('hex')
  /** Files the editor wrote, with the hash of what it wrote (null: removed). */
  const own = new Map<string, string | null>()
  return {
    name: 'devsecopsflow-editor',
    apply: 'serve',
    transformIndexHtml: () => [{ tag: 'meta', attrs: { name: TOKEN_META, content: token }, injectTo: 'head' }],
    configureServer(server) {
      const root = server.config.root
      const loader = join(rootsOf(root).scenes, 'index.ts')
      const api = createEditorApi({
        roots: rootsOf(root),
        fixtures: opts.fixtures,
        trash: join(root, '.trash', 'scenes'),
        touched(file, content) {
          own.set(file, content === null ? null : hashOf(content))
          // A page reload can come before the watcher sees the change, so what the next load needs
          // is dropped here already: the scene module and the module that globs the scene files.
          for (const env of Object.values(server.environments)) {
            for (const stale of [file, loader]) {
              for (const mod of env.moduleGraph.getModulesByFile(stale) ?? []) env.moduleGraph.invalidateModule(mod)
            }
          }
        },
        async load(file) {
          // The watcher invalidates changed modules a moment later; the editor reads right after writing.
          for (const env of Object.values(server.environments)) {
            for (const mod of env.moduleGraph.getModulesByFile(file) ?? []) env.moduleGraph.invalidateModule(mod)
          }
          const mod = (await server.ssrLoadModule(file)) as { default?: Scene }
          if (!mod.default || typeof mod.default !== 'object') throw new Error('the file has no default export of defineScene({...})')
          return mod.default
        },
      })
      server.middlewares.use(EDITOR_PATH, (req, res) => {
        const send = (status: number, body: Record<string, unknown>) => {
          res.statusCode = status
          res.setHeader('content-type', 'application/json; charset=utf-8')
          res.setHeader('cache-control', 'no-store')
          res.end(JSON.stringify(body))
        }
        const refused = refusal(req.method, req.headers, token, req.socket.remoteAddress)
        if (refused) return send(refused.status, { error: refused.error })
        const action = (req.url ?? '').replace(/^\//, '').replace(/[?#].*$/, '')
        readBody(req)
          .then((text) => api.handle(action, text ? JSON.parse(text) : {}))
          .then((r) => send(r.status, r.body), (e: unknown) => {
            if (!(e instanceof TooLarge)) return send(400, { error: e instanceof Error ? e.message : String(e) })
            // The rest of the body is not wanted: answer, then drop the connection.
            res.setHeader('connection', 'close')
            res.once('finish', () => req.destroy())
            send(413, { error: `a request body may be at most ${MAX_BODY} bytes` })
          })
      })
    },
    // The editor already shows what it saved, created, moved or deleted: only a change made outside
    // it reaches the page. `post` so this also drops what the glob-import plugin adds for a new or
    // removed scene file (that would reload the page in the middle of a save).
    hotUpdate: {
      order: 'post',
      async handler({ file, type, read, modules }) {
        if (!own.has(file)) return
        const wrote = own.get(file) // read now: another save may replace it while the file is read
        let now: string | null = null
        if (type !== 'delete') {
          try {
            now = hashOf(await read())
          } catch {
            now = null
          }
        }
        if (wrote !== now) return void (own.get(file) === wrote && own.delete(file))
        // Nothing is sent to the page, but the next page load must see the file as it is now:
        // the scene module itself and, for a new or removed file, the module that globs the scenes.
        for (const mod of modules) this.environment.moduleGraph.invalidateModule(mod)
        return []
      },
    },
  }
}
