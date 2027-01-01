import { getTranslation } from '@payloadcms/translations'
import { EntityType, groupNavItems } from '@payloadcms/ui/shared'
import type { ServerProps } from 'payload'
import { formatAdminURL } from 'payload/shared'

import { hasRole } from '@/access/roles'
import { ar } from '@/i18n/ar'

import { areasOf, type NavItem } from './areas'
import { NavClient } from './NavClient'

/**
 * The admin's menu, in place of Payload's (`admin.components.Nav`). What a person sees in it is
 * decided as Payload does: the collections and globals not hidden from them that they may read.
 */
export function Nav({ i18n, payload, permissions, user, visibleEntities }: ServerProps) {
  const { collections, globals, routes } = payload.config
  if (!permissions || !visibleEntities) return null
  const groups = groupNavItems(
    [
      ...collections
        .filter(({ slug }) => visibleEntities.collections.includes(slug))
        .map((entity) => ({ type: EntityType.collection as const, entity })),
      ...globals
        .filter(({ slug }) => visibleEntities.globals.includes(slug))
        .map((entity) => ({ type: EntityType.global as const, entity })),
    ],
    permissions,
    i18n,
  )
  const items: NavItem[] = groups
    .flatMap((group) => group.entities)
    .map(({ slug, type, label }) => ({
      slug,
      label: getTranslation(label, i18n),
      href: formatAdminURL({
        adminRoute: routes.admin,
        path: `/${type === EntityType.collection ? 'collections' : 'globals'}/${slug}`,
      }),
    }))
  // The import page (P6-01) is a view, not a collection: for those who may use it.
  if (hasRole(user, 'superAdmin', 'editor')) {
    items.push({ slug: 'import', label: ar.import.nav, href: `${routes.admin}/import` })
  }
  return <NavClient areas={areasOf(items)} home={routes.admin} />
}
