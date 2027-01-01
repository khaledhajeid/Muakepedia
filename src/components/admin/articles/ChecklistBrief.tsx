'use client'

import { useDocumentInfo, useFormFields } from '@payloadcms/ui'

import { ar } from '@/i18n/ar'

import { useChecklist } from './useChecklist'

const t = ar.checklist.brief

/** How many of what is left the sidebar names; the rest are in the checklist's own tab. */
const SHOWN = 5

/**
 * At the top of the article's sidebar (P6-08): what is still missing before it can be
 * published, from the quality checklist (P2-21), so nobody has to open its tab to find out.
 */
export function ChecklistBrief() {
  const { id } = useDocumentInfo()
  const { rows, loaded, failed } = useChecklist()
  // Nothing to do on an article whose latest version readers already see.
  const live = useFormFields(([fields]) => fields._status?.value) === 'published'
  if (!id || failed || live) return null
  const left = rows.filter((r) => r.ok === false)
  return (
    <section className="field-type mk-brief" aria-labelledby="mk-brief-title">
      <h3 id="mk-brief-title">{t.title}</h3>
      {!loaded ? (
        <p>{ar.checklist.status.checking}</p>
      ) : left.length ? (
        <>
          <ul>
            {left.slice(0, SHOWN).map((r) => (
              <li key={r.item}>{ar.checklist.items[r.item]}</li>
            ))}
          </ul>
          <p>{left.length > SHOWN ? t.more(left.length - SHOWN) : t.where}</p>
        </>
      ) : (
        <p>{t.ready}</p>
      )}
    </section>
  )
}
