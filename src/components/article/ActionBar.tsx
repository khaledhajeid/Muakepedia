'use client'

import { useRef, useState } from 'react'

import { ar } from '@/i18n/site'
import type { ArticleCitations } from '@/lib/cite/formats'
import type { FeedbackKind, SendSuggestion } from '@/lib/feedback'

import { CiteLeaf } from './CiteLeaf'
import { DisplayLeaf } from './DisplayLeaf'
import { useOpenFeedback } from './FeedbackButton'
import { Icon } from './icons'
import { selectedPassage } from './selection'
import { SelectionSuggest } from './SelectionSuggest'
import { SuggestLeaf } from './SuggestLeaf'
import { useCopy } from './useCopy'

const t = ar.articleActions

/**
 * The article's action bar (P3-06, P3-11; docs/PLAN.md §5.1 item 2): suggest an edit, cite,
 * share, display, print. Suggest shows only when there is a way to send it (`send` and the
 * Turnstile `siteKey`, P4-01); with it, selecting text in the article offers it beside the
 * selection, and the disclosures' feedback line opens it as an error report. Share uses the
 * device's share sheet where there is one, else copies the address.
 * Print opens the browser's print dialog, where the page can also be saved as PDF; the print
 * stylesheet lays it out as a document.
 */
export function ActionBar({
  title,
  url,
  citations,
  article,
  send,
  siteKey,
}: {
  title: string
  /** The address shared: the article's own page, or the fixed version on a version's page. */
  url: string
  /** The version's citations; none for an article published before versions existed. */
  citations?: ArticleCitations
  article: string
  /** The feedback endpoint's server action (P4-01); the suggest button shows only with it. */
  send?: SendSuggestion
  /** Turnstile's site key, set when feedback is open. */
  siteKey?: string
}) {
  const [leaf, setLeaf] = useState<'cite' | 'suggest' | 'display' | null>(null)
  const [kind, setKind] = useState<FeedbackKind>('suggestion')
  const [quote, setQuote] = useState('')
  const feedback = send && siteKey ? { send, siteKey } : null
  // Taken on pointerdown, before a click could clear the selection; kept for the click.
  const pending = useRef<string | null>(null)
  const { state: shareState, copy } = useCopy()

  const share = async () => {
    if (typeof navigator.share === 'function') {
      // Cancelling the sheet rejects; nothing to tell the reader then.
      await navigator.share({ title, url }).catch(() => undefined)
      return
    }
    await copy(url)
  }

  const openSuggest = (from: Element, as: FeedbackKind = 'suggestion') => {
    setQuote(pending.current ?? selectedPassage(from))
    pending.current = null
    setKind(as)
    setLeaf('suggest')
  }

  const bar = useRef<HTMLDivElement>(null)
  useOpenFeedback(
    feedback
      ? (as) => {
          if (bar.current) openSuggest(bar.current, as)
        }
      : null,
  )

  return (
    <div ref={bar} className="mk-actions" role="group" aria-label={t.label}>
      {feedback && (
        <button
          type="button"
          className="mk-action"
          aria-haspopup="dialog"
          onPointerDown={(e) => {
            pending.current = selectedPassage(e.currentTarget)
          }}
          onClick={(e) => openSuggest(e.currentTarget)}
        >
          <Icon name="suggest" />
          <span>{t.suggest}</span>
        </button>
      )}
      {citations && (
        <button
          type="button"
          className="mk-action"
          aria-haspopup="dialog"
          onClick={() => setLeaf('cite')}
        >
          <Icon name="cite" />
          <span>{t.cite}</span>
        </button>
      )}
      <button type="button" className="mk-action" onClick={share}>
        <Icon name={shareState === 'copied' ? 'check' : 'share'} />
        <span>{shareState === 'copied' ? t.linkCopied : t.share}</span>
      </button>
      <button
        type="button"
        className="mk-action"
        aria-haspopup="dialog"
        onClick={() => setLeaf('display')}
      >
        <Icon name="display" />
        <span>{t.display}</span>
      </button>
      <button type="button" className="mk-action" onClick={() => window.print()}>
        <Icon name="print" />
        <span>
          {t.print}{' '}
          <span lang="en" dir="ltr">
            PDF
          </span>
        </span>
      </button>
      <span role="status" className={shareState === 'failed' ? 'mk-leaf__status' : 'sr-only'}>
        {shareState === 'copied' ? t.linkCopied : shareState === 'failed' ? t.copyFailed : ''}
      </span>

      {citations && (
        <CiteLeaf open={leaf === 'cite'} onClose={() => setLeaf(null)} citations={citations} />
      )}
      <DisplayLeaf open={leaf === 'display'} onClose={() => setLeaf(null)} />
      {feedback && (
        <>
          <SelectionSuggest
            hidden={leaf !== null}
            onPick={(quoted) => {
              pending.current = quoted
              if (bar.current) openSuggest(bar.current)
            }}
          />
          <SuggestLeaf
            open={leaf === 'suggest'}
            onClose={() => setLeaf(null)}
            kind={kind}
            onKind={setKind}
            quote={quote}
            onClearQuote={() => setQuote('')}
            article={article}
            version={citations?.version ?? ''}
            send={feedback.send}
            siteKey={feedback.siteKey}
          />
        </>
      )}
    </div>
  )
}
