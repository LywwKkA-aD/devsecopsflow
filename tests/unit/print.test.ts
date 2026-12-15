import { describe, expect, it } from 'vitest'
import { printKey, printScene, printSceneFile, printString, printValue } from '../../server/print'
import type { Scene } from '../../src/model/types'
import { evalScene } from './helpers/evalScene'

describe('printString', () => {
  it('uses single quotes, and double quotes when that avoids an escape', () => {
    expect(printString('abc')).toBe("'abc'")
    expect(printString("it's")).toBe('"it\'s"')
    expect(printString('both \' and "')).toBe("'both \\' and \"'")
  })
  it('escapes backslashes, control characters and line separators', () => {
    expect(printString('a\\b\nc\td\r')).toBe("'a\\\\b\\nc\\td\\r'")
    expect(printString('\u2028\u0001')).toBe("'\\u2028\\u0001'")
  })
  it('keeps backticks, ${ and non-ASCII text as they are', () => {
    expect(printString('`code` ${x} Žluťoučký кот 🙂')).toBe("'`code` ${x} Žluťoučký кот 🙂'")
  })
  it('escapes half a surrogate pair, which a UTF-8 file cannot hold', () => {
    expect(printString('a\ud83db')).toBe("'a\\ud83db'")
    expect(Buffer.from(printString('\udc00'), 'utf8').toString('utf8')).toBe("'\\udc00'")
  })
  it.each(['', "'", '"', '\\', '\n', '</script>', ' ', 'a\\', "\\'", '\0', '\ud83d', 'x\udc00y'])('round-trips %j through eval', (s) => {
    expect(new Function(`return ${printString(s)}`)()).toBe(s)
  })
})

describe('printKey', () => {
  it('quotes only keys that are not identifiers', () => {
    expect(printKey('abc_1')).toBe('abc_1')
    expect(printKey('a-b')).toBe("'a-b'")
    expect(printKey('1a')).toBe("'1a'")
    expect(printKey('')).toBe("''")
  })
})

describe('printValue', () => {
  it('prints scalars and short containers on one line', () => {
    expect(printValue(null)).toBe('null')
    expect(printValue(-1.5)).toBe('-1.5')
    expect(printValue(-0)).toBe('0')
    expect(printValue([1, 'a', true, null])).toBe("[1, 'a', true, null]")
    expect(printValue({ a: 1, 'b-c': [2] })).toBe("{ a: 1, 'b-c': [2] }")
    expect(printValue({})).toBe('{}')
    expect(printValue([])).toBe('[]')
  })
  it('skips undefined object values', () => {
    expect(printValue({ a: 1, b: undefined })).toBe('{ a: 1 }')
    expect(printValue({ b: undefined })).toBe('{}')
  })
  it('breaks a value that does not fit, one entry per line, nested ones only when needed', () => {
    const long = { title: 'x'.repeat(60), body: 'y'.repeat(60), show: ['a', 'b'] }
    expect(printValue(long, '  ')).toBe(`{\n    title: '${'x'.repeat(60)}',\n    body: '${'y'.repeat(60)}',\n    show: ['a', 'b'],\n  }`)
  })
  it('takes the starting column into account', () => {
    const v = { a: 'x'.repeat(40), b: 'y'.repeat(40) }
    expect(printValue(v, '', 0)).not.toContain('\n')
    expect(printValue(v, '', 40)).toContain('\n')
  })
  it('refuses what a scene cannot hold', () => {
    expect(() => printValue(NaN)).toThrow()
    expect(() => printValue(() => 1)).toThrow()
  })
})

describe('printScene', () => {
  const scene: Scene = {
    steps: [{ title: 'One', show: '*' }],
    nodes: { a: { type: 'box', at: [0, 0], label: "it's" }, 'b-2': { type: 'box', at: [1.5, 0] } },
    title: 'T', id: 'x', edges: { e: { from: 'a', to: 'b-2' } },
  }
  it('orders the scene keys and puts nodes, edges and steps one per line', () => {
    expect(printScene(scene)).toBe(`{
  id: 'x',
  title: 'T',
  nodes: {
    a: { type: 'box', at: [0, 0], label: "it's" },
    'b-2': { type: 'box', at: [1.5, 0] },
  },
  edges: {
    e: { from: 'a', to: 'b-2' },
  },
  steps: [
    { title: 'One', show: '*' },
  ],
}`)
  })
  it('prints a file that evaluates back to the scene', async () => {
    const file = printSceneFile(scene, '../model/defineScene', '/** Notes. */')
    expect(file.startsWith("import { defineScene } from '../model/defineScene'\n\n/** Notes. */\nexport default defineScene({")).toBe(true)
    expect(await evalScene(file)).toEqual(scene)
  })
})
