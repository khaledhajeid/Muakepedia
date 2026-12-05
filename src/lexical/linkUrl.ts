/**
 * Links an editor may store: web (http/https), email (mailto:), a path on this site, or an
 * anchor on the same page. Anything else (`javascript:`, `data:`, `file:`, protocol-relative
 * `//host`) is refused, so a stored link is always safe to render as an <a href>.
 */
export function isSafeLinkUrl(url: unknown): boolean {
  if (typeof url !== 'string') return false
  const value = url.trim()
  if (!value || /\s/.test(value)) return false
  if (value.startsWith('#')) return value.length > 1
  if (value.startsWith('/')) return !value.startsWith('//') && !value.startsWith('/\\')
  // Control characters could hide a scheme from a naive check; reject outright.
  if (/[\u0000-\u001f\u007f]/.test(value)) return false
  const scheme = /^([a-z][a-z\d+.-]*):/i.exec(value)?.[1]?.toLowerCase()
  if (scheme === 'http' || scheme === 'https') return /^https?:\/\/[^/?#]+/i.test(value)
  if (scheme === 'mailto') return value.length > 'mailto:'.length
  return false
}
