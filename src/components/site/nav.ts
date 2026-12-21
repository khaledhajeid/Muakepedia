import { ar } from '@/i18n/ar'
import { publicPathOf } from '@/lib/arabicRoutes'

/** The classification tree page (P3-03); node pages sit below it (P3-04). */
export const TREE_PATH = '/التصنيف'

/** The A–Z index (P3-14). */
export const INDEX_PATH = '/الفهرس'

/** The authors (P3-15); each author's page sits below it. */
export const AUTHORS_PATH = '/المؤلفون'

/** About the encyclopedia and its team (P3-16). */
export const ABOUT_PATH = '/عن-الموسوعة'

/** The policies and the foundational documents (P3-17). */
export const POLICIES_PATH = '/السياسات'

/** Contact: the official channels and, from P4-03, the form (P3-18). */
export const CONTACT_PATH = '/اتصل-بنا'

/**
 * The site's sections, in the masthead and the footer (P3-01). A section is listed only
 * once its page exists: no link to a page that isn't there (DESIGN.md). Each joins with
 * its task: the classification tree (P3-03), the A–Z index (P3-14), the authors (P3-15,
 * footer only), about (P3-16), the policies (P3-17) and contact (P3-18).
 */

export type NavLink = {
  href: string
  label: string
  /** Also in the masthead; otherwise in the footer only. */
  header?: boolean
}

export const SITE_SECTIONS: readonly NavLink[] = [
  { href: TREE_PATH, label: ar.treePage.nav, header: true },
  { href: INDEX_PATH, label: ar.azPage.nav, header: true },
  { href: AUTHORS_PATH, label: ar.authorPage.nav },
  { href: ABOUT_PATH, label: ar.aboutPage.nav },
  { href: POLICIES_PATH, label: ar.policyPages.nav },
  { href: CONTACT_PATH, label: ar.contactPage.nav },
]

export const headerLinks = (links: readonly NavLink[]) => links.filter((l) => l.header)

/** A path as a section sees it: decoded, NFC, no trailing slash, by its public address. */
function sitePath(pathname: string): string {
  let path = pathname
  try {
    path = decodeURI(pathname)
  } catch {
    // A malformed escape is no section of ours.
  }
  return publicPathOf(path.normalize('NFC').replace(/\/+$/, '') || '/')
}

/** Whether `href` is the current page or one under it. */
export function isCurrent(pathname: string | null, href: string): boolean {
  if (!pathname) return false
  const path = sitePath(pathname)
  return href === '/' ? path === '/' : path === href || path.startsWith(`${href}/`)
}

/**
 * A section link's `aria-current`: `page` on the section's own page, `true` on a page within
 * it (a node's page within the tree), nothing elsewhere.
 */
export function ariaCurrent(pathname: string | null, href: string): 'page' | 'true' | undefined {
  if (!isCurrent(pathname, href)) return undefined
  return sitePath(pathname as string) === href ? 'page' : 'true'
}
