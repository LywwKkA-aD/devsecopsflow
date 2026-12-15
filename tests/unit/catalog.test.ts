import { existsSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import '../../src/components'
import { CATALOG, componentInfo, variantsOf } from '../../src/components/catalog'
import { componentsMarkdown } from '../../src/components/catalogDoc'
import { listComponents } from '../../src/components/registry'

describe('component catalog', () => {
  it('lists exactly the registered components, each under its own category', () => {
    const registered = listComponents().filter((c) => !c.type.startsWith('__test-'))
    const catalogued = Object.entries(CATALOG).flatMap(([category, types]) => Object.keys(types).map((type) => `${category}/${type}`))
    expect(registered.map((c) => `${c.def.category}/${c.type}`).sort()).toEqual([...catalogued].sort())
  })
  it('has a one-line summary for every type', () => {
    for (const types of Object.values(CATALOG)) {
      for (const [type, info] of Object.entries(types)) {
        expect(info.summary.length, type).toBeGreaterThan(8)
        expect(info.summary, type).not.toContain('\n')
        expect(info.summary, type).not.toContain('|')
      }
    }
  })
  it('looks up info and variants', () => {
    expect(componentInfo('database')?.category).toBe('data')
    expect(variantsOf('database')).toEqual(['columnar', 'kv'])
    expect(variantsOf('box')).toEqual([])
    expect(componentInfo('nope')).toBeUndefined()
    expect(componentInfo('toString')).toBeUndefined()
  })
  it('docs/components.md is up to date (npm run scene -- components)', () => {
    const file = 'docs/components.md'
    expect(existsSync(file)).toBe(true)
    expect(readFileSync(file, 'utf8')).toBe(componentsMarkdown())
  })
})
