'use client'

import { Button, useConfig, useDocumentInfo, useFormFields, useFormModified } from '@payloadcms/ui'
import { useState } from 'react'

import {
  isArticleLevel,
  sectionTemplate,
  STANDARDS_SLUG,
  standardsFrom,
  type StoredStandards,
} from '@/editorial/standards'
import { ar } from '@/i18n/ar'

const t = ar.articles.levelTemplate

type Node = { type?: string; text?: string; children?: Node[] }

/** A body with nothing in it yet: only empty paragraphs. */
const isEmpty = (body: unknown) =>
  ((body as { root?: Node } | null)?.root?.children ?? []).every(
    (n) => n.type === 'paragraph' && (n.children ?? []).every((c) => !c.text?.trim()),
  )

/**
 * The new-article template (P2-17): on an article with a level and an empty body, writes the
 * level's minimum sections (EditorialStandards) into the draft as headings, then reloads so
 * the editor shows them. An ordinary draft save, with the caller's own access.
 */
export function LevelTemplate() {
  const { id } = useDocumentInfo()
  const modified = useFormModified()
  const level = useFormFields(([fields]) => fields.level?.value)
  const body = useFormFields(([fields]) => fields.body?.value)
  const {
    config: {
      routes: { api },
      serverURL,
    },
  } = useConfig()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  if (!id || !isArticleLevel(level) || !isEmpty(body)) return null

  const insert = async () => {
    if (modified) {
      setError(t.unsaved)
      return
    }
    setBusy(true)
    setError(null)
    try {
      const res = await fetch(`${serverURL}${api}/globals/${STANDARDS_SLUG}?depth=0`, {
        credentials: 'include',
      })
      if (!res.ok) throw new Error()
      const standards = standardsFrom((await res.json()) as StoredStandards)
      const saved = await fetch(`${serverURL}${api}/articles/${id}?draft=true&depth=0`, {
        method: 'PATCH',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ body: sectionTemplate(standards.levels[level].sections) }),
      })
      if (!saved.ok) throw new Error()
      window.location.reload()
    } catch {
      setError(t.failed)
      setBusy(false)
    }
  }

  return (
    <div className="field-type mk-level-template">
      <Button buttonStyle="secondary" size="small" disabled={busy} onClick={insert}>
        {t.button}
      </Button>
      <p className="field-description">{t.hint(ar.articleLevels[level])}</p>
      {error ? (
        <p className="field-description" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  )
}
