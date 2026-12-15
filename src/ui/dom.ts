/** `document.createElement` with an optional class and text (always via textContent). */
export function h<K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string, text?: string): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag)
  if (cls) e.className = cls
  if (text !== undefined) e.textContent = text
  return e
}

/**
 * Whether this page can edit scene files: the dev server's editor plugin marks its pages with a
 * token, and answers only a page opened on the same machine under a loopback name.
 */
export const canEdit = (): boolean =>
  import.meta.env.DEV && ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname) && document.querySelector('meta[name="editor-token"]') !== null
