'use client'

import { Button, toast, useAuth, useConfig, useDocumentInfo, useForm } from '@payloadcms/ui'
import { useRouter } from 'next/navigation'
import { useEffect, useId, useState } from 'react'

import { ar } from '@/i18n/ar'
import {
  AUTO_IMPLEMENTED,
  canMove,
  missingFields,
  OPEN_PROPOSAL_STATUSES,
  partiesOf,
  stepStates,
  type Category,
  type FormField,
  type ProposalForm,
  type ProposalKind,
  type ProposalStatus,
} from '@/tree/proposals'
import type { Level } from '@/tree/rules'

const t = ar.proposals
const p = t.panel

type Person = number | { id: number; name?: string | null; email?: string | null }
type NodeRef = number | { id: number; label?: string | null; level?: Level | null }

type Proposal = ProposalForm & {
  id: number
  title?: string | null
  kind: ProposalKind
  status: ProposalStatus
  category: Category
  escalated?: boolean | null
  target?: NodeRef | null
  resultNode?: NodeRef | null
  submitter?: Person | null
  submittedAt?: string | null
  decidedBy?: Person | null
  decidedAt?: string | null
  rationale?: string | null
  deciderCoi?: string | null
  consultation?: {
    consultant?: string | null
    external?: boolean | null
    opinion?: string | null
    consultedAt?: string | null
  } | null
  comments?: { id?: string | null; body: string; author?: Person | null; at?: string | null }[]
}

type User = { id: number; role?: string; capabilities?: string[] | null }

const idOf = (v: Person | NodeRef | null | undefined) =>
  v == null ? null : typeof v === 'object' ? v.id : v

const when = (iso?: string | null) =>
  iso
    ? new Intl.DateTimeFormat('ar', { dateStyle: 'medium', timeStyle: 'short' }).format(
        new Date(iso),
      )
    : ''

/** Status chips share the revision review's colours: waiting, sent back, done, refused. */
const TONE: Record<ProposalStatus, string> = {
  submitted: 'pending',
  screened: 'pending',
  returned: 'changesRequested',
  approved: 'approved',
  implemented: 'approved',
  rejected: 'rejected',
  withdrawn: 'withdrawn',
}

const fieldLabel = (field: FormField, kind: ProposalKind) =>
  field === 'kind'
    ? t.kind
    : field === 'target'
      ? t.target
      : field === 'justification' && kind !== 'create'
        ? t.fields.justificationChange
        : (t.fields[field as keyof typeof t.fields] as string)

/**
 * The path of a node proposal (methodology Table 18): where it stands on the six steps, who
 * decides it (Table 19), what the form still lacks, the consultation and the decision, the
 * actions open to the signed-in person, and the comment thread. Every action is checked
 * again on the server (src/collections/NodeProposals.ts); this panel offers what the viewer
 * may do and relays the server's answer.
 */
export function ProposalReview() {
  const { user } = useAuth<User>()
  const { id } = useDocumentInfo()
  const { reset } = useForm()
  const router = useRouter()
  const {
    config: {
      routes: { admin, api },
      serverURL,
    },
  } = useConfig()
  const headingId = useId()

  const [doc, setDoc] = useState<Proposal | null>(null)
  const [loaded, setLoaded] = useState(0)
  const [comment, setComment] = useState('')
  const [rationale, setRationale] = useState('')
  const [coi, setCoi] = useState('')
  const [consultant, setConsultant] = useState('')
  const [external, setExternal] = useState(false)
  const [opinion, setOpinion] = useState('')
  const [confirming, setConfirming] = useState<'approved' | 'rejected' | 'implemented' | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const base = `${serverURL}${api}/node-proposals`

  useEffect(() => {
    if (!id) return
    let current = true
    fetch(`${base}/${id}?depth=1`, { credentials: 'include' })
      .then((res) => (res.ok ? (res.json() as Promise<Proposal>) : null))
      .then((fresh) => {
        if (!current || !fresh) return
        setDoc(fresh)
        setConsultant(fresh.consultation?.consultant ?? '')
        setExternal(Boolean(fresh.consultation?.external))
        setOpinion(fresh.consultation?.opinion ?? '')
      })
      // The panel stays as last loaded; acting on it reports any problem.
      .catch(() => {})
    return () => {
      current = false
    }
  }, [base, id, loaded])

  if (!id) return <p className="field-description mk-review__intro">{p.new}</p>
  if (!doc || !user) return null

  const submitterId = idOf(doc.submitter)
  const parties = partiesOf(
    {
      id: user.id,
      superAdmin: user.role === 'superAdmin',
      knowledgeEngineer: Boolean(user.capabilities?.includes('knowledgeEngineer')),
    },
    submitterId,
    doc.category,
  )
  const may = (to: ProposalStatus) => canMove(parties, doc.status, to)
  const open = OPEN_PROPOSAL_STATUSES.includes(doc.status)
  const target = typeof doc.target === 'object' ? doc.target : null
  const result = typeof doc.resultNode === 'object' ? doc.resultNode : null
  const level = doc.kind === 'create' ? doc.level : target?.level
  const missing =
    doc.status === 'submitted' || doc.status === 'returned'
      ? missingFields({ ...doc, target: idOf(doc.target), level })
      : []
  const consulted = Boolean(doc.consultation?.consultant || doc.consultation?.opinion)
  const states = stepStates(doc.status, consulted)
  const auto = AUTO_IMPLEMENTED.includes(doc.kind)
  const screener = parties.includes('screener')

  const nameOf = (person: Person | null | undefined) => {
    if (idOf(person) === user.id) return p.you
    if (person && typeof person === 'object' && (person.name || person.email)) {
      return person.name || person.email!
    }
    return idOf(person) === submitterId ? t.submitter : p.someone
  }
  const nodeURL = (node: NodeRef) => `${admin}/collections/classification-nodes/${idOf(node)}`

  const waitingOn =
    doc.status === 'screened'
      ? doc.category === 'major'
        ? p.waitingOn.screenedMajor
        : p.waitingOn.screenedMinor
      : (p.waitingOn as Record<string, string>)[doc.status]

  /** Sends one change; on success reloads the panel, the form and its permissions. */
  const patch = async (body: Record<string, unknown>, done: string) => {
    setBusy(true)
    setError(null)
    const note = comment.trim()
    try {
      const res = await fetch(`${base}/${id}`, {
        method: 'PATCH',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(note ? { ...body, comments: [{ body: note }] } : body),
      })
      if (!res.ok) {
        const json = (await res.json().catch(() => null)) as {
          errors?: { message?: string; data?: { errors?: { message?: string }[] } }[]
        } | null
        const first = json?.errors?.[0]
        setError(first?.data?.errors?.[0]?.message ?? first?.message ?? p.failed)
        return
      }
      toast.success(done)
      setComment('')
      setRationale('')
      setCoi('')
      setConfirming(null)
      const fresh = await fetch(`${base}/${id}?depth=0`, { credentials: 'include' })
      if (fresh.ok) await reset(await fresh.json())
      setLoaded((n) => n + 1)
      router.refresh()
    } catch {
      setError(p.failed)
    } finally {
      setBusy(false)
    }
  }

  const decide = (status: 'approved' | 'rejected') =>
    patch({ status, rationale, deciderCoi: coi }, p.done[status])

  const comments = doc.comments ?? []
  const deciding = parties.includes('decider') && doc.status === 'screened'

  return (
    <section className="field-type mk-review mk-proposal" aria-labelledby={headingId}>
      <header className="mk-review__head">
        <h2 id={headingId} className="mk-review__title">
          {p.label}
        </h2>
        <span className={`mk-review__status mk-review__status--${TONE[doc.status]}`}>
          {t.statuses[doc.status]}
        </span>
      </header>
      <p className="mk-review__meta">
        {p.submittedBy} {nameOf(doc.submitter)} {p.on} {when(doc.submittedAt)}
      </p>

      <p className="mk-proposal__routing">
        <span className={`mk-proposal__category mk-proposal__category--${doc.category}`}>
          {t.categories[doc.category]}
          {doc.escalated && <> · {t.escalated}</>}
        </span>
        {t.routing[doc.category]}
      </p>

      <ol className="mk-proposal__steps" aria-labelledby={headingId}>
        {t.steps.map((step, i) => (
          <li
            key={step.label}
            className={`mk-proposal__step mk-proposal__step--${states[i]}`}
            aria-current={states[i] === 'current' ? 'step' : undefined}
          >
            <span className="mk-proposal__step-number" aria-hidden="true">
              {i + 1}
            </span>
            <span className="mk-proposal__step-text">
              <span className="mk-proposal__step-label">{step.label}</span>
              <span className="mk-proposal__step-who">
                {i === 3 ? t.deciders[doc.category] : step.who} · {t.stepStates[states[i]]}
              </span>
            </span>
          </li>
        ))}
      </ol>
      {open && waitingOn && (
        <p className="mk-proposal__waiting" role="status">
          {waitingOn}
        </p>
      )}

      {(doc.status === 'submitted' || doc.status === 'returned') &&
        (missing.length ? (
          <div className="mk-proposal__missing">
            <p>{p.missing}</p>
            <ul>
              {missing.map((f) => (
                <li key={f}>{fieldLabel(f, doc.kind)}</li>
              ))}
            </ul>
          </div>
        ) : (
          <p className="field-description">{p.complete}</p>
        ))}

      {(target || result) && (
        <div className="mk-review__actions">
          {target && (
            <Button buttonStyle="secondary" size="small" el="link" url={nodeURL(target)}>
              {p.openTree}: {target.label}
            </Button>
          )}
          {result && idOf(result) !== idOf(target) && (
            <Button buttonStyle="secondary" size="small" el="link" url={nodeURL(result)}>
              {p.openResult}: {result.label}
            </Button>
          )}
        </div>
      )}

      {consulted && (
        <figure className="mk-review__note">
          <figcaption>
            {t.consultation}: {doc.consultation?.consultant}
            {doc.consultation?.external && <> ({t.consultantExternal})</>}
            {doc.consultation?.consultedAt && <> · {when(doc.consultation.consultedAt)}</>}
          </figcaption>
          {doc.consultation?.opinion && <blockquote>{doc.consultation.opinion}</blockquote>}
        </figure>
      )}

      {doc.rationale && (
        <figure className="mk-review__note">
          <figcaption>
            {t.rationale} · {nameOf(doc.decidedBy)} · {when(doc.decidedAt)}
          </figcaption>
          <blockquote>{doc.rationale}</blockquote>
          {doc.deciderCoi && (
            <p className="mk-proposal__coi">
              {t.deciderCoi}: {doc.deciderCoi}
            </p>
          )}
        </figure>
      )}

      {screener && doc.status === 'screened' && (
        <fieldset className="mk-proposal__box" disabled={busy}>
          <legend>{p.consultation}</legend>
          <input
            className="mk-revision-submit__note"
            aria-label={t.consultant}
            placeholder={p.consultantPlaceholder}
            value={consultant}
            onChange={(e) => setConsultant(e.target.value)}
          />
          <label className="mk-proposal__check">
            <input
              type="checkbox"
              checked={external}
              onChange={(e) => setExternal(e.target.checked)}
            />
            {t.consultantExternal}
          </label>
          <textarea
            className="mk-revision-submit__note"
            aria-label={t.consultationOpinion}
            placeholder={p.opinionPlaceholder}
            rows={3}
            value={opinion}
            onChange={(e) => setOpinion(e.target.value)}
          />
          <div className="mk-review__actions">
            <Button
              buttonStyle="secondary"
              size="small"
              disabled={busy || !(consultant.trim() || opinion.trim())}
              onClick={() =>
                patch({ consultation: { consultant, external, opinion } }, p.done.consulted)
              }
            >
              {p.consultationSave}
            </Button>
          </div>
        </fieldset>
      )}

      {deciding && (
        <fieldset className="mk-proposal__box" disabled={busy}>
          <legend>{t.steps[3].label}</legend>
          <textarea
            className="mk-revision-submit__note"
            aria-label={t.rationale}
            placeholder={p.rationalePlaceholder}
            rows={3}
            value={rationale}
            onChange={(e) => setRationale(e.target.value)}
          />
          <textarea
            className="mk-revision-submit__note"
            aria-label={t.deciderCoi}
            placeholder={p.coiPlaceholder}
            rows={2}
            value={coi}
            onChange={(e) => setCoi(e.target.value)}
          />
          {confirming === 'approved' || confirming === 'rejected' ? (
            <div className="mk-review__confirm" role="group" aria-live="polite">
              <div className="mk-review__actions">
                <Button buttonStyle="primary" size="small" onClick={() => decide(confirming)}>
                  {p.confirm}: {confirming === 'approved' ? p.approve : p.reject}
                </Button>
                <Button buttonStyle="secondary" size="small" onClick={() => setConfirming(null)}>
                  {p.cancel}
                </Button>
              </div>
            </div>
          ) : (
            <div className="mk-review__actions">
              <Button
                buttonStyle="primary"
                size="small"
                disabled={!rationale.trim()}
                onClick={() => setConfirming('approved')}
              >
                {p.approve}
              </Button>
              <Button
                buttonStyle="secondary"
                size="small"
                disabled={!rationale.trim()}
                onClick={() => setConfirming('rejected')}
              >
                {p.reject}
              </Button>
            </div>
          )}
        </fieldset>
      )}

      {may('implemented') && (
        <div className="mk-proposal__box">
          <p className="field-description">{auto ? p.implementAutoHint : p.implementManualHint}</p>
          {confirming === 'implemented' ? (
            <div className="mk-review__actions" role="group" aria-live="polite">
              <Button
                buttonStyle="primary"
                size="small"
                disabled={busy}
                onClick={() => patch({ status: 'implemented' }, p.done.implemented)}
              >
                {p.confirm}: {auto ? p.implementAuto : p.implementManual}
              </Button>
              <Button
                buttonStyle="secondary"
                size="small"
                disabled={busy}
                onClick={() => setConfirming(null)}
              >
                {p.cancel}
              </Button>
            </div>
          ) : (
            <div className="mk-review__actions">
              <Button
                buttonStyle="primary"
                size="small"
                disabled={busy}
                onClick={() => setConfirming('implemented')}
              >
                {auto ? p.implementAuto : p.implementManual}
              </Button>
            </div>
          )}
        </div>
      )}

      <h3 className="mk-review__subtitle">{t.comments}</h3>
      {comments.length === 0 ? (
        <p className="field-description">{p.noComments}</p>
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
            className="mk-revision-submit__note"
            aria-label={may('returned') ? p.returnPlaceholder : p.commentPlaceholder}
            placeholder={may('returned') ? p.returnPlaceholder : p.commentPlaceholder}
            rows={3}
            value={comment}
            onChange={(e) => setComment(e.target.value)}
            disabled={busy}
          />
          <div className="mk-review__actions">
            {may('screened') && (
              <Button
                buttonStyle="primary"
                size="small"
                disabled={busy || missing.length > 0}
                onClick={() => patch({ status: 'screened' }, p.done.screened)}
              >
                {p.screen}
              </Button>
            )}
            {may('submitted') && (
              <Button
                buttonStyle="primary"
                size="small"
                disabled={busy}
                onClick={() => patch({ status: 'submitted' }, p.done.submitted)}
              >
                {p.resubmit}
              </Button>
            )}
            <Button
              buttonStyle="secondary"
              size="small"
              disabled={busy || !comment.trim()}
              onClick={() => patch({}, p.done.commented)}
            >
              {p.addComment}
            </Button>
            {may('returned') && (
              <Button
                buttonStyle="secondary"
                size="small"
                disabled={busy || !comment.trim()}
                onClick={() => patch({ status: 'returned' }, p.done.returned)}
              >
                {p.return}
              </Button>
            )}
            {screener &&
              doc.category === 'minor' &&
              (doc.status === 'submitted' || doc.status === 'screened') && (
                <Button
                  buttonStyle="secondary"
                  size="small"
                  disabled={busy}
                  onClick={() => patch({ escalated: true }, p.done.escalated)}
                >
                  {p.escalate}
                </Button>
              )}
            {may('withdrawn') && (
              <Button
                buttonStyle="secondary"
                size="small"
                disabled={busy}
                onClick={() => patch({ status: 'withdrawn' }, p.done.withdrawn)}
              >
                {p.withdraw}
              </Button>
            )}
          </div>
        </div>
      ) : (
        <p className="field-description">{p.closed}</p>
      )}

      {error && (
        <p className="mk-revision-submit__error" role="alert">
          {error}
        </p>
      )}
    </section>
  )
}
