'use client'

import { useRef, useState } from 'react'

import { ar } from '@/i18n/ar'
import type { ArticleCitations } from '@/lib/cite/article'
import { type SendSuggestion, SUGGESTION_LIMITS } from '@/lib/feedback'

import { CiteLeaf } from './CiteLeaf'
import { DisplayLeaf } from './DisplayLeaf'
import { Icon } from './icons'
import { SuggestLeaf } from './SuggestLeaf'
import { useCopy } from './useCopy'

const t = ar.articleActions

/** The selector of the article's running text, where a selection counts as a quote. */
const TEXT = '.mk-article__text'

/**
 * The passage selected in the article's text, collapsed and capped; empty when nothing is
 * selected there (a selection in the byline or elsewhere on the page is not a quote).
 */
function selectedPassage(from: Element): string {
  const text = from.closest('article')?.querySelector(TEXT)
  const selection = window.getSelection()
  if (!text || !selection || selection.isCollapsed || !selection.rangeCount) return ''
  const range = selection.getRangeAt(0)
  if (!text.contains(range.commonAncestorContainer)) return ''
  return selection.toString().replace(/\s+/g, ' ').trim().slice(0, SUGGESTION_LIMITS.quote)
}

/**
 * The article's action bar (P3-06, P3-11; docs/PLAN.md §5.1 item 2): suggest an edit, cite,
 * share, display, print. Suggest shows only when there is a way to send it (`send`, from
 * P4-01). Share uses the device's share sheet where there is one, else copies the address.
 * Print opens the browser's print dialog, where the page can also be saved as PDF; the print
 * stylesheet lays it out as a document.
 */
export function ActionBar({
  title,
  url,
  citations,
  article,
  send,
}: {
  title: string
  /** The address shared: the article's own page, or the fixed version on a version's page. */
  url: string
  /** The version's citations; none for an article published before versions existed. */
  citations?: ArticleCitations
  article: string
  /** A server action (P4-01); the suggest button shows only with it. */
  send?: SendSuggestion
}) {
  const [leaf, setLeaf] = useState<'cite' | 'suggest' | 'display' | null>(null)
  const [quote, setQuote] = useState('')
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

  const openSuggest = (button: Element) => {
    setQuote(pending.current ?? selectedPassage(button))
    pending.current = null
    setLeaf('suggest')
  }

  return (
    <div className="mk-actions" role="group" aria-label={t.label}>
      {send && (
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
      {send && (
        <SuggestLeaf
          open={leaf === 'suggest'}
          onClose={() => setLeaf(null)}
          quote={quote}
          onClearQuote={() => setQuote('')}
          article={article}
          version={citations?.version ?? ''}
          send={send}
        />
      )}
    </div>
  )
}
