'use client'

import { useInlineBlockComponentContext } from '@payloadcms/richtext-lexical/client'
import { useLexicalEditable } from '@payloadcms/richtext-lexical/lexical/react/useLexicalEditable'
import { useConfig, useFormFields } from '@payloadcms/ui'
import { useEffect, useState } from 'react'

import type { CslItem } from '@/lib/csl'

import { ar } from '../../i18n/ar'
import { type CitationFields, formatCitation, referenceId } from '../citations'

const t = ar.editor.citation

type Loaded = { csl: CslItem; label: string } | 'missing'

/** References already fetched in this admin session, by id. */
const cache = new Map<string, Promise<Loaded>>()

function loadReference(api: string, id: string): Promise<Loaded> {
  let pending = cache.get(id)
  if (!pending) {
    pending = fetch(
      `${api}/references/${encodeURIComponent(id)}?depth=0&select[csl]=true&select[label]=true`,
      { credentials: 'include' },
    )
      .then((res) => (res.ok ? res.json() : null))
      .then((doc): Loaded => (doc?.csl ? { csl: doc.csl, label: doc.label ?? '' } : 'missing'))
      .catch((): Loaded => {
        cache.delete(id)
        return 'missing'
      })
    cache.set(id, pending)
  }
  return pending
}

/**
 * The citation chip in the body: the in-text citation as readers will see it, worked out
 * from the reference, so editors can read the sentence as published. The year letter that
 * separates same-author, same-year works (2010a) is added on the public page.
 */
export const CitationChip = () => {
  const { EditButton, InlineBlockContainer, RemoveButton } = useInlineBlockComponentContext()
  const editable = useLexicalEditable()
  const { config } = useConfig()
  const fields = useFormFields(([f]) => ({
    reference: f.reference?.value,
    mode: f.mode?.value,
    volume: f.volume?.value,
    locatorType: f.locatorType?.value,
    locator: f.locator?.value,
    secondary: f.secondary?.value,
    originalAuthor: f.originalAuthor?.value,
    originalYear: f.originalYear?.value,
  })) as CitationFields
  const id = referenceId(fields)
  const [loaded, setLoaded] = useState<{ id: string; value: Loaded } | null>(null)

  useEffect(() => {
    if (id == null) return
    let live = true
    const key = String(id)
    void loadReference(`${config.serverURL}${config.routes.api}`, key).then((value) => {
      if (live) setLoaded({ id: key, value })
    })
    return () => {
      live = false
    }
  }, [id, config.serverURL, config.routes.api])

  if (!InlineBlockContainer) return null

  const current = id != null && loaded?.id === String(id) ? loaded.value : null
  let label: string
  let title: string | undefined
  let state = 'ok'
  if (id == null) {
    label = t.noReference
    state = 'empty'
  } else if (!current) {
    label = t.loading
    state = 'loading'
  } else if (current === 'missing') {
    label = t.missing
    state = 'missing'
  } else {
    label = formatCitation(fields, current.csl)
    title = current.label
  }

  return (
    <InlineBlockContainer>
      <span className="mk-citation" data-state={state} title={title} dir="auto">
        {label}
      </span>
      {editable && EditButton && RemoveButton ? (
        <div className="LexicalEditorTheme__inlineBlock__actions">
          <EditButton />
          <RemoveButton />
        </div>
      ) : null}
    </InlineBlockContainer>
  )
}
