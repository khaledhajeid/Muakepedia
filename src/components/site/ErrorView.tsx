'use client'

import { useEffect } from 'react'

import { ar } from '@/i18n/site'
import { reportClientError } from '@/monitoring/client'

import { LostPage } from './Lost'

const t = ar.errorPages.error

/**
 * The 500 page's content (P3-19): what happened (our fault, not the reader's), a way to try
 * again, the error's reference to quote when writing to us, then the search and the ways on.
 * The reference is Next's digest, which matches the server log; the message never reaches
 * the page in production.
 */
export function ErrorView({ error, retry }: { error: unknown; retry: () => void }) {
  const digest =
    error instanceof Error && 'digest' in error && typeof error.digest === 'string'
      ? error.digest
      : null
  // React hands a caught error here and nowhere else (P5-07).
  useEffect(() => reportClientError(error), [error])
  return (
    <LostPage title={t.title} body={t.body}>
      <title>{`${t.title} — ${ar.site.name}`}</title>
      <div className="mk-lost__retry">
        <button type="button" onClick={() => retry()}>
          {t.retry}
        </button>
      </div>
      {digest && (
        <p className="mk-lost__ref">
          {t.reference}:{' '}
          <code lang="en" dir="ltr">
            {digest}
          </code>
          <br />
          {t.referenceHint}
        </p>
      )}
    </LostPage>
  )
}
