import { ar } from '@/i18n/site'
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

/** The newsletter: what it is, the form, and where its emails' links lead (P4-05). */
export const NEWSLETTER_PATH = '/النشرة'

export type NavLink = {
  href: string
  label: string
  /** Also in the masthead row from 48rem; the phone menu and the footer list every section. */
  header?: boolean
}

/** Whether each section's page has something on it yet (`src/lib/siteSections.ts`). */
export type SectionContent = {
  articles: boolean
  authors: boolean
  about: boolean
  policies: boolean
  contact: boolean
}

/**
 * The site's sections, in the masthead, the phone menu and the footer (P3-01). A section
 * is listed only once its page exists and has something on it (P3-21): no link to a page
 * that isn't there or says only that it is empty (DESIGN.md). The classification tree
 * always (before its release is approved it says so); the A–Z index (P3-14) and the
 * authors (P3-15) once an article is public; about (P3-16) once it has text or a team; the
 * policies (P3-17) once a document is published; contact (P3-18) once a channel is set or
 * its form is open (P4-03).
 */
export function siteSections(content: SectionContent): NavLink[] {
  const all: [boolean, NavLink][] = [
    [true, { href: TREE_PATH, label: ar.treePage.nav, header: true }],
    [content.articles, { href: INDEX_PATH, label: ar.azPage.nav, header: true }],
    [content.authors, { href: AUTHORS_PATH, label: ar.authorPage.nav }],
    [content.about, { href: ABOUT_PATH, label: ar.aboutPage.nav, header: true }],
    [content.policies, { href: POLICIES_PATH, label: ar.policyPages.nav }],
    [content.contact, { href: CONTACT_PATH, label: ar.contactPage.nav }],
  ]
  return all.flatMap(([shown, link]) => (shown ? [link] : []))
}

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
