import { execFileSync } from 'node:child_process'
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'

const ROOT = resolve(__dirname, '../..')
const VITE = join(ROOT, 'node_modules', '.bin', 'vite')
const dirs: string[] = []

/** `vite build` of the real app into a fresh temp dir (never `dist/`); returns every output file's text. */
function build(env: Record<string, string>): Map<string, string> {
  const out = mkdtempSync(join(tmpdir(), 'devsecopsflow-build-'))
  dirs.push(out)
  const { VITE_PRIVATE_SCENES: _, ...base } = process.env
  execFileSync(VITE, ['build', '--outDir', out, '--emptyOutDir', '--logLevel', 'error'], {
    cwd: ROOT,
    env: { ...base, NODE_ENV: 'production', ...env },
    stdio: 'pipe',
  })
  const files = new Map<string, string>()
  const walk = (dir: string) => {
    for (const e of readdirSync(dir, { withFileTypes: true })) {
      const p = join(dir, e.name)
      if (e.isDirectory()) walk(p)
      else files.set(p.slice(out.length + 1), readFileSync(p, 'latin1'))
    }
  }
  walk(out)
  return files
}

const containing = (files: Map<string, string>, needle: RegExp) =>
  [...files].filter(([name, text]) => needle.test(name) || needle.test(text)).map(([name]) => name)

afterAll(() => {
  for (const d of dirs) rmSync(d, { recursive: true, force: true })
})

const WORK = join(ROOT, 'src', 'scenes', 'work')
/** Ids of the git-ignored work scenes present in this checkout (none in a fresh clone). */
const workIds = existsSync(WORK)
  ? readdirSync(WORK, { recursive: true, encoding: 'utf8' }).filter((f) => f.endsWith('.ts')).map((f) => `work/${f.replace(/\.ts$/, '')}`)
  : []
const FIXTURE_IDS = readdirSync(join(ROOT, 'tests', 'fixtures', 'scenes')).map((f) => f.replace(/\.ts$/, ''))
const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

// Work scenes show real hosts and security boundaries: a public build must not ship them, nor the test fixtures.
describe('private scenes in the build', { timeout: 120_000 }, () => {
  it('a public build contains no work scene, catalog or test fixture', () => {
    const files = build({})
    expect(files.size).toBeGreaterThan(0)
    const ids = [...workIds, ...FIXTURE_IDS].map(escape)
    expect(containing(files, new RegExp(['src/scenes/work', 'src/catalogs/work', 'tests/fixtures', ...ids].join('|')))).toEqual([])
  })

  // The editor writes files through the dev server; a build has no use for it.
  it('a build contains nothing of the editor', () => {
    const files = build({})
    expect(containing(files, /__editor|x-editor-token|ed-inspector|ed-toolbar|ed-dialog/)).toEqual([])
    expect([...files.keys()].filter((name) => /editor/i.test(name))).toEqual([])
  })

  it.skipIf(workIds.length === 0)('VITE_PRIVATE_SCENES=1 builds the work scenes in', () => {
    const files = build({ VITE_PRIVATE_SCENES: '1' })
    for (const id of workIds) expect(containing(files, new RegExp(escape(id))).length, id).toBeGreaterThan(0)
  })
})
