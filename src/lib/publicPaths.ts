/**
 * Public addresses of the encyclopedia's entries (docs/PLAN.md §7), in one place so the
 * redirects, sitemap and pages agree. Paths are kept decoded (Arabic letters, not
 * percent-escapes) and in NFC.
 */

export const publicPaths = {
  article: (slug: string) => `/مقالة/${slug}`,
  /** The short, permanent link by code: always redirects to the current slug. */
  articleCode: (code: string) => `/a/${code}`,
  /** One published version, fixed and citable (P2-19). */
  articleVersion: (code: string, version: string) => `/a/${code}/v/${version}`,
  node: (code: string) => `/التصنيف/${code}`,
  /** A concept of the term base (P2-26); a term's code redirects to its concept. */
  concept: (code: string) => `/t/${code}`,
  /** A research dossier (P2-27), once past the production gate. */
  dossier: (code: string) => `/d/${code}`,
  /** An author's page (P3-15), once a public article credits them. */
  author: (slug: string) => `/المؤلفون/${slug}`,
}

/** Prefixes that belong to the system, never to a redirect. */
const RESERVED = ['/admin', '/api', '/_next']

const safeDecode = (value: string): string | null => {
  try {
    return decodeURIComponent(value)
  } catch {
    return null
  }
}

/**
 * A site path in canonical form, or null when it is not one: starts with a single `/`, no
 * scheme, host, query, fragment, backslash, whitespace or `.`/`..` segment, not under a
 * system prefix. Percent-escapes are decoded and a trailing `/` dropped, so
 * `/%D9%85%D9%82%D8%A7%D9%84%D8%A9/x/` and `/مقالة/x` are the same path.
 */
export function normalizePath(input: string): string | null {
  const decoded = safeDecode(input.trim())
  if (decoded == null) return null
  const path = decoded.normalize('NFC')
  if (!path.startsWith('/') || path.startsWith('//')) return null
  if (/[\s\\?#\u0000-\u001f\u007f]/.test(path)) return null
  const trimmed = path.length > 1 ? path.replace(/\/+$/, '') : path
  if (trimmed.split('/').some((segment) => segment === '.' || segment === '..')) return null
  if (/\/\//.test(trimmed)) return null
  if (RESERVED.some((p) => trimmed === p || trimmed.startsWith(`${p}/`))) return null
  return trimmed
}

/** A slug from a route parameter (which may arrive percent-encoded), decoded and in NFC. */
export function decodeSegment(value: string): string | null {
  const decoded = safeDecode(value)
  return decoded == null ? null : decoded.normalize('NFC')
}
