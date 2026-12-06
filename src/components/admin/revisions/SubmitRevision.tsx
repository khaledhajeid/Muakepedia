'use client'

import { Button, toast, useAuth, useConfig, useDocumentInfo } from '@payloadcms/ui'
import { useEffect, useState } from 'react'

import { ar } from '@/i18n/ar'

const t = ar.revisions.submit

type Open = { id: number; status: 'pending' | 'changesRequested' }

/**
 * On an article, for reviewers: send the draft they saved to their supervising editor
 * (a revision request), and follow the request while it is open. The server decides who it
 * goes to and refuses it when the reviewer has no unpublished changes here
 * (src/collections/RevisionRequests.ts); this panel only relays its answer.
 */
export function SubmitRevision() {
  const { user } = useAuth<{ id: number; role?: string }>()
  const { id } = useDocumentInfo()
  const {
    config: {
      routes: { admin, api },
      serverURL,
    },
  } = useConfig()
  const [open, setOpen] = useState<Open | null>(null)
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const reviewer = user?.role === 'reviewer'
  const base = `${serverURL}${api}/revision-requests`

  const userId = user?.id
  const [loaded, setLoaded] = useState(0)

  useEffect(() => {
    if (!reviewer || !id || userId == null) return
    const query = new URLSearchParams({
      'where[article][equals]': String(id),
      'where[submitter][equals]': String(userId),
      'where[status][in]': 'pending,changesRequested',
      limit: '1',
      depth: '0',
    })
    let current = true
    fetch(`${base}?${query}`, { credentials: 'include' })
      .then((res) => (res.ok ? (res.json() as Promise<{ docs: Open[] }>) : null))
      .then((body) => {
        if (current && body) setOpen(body.docs[0] ?? null)
      })
      // The panel stays in its last known state; acting on it reports any problem.
      .catch(() => {})
    return () => {
      current = false
    }
  }, [base, id, reviewer, userId, loaded])

  if (!reviewer) return null

  /** Sends a request and reports the server's own message when it refuses. */
  const act = async (init: RequestInit & { url: string }, done: string) => {
    setBusy(true)
    setError(null)
    try {
      const res = await fetch(init.url, {
        ...init,
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
      })
      if (!res.ok) {
        const body = (await res.json().catch(() => null)) as {
          errors?: { message?: string; data?: { errors?: { message?: string }[] } }[]
        } | null
        const first = body?.errors?.[0]
        setError(first?.data?.errors?.[0]?.message ?? first?.message ?? t.failed)
        return
      }
      toast.success(done)
      setNote('')
      setLoaded((n) => n + 1)
    } catch {
      setError(t.failed)
    } finally {
      setBusy(false)
    }
  }

  const submit = () =>
    act(
      { url: base, method: 'POST', body: JSON.stringify({ article: id, note: note || undefined }) },
      t.done,
    )
  const resubmit = () =>
    act(
      {
        url: `${base}/${open!.id}`,
        method: 'PATCH',
        body: JSON.stringify({ status: 'pending' }),
      },
      t.done,
    )
  const withdraw = () =>
    act(
      {
        url: `${base}/${open!.id}`,
        method: 'PATCH',
        body: JSON.stringify({ status: 'withdrawn' }),
      },
      t.withdrawn,
    )

  return (
    <div className="field-type mk-revision-submit">
      <p className="mk-revision-submit__label">{t.label}</p>
      {!id ? (
        <p className="field-description">{t.saveFirst}</p>
      ) : open ? (
        <>
          <p className="field-description" role="status">
            {open.status === 'pending' ? t.pending : t.changesRequested}
          </p>
          <div className="mk-revision-submit__actions">
            {open.status === 'changesRequested' && (
              <Button buttonStyle="primary" size="small" disabled={busy} onClick={resubmit}>
                {t.resubmit}
              </Button>
            )}
            <Button
              buttonStyle="secondary"
              size="small"
              el="link"
              url={`${admin}/collections/revision-requests/${open.id}`}
            >
              {t.open}
            </Button>
            <Button buttonStyle="secondary" size="small" disabled={busy} onClick={withdraw}>
              {t.withdraw}
            </Button>
          </div>
        </>
      ) : (
        <>
          <p className="field-description">{t.description}</p>
          <textarea
            aria-label={t.notePlaceholder}
            className="mk-revision-submit__note"
            rows={3}
            value={note}
            placeholder={t.notePlaceholder}
            onChange={(e) => setNote(e.target.value)}
          />
          <div className="mk-revision-submit__actions">
            <Button buttonStyle="primary" size="small" disabled={busy} onClick={submit}>
              {t.button}
            </Button>
          </div>
        </>
      )}
      {error && (
        <p className="mk-revision-submit__error" role="alert">
          {error}
        </p>
      )}
    </div>
  )
}
