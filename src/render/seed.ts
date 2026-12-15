/**
 * FNV-1a 32-bit hash of the UTF-16 code units of `s`, reduced into `1..2^31-1`
 * (a valid, non-zero rough.js seed). Same input always gives the same seed.
 */
export function hashSeed(s: string): number {
  let h = 0x811c9dc5
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i)
    h = Math.imul(h, 0x01000193) >>> 0
  }
  return (h % 0x7fffffff) + 1
}
