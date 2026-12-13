'use client'

import { useConfig, useDocumentInfo, useFormFields, useFormModified } from '@payloadcms/ui'
import { useEffect, useState } from 'react'

import {
  ATTESTED_ITEMS,
  type AttestedItem,
  type AutoResult,
  CHECKLIST_ITEMS,
  type ChecklistItem,
} from '@/editorial/checklist'
import { ar } from '@/i18n/ar'

const t = ar.checklist

const digits = (n: number) => String(n).replace(/\d/g, (d) => '٠١٢٣٤٥٦٧٨٩'[Number(d)])
const dateFormat = new Intl.DateTimeFormat('ar-u-nu-arab', { dateStyle: 'long' })

const isAttested = (item: ChecklistItem): item is AttestedItem =>
  (ATTESTED_ITEMS as readonly string[]).includes(item)

/** What an automatic item found, in words, when it falls short. */
function detail(result: AutoResult): string | null {
  switch (result.item) {
    case 'level':
      return (
        [result.level ? null : t.details.level, result.dossier ? null : t.details.dossier]
          .filter(Boolean)
          .join(' ') || null
      )
    case 'code':
      return result.ok ? null : t.details.code
    case 'minReferences':
      if (result.min == null) return t.details.noLevel
      return (
        [
          result.countOk ? null : t.details.references(result.count, result.min),
          result.tiersOk ? null : t.details.tiers,
          result.equivalents && !result.countOk ? t.details.equivalents(result.equivalents) : null,
        ]
          .filter(Boolean)
          .join(' ') || null
      )
    case 'terms':
      return result.unregistered
        ? t.details.terms(result.unregistered)
        : result.linked
          ? t.details.termsLinked(result.linked)
          : null
    case 'review':
      return result.excepted ? t.details.excepted : result.ok ? null : t.details.reviewMissing
    case 'disclosures':
      return result.ok
        ? null
        : t.details.disclosures(result.missing.map((g) => t.disclosureGaps[g]).join('، '))
    case 'media':
      return result.ok ? null : t.details.media(result.incomplete)
    case 'links':
      return (
        [
          result.unpublished ? t.details.links(result.unpublished) : null,
          result.hierarchy ? null : t.details.noHierarchy,
          result.minRelations != null && result.relations < result.minRelations
            ? t.details.fewRelations(result.relations, result.minRelations)
            : null,
        ]
          .filter(Boolean)
          .join(' ') || null
      )
    case 'metadata':
      return result.ok
        ? null
        : t.details.metadata(result.missing.map((f) => t.metadataFields[f]).join('، '))
  }
}

type Row = { item: ChecklistItem; ok: boolean | null; status: string; note: string | null }

/**
 * The quality checklist at a glance (P2-21): table 13's sixteen items in order, each met or
 * not. The server's checks come from `GET /api/articles/:id/checklist` for the saved draft
 * (refreshed on every save); the editor's attestations and signature from the form below.
 */
export function ChecklistStatus() {
  const { id, lastUpdateTime } = useDocumentInfo()
  const modified = useFormModified()
  const {
    config: {
      routes: { api },
      serverURL,
    },
  } = useConfig()
  const form = useFormFields(([fields]) => ({
    attested: Object.fromEntries(
      ATTESTED_ITEMS.map((item) => [item, fields[`checklist.${item}`]?.value === true]),
    ) as Record<AttestedItem, boolean>,
    signed: fields['checklist.signed']?.value === true,
    signedAt: fields['checklist.signedAt']?.value as string | null | undefined,
  }))
  const [auto, setAuto] = useState<AutoResult[] | null>(null)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    if (!id) return
    const controller = new AbortController()
    fetch(`${serverURL}${api}/articles/${id}/checklist`, {
      credentials: 'include',
      signal: controller.signal,
    })
      .then(async (res) => {
        if (!res.ok) throw new Error()
        setAuto(((await res.json()) as { items: AutoResult[] }).items)
        setFailed(false)
      })
      .catch((err: unknown) => {
        if ((err as Error)?.name !== 'AbortError') setFailed(true)
      })
    return () => controller.abort()
  }, [id, lastUpdateTime, api, serverURL])

  const autoOf = new Map((auto ?? []).map((r) => [r.item, r]))
  const rows: Row[] = CHECKLIST_ITEMS.map((item) => {
    if (item === 'signature') {
      return {
        item,
        ok: form.signed,
        status: form.signed ? t.status.passed : t.status.unsigned,
        note:
          form.signed && form.signedAt
            ? t.status.signed(dateFormat.format(new Date(form.signedAt)))
            : null,
      }
    }
    const result = autoOf.get(item as AutoResult['item'])
    const attestedOk = isAttested(item) ? form.attested[item] : true
    if (!result && !isAttested(item)) {
      return { item, ok: null, status: auto ? t.status.failed : t.status.checking, note: null }
    }
    if (!result) {
      return {
        item,
        ok: attestedOk,
        status: attestedOk ? t.status.attested : t.status.awaiting,
        note: null,
      }
    }
    const ok = result.ok && attestedOk
    return {
      item,
      ok,
      status: ok ? t.status.passed : t.status.failed,
      note:
        [detail(result), attestedOk ? null : t.status.awaiting].filter(Boolean).join(' ') || null,
    }
  })
  const done = rows.filter((r) => r.ok).length

  if (!id) return null
  return (
    <section className="field-type mk-checklist" aria-labelledby="mk-checklist-title">
      <div className="mk-checklist__head">
        <h3 id="mk-checklist-title" className="mk-checklist__title">
          {ar.articles.tabs.checklist}
        </h3>
        <p className="mk-checklist__summary" aria-live="polite">
          {auto ? t.status.summary(done, rows.length) : t.status.checking}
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
