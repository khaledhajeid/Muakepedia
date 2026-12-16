import { ar } from '@/i18n/ar'
import { publicPathOf } from '@/lib/arabicRoutes'

/** The classification tree page (P3-03); node pages sit below it (P3-04). */
export const TREE_PATH = '/التصنيف'

/**
 * The site's sections, in the masthead and the footer (P3-01). A section is listed only
 * once its page exists: no link to a page that isn't there (DESIGN.md). Each joins with
 * its task: the classification tree (P3-03), the A–Z index (P3-14), about (P3-16), the
 * policies (P3-17) and contact (P3-18).
 */

export type NavLink = {
  href: string
  label: string
  /** Also in the masthead; otherwise in the footer only. */
  header?: boolean
}

export const SITE_SECTIONS: readonly NavLink[] = [
  { href: TREE_PATH, label: ar.treePage.nav, header: true },
]

export const headerLinks = (links: readonly NavLink[]) => links.filter((l) => l.header)

/** Whether `href` is the current page or one under it, for `aria-current`. */
export function isCurrent(pathname: string | null, href: string): boolean {
  if (!pathname) return false
  let path = pathname
  try {
    path = decodeURI(pathname)
  } catch {
    // A malformed escape is no section of ours.
  }
  path = publicPathOf(path.normalize('NFC').replace(/\/+$/, '') || '/')
  return href === '/' ? path === '/' : path === href || path.startsWith(`${href}/`)
}
