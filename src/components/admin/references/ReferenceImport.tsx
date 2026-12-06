'use client'

import { Button, useConfig, useForm } from '@payloadcms/ui'
import Link from 'next/link'
import { useId, useState, type FormEvent } from 'react'

import { ar } from '@/i18n/ar'

const t = ar.references.import

type Existing = { id: number; label?: string | null }
type Result =
  | { kind: 'done'; warnings: string[] }
  | { kind: 'existing'; existing: Existing }
  | { kind: 'error'; message: string }

/** Fields an import never overwrites: the editor's own judgement about the source. */
const KEPT = ['tier', 'note'] as const

/**
 * At the top of a new reference: paste a DOI, a BibTeX entry or an RIS record and the form is
 * filled from it (POST /api/references/import), to be checked and saved by hand. The tier and
 * note the editor already chose stay. A DOI already in the library links to that reference.
 */
export function ReferenceImport() {
  const {
    config: {
      routes: { admin, api },
      serverURL,
    },
  } = useConfig()
  const { getData, reset, setModified } = useForm()
  const [input, setInput] = useState('')
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState<Result | null>(null)
  const id = useId()

  const submit = async (event?: FormEvent) => {
    event?.preventDefault()
    if (busy) return
    setBusy(true)
    setResult(null)
    try {
      const res = await fetch(`${serverURL}${api}/references/import`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ input }),
      })
      const body = (await res.json().catch(() => ({}))) as {
        message?: string
        data?: Record<string, unknown>
        warnings?: string[]
        existing?: Existing | null
      }
      if (!res.ok || !body.data) {
        setResult({ kind: 'error', message: body.message ?? t.failed })
        return
      }
      if (body.existing) {
        setResult({ kind: 'existing', existing: body.existing })
        return
      }
      const current = getData()
      const kept = Object.fromEntries(KEPT.map((key) => [key, current[key]]))
      await reset({ ...body.data, ...kept })
      setModified(true)
      setInput('')
      setResult({ kind: 'done', warnings: body.warnings ?? [] })
    } catch {
      setResult({ kind: 'error', message: t.failed })
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="mk-ref-import" aria-labelledby={`${id}-title`}>
      <h2 className="mk-ref-import__title" id={`${id}-title`}>
        {t.title}
      </h2>
      <p className="mk-ref-import__hint" id={`${id}-hint`}>
        {t.hint}
      </p>
      <div className="mk-ref-import__row">
        <textarea
          className="mk-ref-import__input"
          aria-labelledby={`${id}-title`}
          aria-describedby={`${id}-hint`}
          dir="ltr"
          rows={3}
          spellCheck={false}
          placeholder={t.placeholder}
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) void submit()
          }}
        />
        <Button
          buttonStyle="secondary"
          size="medium"
          disabled={busy || !input.trim()}
          onClick={() => void submit()}
        >
          {busy ? t.busy : t.button}
        </Button>
      </div>
      <div className="mk-ref-import__status" role="status" aria-live="polite">
        {result?.kind === 'error' && <p className="mk-ref-import__error">{result.message}</p>}
        {result?.kind === 'existing' && (
          <p>
            {t.existing}{' '}
            <Link href={`${serverURL}${admin}/collections/references/${result.existing.id}`}>
              {result.existing.label ?? result.existing.id}
            </Link>
          </p>
        )}
        {result?.kind === 'done' && (
          <>
            <p className="mk-ref-import__done">{t.done}</p>
            {result.warnings.length > 0 && (
              <ul className="mk-ref-import__warnings">
                {result.warnings.map((w) => (
                  <li key={w}>{w}</li>
                ))}
              </ul>
            )}
          </>
        )}
      </div>
    </section>
  )
}
