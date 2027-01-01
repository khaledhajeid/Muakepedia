'use client'

import { useDocumentInfo, useFormModified } from '@payloadcms/ui'

import { ar } from '@/i18n/ar'

import { useChecklist } from './useChecklist'

const t = ar.checklist

const digits = (n: number) => String(n).replace(/\d/g, (d) => '٠١٢٣٤٥٦٧٨٩'[Number(d)])

/** The quality checklist at a glance (P2-21): table 13's sixteen items in order. */
export function ChecklistStatus() {
  const { id } = useDocumentInfo()
  const modified = useFormModified()
  const { rows, loaded, failed } = useChecklist()
  const done = rows.filter((r) => r.ok).length

  if (!id) return null
  return (
    <section className="field-type mk-checklist" aria-labelledby="mk-checklist-title">
      <div className="mk-checklist__head">
        <h3 id="mk-checklist-title" className="mk-checklist__title">
          {ar.articles.tabs.checklist}
        </h3>
        <p className="mk-checklist__summary" aria-live="polite">
          {loaded ? t.status.summary(done, rows.length) : t.status.checking}
        </p>
      </div>
      <p className="field-description">{t.intro}</p>
      {failed ? (
        <p className="field-description mk-checklist__error" role="alert">
          {t.status.unavailable}
        </p>
      ) : null}
      {modified ? <p className="field-description">{t.status.unsaved}</p> : null}
      <ol className="mk-checklist__items">
        {rows.map((row, i) => (
          <li
            key={row.item}
            className="mk-checklist__item"
            data-state={row.ok == null ? 'pending' : row.ok ? 'met' : 'unmet'}
          >
            <span className="mk-checklist__number" aria-hidden="true">
              {digits(i + 1)}
            </span>
            <span className="mk-checklist__label">{t.items[row.item]}</span>
            <span className="mk-checklist__status">{row.status}</span>
            {row.note ? <span className="mk-checklist__note">{row.note}</span> : null}
          </li>
        ))}
      </ol>
    </section>
  )
}
