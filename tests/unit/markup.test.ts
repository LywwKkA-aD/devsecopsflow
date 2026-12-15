// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest'
import { markupRefs, parseMarkup } from '../../src/model/markup'

describe('parseMarkup', () => {
  it('escapes html', () => {
    expect(parseMarkup('<b>')).toBe('<p>&lt;b&gt;</p>')
    expect(parseMarkup(`& " '`)).toBe('<p>&amp; &quot; &#39;</p>')
  })
  it('bold', () => {
    expect(parseMarkup('**x**')).toBe('<p><strong>x</strong></p>')
  })
  it('code escapes and protects', () => {
    expect(parseMarkup('`a<b`')).toBe('<p><code>a&lt;b</code></p>')
    expect(parseMarkup('`**x**`')).toBe('<p><code>**x**</code></p>')
  })
  it('terms and refs', () => {
    expect(parseMarkup('[[TTL]]')).toBe('<p><span class="term">TTL</span></p>')
    expect(parseMarkup('[[кэш|cache]]')).toBe('<p><span class="term" data-ref="cache">кэш</span></p>')
  })
  it('lists, paragraphs, joins', () => {
    expect(parseMarkup('- a\n- **b**')).toBe('<ul><li>a</li><li><strong>b</strong></li></ul>')
    expect(parseMarkup('a\nb\n\nc')).toBe('<p>a b</p><p>c</p>')
    expect(parseMarkup('x\n- a\ny')).toBe('<p>x</p><ul><li>a</li></ul><p>y</p>')
  })
  it('a quote or tag in a reference cannot leave its attribute or text', () => {
    expect(parseMarkup('[[x|" onmouseover=alert(1) a="]]')).toBe(
      '<p><span class="term" data-ref="&quot; onmouseover=alert(1) a=&quot;">x</span></p>')
    expect(parseMarkup("[[<img src=x onerror=alert(1)>|id']]")).toBe(
      '<p><span class="term" data-ref="id&#39;">&lt;img src=x onerror=alert(1)&gt;</span></p>')
    const host = document.createElement('div')
    host.innerHTML = parseMarkup([
      '[[x|" onmouseover=alert(1) a="]] [[<script>alert(1)</script>|y]] **[[b|"><img src=x onerror=alert(1)>]]**',
      '- `<svg onload=alert(1)>` [[t|\'><a href=javascript:alert(1)>]]',
    ].join('\n'))
    const tags = new Set([...host.querySelectorAll('*')].map((e) => e.tagName.toLowerCase()))
    expect([...tags].every((t) => ['p', 'ul', 'li', 'strong', 'span', 'code'].includes(t))).toBe(true)
    const attrs = new Set([...host.querySelectorAll('*')].flatMap((e) => [...e.attributes].map((a) => a.name)))
    expect([...attrs].every((a) => a === 'class' || a === 'data-ref')).toBe(true)
  })
  it('unclosed markers stay literal', () => {
    expect(parseMarkup('**a `b [[c')).toBe('<p>**a `b [[c</p>')
  })
  it('empty input', () => {
    expect(parseMarkup('')).toBe('')
  })
})

describe('markupRefs', () => {
  it('collects ids of piped refs only', () => {
    expect(markupRefs('[[a|x]] [[b]] [[c|y]]')).toEqual(['x', 'y'])
  })
})
