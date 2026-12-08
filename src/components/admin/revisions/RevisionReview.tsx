'use client'

import { Button, toast, useAuth, useConfig, useDocumentInfo, useForm } from '@payloadcms/ui'
import { useEffect, useState } from 'react'

import { ar } from '@/i18n/ar'

const t = ar.revisions.review
const statuses = ar.revisions.statuses

type Person = number | { id: number; name?: string | null; email?: string | null }
type Status = keyof typeof statuses

type Request = {
  id: number
  status: Status
  note?: string | null
  article: number | { id: number; titleAr?: string | null; code?: string | null }
  submitter?: Person | null
  assignedEditor?: Person | null
  submittedAt?: string | null
  version?: number | null
  baseVersion?: number | null
  comments?: { id?: string | null; body: string; author?: Person | null; at?: string | null }[]
}

const idOf = (p: Person | null | undefined) => (p == null ? null : typeof p === 'object' ? p.id : p)
const OPEN: Status[] = ['pending', 'changesRequested']

const when = (iso?: string | null) =>
  iso
    ? new Intl.DateTimeFormat('ar', { dateStyle: 'medium', timeStyle: 'short' }).format(
        new Date(iso),
      )
    : ''

/**
 * The review of a revision request: what changed (Payload's side-by-side version
 * comparison of the submitted draft against the version live at submission), the decision
 * for the assigned editor (approve and publish, request changes, reject), the reviewer's
 * resubmit and withdraw, and the comment thread. Every action is checked again on the
 * server (src/collections/RevisionRequests.ts, src/revisions/approve.ts); this panel shows
 * what the signed-in person may do and relays the server's answer.
 */
export function RevisionReview() {
  const { user } = useAuth<{ id: number; role?: string }>()
  const { id } = useDocumentInfo()
  const { reset } = useForm()
  const {
    config: {
      routes: { admin, api },
      serverURL,
    },
  } = useConfig()

  const [request, setRequest] = useState<Request | null>(null)
  const [latest, setLatest] = useState<{ id: number; updatedAt: string } | null>(null)
  const [loaded, setLoaded] = useState(0)
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [confirming, setConfirming] = useState<'approve' | 'reject' | null>(null)
  const [error, setError] = useState<string | null>(null)

  const base = `${serverURL}${api}`

  useEffect(() => {
    if (!id) return
    let current = true
    const load = async () => {
      const res = await fetch(`${base}/revision-requests/${id}?depth=1`, {
        credentials: 'include',
      })
      if (!res.ok) return
      const doc = (await res.json()) as Request
      const articleId = idOf(doc.article as Person)
      const query = new URLSearchParams({
        'where[parent][equals]': String(articleId),
        sort: '-updatedAt',
        limit: '1',
        depth: '0',
      })
      const versions = await fetch(`${base}/articles/versions?${query}`, {
        credentials: 'include',
      })
        .then((r) =>
          r.ok ? (r.json() as Promise<{ docs: { id: number; updatedAt: string }[] }>) : null,
        )
        .catch(() => null)
      if (!current) return
      setRequest(doc)
      setLatest(versions?.docs[0] ?? null)
    }
    // The panel stays as last loaded; acting on it reports any problem.
    load().catch(() => {})
    return () => {
      current = false
    }
  }, [base, id, loaded])

  if (!id || !request || !user) return null

  const articleId = idOf(request.article as Person)!
  const article = typeof request.article === 'object' ? request.article : null
  const submitterId = idOf(request.submitter)
  const editorId = idOf(request.assignedEditor)
  const isSubmitter = user.id === submitterId
  const isEditor = user.role === 'superAdmin' || user.id === editorId
  const open = OPEN.includes(request.status)
  // Autosave rewrites the newest version in place, so a later save time counts too.
  const changed =
    latest != null &&
    request.version != null &&
    (latest.id !== request.version ||
      (request.submittedAt != null &&
        Date.parse(latest.updatedAt) > Date.parse(request.submittedAt)))

  const nameOf = (p: Person | null | undefined) => {
    const pid = idOf(p)
    if (pid === user.id) return t.you
    if (p && typeof p === 'object' && (p.name || p.email)) return p.name || p.email!
    if (pid === submitterId) return t.reviewer
    if (pid === editorId) return t.editor
    return t.someone
  }

  const compareURL = (version: number) =>
    `${admin}/collections/articles/${articleId}/versions/${version}` +
    (request.baseVersion ? `?versionFrom=${request.baseVersion}` : '')

  /** Sends one action; on success reloads the panel and the form beneath it. */
  const act = async (url: string, init: RequestInit, done: string) => {
    setBusy(true)
    setError(null)
    try {
      const res = await fetch(url, {
        ...init,
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
      })
      if (!res.ok) {
        const body = (await res.json().catch(() => null)) as {
          message?: string
          errors?: { message?: string; data?: { errors?: { message?: string }[] } }[]
        } | null
        const first = body?.errors?.[0]
        setError(
          body?.message ??
            first?.data?.errors?.[0]?.message ??
            first?.message ??
            ar.revisions.submit.failed,
        )
        return
      }
      toast.success(done)
      setText('')
      setConfirming(null)
      const fresh = await fetch(`${base}/revision-requests/${id}?depth=0`, {
        credentials: 'include',
      })
      if (fresh.ok) await reset(await fresh.json())
      setLoaded((n) => n + 1)
    } catch {
      setError(ar.revisions.submit.failed)
    } finally {
      setBusy(false)
    }
  }

  const comment = text.trim()
  const patch = (body: Record<string, unknown>, done: string) =>
    act(
      `${base}/revision-requests/${id}`,
      {
        method: 'PATCH',
        body: JSON.stringify(comment ? { ...body, comments: [{ body: comment }] } : body),
      },
      done,
    )

  const approve = () =>
    act(`${base}/revision-requests/${id}/approve`, { method: 'POST' }, t.approved)
  const requestChanges = () => patch({ status: 'changesRequested' }, t.changesSent)
  const reject = () => patch({ status: 'rejected' }, t.rejected)
  const resubmit = () => patch({ status: 'pending' }, ar.revisions.submit.done)
  const withdraw = () => patch({ status: 'withdrawn' }, ar.revisions.submit.withdrawn)
  const addComment = () => patch({}, t.commented)

  const comments = request.comments ?? []

  return (
    <section className="field-type mk-review" aria-labelledby="mk-review-title">
      <header className="mk-review__head">
        <h2 id="mk-review-title" className="mk-review__title">
          {article?.titleAr || article?.code || t.label}
        </h2>
        <span className={`mk-review__status mk-review__status--${request.status}`}>
          {statuses[request.status]}
        </span>
      </header>
      <p className="mk-review__meta">
        {t.submittedBy} {nameOf(request.submitter)} {t.on} {when(request.submittedAt)}
        {!request.baseVersion && <> · {t.newArticle}</>}
      </p>

      <div className="mk-review__compare">
        <div className="mk-review__actions">
          {request.version != null && (
            <Button buttonStyle="primary" size="small" el="link" url={compareURL(request.version)}>
              {t.compare}
            </Button>
          )}
          <Button
            buttonStyle="secondary"
            size="small"
            el="link"
            url={`${admin}/collections/articles/${articleId}`}
          >
            {t.openArticle}
          </Button>
        </div>
        <p className="field-description">{t.compareHint}</p>
        {open && changed && (
          <p className="mk-review__changed" role="status">
            {t.draftChanged} <a href={compareURL(latest!.id)}>{t.compareCurrent}</a>
          </p>
        )}
      </div>

      {request.note && (
        <figure className="mk-review__note">
          <blockquote>{request.note}</blockquote>
          <figcaption>{nameOf(request.submitter)}</figcaption>
        </figure>
      )}

      <h3 className="mk-review__subtitle">{t.thread}</h3>
      {comments.length === 0 ? (
        <p className="field-description">{t.noComments}</p>
      ) : (
        <ol className="mk-review__thread">
          {comments.map((c, i) => (
            <li key={c.id ?? i} className="mk-review__comment">
              <p className="mk-review__comment-meta">
                <strong>{nameOf(c.author)}</strong>
                {c.at && <time dateTime={c.at}>{when(c.at)}</time>}
              </p>
              <p className="mk-review__comment-body">{c.body}</p>
            </li>
          ))}
        </ol>
      )}

      {open ? (
        <div className="mk-review__composer">
          <textarea
            aria-label={
              isEditor && request.status === 'pending' ? t.changesPlaceholder : t.commentPlaceholder
            }
            className="mk-revision-submit__note"
            rows={3}
            value={text}
            placeholder={
              isEditor && request.status === 'pending' ? t.changesPlaceholder : t.commentPlaceholder
            }
            onChange={(e) => setText(e.target.value)}
            disabled={busy}
          />
          {confirming ? (
            <div className="mk-review__confirm" role="group" aria-live="polite">
              <p>{confirming === 'approve' ? t.approveHint : t.rejectHint}</p>
              <div className="mk-review__actions">
                <Button
                  buttonStyle="primary"
                  size="small"
                  disabled={busy}
                  onClick={confirming === 'approve' ? approve : reject}
                >
                  {confirming === 'approve' ? t.approveConfirm : t.rejectConfirm}
                </Button>
                <Button
                  buttonStyle="secondary"
                  size="small"
                  disabled={busy}
                  onClick={() => setConfirming(null)}
                >
                  {t.cancel}
                </Button>
              </div>
            </div>
          ) : (
            <div className="mk-review__actions">
              {isEditor && request.status === 'pending' && (
                <>
                  <Button
                    buttonStyle="primary"
                    size="small"
                    disabled={busy || changed}
                    onClick={() => setConfirming('approve')}
                  >
                    {t.approve}
                  </Button>
                  <Button
                    buttonStyle="secondary"
                    size="small"
                    disabled={busy || !comment}
                    onClick={requestChanges}
                  >
                    {t.requestChanges}
                  </Button>
                </>
              )}
              {isSubmitter && request.status === 'changesRequested' && (
                <Button buttonStyle="primary" size="small" disabled={busy} onClick={resubmit}>
                  {ar.revisions.submit.resubmit}
                </Button>
              )}
              <Button
                buttonStyle="secondary"
                size="small"
                disabled={busy || !comment}
                onClick={addComment}
              >
                {t.addComment}
              </Button>
              {isEditor && (
                <Button
                  buttonStyle="secondary"
                  size="small"
                  disabled={busy}
                  onClick={() => setConfirming('reject')}
                >
                  {t.reject}
                </Button>
              )}
              {isSubmitter && (
                <Button buttonStyle="secondary" size="small" disabled={busy} onClick={withdraw}>
                  {ar.revisions.submit.withdraw}
                </Button>
              )}
            </div>
          )}
        </div>
      ) : (
        <p className="field-description">{t.closed}</p>
      )}

      {error && (
        <p className="mk-revision-submit__error" role="alert">
          {error}
        </p>
      )}
    </section>
  )
}
