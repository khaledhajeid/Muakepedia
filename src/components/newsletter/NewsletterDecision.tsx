'use client'

import Link from 'next/link'
import { useActionState } from 'react'

import { Done } from '@/components/site/Done'
import { NEWSLETTER_PATH } from '@/components/site/nav'
import { ar } from '@/i18n/site'
import type { DecisionResult, NewsletterDecision as Decide } from '@/lib/newsletter'

const t = ar.newsletter

/**
 * Following a newsletter email's link (P4-05): a button that confirms or leaves, never the
 * visit itself (mail scanners open links), then what it came to. Works without script: the
 * form posts to the server action and the page comes back with the answer.
 */
export function NewsletterDecision({
  kind,
  token,
  action,
}: {
  kind: 'confirm' | 'unsubscribe'
  token: string
  action: Decide
}) {
  const [result, run, working] = useActionState<DecisionResult | null, FormData>(action, null)

  if (result?.ok) {
    return (
      <Done className="mk-decision__done">{kind === 'confirm' ? t.confirmed : t.unsubscribed}</Done>
    )
  }

  const failed =
    result &&
    (result.reason === 'expired'
      ? t.linkExpired
      : result.reason === 'invalid'
        ? t.linkInvalid
        : t.linkFailed)

  return (
    <form
      action={run}
      // Not `disabled`: that would drop the focus while the answer is on its way.
      onSubmit={(e) => working && e.preventDefault()}
      className="mk-decision"
    >
      <input type="hidden" name="token" value={token} />
      <p className="mk-decision__text">{kind === 'confirm' ? t.confirmText : t.unsubscribeText}</p>
      <button type="submit" className="mk-decision__button" aria-disabled={working || undefined}>
        {working ? t.working : kind === 'confirm' ? t.confirmAction : t.unsubscribeAction}
      </button>
      <p role="status" className="mk-signup__status">
        {failed ?? ''}
      </p>
      {kind === 'confirm' && result && result.reason !== 'unavailable' && (
        <p className="mk-decision__again">
          <Link href={NEWSLETTER_PATH}>{t.subscribeAgain}</Link>
        </p>
      )}
    </form>
  )
}
