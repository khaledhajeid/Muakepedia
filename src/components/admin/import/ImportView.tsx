import { DefaultTemplate } from '@payloadcms/next/templates'
import { Gutter } from '@payloadcms/ui'
import { redirect } from 'next/navigation'
import type { AdminViewServerProps } from 'payload'

import { hasRole } from '@/access/roles'
import { ar } from '@/i18n/ar'

import { ImportPanel } from './ImportPanel'

const t = ar.import

/**
 * `/admin/import` (P6-01): existing articles from Word files, and authors, references and
 * articles from sheets. For editors and the Super Admin. The page only decides what is shown:
 * everything it saves goes through the collections' own API and access rules.
 */
export function ImportView({ initPageResult, params, searchParams }: AdminViewServerProps) {
  const { req, locale, permissions, visibleEntities } = initPageResult
  // Payload serves custom views to anyone; signed out, this one leads to the sign-in page.
  if (!req.user) redirect(`${req.payload.config.routes.admin}/login`)
  return (
    <DefaultTemplate
      i18n={req.i18n}
      locale={locale}
      params={params}
      payload={req.payload}
      permissions={permissions}
      req={req}
      searchParams={searchParams}
      user={req.user}
      visibleEntities={visibleEntities}
    >
      <Gutter className="mk-import">
        <h1 className="mk-import__title">{t.title}</h1>
        {hasRole(req.user, 'superAdmin', 'editor') ? (
          <>
            <p className="mk-import__intro">{t.intro}</p>
            <ImportPanel />
          </>
        ) : (
          <p className="mk-import__intro">{t.notAllowed}</p>
        )}
      </Gutter>
    </DefaultTemplate>
  )
}
