const ESCAPES: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }
const escapeHtml = (s: string): string => s.replace(/[&<>"']/g, (c) => ESCAPES[c])

/** Ids used in `[[text|id]]` references (plain `[[term]]` has no id). */
export function markupRefs(text: string): string[] {
  return [...text.matchAll(/\[\[[^\]|]*\|([^\]]+)\]\]/g)].map((m) => m[1].trim())
}

/** Inline rules on already-escaped text; `code` is extracted first so its content stays literal. */
function inline(escaped: string): string {
  const codes: string[] = []
  let s = escaped.replace(/`([^`]+)`/g, (_, c: string) => `\u0000${codes.push(c) - 1}\u0000`)
  s = s.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
  s = s.replace(/\[\[([^\]|]*)\|([^\]]+)\]\]/g, (_, t: string, id: string) =>
    `<span class="term" data-ref="${id.trim()}">${t}</span>`)
  s = s.replace(/\[\[([^\]|]+)\]\]/g, '<span class="term">$1</span>')
  return s.replace(/\u0000(\d+)\u0000/g, (_, i: string) => `<code>${codes[Number(i)]}</code>`)
}

/** Safe HTML for step bodies: escapes everything, then applies a tiny markup subset. */
export function parseMarkup(text: string): string {
  const out: string[] = []
  let para: string[] = []
  let items: string[] = []
  const flushPara = () => {
    if (para.length) out.push(`<p>${inline(escapeHtml(para.join(' ')))}</p>`)
    para = []
  }
  const flushList = () => {
    if (items.length) out.push(`<ul>${items.map((i) => `<li>${inline(escapeHtml(i))}</li>`).join('')}</ul>`)
    items = []
  }
  for (const line of text.split('\n')) {
    if (line.startsWith('- ')) {
      flushPara()
      items.push(line.slice(2))
    } else if (line.trim() === '') {
      flushPara()
      flushList()
    } else {
      flushList()
      para.push(line.trim())
    }
  }
  flushPara()
  flushList()
  return out.join('')
}
