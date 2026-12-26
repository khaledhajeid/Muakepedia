import { SUGGESTION_LIMITS } from '@/lib/feedback'

/** The selector of the article's running text, where a selection counts as a quote. */
export const TEXT = '.mk-article__text'

/** The selection's range when it is a passage of `text`, else null. */
export function rangeIn(text: Element | null | undefined): Range | null {
  const selection = window.getSelection()
  if (!text || !selection || selection.isCollapsed || !selection.rangeCount) return null
  const range = selection.getRangeAt(0)
  if (!text.contains(range.commonAncestorContainer) || !selection.toString().trim()) return null
  return range
}

/** The selected passage of `text`, whitespace collapsed and capped; empty when none. */
export function passageIn(text: Element | null | undefined): string {
  if (!rangeIn(text)) return ''
  const selected = window.getSelection()?.toString() ?? ''
  return selected.replace(/\s+/g, ' ').trim().slice(0, SUGGESTION_LIMITS.quote)
}

/**
 * The passage selected in the text of the article holding `from`; empty when nothing is
 * selected there (a selection in the byline or elsewhere on the page is not a quote).
 */
export const selectedPassage = (from: Element): string =>
  passageIn(from.closest('article')?.querySelector(TEXT))
