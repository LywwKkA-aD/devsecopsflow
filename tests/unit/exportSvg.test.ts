import { describe, expect, it } from 'vitest'
import { FONT_SUBSETS, fontFaceCss, subsetsFor } from '../../src/ui/exportSvg'

const names = (text: string, weights: number[]) => subsetsFor(text, weights).map((s) => `${s.name}-${s.weight}`)

describe('export fonts', () => {
  it('knows the four Inter subsets in 400 and 600', () => {
    expect(FONT_SUBSETS.map((s) => `${s.name}-${s.weight}`).sort()).toEqual([
      'cyrillic-400', 'cyrillic-600', 'cyrillic-ext-400', 'cyrillic-ext-600',
      'latin-400', 'latin-600', 'latin-ext-400', 'latin-ext-600',
    ])
    for (const s of FONT_SUBSETS) expect(s.url).toMatch(new RegExp(`inter-${s.name}-${s.weight}-normal\\.woff2`))
  })

  it('picks only the subsets the text needs, in the weights used', () => {
    expect(names('Web server', [400])).toEqual(['latin-400'])
    expect(names('Сервер БД', [400])).toEqual(['latin-400', 'cyrillic-400']) // the space is latin
    expect(names('Žádost', [400, 600])).toEqual(['latin-400', 'latin-ext-400', 'latin-600', 'latin-ext-600'])
    expect(names('Ѣ', [600])).toEqual(['cyrillic-ext-600'])
    expect(names('', [400])).toEqual([])
  })

  it('maps other weights to the nearest embedded one', () => {
    expect(names('a', [700])).toEqual(['latin-600'])
    expect(names('a', [300])).toEqual(['latin-400'])
  })

  it('writes one @font-face per subset with the font as a data: URI and its unicode-range', async () => {
    const loaded: string[] = []
    const css = await fontFaceCss('Сервер БД', [400], async (url) => {
      loaded.push(url)
      return 'QUJD'
    })
    expect(loaded).toHaveLength(2)
    const faces = css.match(/@font-face \{[^}]*\}/g) ?? []
    expect(faces).toHaveLength(2)
    for (const f of faces) {
      expect(f).toContain("font-family: 'Inter'")
      expect(f).toContain('font-weight: 400')
      expect(f).toContain("src: url(data:font/woff2;base64,QUJD) format('woff2')")
      expect(f).toMatch(/unicode-range: U\+[0-9A-F]+/)
    }
  })

  it('leaves a subset out when it cannot be loaded', async () => {
    const css = await fontFaceCss('Сервер БД', [400], async (url) => {
      if (url.includes('cyrillic')) throw new Error('offline')
      return 'QUJD'
    })
    expect(css.match(/@font-face/g)).toHaveLength(1)
  })
})
