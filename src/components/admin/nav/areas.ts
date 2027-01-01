import { ar } from '@/i18n/ar'

/*
 * The admin's menu (P6-08): nine areas instead of one long list. Each holds the collections
 * and site pages that belong to one kind of work, the most used first; opening the area opens
 * that one. What a person may not see is left out, and an area left empty disappears.
 */

export const AREA_IDS = [
  'articles',
  'review',
  'terms',
  'dossiers',
  'tree',
  'library',
  'site',
  'accounts',
] as const
export type AreaId = (typeof AREA_IDS)[number]

export const AREAS: Record<AreaId, readonly string[]> = {
  articles: ['articles', 'import', 'withdrawals'],
  review: [
    'revision-requests',
    'feedback',
    'review-reports',
    'editorial-decisions',
    'article-checklists',
    'quality-samples',
    'link-checks',
  ],
  terms: ['concepts', 'terms', 'concept-history'],
  dossiers: ['dossiers', 'dossier-assessments', 'dossier-decisions'],
  tree: [
    'classification-nodes',
    'node-proposals',
    'node-relations',
    'infobox-templates',
    'node-changes',
    'tree-releases',
  ],
  library: ['references', 'authors', 'media'],
  site: [
    'home',
    'about',
    'editorial-policy',
    'theoretical-framework',
    'team-members',
    'documents',
    'contact-messages',
    'newsletter-subscribers',
    'redirects',
    'site-settings',
  ],
  accounts: ['users', 'editorial-standards', 'audit-log'],
}

export type NavItem = { slug: string; label: string; href: string }
export type NavArea = { id: AreaId; label: string; items: NavItem[] }

/** The viewer's items in their areas. One no area names goes under the last, never lost. */
export function areasOf(items: NavItem[]): NavArea[] {
  const bySlug = new Map(items.map((item) => [item.slug, item]))
  const named = new Set(Object.values(AREAS).flat())
  return AREA_IDS.map((id) => {
    const label = ar.admin.nav.areas[id]
    const own = [
      ...AREAS[id].flatMap((slug) => bySlug.get(slug) ?? []),
      ...(id === 'accounts' ? items.filter((item) => !named.has(item.slug)) : []),
    ]
    return {
      id,
      label,
      // Two lines of the same name, one under the other, say nothing.
      items: own.map((item) =>
        item.label === label ? { ...item, label: ar.admin.nav.all[id] ?? label } : item,
      ),
    }
  }).filter((area) => area.items.length > 0)
}

/** Whether the page at `pathname` belongs to the item at `href`. */
export const isAt = (pathname: string, href: string) =>
  pathname === href || pathname.startsWith(`${href}/`)
